import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson, JUDGE_VERSION, judgePinIssues } from '../core/index.js';
import type { Issue, Result } from '../core/index.js';
import {
  calibrate,
  calibrationDirOf,
  heldCalibrationDir,
  NO_RUN,
  readSample,
  sampleRunKey,
  writeJudgment,
} from '../scoring/index.js';
import type { CalibrationJudgment, PinnedJudge, RatedJudgment } from '../scoring/index.js';

import { gateIssues } from './judge-gate.js';
import { holdoutIssue, judgeRuns, keepStopped, listDry, spendingIssues } from './judge-shared.js';
import type { JudgeClients, JudgedRun } from './judge-shared.js';
import { sampleCommand } from './judge-sample.js';
import type { SampleClients, SamplePlan } from './judge-sample.js';
import { referenceCommand } from './judge-reference.js';
import type { ReferencePlan } from './judge-reference.js';
import { variableValue } from './preflight.js';
import { HOLDOUT_OPTION, HOLDOUT_VARIABLE } from './scenario.js';
import { EXIT, report, SPENDING_FLAG, USAGE } from './shared.js';
import type { Io } from './shared.js';

/**
 * REQ-CLI-15 (F4.6, task-213): `bench judge <campaign-id>/<n> [--holdout <path>] [--allow-spending] [--dry]` and
 * `bench judge calibrate <id>@<version> <judge-version> [--holdout <path>]`. The vendors' clients and the reading of a
 * stored execution are ports: a test injects judges that record their calls, and the command's own are the real ones
 * (`judge-credentials.ts`, task-217), asked for after every guard.
 */

/** One run to judge, with what its judgment is made from. */
export interface JudgeRunPlan extends JudgedRun {
  readonly runDir: string;
  /** The model the run was made with: no judge of the pin may equal it (REQ-FMT-15, REQ-SCO-20). */
  readonly model: string;
  /**
   * The run's private copy, for a run held out in full: its judgments and stopped files are read from there and never
   * from `runDir`, which a fresh clone does not hold (REQ-RES-06). A judgment is written to both places.
   */
  readonly privateDir?: string;
  /**
   * Called with the name of each file written beside the run (a judgment, a stopped one): the default reader lists it
   * as held out and copies it to the private copy, as `score` does the private score (REQ-RES-06, REQ-SCO-20).
   */
  readonly written?: (file: string) => void;
}

/** What an execution asks of the judge: the campaign's pin, the scenarios it gates, the consent, the ceiling and the runs. */
export interface JudgePlan {
  /** The campaign's judge pin: its version and models, which the gate compares with the calibration's. */
  readonly judge: PinnedJudge;
  /** The scenario versions with items to judge, and their directories (`scenarios/<id>/<version>`). */
  readonly scenarios: readonly { readonly id: string; readonly version: string; readonly dir: string }[];
  /** The element (REQ-CLI-03) whose spending gate covers the judging, and whether it is past that gate. */
  readonly element: string;
  readonly consent: boolean;
  /** The ceiling of the judgments' cost, in euros (the campaign's budget, REQ-CLI-03). */
  readonly ceilingEur: number;
  /** The rate the judges' prices are converted with: the execution's own (REQ-FMT-02). */
  readonly usdToEur: number;
  readonly runs: readonly JudgeRunPlan[];
}

/** The ports `bench judge` uses. */
export interface JudgePorts {
  readonly plan: (
    target: string,
    holdout: string | undefined,
  ) => Result<JudgePlan> | Promise<Result<JudgePlan>>;
  /** The judge clients; absent, `judge` refuses before any call. `calibrate` never uses them. */
  readonly clients?: (plan: JudgePlan) => Result<JudgeClients>;
  /** `bench judge sample`: the plan of a calibration's sample, and the clients that judge it. */
  readonly sample?: (
    scenario: string,
    judgeVersion: string,
    holdout: string,
  ) => Result<SamplePlan> | Promise<Result<SamplePlan>>;
  /** The judge clients of a calibration: its sample's and its reference's. */
  readonly sampleClients?: (plan: Pick<SamplePlan, 'judge' | 'usdToEur'>) => Result<SampleClients>;
  /** `bench judge reference`: the plan of the reference specification's judgment. */
  readonly reference?: (scenario: string, judgeVersion: string, holdout: string) => Result<ReferencePlan>;
}

const TARGET = /^[0-9a-f]{12}\/[1-9]\d*$/;
const SCENARIO_TARGET = /^([A-Za-z0-9]+)@(\d+\.\d+)$/;

const JUDGMENT = /^judgment(?:-\d+)?\.json$/;

/** Whether the run has a judgment: in its private copy when it is held out in full, in its directory otherwise. */
function hasJudgment(run: JudgeRunPlan): boolean {
  const where = run.privateDir ?? run.runDir;
  return existsSync(where) && readdirSync(where).some((name) => JUDGMENT.test(name));
}

/** `judge`'s command line: undefined for anything it does not take. */
function parse(argv: readonly string[]):
  | {
      readonly target: string;
      readonly holdout?: string;
      readonly allowSpending: boolean;
      readonly dry: boolean;
    }
  | undefined {
  const [target, ...rest] = argv;
  if (target === undefined || !TARGET.test(target)) return undefined;
  let holdout: string | undefined;
  let allowSpending = false;
  let dry = false;
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === SPENDING_FLAG && !allowSpending) allowSpending = true;
    else if (argument === '--dry' && !dry) dry = true;
    else if (argument === HOLDOUT_OPTION && holdout === undefined && rest[index + 1] !== undefined) {
      holdout = rest[index + 1];
      index += 1;
    } else return undefined;
  }
  return { target, ...(holdout === undefined ? {} : { holdout }), allowSpending, dry };
}

/** `bench judge ...`: the judgment of each run of an execution that has none (REQ-CLI-15). */
export async function judgeCommand(
  argv: readonly string[],
  io: Io,
  ports: Partial<JudgePorts>,
  root: string,
): Promise<number> {
  if (argv[0] === 'calibrate') return calibrateCommand(argv.slice(1), io, root);
  if (argv[0] === 'sample') return sampleCommand(argv.slice(1), io, ports, root);
  if (argv[0] === 'reference') return referenceCommand(argv.slice(1), io, ports, root);
  const args = parse(argv);
  if (args === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  // The guard comes first: nothing is read, and no judge is called, without the maintainer's consent (dl-022).
  const unflagged = spendingIssues('judge', args);
  if (unflagged.length > 0) return report(unflagged, io);
  if (ports.plan === undefined) {
    return report([{ path: 'judge', message: 'no judge client is configured' }], io);
  }
  const planned = await ports.plan(args.target, args.holdout);
  if (!planned.ok) return report(planned.issues, io);
  const plan = planned.value;
  const unconsented = spendingIssues('judge', args, plan);
  if (unconsented.length > 0) return report(unconsented, io);
  // REQ-FMT-15's refusals against the stored runs' models, as `bench judge sample` applies them: one check for both
  const pinned = judgePinIssues(
    plan.judge,
    plan.runs.map((run) => ({ at: `run ${run.label}`, model: run.model })),
  );
  if (pinned.length > 0) return report(pinned, io);
  const todo = plan.runs.filter((run) => !hasJudgment(run));
  // REQ-SCO-22's gate, from the calibration's own files: the version's name alone is not enough (the models are
  // compared). `--dry` passes the same guards as a judging does: only the clients are not asked for.
  const ungated = gateIssues(plan.judge, plan.scenarios);
  if (ungated.length > 0) return report(ungated, io);
  if (args.dry) return listDry(todo, io);
  if (ports.clients === undefined) {
    return report(
      [{ path: 'judge', message: 'no judge client is configured: the real clients are the approver’s' }],
      io,
    );
  }
  if (todo.length === 0) {
    io.stdout('0 runs to judge, no call made\n');
    return EXIT.ok;
  }
  const clients = ports.clients(plan);
  if (!clients.ok) return report(clients.issues, io);
  return judgeRuns(
    todo,
    {
      command: 'judge',
      root,
      version: plan.judge.version,
      ceilingEur: plan.ceilingEur,
      usdToEur: plan.usdToEur,
      element: plan.element,
      source: `results/${args.target}`,
      clients: clients.value,
    },
    {
      write: (run, judgment) => {
        const name = writeJudgment(
          run.runDir,
          judgment,
          run.privateDir === undefined ? [] : [run.privateDir],
        );
        run.written?.(name);
        return name;
      },
      keep: (run, judgment) => {
        const name = keepStopped(
          run.runDir,
          'judgment',
          judgment,
          run.privateDir === undefined ? [] : [run.privateDir],
        );
        run.written?.(name);
      },
      // Where a re-run reads what was spent: the private copy of a run held out in full, never its public directory
      progress: (run) => ({ directory: run.privateDir ?? run.runDir, name: 'judgment' }),
    },
    io,
  );
}

/** Whether `value` holds what the calibration reads of a judgment: the two judges, the third and the items. */
function isJudgment(value: unknown): value is CalibrationJudgment {
  const judgment = value as Partial<CalibrationJudgment> | null;
  return (
    typeof judgment === 'object' &&
    judgment !== null &&
    typeof judgment.judge_version === 'string' &&
    Array.isArray(judgment.judges) &&
    judgment.judges.length === 2 &&
    judgment.judges.every((judge) => typeof judge?.model === 'string') &&
    typeof judgment.third?.model === 'string' &&
    Array.isArray(judgment.items)
  );
}

/**
 * `bench judge calibrate <id>@<version> <judge-version> [--holdout <path>]` (REQ-SCO-22): the record computed from the
 * ratings and the judgments of the sample, held out under `<holdout>/calibration/<id>/<version>/<judge-version>/`, and
 * the recorded digest in the repository's `calibration/<id>/<version>/<judge-version>/ratings.sha256`; `result.json` is
 * written beside the digest. The hold-out is the option's, or the variable's as for the other commands. No judge is called.
 */
function calibrateCommand(argv: readonly string[], io: Io, root: string): number {
  const [scenario, judgeVersion, ...rest] = argv;
  const match = scenario === undefined ? null : SCENARIO_TARGET.exec(scenario);
  const option = rest[0] === HOLDOUT_OPTION && rest.length === 2 ? rest[1] : undefined;
  const holdout = rest.length === 0 ? variableValue(HOLDOUT_VARIABLE) : option;
  // The version names a directory: a path never fits it.
  const malformed = rest.length !== 0 && option === undefined;
  if (match === null || judgeVersion === undefined || !JUDGE_VERSION.test(judgeVersion) || malformed) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  if (holdout === undefined) return report([holdoutIssue('judge calibrate')], io);
  const held = join(heldCalibrationDir(holdout, match[1] as string, match[2] as string), judgeVersion);
  const committed = join(calibrationDirOf(root, match[1] as string, match[2] as string), judgeVersion);
  const issues: Issue[] = [];
  const read = (path: string, name: string) => {
    if (existsSync(path)) return readFileSync(path);
    issues.push({ path: name, message: 'is missing' });
    return Buffer.alloc(0);
  };
  // The ratings are hashed as bytes, as `bench judge sample` hashes them: never as a decoded text
  const ratingsText = read(join(held, 'ratings.json'), 'ratings.json');
  const recordedSha256 = read(join(committed, 'ratings.sha256'), 'ratings.sha256').toString('utf8').trim();
  const sample = readSample(committed);
  if (!sample.ok) issues.push(...sample.issues);
  else if (sample.value.runs.length === 0) return report([NO_RUN], io);
  const judgmentsDir = join(held, 'judgments');
  const judgments: RatedJudgment[] = [];
  if (!existsSync(judgmentsDir)) issues.push({ path: 'judgments', message: 'is missing' });
  else {
    for (const name of readdirSync(judgmentsDir)
      .filter((file) => file.endsWith('.json'))
      .sort()) {
      try {
        const judgment: unknown = JSON.parse(readFileSync(join(judgmentsDir, name), 'utf8'));
        if (isJudgment(judgment)) judgments.push({ run: name.replace(/\.json$/, ''), judgment });
        else issues.push({ path: `judgments/${name}`, message: 'is not a judgment' });
      } catch {
        issues.push({ path: `judgments/${name}`, message: 'is not a JSON file' });
      }
    }
  }
  if (!sample.ok || issues.length > 0) return report(issues, io);
  // The result must be of the sample committed beside it: each listed run judged, and no other judgment read
  const listed = new Set(sample.value.runs.map(sampleRunKey));
  const judged = new Set(judgments.map((entry) => entry.run));
  for (const run of judged) {
    if (!listed.has(run))
      issues.push({
        path: `judgments/${run}.json`,
        message:
          'is of no run of sample.yaml: list the run again, or use a new judge version (its cost stays counted)',
      });
  }
  for (const run of listed) {
    if (!judged.has(run))
      issues.push({ path: `judgments/${run}.json`, message: 'is missing: sample.yaml lists the run' });
  }
  if (issues.length > 0) return report(issues, io);
  const record = calibrate({ judgeVersion, ratingsText, recordedSha256, judgments });
  if (!record.ok) return report(record.issues, io);
  mkdirSync(committed, { recursive: true });
  writeFileSync(join(committed, 'result.json'), `${canonicalJson(record.value)}\n`);
  io.stdout(
    `calibration ${judgeVersion}: ${record.value.result} (${record.value.pairs} pairs, kappa ${record.value.kappa})\n`,
  );
  return EXIT.ok;
}
