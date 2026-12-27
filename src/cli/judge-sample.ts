import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson, JUDGE_VERSION, judgePinIssues } from '../core/index.js';
import type { Issue } from '../core/index.js';

import { holdoutIssue, judgeRuns, keepStopped, listDry, spendingIssues } from './judge-shared.js';
import type { JudgeClients, JudgedRun } from './judge-shared.js';
import { variableValue } from './preflight.js';
import { HOLDOUT_OPTION, HOLDOUT_VARIABLE } from './scenario.js';
import { EXIT, report, SPENDING_FLAG, USAGE } from './shared.js';
import type { Io } from './shared.js';
import type { JudgePorts } from './judge.js';

/**
 * REQ-CLI-15, `bench judge sample <id>@<version> <judge-version> --holdout <path> [--allow-spending] [--dry]` (task-213,
 * the approver's ruling on N-144): the judgments of a calibration's sample, which the gate of `bench judge` cannot make
 * since it refuses an uncalibrated version. They are written only to the hold-out's `calibration/<id>/<version>/
 * <judge-version>/judgments/`, where `bench judge calibrate` reads them, never beside a run, so `score` never reads one.
 */

/** One stored run of the sample, with what its judgment is made from. */
export interface SampleRunPlan extends JudgedRun {
  /** The judgment's file name, without `.json`: also the run's name in `ratings.json`. */
  readonly key: string;
  /** The scenario version the run is of, `<id>@<version>`. */
  readonly scenario: string;
  /** The model the run used. */
  readonly model: string;
  /** Whether the run is stored in the results. */
  readonly stored: boolean;
  /** The judge version whose sample already holds this run, if any other does. */
  readonly otherSample?: string;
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
  /** The rate the judges' prices are converted with: `sample.yaml`'s own. */
  readonly usdToEur: number;
  /** The task or bug whose recorded consent REQ-CLI-03's gate checks. */
  readonly element: string;
  /** Whether the element is past its spending gate. */
  readonly consent: boolean;
  /** The committed digest of `ratings.json` and the SHA-256 of the file as it is: absent when missing. */
  readonly ratings: { readonly recorded?: string; readonly actual?: string };
  /** `<holdout>/calibration/<id>/<version>/<judge-version>/judgments`. */
  readonly judgmentsDir: string;
  readonly runs: readonly SampleRunPlan[];
}

/** The judge clients of a sample: the same shape as `bench judge`'s. */
export type SampleClients = JudgeClients;

const SCENARIO_TARGET = /^([A-Za-z0-9]+)@(\d+\.\d+)$/;

/** The guards that need the plan, before any call (REQ-CLI-15): the ratings' digest, the pin and the runs. */
function guards(plan: SamplePlan): Issue[] {
  const issues: Issue[] = [];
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
  root: string,
): Promise<number> {
  const [scenario, judgeVersion, ...rest] = argv;
  let holdout: string | undefined;
  let allowSpending = false;
  let dry = false;
  // The version names a directory under the hold-out and the committed scenario: a path never fits it.
  let bad =
    scenario === undefined ||
    !SCENARIO_TARGET.test(scenario) ||
    judgeVersion === undefined ||
    !JUDGE_VERSION.test(judgeVersion);
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === SPENDING_FLAG && !allowSpending) allowSpending = true;
    else if (argument === '--dry' && !dry) dry = true;
    else if (argument === HOLDOUT_OPTION && holdout === undefined && rest[index + 1] !== undefined) {
      holdout = rest[index + 1];
      index += 1;
    } else bad = true;
  }
  if (bad || scenario === undefined || judgeVersion === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  // The hold-out is the option's, or the variable's as for the other commands that read it (REQ-CLI-10)
  holdout ??= variableValue(HOLDOUT_VARIABLE);
  if (holdout === undefined) return report([holdoutIssue('judge sample')], io);
  const unflagged = spendingIssues('judge sample', { allowSpending, dry });
  if (unflagged.length > 0) return report(unflagged, io);
  if (ports.sample === undefined) {
    return report([{ path: 'judge sample', message: 'no judge client is configured' }], io);
  }
  const planned = await ports.sample(scenario, judgeVersion, holdout);
  if (!planned.ok) return report(planned.issues, io);
  const plan = planned.value;
  const refused = [...spendingIssues('judge sample', { allowSpending, dry }, plan), ...guards(plan)];
  if (refused.length > 0) return report(refused, io);
  const todo = plan.runs.filter((run) => !existsSync(join(plan.judgmentsDir, `${run.key}.json`)));
  if (dry) return listDry(todo, io);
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
  if (todo.length === 0) {
    io.stdout('0 runs to judge, no call made\n');
    return EXIT.ok;
  }
  const clients = ports.sampleClients(plan);
  if (!clients.ok) return report(clients.issues, io);
  mkdirSync(plan.judgmentsDir, { recursive: true });
  return judgeRuns(
    todo,
    {
      command: 'judge sample',
      root,
      version: plan.judgeVersion,
      ceilingEur: plan.ceilingEur,
      usdToEur: plan.usdToEur,
      element: plan.element,
      source: `calibration/${plan.scenario.replace('@', '/')}/${plan.judgeVersion}`,
      clients: clients.value,
    },
    {
      write: (run, judgment) => {
        writeFileSync(join(plan.judgmentsDir, `${run.key}.json`), `${canonicalJson(judgment)}\n`, {
          flag: 'wx',
        });
        return `${run.key}.json`;
      },
      keep: (run, judgment) => keepStopped(plan.judgmentsDir, run.key, judgment),
      progress: (run) => ({ directory: plan.judgmentsDir, name: run.key }),
    },
    io,
  );
}
