import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson } from '../core/index.js';
import type { Issue, JudgedItem, Result } from '../core/index.js';
import { calibrate, judgeRun, writeJudgment } from '../scoring/index.js';
import type {
  AskedQuestion,
  CalibrationJudgment,
  JudgeClient,
  JudgedFile,
  RatedJudgment,
} from '../scoring/index.js';

import { sampleCommand } from './judge-sample.js';
import type { SampleClients, SamplePlan } from './judge-sample.js';
import { HOLDOUT_OPTION } from './scenario.js';
import { EXIT, report, SPENDING_FLAG, USAGE } from './shared.js';
import type { Io } from './shared.js';

/**
 * REQ-CLI-15 (F4.6, task-213): `bench judge <campaign-id>/<n> [--holdout <path>] [--allow-spending] [--dry]` and
 * `bench judge calibrate <id>@<version> <judge-version> [--holdout <path>]`. The vendors' clients and the reading of a
 * stored execution are ports: a test injects judges that record their calls, and the real clients are the approver's
 * calibration's, with consent and a ceiling (dl-022).
 */

/** One run to judge, with what its judgment is made from. */
export interface JudgeRunPlan {
  readonly label: string;
  readonly runDir: string;
  readonly expected: readonly JudgedItem[];
  readonly ambiguities: readonly JudgedItem[];
  readonly file: JudgedFile;
  readonly questions: readonly AskedQuestion[];
  readonly leakNames: readonly string[];
}

/** What an execution asks of the judge: the pinned version, whether it is calibrated, the ceiling and the runs. */
export interface JudgePlan {
  readonly version: string;
  /** Whether the judge version has a `passed` calibration (REQ-SCO-22's gate). */
  readonly calibrated: boolean;
  /** The ceiling of the judgments' cost, in euros (the campaign's budget, REQ-CLI-03). */
  readonly ceilingEur: number;
  readonly runs: readonly JudgeRunPlan[];
}

/** The ports `bench judge` uses. */
export interface JudgePorts {
  readonly plan: (target: string, holdout: string | undefined) => Result<JudgePlan>;
  /** The judge clients; absent, `judge` refuses before any call. `calibrate` never uses them. */
  readonly clients?: (plan: JudgePlan) => {
    readonly panel: readonly [JudgeClient, JudgeClient];
    readonly third: JudgeClient;
  };
  /** `bench judge sample`: the plan of a calibration's sample, and the clients that judge it. */
  readonly sample?: (scenario: string, judgeVersion: string, holdout: string) => Result<SamplePlan>;
  readonly sampleClients?: (plan: SamplePlan) => SampleClients;
}

const TARGET = /^[0-9a-f]{12}\/[1-9]\d*$/;
const SCENARIO_TARGET = /^([A-Za-z0-9]+)@(\d+\.\d+)$/;

/** The calls a run's judgment makes at most: the two judges, one repeat each, the third pass and its repeat. */
const MOST_CALLS = 3;

const JUDGMENT = /^judgment(?:-\d+)?\.json$/;

function hasJudgment(runDir: string): boolean {
  return existsSync(runDir) && readdirSync(runDir).some((name) => JUDGMENT.test(name));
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
  if (argv[0] === 'sample') return sampleCommand(argv.slice(1), io, ports);
  const args = parse(argv);
  if (args === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  // The guard comes first: nothing is read, and no judge is called, without the maintainer's consent (dl-022).
  if (!args.allowSpending && !args.dry) {
    return report(
      [
        {
          path: 'judge',
          message: `judging spends money on the vendors' models: pass ${SPENDING_FLAG} (or --dry to list the calls)`,
        },
      ],
      io,
    );
  }
  if (ports.plan === undefined) {
    return report([{ path: 'judge', message: 'no judge client is configured' }], io);
  }
  const planned = ports.plan(args.target, args.holdout);
  if (!planned.ok) return report(planned.issues, io);
  const plan = planned.value;
  const todo = plan.runs.filter((run) => !hasJudgment(run.runDir));
  if (args.dry) {
    for (const run of todo) {
      const inputs = [...run.expected, ...run.ambiguities].length;
      io.stdout(`${run.label}: ${inputs} items, judged file ${run.file.state}, up to ${MOST_CALLS} calls\n`);
    }
    io.stdout(`${todo.length} run${todo.length === 1 ? '' : 's'} to judge, no call made\n`);
    return EXIT.ok;
  }
  if (!plan.calibrated) {
    return report(
      [
        {
          path: 'judge.version',
          message: `'${plan.version}' has no passed calibration (REQ-SCO-22): its judged figures are not calibrated`,
        },
      ],
      io,
    );
  }
  if (ports.clients === undefined) {
    return report(
      [{ path: 'judge', message: 'no judge client is configured: the real clients are the approver’s' }],
      io,
    );
  }
  const clients = ports.clients(plan);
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
      version: plan.version,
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
    const name = writeJudgment(run.runDir, judgment);
    io.stdout(`${run.label}: ${name}\n`);
  }
  return EXIT.ok;
}

/**
 * `bench judge calibrate <id>@<version> <judge-version> [--holdout <path>]` (REQ-SCO-22): the record computed from the
 * ratings and the judgments of the sample, held out under `<holdout>/<id>/<version>/calibration/<judge-version>/`, and
 * the recorded digest in the scenario's own `calibration/<judge-version>/ratings.sha256`; `result.json` is written
 * beside the digest. No judge is called.
 */
function calibrateCommand(argv: readonly string[], io: Io, root: string): number {
  const [scenario, judgeVersion, ...rest] = argv;
  const match = scenario === undefined ? null : SCENARIO_TARGET.exec(scenario);
  const holdout = rest[0] === HOLDOUT_OPTION && rest.length === 2 ? rest[1] : undefined;
  if (match === null || judgeVersion === undefined || holdout === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  const where = join(match[1] as string, match[2] as string, 'calibration', judgeVersion);
  const held = join(holdout, where);
  const committed = join(root, 'scenarios', where);
  const issues: Issue[] = [];
  const read = (path: string, name: string) => {
    if (existsSync(path)) return readFileSync(path, 'utf8');
    issues.push({ path: name, message: 'is missing' });
    return '';
  };
  const ratingsText = read(join(held, 'ratings.json'), 'ratings.json');
  const recordedSha256 = read(join(committed, 'ratings.sha256'), 'ratings.sha256').trim();
  const judgmentsDir = join(held, 'judgments');
  const judgments: RatedJudgment[] = [];
  if (!existsSync(judgmentsDir)) issues.push({ path: 'judgments', message: 'is missing' });
  else {
    for (const name of readdirSync(judgmentsDir)
      .filter((file) => file.endsWith('.json'))
      .sort()) {
      try {
        const judgment = JSON.parse(readFileSync(join(judgmentsDir, name), 'utf8')) as CalibrationJudgment;
        judgments.push({ run: name.replace(/\.json$/, ''), judgment });
      } catch {
        issues.push({ path: `judgments/${name}`, message: 'is not a JSON file' });
      }
    }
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
