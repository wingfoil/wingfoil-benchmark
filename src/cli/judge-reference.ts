import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { judgePinIssues } from '../core/index.js';
import { writeJudgment } from '../scoring/index.js';
import type { Judgment, PinnedJudge } from '../scoring/index.js';

import {
  calibrationArguments,
  holdoutIssue,
  judgeRuns,
  keepStopped,
  listDry,
  spendingIssues,
} from './judge-shared.js';
import type { JudgedRun } from './judge-shared.js';
import type { JudgePorts } from './judge.js';
import { EXIT, report, USAGE } from './shared.js';
import type { Io } from './shared.js';

/**
 * REQ-CLI-15, `bench judge reference <id>@<version> <judge-version> [--holdout <path>] [--allow-spending] [--dry]`
 * (task-220): the panel's judgment of the author's reference specification, which T20 asks for before a version's
 * calibration runs exist. It passes when every requirement is settled covered. The judgment, with its reasons, is
 * written to the hold-out alone, in `reference/` beside the sample's `judgments/`, which `bench judge calibrate` reads:
 * only ids, kinds and counts are printed.
 */

const COMMAND = 'judge reference';

/** What the reference, the oracle and `sample.yaml` ask of the command. */
export interface ReferencePlan {
  readonly scenario: string;
  readonly judgeVersion: string;
  readonly judge: Omit<PinnedJudge, 'version'>;
  /** What is left of the ceiling the sample's judgments share. */
  readonly ceilingEur: number;
  readonly usdToEur: number;
  readonly element: string;
  readonly consent: boolean;
  /** The models of the sample's stored runs, by label: no judge may equal one (REQ-FMT-15). */
  readonly runModels: readonly { readonly at: string; readonly model: string }[];
  /** `<holdout>/calibration/<id>/<version>/<judge-version>/reference`. */
  readonly referenceDir: string;
  /** What the judgment is of, stored in it: the reference's SHA-256 and the oracle's digest. */
  readonly of: ReferenceOf;
  readonly run: JudgedRun;
}

/** The content a reference's judgment was made from. */
export interface ReferenceOf {
  readonly reference_sha256: string;
  readonly oracle_digest: string;
}

type StoredReference = Judgment & Partial<ReferenceOf>;

/** The third pass's model after the panel's, whose order does not matter: the same panel is the same judge. */
const modelsOf = (panel: readonly { readonly model: string }[], third: { readonly model: string }) =>
  [...panel.map((entry) => entry.model).sort(), third.model].join('\n');

const kindsOf = (items: readonly { readonly id: string; readonly kind: string }[]) =>
  items
    .map((item) => `${item.kind} ${item.id}`)
    .sort()
    .join('\n');

/** The items the plan asks for, by kind: the card alone says which are requirements, and no digest covers it. */
const askedOf = (run: JudgedRun) =>
  kindsOf([
    ...run.expected.map(({ id }) => ({ id, kind: 'requirement' })),
    ...run.ambiguities.map(({ id }) => ({ id, kind: 'ambiguity' })),
  ]);

/** The newest stored judgment of the plan's reference, oracle, items and models, if any. */
function storedOutcome(plan: ReferencePlan): { name: string; judgment: StoredReference } | undefined {
  if (!existsSync(plan.referenceDir)) return undefined;
  const numberOf = (name: string) => Number(/^judgment-(\d+)\.json$/.exec(name)?.[1] ?? 1);
  const names = readdirSync(plan.referenceDir)
    .filter((name) => /^judgment(?:-\d+)?\.json$/.test(name))
    .sort((a, b) => numberOf(b) - numberOf(a));
  const models = modelsOf(plan.judge.panel, plan.judge.third);
  const asked = askedOf(plan.run);
  for (const name of names) {
    // The plan's reader has already refused a file that is not a judgment, since it cannot be counted
    const judgment = JSON.parse(readFileSync(join(plan.referenceDir, name), 'utf8')) as StoredReference;
    if (
      judgment.reference_sha256 === plan.of.reference_sha256 &&
      judgment.oracle_digest === plan.of.oracle_digest &&
      kindsOf(judgment.items) === asked &&
      modelsOf(judgment.judges, judgment.third) === models
    )
      return { name, judgment };
  }
  return undefined;
}

/** The outcome, printed with ids, kinds and counts only: the reasons can quote what is held out (REQ-SCO-20). */
function outcome(label: string, judgment: Judgment, io: Io): number {
  const of = (kind: 'requirement' | 'ambiguity') => judgment.items.filter((item) => item.kind === kind);
  const withVerdict = (items: Judgment['items'], verdict: string) =>
    items.filter((item) => item.settled === verdict).map((item) => item.id);
  const [requirements, ambiguities] = [of('requirement'), of('ambiguity')];
  const covered = withVerdict(requirements, 'covered').length;
  io.stdout(
    `${label}: requirements ${covered} of ${requirements.length} covered, ` +
      `ambiguities ${withVerdict(ambiguities, 'flagged').length} of ${ambiguities.length} flagged\n`,
  );
  for (const verdict of ['not covered', 'not flagged', 'unsettled']) {
    const ids = withVerdict(judgment.items, verdict);
    if (ids.length > 0) io.stdout(`${verdict}: ${ids.join(', ')}\n`);
  }
  if (covered === requirements.length) return EXIT.ok;
  return report(
    [{ path: label, message: 'does not pass: the panel must find every requirement covered (T20)' }],
    io,
  );
}

/** `bench judge reference ...`. */
export async function referenceCommand(
  argv: readonly string[],
  io: Io,
  ports: Partial<Pick<JudgePorts, 'reference' | 'sampleClients'>>,
  root: string,
): Promise<number> {
  const args = calibrationArguments(argv);
  if (args === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  const { scenario, judgeVersion, holdout } = args;
  if (holdout === undefined) return report([holdoutIssue(COMMAND)], io);
  const unflagged = spendingIssues(COMMAND, args);
  if (unflagged.length > 0) return report(unflagged, io);
  if (ports.reference === undefined) {
    return report([{ path: COMMAND, message: 'no judge client is configured' }], io);
  }
  const planned = ports.reference(scenario, judgeVersion, holdout);
  if (!planned.ok) return report(planned.issues, io);
  const plan = planned.value;
  const refused = [...spendingIssues(COMMAND, args, plan), ...judgePinIssues(plan.judge, plan.runModels)];
  if (refused.length > 0) return report(refused, io);
  const stored = storedOutcome(plan);
  if (stored !== undefined) {
    io.stdout(`${plan.run.label}: judged already (${stored.name}), no call made\n`);
    return outcome(plan.run.label, stored.judgment, io);
  }
  if (args.dry) return listDry([plan.run], io);
  const clients = ports.sampleClients?.(plan);
  if (clients === undefined) return report([{ path: COMMAND, message: 'no judge client is configured' }], io);
  if (!clients.ok) return report(clients.issues, io);
  mkdirSync(plan.referenceDir, { recursive: true });
  let judged: Judgment | undefined;
  const code = await judgeRuns(
    [plan.run],
    {
      command: COMMAND,
      root,
      version: plan.judgeVersion,
      what: `the reference of ${plan.scenario}`,
      ceilingEur: plan.ceilingEur,
      usdToEur: plan.usdToEur,
      element: plan.element,
      source: `calibration/${plan.scenario.replace('@', '/')}/${plan.judgeVersion}`,
      clients: clients.value,
    },
    {
      write: (_run, judgment) => {
        const name = writeJudgment(plan.referenceDir, { ...judgment, ...plan.of });
        judged = judgment;
        return name;
      },
      keep: (_run, judgment) => keepStopped(plan.referenceDir, 'judgment', judgment),
      progress: () => ({ directory: plan.referenceDir, name: 'judgment' }),
    },
    io,
  );
  // The outcome is printed whenever the judgment is stored, a ledger line that could not be written included
  if (judged === undefined) return code;
  const verdict = outcome(plan.run.label, judged, io);
  return code === EXIT.ok ? verdict : code;
}
