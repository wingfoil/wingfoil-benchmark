import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson, judgePinIssues } from '../core/index.js';
import type { Issue, JudgedItem } from '../core/index.js';
import { inputOf, judgeRun } from '../scoring/index.js';
import type { AskedQuestion, JudgeClient, JudgedFile } from '../scoring/index.js';

import { HOLDOUT_OPTION } from './scenario.js';
import { EXIT, report, SPENDING_FLAG, USAGE } from './shared.js';
import type { Io } from './shared.js';
import type { JudgePorts } from './judge.js';

/**
 * REQ-CLI-15, `bench judge sample <id>@<version> <judge-version> --holdout <path> [--allow-spending] [--dry]` (task-213,
 * the approver's ruling on N-144): the judgments of a calibration's sample, which the gate of `bench judge` cannot make
 * since it refuses an uncalibrated version. They are written only to the hold-out's `calibration/<judge-version>/
 * judgments/`, where `bench judge calibrate` reads them, never beside a run, so `score` never reads one.
 */

/** One stored run of the sample, with what its judgment is made from. */
export interface SampleRunPlan {
  /** The judgment's file name, without `.json`: also the run's name in `ratings.json`. */
  readonly key: string;
  readonly label: string;
  /** The scenario version the run is of, `<id>@<version>`. */
  readonly scenario: string;
  /** The model the run used. */
  readonly model: string;
  /** Whether the run is stored in the results. */
  readonly stored: boolean;
  /** The judge version whose sample already holds this run, if any other does. */
  readonly otherSample?: string;
  readonly expected: readonly JudgedItem[];
  readonly ambiguities: readonly JudgedItem[];
  readonly file: JudgedFile;
  readonly questions: readonly AskedQuestion[];
  readonly leakNames: readonly string[];
}

/** What `sample.yaml` and the stored runs ask of the command. */
export interface SamplePlan {
  readonly scenario: string;
  readonly judgeVersion: string;
  readonly judge: {
    readonly panel: readonly [
      { readonly vendor: 'anthropic' | 'openai'; readonly model: string },
      { readonly vendor: 'anthropic' | 'openai'; readonly model: string },
    ];
    readonly third: { readonly vendor: 'anthropic' | 'openai'; readonly model: string };
  };
  readonly ceilingEur: number;
  /** The task or bug whose recorded consent REQ-CLI-03's gate checks. */
  readonly element: string;
  /** Whether the element is past its spending gate. */
  readonly consent: boolean;
  /** The committed digest of `ratings.json` and the SHA-256 of the file as it is: absent when missing. */
  readonly ratings: { readonly recorded?: string; readonly actual?: string };
  /** `<holdout>/<id>/<version>/calibration/<judge-version>/judgments`. */
  readonly judgmentsDir: string;
  readonly runs: readonly SampleRunPlan[];
}

/** The judge clients of a sample: the same shape as `bench judge`'s. */
export interface SampleClients {
  readonly panel: readonly [JudgeClient, JudgeClient];
  readonly third: JudgeClient;
}

/** The calls a run's judgment makes at most: the two judges, one repeat each, the third pass and its repeat. */
const MOST_CALLS = 3;

const SCENARIO_TARGET = /^([A-Za-z0-9]+)@(\d+\.\d+)$/;

/** The guards that need the plan, before any call (REQ-CLI-15): the consent, the ratings' digest, the pin and the runs. */
function guards(plan: SamplePlan): Issue[] {
  const issues: Issue[] = [];
  if (!plan.consent) {
    issues.push({
      path: 'element',
      message: `${plan.element} records no spending consent: its spending gate (pending → approved) must pass first`,
    });
  }
  if (plan.ratings.recorded === undefined) {
    issues.push({
      path: 'ratings.sha256',
      message: 'is missing: the digest of ratings.json is recorded before the judges run (§4.8)',
    });
  } else if (plan.ratings.actual !== plan.ratings.recorded) {
    issues.push({
      path: 'ratings.json',
      message:
        plan.ratings.actual === undefined
          ? 'is missing'
          : `differs from the recorded SHA-256: the ratings are frozen before the judges run (§4.8)`,
    });
  }
  issues.push(
    ...judgePinIssues(
      plan.judge,
      plan.runs.map((run) => ({ at: `run ${run.label}`, model: run.model })),
    ),
  );
  for (const run of plan.runs) {
    if (!run.stored) issues.push({ path: run.label, message: 'is not stored in the results' });
    if (run.scenario !== plan.scenario) {
      issues.push({
        path: run.label,
        message: `is of ${run.scenario}, not of ${plan.scenario}: a sample holds the runs of one scenario version`,
      });
    }
    if (run.otherSample !== undefined) {
      issues.push({
        path: run.label,
        message: `is already in the sample of judge version '${run.otherSample}': a run is in one sample only`,
      });
    }
  }
  return issues;
}

/** `bench judge sample ...`. */
export async function sampleCommand(
  argv: readonly string[],
  io: Io,
  ports: Partial<Pick<JudgePorts, 'sample' | 'sampleClients'>>,
): Promise<number> {
  const [scenario, judgeVersion, ...rest] = argv;
  let holdout: string | undefined;
  let allowSpending = false;
  let dry = false;
  let bad = scenario === undefined || !SCENARIO_TARGET.test(scenario) || judgeVersion === undefined;
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === SPENDING_FLAG && !allowSpending) allowSpending = true;
    else if (argument === '--dry' && !dry) dry = true;
    else if (argument === HOLDOUT_OPTION && holdout === undefined && rest[index + 1] !== undefined) {
      holdout = rest[index + 1];
      index += 1;
    } else bad = true;
  }
  if (bad || holdout === undefined || scenario === undefined || judgeVersion === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  if (!allowSpending && !dry) {
    return report(
      [
        {
          path: 'judge sample',
          message: `judging the sample spends money on the vendors' models: pass ${SPENDING_FLAG} (or --dry to list the calls)`,
        },
      ],
      io,
    );
  }
  if (ports.sample === undefined) {
    return report([{ path: 'judge sample', message: 'no judge client is configured' }], io);
  }
  const planned = ports.sample(scenario, judgeVersion, holdout);
  if (!planned.ok) return report(planned.issues, io);
  const plan = planned.value;
  const refused = guards(plan);
  if (refused.length > 0) return report(refused, io);
  const todo = plan.runs.filter((run) => !existsSync(join(plan.judgmentsDir, `${run.key}.json`)));
  if (dry) {
    for (const run of todo) {
      const items = [...run.expected, ...run.ambiguities];
      const inputs = items.flatMap((item) => inputOf(item, run.file, run.questions) ?? []);
      const size = inputs.reduce((sum, input) => sum + JSON.stringify(input).length, 0);
      io.stdout(
        `${run.label}: ${items.length} items, ${inputs.length} with an input of ${size} characters, ` +
          `judged file ${run.file.state}, up to ${MOST_CALLS} calls\n`,
      );
    }
    io.stdout(`${todo.length} run${todo.length === 1 ? '' : 's'} to judge, no call made\n`);
    return EXIT.ok;
  }
  if (ports.sampleClients === undefined) {
    return report(
      [
        {
          path: 'judge sample',
          message: 'no judge client is configured: the real clients are the approver’s',
        },
      ],
      io,
    );
  }
  const clients = ports.sampleClients(plan);
  mkdirSync(plan.judgmentsDir, { recursive: true });
  let spent = 0;
  for (const run of todo) {
    const remaining = plan.ceilingEur - spent;
    if (remaining <= 0) {
      return report(
        [{ path: run.label, message: `not judged: the ceiling of ${plan.ceilingEur} EUR is spent` }],
        io,
      );
    }
    const judgment = await judgeRun({
      version: plan.judgeVersion,
      expected: run.expected,
      ambiguities: run.ambiguities,
      file: run.file,
      questions: run.questions,
      leakNames: run.leakNames,
      panel: clients.panel,
      third: clients.third,
      ceilingEur: remaining,
    });
    spent += judgment.usage.reduce((sum, entry) => sum + entry.usage.cost_eur, 0);
    if (judgment.stopped !== undefined) {
      return report(
        [{ path: run.label, message: `not judged: the ceiling of ${plan.ceilingEur} EUR stopped it` }],
        io,
      );
    }
    writeFileSync(join(plan.judgmentsDir, `${run.key}.json`), `${canonicalJson(judgment)}\n`, { flag: 'wx' });
    io.stdout(`${run.label}: ${run.key}.json\n`);
  }
  return EXIT.ok;
}
