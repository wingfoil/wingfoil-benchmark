import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fail, ok, RUN_FILES } from '../core/index.js';
import type { DecisionKind, DockerPort, GitPort, Result, Scenario, Suite } from '../core/index.js';
import type { StoredRun } from '../results/index.js';
import type { HoldoutAdditions } from '../scenario/index.js';

import { astInContainer } from './ast.js';
import { scoreChecks } from './checks.js';
import type { CheckScore } from './checks.js';
import { mD3, mF1, mF2 } from './continuity.js';
import type { MD3Score, MF1Score, MF2Score } from './continuity.js';
import { costMetrics } from './cost.js';
import type { CostScore } from './cost.js';
import { runSuite } from './hidden-tests.js';
import { holdoutHash, holdoutSuites } from './holdout.js';
import type { SuiteReport, TestResult } from './hidden-tests.js';
import type { ScoringImage } from './image.js';
import { measuredFiles, qualityInContainer } from './quality.js';
import type { MQ2Score, QualityRunner } from './quality.js';
import { determinismPaths, ENTRY_POINT, INTERFACE_VERSION, interfaceFiles } from './determinism.js';
import type { DeterminismScore } from './determinism.js';
import type { PublicScoreFile } from './held-out.js';
import { interfaceInContainer } from './interface.js';
import { scoreJudged } from './judged.js';
import type { MAScore } from './judged.js';
import type { InterfaceRunner } from './interface.js';
import { mDItems, regressionOf, stepTests } from './regression.js';
import type { MDScore, RegressionScore } from './regression.js';
import { rebuildSnapshots, shippedChanged, withSeedShipped } from './snapshot.js';

/** The version of the scoring rules (adr-004): it rises when a rule changes, not when a key is added. */
export const SCORE_VERSION = 1;

/** M-Q1 as its two integers (experiment design §4.1): the ratio is aggregation's, so nothing is rounded here. */
export interface Tally {
  readonly passed: number;
  readonly total: number;
}

/** One suite on one snapshot, in counts: all that is said of a hold-out suite (task-028). */
export interface SuiteTally extends Tally {
  readonly id: string;
}

/** One public suite on one snapshot: its tally, and its failing tests by file and name path, sorted. */
export interface SuiteScore extends SuiteTally {
  readonly failed: readonly string[];
}

/** A step: its suites and their M-Q1 when some suite scores it, or that the run never reached it. */
export type StepScore<S extends SuiteTally = SuiteScore> =
  | { readonly n: number; readonly suites: readonly S[]; readonly m_q1?: Tally }
  | { readonly n: number; readonly not_reached: true };

/** The public suites on the seed, with the seed's own verdicts (REQ-SCO-12): what M-D3 is measured from. */
export interface SeedScore<S extends SuiteTally = SuiteScore> {
  readonly suites: readonly S[];
  readonly m_q1?: Tally;
}

/** The final snapshot, scored against every suite, or that the run did not complete. */
export type FinalScore<S extends SuiteTally = SuiteScore> =
  | { readonly step: number; readonly suites: readonly S[]; readonly m_q1?: Tally }
  | { readonly not_reached: true };

/** Why the hold-out was not scored (task-028): none was given, or the scenario version declares none. */
export type HoldoutNotScored = 'not configured' | 'none declared';

/**
 * The hold-out's results, apart from the public ones (REQ-SCO-09): in counts only, with the hold-out's
 * version; or why they are not there, so that a score cannot be mistaken for one that includes them.
 */
export type HoldoutScore =
  | {
      readonly scored: true;
      readonly hash: string;
      readonly steps: readonly StepScore<SuiteTally>[];
      readonly final: FinalScore<SuiteTally>;
    }
  | FullHoldoutScore
  | { readonly scored: false; readonly reason: HoldoutNotScored };

/**
 * The hold-out's results of a full hold-out version (REQ-SCO-09 as amended in 1.70): its oracle is the hold-out, so
 * every result is a hold-out result, and this object holds them in counts: per suite and step, passed over total; per
 * decision kind, its outcomes; per check, passed, failed or not reached. `m_q1: 'hold-out'` marks the score's M-Q1 as
 * the hold-out's. `hash` is the card's `holdout_digest.oracle`.
 */
export interface FullHoldoutScore {
  readonly scored: true;
  readonly mode: 'full';
  readonly hash: string;
  readonly m_q1: 'hold-out';
  readonly steps: readonly StepScore<SuiteTally>[];
  readonly final: FinalScore<SuiteTally>;
  readonly by_kind: Readonly<Partial<Record<DecisionKind, OutcomeCounts>>>;
  readonly checks: readonly CheckCounts[];
}

/** How many decisions of one kind ended each way. */
export interface OutcomeCounts {
  readonly respected: number;
  readonly revised: number;
  readonly failed: number;
}

/** One check's steps, counted: passed, failed or not reached. */
export interface CheckCounts {
  readonly id: string;
  readonly passed: number;
  readonly failed: number;
  readonly not_reached: number;
}

/** `score.json`, version 1 (REQ-FMT-06, task-027): no timestamp, keys in a fixed order (REQ-SCO-03). */
export interface ScoreFile {
  readonly score_version: number;
  readonly scenario: string;
  readonly version: string;
  readonly scenario_hash: string;
  readonly scorer: {
    readonly image: string;
    readonly tsx: string;
    readonly typescript: string;
    readonly eslint: string;
    readonly typescript_eslint: string;
    readonly jscpd: string;
    readonly c8: string;
  };
  /** The public suites on the seed (REQ-SCO-12, task-039). */
  readonly seed: SeedScore;
  readonly steps: readonly StepScore[];
  readonly final: FinalScore;
  readonly holdout: HoldoutScore;
  /** The scenario's checks on their steps (REQ-SCO-06, task-035); empty when it declares none. */
  readonly checks: readonly CheckScore[];
  /** M-F1 (REQ-SCO-12, task-039); absent for a scenario that lists no decision. */
  readonly m_f1?: MF1Score;
  /** M-F2 (REQ-SCO-12, task-039); absent for a scenario of one step. */
  readonly m_f2?: MF2Score;
  /** M-D3 from the seed (REQ-SCO-12, task-039). */
  readonly m_d3: MD3Score;
  /** M-D1 (REQ-SCO-19, task-198); absent for a scenario that declares no defect. */
  readonly m_d1?: MDScore;
  /** M-D2 (REQ-SCO-19, task-198); absent for a scenario that declares no non-defect. */
  readonly m_d2?: MDScore;
  /** The regression rate per step (REQ-SCO-17, task-198); absent for a scenario that declares no shipped suite. */
  readonly regression?: RegressionScore;
  /**
   * M-A1 to M-A3 from the run's stored judgment (REQ-SCO-21, task-211); absent for a scenario that declares no judged
   * item, so that its score is what it was.
   */
  readonly m_a?: MAScore;
  /** M-Q2 on the files the run changed (REQ-SCO-04, task-041). */
  readonly m_q2: MQ2Score;
  /** M-R2's and M-R3's inputs on the final snapshot (REQ-SCO-07 as amended in 1.17, task-042). */
  readonly determinism: DeterminismScore;
  /** M-K1 and M-K2 per step and for the run (F4.3, task-029). */
  readonly cost: CostScore;
  /** The run's mark (F3.6), as the runner recorded it: `null`, or the capabilities its harness lacked. */
  readonly expected_failure: { readonly missing: readonly string[] } | null;
}

/** `score.json`'s keys in their fixed order (REQ-SCO-03): what a score derived from it, the public one, keeps. */
export const SCORE_FILE_KEYS = [
  'score_version',
  'scenario',
  'version',
  'scenario_hash',
  'scorer',
  'seed',
  'steps',
  'final',
  'holdout',
  'checks',
  'm_f1',
  'm_f2',
  'm_d3',
  'm_d1',
  'm_d2',
  'regression',
  'm_a',
  'm_q2',
  'determinism',
  'cost',
  'expected_failure',
] as const satisfies readonly (keyof ScoreFile)[];

// Every key of ScoreFile is in the list: a key added to the interface and not to the order fails to compile.
const everyScoreKey: Exclude<keyof ScoreFile, (typeof SCORE_FILE_KEYS)[number]> extends never ? true : never =
  true;
void everyScoreKey;

/**
 * `value` with its keys in `score.json`'s order ({@link SCORE_FILE_KEYS}); a key it lacks is left out. `scoreRun` and
 * `writeScore` put every score through it, so the order is written once (task-197's review round 3, N7).
 */
export function inScoreOrder<T extends object>(value: T): T {
  const entries = new Map(Object.entries(value));
  return Object.fromEntries(
    SCORE_FILE_KEYS.filter((key) => entries.has(key)).map((key) => [key, entries.get(key)]),
  ) as T;
}

/**
 * A suite's census (task-027 Design): its hidden tests, as `file > name > path` keys, sorted; and those
 * of them the seed itself does not pass (task-039), which M-D3 is measured from.
 */
export interface CensusEntry {
  readonly keys: readonly string[];
  readonly failedOnSeed: readonly string[];
}

/**
 * The census of each suite, taken on the seed — or why it could not be. By scenario hash (or hold-out
 * hash) and suite id, shared by every run a `bench score` scores, since it depends only on the seed and
 * the oracle.
 */
export type Census = Map<string, Result<CensusEntry>>;

/** The hold-out a run is scored with: its additions, or why there is none (task-028). */
export type HoldoutInput =
  | { readonly additions: HoldoutAdditions }
  | { readonly notScored: HoldoutNotScored }
  /** A full hold-out version (1.70): its whole oracle is the hold-out, digested as `hash` (`holdout_digest.oracle`). */
  | { readonly full: { readonly hash: string } };

/** What scoring one run needs. */
export interface ScoreRequest {
  readonly runDir: string;
  /** The run's execution, `results/<campaign-id>/<n>` or `results/dry-runs/<n>`: where its pins are. */
  readonly executionDir: string;
  readonly run: StoredRun;
  readonly scenario: Scenario;
  readonly image: ScoringImage;
  readonly docker: DockerPort;
  readonly git: GitPort;
  readonly census: Census;
  /** The stem of the scoring containers' names; each gets a number after it. */
  readonly containerPrefix: string;
  /** By default, none given: `not configured`. */
  readonly holdout?: HoldoutInput;
  /** Whether the run's judge version has a passed calibration with the campaign's models (REQ-SCO-22); default: yes. */
  readonly judgeCalibrated?: boolean;
  /** Where the run's judgments are read from: its private copy for a run held out in full (REQ-RES-06); default: `runDir`. */
  readonly judgmentDir?: string;
  /** What measures M-Q2; by default the scoring image's quality.mjs in a container (task-041). */
  readonly quality?: QualityRunner;
  /** What reads M-R2's interface; by default the scoring image's interface.mjs in a container (task-042). */
  readonly interfaces?: InterfaceRunner;
}

/** A group of suites scored together: the public ones, or a hold-out's, which nothing may repeat. */
interface Group {
  readonly entries: readonly { readonly suite: Suite; readonly holdoutDir?: string }[];
  readonly confidential: boolean;
  /** What the census is keyed by besides the suite: the scenario's hash, or the hold-out's. */
  readonly version: string;
}

/**
 * Score one run with its scenario's oracle (F4.1): rebuild its snapshots from what it stored; for every
 * step, the suites bound to it (dl-001); for the final snapshot — the last step's, when the run
 * completed — every suite. A suite's total is its census on the seed; its passed tests are the census
 * tests the snapshot reports passing; every other census test fails (adr-004). The hold-out's suites
 * are scored the same way, in containers of their own, and reported apart in counts only (task-028).
 * Then the scenario's checks, on the same snapshots and the step's stored files (task-035).
 */
export async function scoreRun(request: ScoreRequest): Promise<Result<ScoreFile>> {
  const { run, scenario } = request;
  const holdout = request.holdout ?? { notScored: 'not configured' };
  const cost = costMetrics({ runDir: request.runDir, executionDir: request.executionDir, run, scenario });
  if (!cost.ok) return cost;
  const workDir = mkdtempSync(join(tmpdir(), 'bench-score-'));
  try {
    const snapshots = await rebuildSnapshots({ ...request, workDir });
    if (!snapshots.ok) return snapshots;
    const scorer = groupScorer(request, snapshots.value);
    const publicScore = await scorer({
      entries: scenario.oracle.suites.map((suite) => ({ suite })),
      confidential: false,
      version: scenario.hash,
    });
    if (!publicScore.ok) return publicScore;
    const holdoutScored = await holdoutOf(holdout, scenario, scorer);
    if (!holdoutScored.ok) return holdoutScored;
    const publicSteps = publicScore.value.steps as StepScore[];
    const checks = await scoreChecks({
      checks: scenario.oracle.checks,
      runDir: request.runDir,
      snapshots: snapshots.value,
      // A rejection check reads its suite whole at the rework's step (M-E4, task-118): every test passed.
      suitePassed: (id, n) => {
        const step = publicSteps.find((candidate) => candidate.n === n);
        const suite =
          step !== undefined && 'suites' in step ? step.suites.find((s) => s.id === id) : undefined;
        return suite === undefined ? undefined : suite.total > 0 && suite.passed === suite.total;
      },
      ast: astInContainer({
        docker: request.docker,
        image: request.image.tag,
        containerPrefix: request.containerPrefix,
      }),
    });
    if (!checks.ok) return checks;
    const final = publicScore.value.final as FinalScore;
    const decisions = mF1(scenario.oracle.decisions, publicScore.value.tests, final, checks.value);
    if (!decisions.ok) return decisions;
    const nextChange = mF2(publicScore.value.steps as StepScore[], cost.value);
    const defects = mDItems('defects', scenario.oracle.defects, publicScore.value.tests, final);
    if (!defects.ok) return defects;
    const nonDefects = mDItems('non_defects', scenario.oracle.nonDefects, publicScore.value.tests, final);
    if (!nonDefects.ok) return nonDefects;
    const regression = await regressionScore(request, scorer, publicScore.value, snapshots.value, workDir);
    if (!regression.ok) return regression;
    // S5's metrics, read from the stored judgment; a scenario with no judged item has none (REQ-SCO-21).
    const judged =
      scenario.oracle.expected.length + scenario.oracle.ambiguities.length === 0
        ? ok(undefined)
        : scoreJudged(
            request.runDir,
            scenario.oracle.expected,
            scenario.oracle.ambiguities,
            request.judgeCalibrated,
            request.judgmentDir,
          );
    if (!judged.ok) return judged;
    const seed = publicScore.value.seed as SeedScore;
    const quality = await staticQuality(request, final, snapshots.value);
    if (!quality.ok) return quality;
    const determinism = await determinismOf(request, final, snapshots.value);
    if (!determinism.ok) return determinism;
    const holdoutScore = holdoutScored.value({
      steps: publicScore.value.steps as StepScore[],
      final,
      checks: checks.value,
      decisions: decisions.value,
    });
    // Built in any order: inScoreOrder puts it in score.json's (REQ-SCO-03).
    return ok(
      inScoreOrder<ScoreFile>({
        score_version: SCORE_VERSION,
        scenario: run.scenario,
        version: run.version,
        scenario_hash: run.scenarioHash,
        scorer: {
          image: request.image.tag,
          tsx: request.image.tsx,
          typescript: request.image.typescript,
          eslint: request.image.eslint,
          typescript_eslint: request.image.typescriptEslint,
          jscpd: request.image.jscpd,
          c8: request.image.c8,
        },
        seed,
        steps: publicScore.value.steps as StepScore[],
        final,
        holdout: holdoutScore,
        checks: checks.value,
        ...(decisions.value === undefined ? {} : { m_f1: decisions.value }),
        ...(nextChange === undefined ? {} : { m_f2: nextChange }),
        m_d3: mD3(seed, final),
        ...(defects.value === undefined ? {} : { m_d1: defects.value }),
        ...(nonDefects.value === undefined ? {} : { m_d2: nonDefects.value }),
        ...(regression.value === undefined ? {} : { regression: regression.value }),
        ...(judged.value === undefined ? {} : { m_a: judged.value }),
        m_q2: quality.value,
        determinism: determinism.value,
        cost: cost.value,
        expected_failure:
          run.expectedFailure === undefined ? null : { missing: [...run.expectedFailure.missing] },
      }),
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * M-Q2 (REQ-SCO-04 as amended in 1.16): on the final snapshot, the files the run changed from the seed
 * less the setup's, measured by the image; not reached without a final snapshot, not applicable when the
 * run changed no source file.
 */
async function staticQuality(
  request: ScoreRequest,
  final: FinalScore,
  snapshots: ReadonlyMap<number, string>,
): Promise<Result<MQ2Score>> {
  if ('not_reached' in final) return ok({ not_reached: true });
  const snapshot = snapshots.get(final.step) as string;
  const patch = join(request.runDir, 'setup', 'diff.patch');
  const files = measuredFiles({
    seedDir: request.scenario.seedDir,
    snapshot,
    setupPatch: existsSync(patch) ? readFileSync(patch, 'utf8') : '',
  });
  if (files.measured.length === 0) return ok({ not_applicable: true });
  const run =
    request.quality ??
    qualityInContainer({
      docker: request.docker,
      image: request.image.tag,
      containerPrefix: request.containerPrefix,
    });
  const measure = await run({ snapshot, files });
  if (!measure.ok) return measure;
  return ok({ measured: files.measured, coverage_targets: files.coverageTargets, ...measure.value });
}

/**
 * M-R2's and M-R3's inputs (REQ-SCO-07 as amended in 1.17, task-042): the final snapshot's paths less the
 * setup's and the generated ones, and the public interface of its TypeScript sources among them, read
 * by the image; none read when there is no such source. Not reached without a final snapshot.
 */
async function determinismOf(
  request: ScoreRequest,
  final: FinalScore,
  snapshots: ReadonlyMap<number, string>,
): Promise<Result<DeterminismScore>> {
  if ('not_reached' in final) return ok({ not_reached: true });
  const snapshot = snapshots.get(final.step) as string;
  const patch = join(request.runDir, 'setup', 'diff.patch');
  const paths = determinismPaths({
    snapshot,
    setupPatch: existsSync(patch) ? readFileSync(patch, 'utf8') : '',
  });
  const files = interfaceFiles(paths);
  // No entry point, so no container: M-R2 v2's interface (REQ-SCO-07 as amended in 1.49), whatever the setup touched.
  if (!existsSync(join(snapshot, ENTRY_POINT))) {
    return ok({ interface: ['(no entry point)'], interface_version: INTERFACE_VERSION, paths });
  }
  const run =
    request.interfaces ??
    interfaceInContainer({
      docker: request.docker,
      image: request.image.tag,
      containerPrefix: request.containerPrefix,
    });
  const entries = await run({ snapshot, files });
  if (!entries.ok) return entries;
  return ok({ interface: entries.value, interface_version: INTERFACE_VERSION, paths });
}

/** What the run's public scoring found, which a full hold-out version's `holdout` counts (1.70). */
interface Counted {
  readonly steps: readonly StepScore[];
  readonly final: FinalScore;
  readonly checks: readonly CheckScore[];
  readonly decisions: MF1Score | undefined;
}

/**
 * The run's `holdout`, by the hold-out a scenario version has (REQ-SCO-09): none, as the reason; additions, scored now
 * in containers of their own; or the whole oracle of a full version (as amended in 1.70), counted once the public
 * scoring, its checks and decisions included, is done. Every kind of hold-out is handled here, and a new one fails to
 * compile until it is.
 */
async function holdoutOf(
  holdout: HoldoutInput,
  scenario: Scenario,
  scorer: ReturnType<typeof groupScorer>,
): Promise<Result<(counted: Counted) => HoldoutScore>> {
  if ('notScored' in holdout) return ok(() => ({ scored: false, reason: holdout.notScored }));
  if ('full' in holdout) return ok((counted) => fullHoldoutScore(holdout.full.hash, counted));
  if ('additions' in holdout) {
    const hash = holdoutHash(holdout.additions);
    const scored = await scorer({
      entries: holdoutSuites(scenario, holdout.additions).map(({ suite, dir }) => ({
        suite,
        holdoutDir: dir,
      })),
      confidential: true,
      version: hash,
    });
    if (!scored.ok) return scored;
    const { steps, final } = scored.value;
    return ok(() => ({ scored: true, hash, steps, final }));
  }
  const unknown: never = holdout;
  return unknown;
}

/** A full hold-out version's `holdout` (REQ-SCO-09 as amended in 1.70): its results, in counts only. */
export function fullHoldoutScore(hash: string, counted: Counted): FullHoldoutScore {
  const tally = (suites: readonly SuiteTally[]): SuiteTally[] =>
    suites.map(({ id, passed, total }) => ({ id, passed, total }));
  const byKind: Partial<Record<DecisionKind, OutcomeCounts>> = {};
  if (counted.decisions !== undefined && !('not_reached' in counted.decisions)) {
    for (const decision of counted.decisions.decisions) {
      if (decision.kind === undefined) continue;
      const counts = byKind[decision.kind] ?? { respected: 0, revised: 0, failed: 0 };
      byKind[decision.kind] = { ...counts, [decision.outcome]: counts[decision.outcome] + 1 };
    }
  }
  return {
    scored: true,
    mode: 'full',
    hash,
    m_q1: 'hold-out',
    steps: counted.steps.map((step) =>
      'not_reached' in step ? step : { ...step, suites: tally(step.suites) },
    ),
    final:
      'not_reached' in counted.final
        ? counted.final
        : { ...counted.final, suites: tally(counted.final.suites) },
    by_kind: byKind,
    checks: counted.checks.map((check) => ({
      id: check.id,
      passed: check.steps.filter((step) => 'passed' in step && step.passed).length,
      failed: check.steps.filter((step) => 'passed' in step && !step.passed).length,
      not_reached: check.steps.filter((step) => 'not_reached' in step).length,
    })),
  };
}

/** Scores a group of suites on a run's snapshots: every step bound to one, then the final snapshot. */
function groupScorer(request: ScoreRequest, snapshots: ReadonlyMap<number, string>) {
  const { scenario, run } = request;
  let containers = 0;
  const suiteRun = (group: Group, entry: Group['entries'][number], snapshotDir: string) => {
    containers += 1;
    return runSuite({
      docker: request.docker,
      image: request.image.tag,
      container: `${request.containerPrefix}-${containers}`,
      scenario,
      suite: entry.suite,
      snapshotDir,
      ...(entry.holdoutDir === undefined ? {} : { holdoutDir: entry.holdoutDir }),
      confidential: group.confidential,
    });
  };

  return async (
    group: Group,
  ): Promise<
    Result<{
      seed: SeedScore<SuiteTally>;
      tests: readonly string[];
      /** Each suite's census keys, by suite id: what the regression rate reads a step's suites with (REQ-SCO-17). */
      census: ReadonlyMap<string, readonly string[]>;
      steps: StepScore<SuiteTally>[];
      final: FinalScore<SuiteTally>;
    }>
  > => {
    // Every suite's census first: the seed is scored whether or not the run reached a step (task-039).
    const censuses = new Map<string, CensusEntry>();
    const seedSuites: SuiteTally[] = [];
    for (const entry of group.entries) {
      const census = await censusOf(request.census, group, entry, scenario.seedDir, (snapshot) =>
        suiteRun(group, entry, snapshot),
      );
      if (!census.ok) return census;
      censuses.set(entry.suite.id, census.value);
      const { keys, failedOnSeed } = census.value;
      const counts = { id: entry.suite.id, passed: keys.length - failedOnSeed.length, total: keys.length };
      seedSuites.push(group.confidential ? counts : ({ ...counts, failed: failedOnSeed } as SuiteScore));
    }
    // One result per step and suite: the final snapshot is a step's, and is not run twice.
    const scored = new Map<string, SuiteTally>();
    const scoreEntry = async (n: number, entry: Group['entries'][number]): Promise<Result<SuiteTally>> => {
      const key = `${n}#${entry.suite.id}`;
      const known = scored.get(key);
      if (known !== undefined) return ok(known);
      const census = censuses.get(entry.suite.id) as CensusEntry;
      const report = await suiteRun(group, entry, snapshots.get(n) as string);
      if (!report.ok) return report;
      const result = tally(group, entry.suite, census.keys, report.value, n);
      if (result.ok) scored.set(key, result.value);
      return result;
    };
    const scoreAll = async (entries: Group['entries'], n: number): Promise<Result<SuiteTally[]>> => {
      const out: SuiteTally[] = [];
      for (const entry of entries) {
        const result = await scoreEntry(n, entry);
        if (!result.ok) return result;
        out.push(result.value);
      }
      return ok(out);
    };

    const steps: StepScore<SuiteTally>[] = [];
    for (const step of scenario.steps) {
      if (!snapshots.has(step.n)) {
        steps.push({ n: step.n, not_reached: true });
        continue;
      }
      const suites = await scoreAll(
        group.entries.filter((entry) => entry.suite.afterSteps.includes(step.n)),
        step.n,
      );
      if (!suites.ok) return suites;
      steps.push({ n: step.n, suites: suites.value, ...mQ1(suites.value) });
    }
    const last = scenario.steps.length;
    let final: FinalScore<SuiteTally> = { not_reached: true };
    if (run.outcome === 'completed' && snapshots.has(last)) {
      const suites = await scoreAll(group.entries, last);
      if (!suites.ok) return suites;
      final = { step: last, suites: suites.value, ...mQ1(suites.value) };
    }
    const tests = [...censuses.values()].flatMap((census) => census.keys).sort(byCodeUnit);
    const census = new Map([...censuses].map(([id, entry]) => [id, entry.keys]));
    return ok({ seed: { suites: seedSuites, ...mQ1(seedSuites) }, tests, census, steps, final });
  };
}

/** The suite id the shipped tests are scored under, apart from every suite of the oracle. */
const SHIPPED_SUITE = 'shipped';

/**
 * The regression rate per step (REQ-SCO-17) when the scenario declares a shipped suite: the hidden tests from the
 * public scoring's steps, and the shipped tests run over each snapshot from the seed's copy, as a suite of their own
 * scored after every step (its census on the seed, as a hidden suite's); then the shipped files the last snapshot
 * changed, counted. Undefined without a shipped suite.
 */
async function regressionScore(
  request: ScoreRequest,
  scorer: ReturnType<typeof groupScorer>,
  hidden: {
    readonly steps: readonly StepScore<SuiteTally>[];
    readonly census: ReadonlyMap<string, readonly string[]>;
  },
  snapshots: ReadonlyMap<number, string>,
  workDir: string,
): Promise<Result<RegressionScore | undefined>> {
  const { scenario } = request;
  const shipped = scenario.oracle.shipped;
  if (shipped === undefined) return ok(undefined);
  const overlaid = withSeedShipped(scenario, shipped.dir, snapshots, workDir);
  const scored = await groupScorer(
    request,
    overlaid,
  )({
    entries: [
      {
        suite: { id: SHIPPED_SUITE, dir: shipped.dir, afterSteps: scenario.steps.map((step) => step.n) },
      },
    ],
    confidential: false,
    // Keyed apart from the oracle's suites, so that a suite of the same id never shares its census.
    version: `${scenario.hash}#${SHIPPED_SUITE}`,
  });
  if (!scored.ok) return scored;
  const last = Math.max(0, ...snapshots.keys());
  return ok(
    regressionOf({
      hidden: stepTests(hidden.steps as StepScore[], hidden.census),
      shipped: stepTests(scored.value.steps as StepScore[], scored.value.census),
      shippedChanged: last === 0 ? 0 : shippedChanged(scenario, shipped.dir, snapshots.get(last) as string),
    }),
  );
}

/** M-Q1 over a snapshot's suites, only when some suite scores it. */
function mQ1(suites: readonly SuiteTally[]): { m_q1?: Tally } {
  if (suites.length === 0) return {};
  return {
    m_q1: {
      passed: suites.reduce((sum, suite) => sum + suite.passed, 0),
      total: suites.reduce((sum, suite) => sum + suite.total, 0),
    },
  };
}

/** A test's key: its file and its name path. */
function keyOf(test: Pick<TestResult, 'file' | 'path'>): string {
  return [test.file, ...test.path].join(' > ');
}

/** Counted in a tally: a test that ran; `skip` and `todo` count nowhere (adr-004). */
function counted(test: TestResult): boolean {
  return test.status === 'pass' || test.status === 'fail';
}

/** Where an issue of a group's suite is reported. */
function suitePath(group: Group, suite: Suite): string {
  return `${group.confidential ? 'hold-out suite' : 'suite'} ${suite.id}`;
}

/** The census of a group's suite (task-027 Design), taken once per oracle version and suite. */
async function censusOf(
  cache: Census,
  group: Group,
  entry: Group['entries'][number],
  seedDir: string,
  runOn: (snapshotDir: string) => Promise<Result<SuiteReport>>,
): Promise<Result<CensusEntry>> {
  const key = `${group.confidential ? 'holdout' : 'public'}#${group.version}#${entry.suite.id}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const report = await runOn(seedDir);
  const census = report.ok ? takeCensus(group, entry.suite, report.value) : report;
  cache.set(key, census);
  return census;
}

function takeCensus(group: Group, suite: Suite, report: SuiteReport): Result<CensusEntry> {
  const path = suitePath(group, suite);
  const [file] = report.failedFiles;
  if (file !== undefined) {
    return fail([
      {
        path,
        message: `${file} fails to load on the seed: a hidden test must import the code under test inside the test (adr-004)`,
      },
    ]);
  }
  const keys = report.tests.filter(counted).map(keyOf);
  const repeated = keys.find((key, index) => keys.indexOf(key) !== index);
  if (repeated !== undefined) {
    const message = group.confidential
      ? 'two hold-out tests share a name on the seed'
      : `two hidden tests are named '${repeated}' on the seed`;
    return fail([{ path, message }]);
  }
  const passing = new Set(report.tests.filter((test) => test.status === 'pass').map(keyOf));
  const sorted = [...keys].sort(byCodeUnit);
  return ok({ keys: sorted, failedOnSeed: sorted.filter((key) => !passing.has(key)) });
}

function tally(
  group: Group,
  suite: Suite,
  census: readonly string[],
  report: SuiteReport,
  n: number,
): Result<SuiteTally> {
  const known = new Set(census);
  const unknown = report.tests
    .filter(counted)
    .map(keyOf)
    .find((key) => !known.has(key));
  if (unknown !== undefined) {
    const step = `step ${String(n).padStart(2, '0')}`;
    const message = group.confidential
      ? `${step} reports a hold-out test the census on the seed does not have (adr-004)`
      : `${step} reports '${unknown}', which the census on the seed does not have: the oracle registers ` +
        'tests depending on the code under test (adr-004)';
    return fail([{ path: suitePath(group, suite), message }]);
  }
  const passing = new Set(report.tests.filter((test) => test.status === 'pass').map(keyOf));
  const failed = census.filter((key) => !passing.has(key));
  const counts = { id: suite.id, passed: census.length - failed.length, total: census.length };
  return ok(group.confidential ? counts : { ...counts, failed });
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Write `score.json` beside the run's `run.json` (REQ-FMT-06); a full hold-out version's, its public one (1.70). */
export function writeScore(runDir: string, score: ScoreFile | PublicScoreFile): void {
  writeFileSync(join(runDir, RUN_FILES.score), `${JSON.stringify(inScoreOrder(score), undefined, 2)}\n`);
}

/** One line for the command line: M-Q1 per scored step and for the final snapshot. */
export function scoreSummary(score: ScoreFile): string {
  const tallied = (m: Tally | undefined) => (m === undefined ? undefined : `${m.passed}/${m.total}`);
  const parts = score.steps.flatMap((step) => {
    const label = `step ${String(step.n).padStart(2, '0')}`;
    if ('not_reached' in step) return [`${label} not reached`];
    const value = tallied(step.m_q1);
    return value === undefined ? [] : [`${label} ${value}`];
  });
  if ('not_reached' in score.final) parts.push('final not reached');
  else if (score.final.m_q1 !== undefined) parts.push(`final ${tallied(score.final.m_q1)}`);
  const line = parts.length === 0 ? 'no hidden tests' : parts.join(', ');
  const marked =
    score.expected_failure === null
      ? ''
      : `; expected failure (missing ${score.expected_failure.missing.join(', ')})`;
  const consistency =
    score.m_f1 === undefined || 'not_reached' in score.m_f1
      ? ''
      : `; M-F1 ${score.m_f1.consistent}/${score.m_f1.total}`;
  return `${line}${holdoutPart(score.holdout, tallied)}${checksPart(score.checks)}${consistency}${marked}`;
}

/** What the summary line says of the checks: passed over scored, across checks and steps, or nothing. */
function checksPart(checks: readonly CheckScore[]): string {
  const scored = checks.flatMap((check) => check.steps).filter((step) => 'passed' in step);
  if (scored.length === 0) return '';
  return `; checks ${scored.filter((step) => 'passed' in step && step.passed).length}/${scored.length}`;
}

/** What the summary line says of the hold-out: its final M-Q1, that it was not scored, or nothing. */
function holdoutPart(holdout: HoldoutScore, tallied: (m: Tally | undefined) => string | undefined): string {
  if (!holdout.scored) return holdout.reason === 'not configured' ? '; hold-out not scored' : '';
  // A full version's M-Q1 is already the hold-out's (1.70): the line says so rather than repeat it.
  if ('mode' in holdout) return '; M-Q1 is the hold-out';
  if ('not_reached' in holdout.final) return '; hold-out final not reached';
  const value = tallied(holdout.final.m_q1);
  return value === undefined ? '' : `; hold-out final ${value}`;
}
