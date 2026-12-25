import { existsSync, rmSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import { dockerCli, gitCli, heldOutPaths, privateRunDir, systemProcess } from '../core/index.js';
import type { DockerPort, GitPort, Issue, Scenario } from '../core/index.js';
import {
  AGGREGATE_FILE,
  aggregateExecution,
  DRY_RUNS,
  executionRuns,
  readExecutionRecord,
  readStoredRun,
  writeAggregate,
  writeExecutionRecord,
} from '../results/index.js';
import { addHeldOut } from '../runner/index.js';
import { checkHoldoutRoot, heldOutDigests, loadHoldoutAdditions, loadScenario } from '../scenario/index.js';
import {
  PRIVATE_SCORE_FILE,
  publicScore,
  scoreRun,
  scoreSummary,
  scoringImage,
  writePrivateScore,
  writeScore,
} from '../scoring/index.js';
import type { Census, HoldoutInput } from '../scoring/index.js';

import { executionJudgeCalibrated } from './judge-gate.js';
import { variableValue } from './preflight.js';
import { HOLDOUT_OPTION, HOLDOUT_VARIABLE } from './scenario.js';
import { EXIT, report, USAGE } from './shared.js';
import type { Io } from './shared.js';

/** What `bench score` scores: a campaign's execution (REQ-FMT-02) or a dry run's (REQ-RES-01). */
const TARGET = new RegExp(`^([0-9a-f]{12}|${DRY_RUNS})/[1-9]\\d*$`);

/** What `--join` joins: a campaign's execution only. */
const CAMPAIGN_TARGET = /^[0-9a-f]{12}\/[1-9]\d*$/;

/**
 * REQ-CLI-06: `bench score <campaign-id>/<n> [--holdout <path>]`, and `bench score dry-runs/<n>` (task-027).
 * Every run of the execution under `root/results/`, in path order: rebuilt, scored with its scenario's
 * public oracle, its `score.json` written, one line on stdout — or why it could not be, on stderr.
 * Exit 0 when every run was scored, whatever its tests did; 1 otherwise. A campaign's execution whose
 * runs were all scored gets its `aggregate.json` (F5.1); a dry run never does. A hold-out it is given is
 * checked before anything is scored, and its additions are scored apart, in counts only (task-028); a
 * scenario version whose `holdout:` disagrees with them is not scored, as `scenario validate` refuses it.
 */
export async function scoreCommand(
  argv: readonly string[],
  io: Io,
  ports: { readonly docker?: DockerPort; readonly git?: GitPort } | undefined,
  root: string,
): Promise<number> {
  const [target, ...rest] = argv;
  const flags = scoreFlags(rest);
  // `--final` declares a campaign's execution final (REQ-CLI-06 as amended): a dry run is never aggregated.
  if (
    target === undefined ||
    !TARGET.test(target) ||
    flags === undefined ||
    (flags.final && target.startsWith(`${DRY_RUNS}/`)) ||
    flags.join.some((joined) => !CAMPAIGN_TARGET.test(joined) || joined === target) ||
    (flags.join.length > 0 && target.startsWith(`${DRY_RUNS}/`))
  ) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  const { final, holdout: holdoutOption } = flags;
  const variable = variableValue(HOLDOUT_VARIABLE);
  const holdout = holdoutOption ?? variable;
  if (holdout !== undefined) {
    const checked = checkHoldoutRoot(holdout, root);
    const source = holdoutOption !== undefined ? HOLDOUT_OPTION : HOLDOUT_VARIABLE;
    if (!checked.ok) {
      return report(
        checked.issues.map((issue) => ({ path: source, message: `${issue.path} ${issue.message}` })),
        io,
      );
    }
  }

  const executionDir = join(root, 'results', target);
  const name = `results/${target}`;
  if (!existsSync(executionDir)) return report([{ path: name, message: 'no such execution' }], io);
  const missing = flags.join.filter((joined) => !existsSync(join(root, 'results', joined)));
  if (missing.length > 0) {
    return report(
      missing.map((joined) => ({ path: `results/${joined}`, message: 'no such execution to join' })),
      io,
    );
  }
  const joinDirs = flags.join.map((joined) => join(root, 'results', joined));
  const runs = executionRuns(executionDir);
  if (runs.length === 0) return report([{ path: name, message: 'holds no run' }], io);

  const docker = ports?.docker ?? dockerCli(systemProcess);
  const git = ports?.git ?? gitCli(systemProcess);
  const image = scoringImage();
  await docker.build({ dockerfile: image.dockerfile, context: image.context, tag: image.tag, buildArgs: {} });
  const census: Census = new Map();
  let failed = 0;
  for (const [index, runDir] of runs.entries()) {
    const label = runLabel(executionDir, runDir);
    const scored = await scoreOne(runDir, executionDir, root, {
      docker,
      git,
      image,
      census,
      prefix: containerPrefix(index),
      ...(holdout === undefined ? {} : { holdout }),
    });
    if (scored.ok) io.stdout(`${label}: ${scored.line}\n`);
    else {
      failed += 1;
      io.stderr(scored.issues.map((issue) => `${label}: ${issue.path}: ${issue.message}\n`).join(''));
    }
  }
  // A dry run is never aggregated (REQ-RES-01); a campaign's execution is, once every run is scored (F5.1).
  if (target.startsWith(`${DRY_RUNS}/`)) return failed > 0 ? EXIT.failure : EXIT.ok;
  // An execution that did not complete is aggregated only once the maintainer declares it final (REQ-CLI-06 as
  // amended, task-080): scoring it never forecloses a resume. One without execution.json, v0.1's, aggregates as before.
  const record = readExecutionRecord(executionDir);
  if (!record.ok) return report(record.issues, io);
  const state = record.value;
  // One aggregated before its state was recorded (by hand, or before task-080) is aggregated again: it is no longer
  // resumable, whatever its state says.
  const aggregated = existsSync(join(executionDir, AGGREGATE_FILE));
  if (
    failed === 0 &&
    state !== undefined &&
    state.state !== 'completed' &&
    state.final !== true &&
    !final &&
    !aggregated
  ) {
    const [id] = target.split('/');
    io.stdout(
      `not aggregated: execution ${basename(executionDir)} is ${state.state}` +
        `${state.reason === undefined ? '' : ` (${state.reason})`}: resume it with bench campaign run <file> ` +
        `--resume ${target}, or declare it final with bench score ${id ?? ''}/${basename(executionDir)} --final\n`,
    );
    return EXIT.ok;
  }
  const code = aggregate(executionDir, name, failed, io, joinDirs, holdout);
  // Recorded once its aggregate is written: final, stopped or not, and never resumed (REQ-RUN-19).
  if (code === EXIT.ok && final && state !== undefined && state.final !== true) {
    writeExecutionRecord(executionDir, { ...state, final: true });
  }
  return code;
}

/** `score`'s flags: `--final` and `--holdout <path>`, each at most once, in any order; undefined for anything else. */
function scoreFlags(
  argv: readonly string[],
): { final: boolean; holdout?: string; join: readonly string[] } | undefined {
  let final = false;
  let holdout: string | undefined;
  const join: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    if (argument === FINAL_FLAG && !final) final = true;
    else if (argument === HOLDOUT_OPTION && holdout === undefined && value !== undefined) {
      holdout = value;
      index += 1;
    } else if (argument === JOIN_OPTION && value !== undefined && !join.includes(value)) {
      join.push(value);
      index += 1;
    } else return undefined;
  }
  return { final, ...(holdout === undefined ? {} : { holdout }), join };
}

/**
 * `--join <campaign-id>/<n>`, repeatable (dl-040, REQ-RES-03 as amended in 1.61): the aggregate also reads the runs of
 * that repetition campaign, grouped with this execution's by their pins.
 */
const JOIN_OPTION = '--join';

/** Declares a stopped execution final, to aggregate it as it stands (REQ-CLI-06 as amended). */
const FINAL_FLAG = '--final';

/**
 * Write the execution's `aggregate.json` when all its runs were scored; otherwise remove one written
 * before, which no longer stands behind every run, and say so (task-034).
 */
function aggregate(
  executionDir: string,
  name: string,
  failed: number,
  io: Io,
  joinDirs: readonly string[],
  holdoutRoot?: string,
): number {
  const file = join(executionDir, AGGREGATE_FILE);
  if (failed > 0) {
    rmSync(file, { force: true });
    io.stderr(`not aggregated: ${failed} run${failed === 1 ? '' : 's'} not scored\n`);
    return EXIT.failure;
  }
  const aggregated = aggregateExecution(executionDir, joinDirs, holdoutRoot);
  if (!aggregated.ok) {
    rmSync(file, { force: true });
    return report(
      aggregated.issues.map((issue) => ({ ...issue, path: `${name}/${issue.path}` })),
      io,
    );
  }
  writeAggregate(executionDir, aggregated.value);
  const { groups, slices } = aggregated.value;
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  // Determinism (task-042): the groups it was measured in, those of one run, and those whose pins differ.
  const all = [...groups, ...slices].map((group) => group.metrics.m_r);
  const measured = all.filter((m) => m.n >= 2 && m.pins_differ === undefined).length;
  const single = all.filter((m) => m.n < 2).length;
  const differ = all.filter((m) => m.pins_differ !== undefined).length;
  const determinism =
    `determinism measured in ${measured}, n = 1 in ${single}` +
    (differ === 0 ? '' : `, pins differ in ${differ}`);
  io.stdout(
    `aggregate: ${name}/${AGGREGATE_FILE} (${count(groups.length, 'group')}, ${count(slices.length, 'slice')}; ${determinism})\n`,
  );
  return EXIT.ok;
}

async function scoreOne(
  runDir: string,
  executionDir: string,
  root: string,
  context: {
    docker: DockerPort;
    git: GitPort;
    image: ReturnType<typeof scoringImage>;
    census: Census;
    prefix: string;
    holdout?: string;
  },
): Promise<{ ok: true; line: string } | { ok: false; issues: readonly Issue[] }> {
  const run = readStoredRun(runDir);
  if (!run.ok) return run;
  // A full hold-out version is loaded whole from the hold-out, its oracle included (requirements 1.70).
  const scenario = loadScenario(join(root, 'scenarios'), run.value.scenario, run.value.version, {
    ...(context.holdout === undefined ? {} : { holdout: context.holdout }),
    read: 'all',
  });
  if (!scenario.ok) return scenario;
  const digests = heldOutDigestIssues(scenario.value);
  if (digests.length > 0) return { ok: false, issues: digests };
  const holdout = holdoutInput(scenario.value, context.holdout);
  if (!holdout.ok) return holdout;
  const score = await scoreRun({
    runDir,
    executionDir,
    run: run.value,
    scenario: scenario.value,
    image: context.image,
    docker: context.docker,
    git: context.git,
    census: context.census,
    containerPrefix: context.prefix,
    holdout: holdout.value,
    // REQ-SCO-22: a judgment's values are stored `not calibrated` unless its judge version passed with the pinned models
    judgeCalibrated: executionJudgeCalibrated(executionDir, root, scenario.value),
    // A run held out in full: its judgments are read from its private copy, never from its directory (REQ-RES-06)
    ...(scenario.value.heldOut === undefined
      ? {}
      : { judgmentDir: privateRunDir(heldOutPaths(scenario.value.heldOut).root, relative(root, runDir)) }),
  });
  if (!score.ok) return score;
  if (scenario.value.heldOut === undefined) writeScore(runDir, score.value);
  else {
    // REQ-FMT-06 and REQ-RES-06 as amended in 1.70: the committed score in counts and ids, the full one held out —
    // recorded in run.json's `held_out`, the run's .gitignore and the hold-out's private copy, as the run's files are.
    writeScore(runDir, publicScore(score.value));
    writePrivateScore(runDir, score.value);
    addHeldOut(runDir, scenario.value, root, [PRIVATE_SCORE_FILE]);
  }
  return { ok: true, line: scoreSummary(score.value) };
}

/**
 * A full hold-out version whose hold-out no longer digests to its card's (requirements 1.70): scoring reads the oracle
 * and, for M-D3 and M-Q2, the held-out seed, so either one changed since the runs were made would measure something
 * other than what they ran. It is refused, naming each field that differs.
 */
function heldOutDigestIssues(scenario: Scenario): Issue[] {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined) return [];
  const name = `${scenario.id}@${scenario.version}`;
  if (heldOut.digest === undefined)
    return [{ path: 'holdout_digest', message: `is missing from ${name}'s card` }];
  const card = heldOut.digest;
  const found = heldOutDigests(heldOutPaths(heldOut).dir);
  return (['inputs', 'oracle'] as const)
    .filter((part) => found[part] !== card[part])
    .map((part) => ({
      path: `holdout_digest.${part}`,
      message: `is ${card[part]} in ${name}'s card, and the hold-out's ${part} digest to ${found[part]}`,
    }));
}

/**
 * The hold-out a scenario version is scored with (task-028): its additions from the hold-out at `path`,
 * or why there are none. A version that expects additions the hold-out lacks, or declares none while it
 * has some, is refused with `bench scenario validate`'s words (task-016). A full version's hold-out is its
 * whole oracle (1.70). Every hold-out mode is a case of its own: a new one fails to compile until it is handled.
 */
function holdoutInput(
  scenario: Scenario,
  path: string | undefined,
): { ok: true; value: HoldoutInput } | { ok: false; issues: readonly Issue[] } {
  const mode = scenario.holdout;
  switch (mode) {
    case 'full': {
      const hash = scenario.heldOut?.digest?.oracle;
      if (hash === undefined) {
        const name = `${scenario.id}@${scenario.version}`;
        return { ok: false, issues: [{ path: 'holdout_digest', message: `is missing from ${name}'s card` }] };
      }
      return { ok: true, value: { full: { hash } } };
    }
    case 'additions':
    case 'none':
      return additionsInput(scenario, path, mode === 'additions');
    default: {
      const unknown: never = mode;
      return unknown;
    }
  }
}

/** The additions a version that is not held out in full is scored with, or why there are none (task-028). */
function additionsInput(
  scenario: Scenario,
  path: string | undefined,
  expects: boolean,
): { ok: true; value: HoldoutInput } | { ok: false; issues: readonly Issue[] } {
  const name = `${scenario.id}@${scenario.version}`;
  if (path === undefined) {
    return { ok: true, value: { notScored: expects ? 'not configured' : 'none declared' } };
  }
  const additions = loadHoldoutAdditions(path, scenario.id, scenario.version);
  if (!additions.ok) return additions;
  const found = additions.value.files.length;
  if (expects && found === 0) {
    return {
      ok: false,
      issues: [
        {
          path: 'holdout',
          message: `the scenario expects hold-out additions, and ${path} has none for ${name}`,
        },
      ],
    };
  }
  if (!expects && found > 0) {
    const files = `${found} file${found === 1 ? '' : 's'}`;
    return {
      ok: false,
      issues: [
        {
          path: 'holdout',
          message: `the scenario declares no hold-out additions, and ${path} has ${files} for ${name}`,
        },
      ],
    };
  }
  return {
    ok: true,
    value: expects ? { additions: additions.value } : { notScored: 'none declared' },
  };
}

/** `T3@1.0 baseline fake-model r1`, from `runs/T3@1.0/baseline/fake-model/r1`. */
function runLabel(executionDir: string, runDir: string): string {
  return relative(join(executionDir, 'runs'), runDir).split(/[\\/]/).join(' ');
}

/** A scoring container's name stem: this process and the run's position, so concurrent scorings never collide. */
function containerPrefix(index: number): string {
  return `bench-score-${process.pid}-${index + 1}`;
}
