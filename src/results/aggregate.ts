import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { z } from 'zod';

import {
  canonicalJson,
  fail,
  judgeSchema,
  ok,
  parseWith,
  privatePath,
  readYamlFile,
  RUN_FILES,
} from '../core/index.js';
import type { Issue, Result } from '../core/index.js';

import { CATEGORY_MAP, compare, readMetric, reported, REVIEW_METRICS } from './compare.js';
import type { Certainty, MapEntry, MetricId, Outcome, Reported } from './compare.js';
import { plannedRuns } from './execution.js';
import { paritySection } from './parity.js';
import type { ParityRun, ParitySection } from './parity.js';
import { addFigures, CLEAN, readLoop, runReviewMetrics } from './review.js';
import type { SessionFigures, StoredLoop, StoredRound } from './review.js';
import { executionRate, executionRuns, readStoredRun } from './runs.js';

/** Where an execution's aggregate is stored, beside its runs (REQ-FMT-06). */
export const AGGREGATE_FILE = 'aggregate.json';

/** The version of `aggregate.json` this module writes. */
export const AGGREGATE_VERSION = 2;

/**
 * The versions of `aggregate.json` its readers accept (task-129): 2 adds M-K3 (`m_k3`), rewrites `break_even` by
 * REQ-SCO-08 as amended in 1.49 and records M-R2's version; 1 is every execution published before it.
 */
export const AGGREGATE_VERSIONS: readonly number[] = [1, 2];

/** The `score.json` version this module reads (task-027). */
const SCORE_VERSION = 1;

const SCORE_FILE = 'score.json';

/** M-Q1 as its two integers: no ratio, so no float, enters the aggregate. */
export interface Tally {
  readonly passed: number;
  readonly total: number;
}

/**
 * One aggregated value (REQ-FMT-07): the runs it was computed from, by path under `results/`, its `n`,
 * each run's own figure in the order of `runs`, and — from two runs — the lowest and the highest.
 */
export interface Value<T> {
  readonly n: number;
  readonly runs: readonly string[];
  readonly values: readonly T[];
  readonly min?: T;
  readonly max?: T;
}

/** A snapshot across the runs of a group: M-Q1, each suite's, and the runs that never reached it. */
export interface SnapshotAggregate {
  readonly m_q1: Value<Tally>;
  readonly suites: readonly { readonly id: string; readonly value: Value<Tally> }[];
  readonly not_reached: readonly string[];
}

export interface StepAggregate extends SnapshotAggregate {
  readonly step: number;
}

export type HoldoutAggregate =
  | { readonly scored: false; readonly reason: string }
  | {
      readonly scored: true;
      readonly not_scored: readonly { readonly run: string; readonly reason: string }[];
      readonly steps: readonly StepAggregate[];
      readonly final: SnapshotAggregate;
    };

/** A run's M-K1 and M-K2 (task-029) across the group, and the runs whose cost is a bound (task-024). */
export interface CostAggregate {
  readonly cost_eur: Value<number>;
  readonly cost_usd: Value<number>;
  readonly tokens_input: Value<number>;
  readonly tokens_output: Value<number>;
  readonly tokens_cache_creation: Value<number>;
  readonly tokens_cache_read: Value<number>;
  readonly wall_time_ms: Value<number>;
  readonly turns: Value<number>;
  readonly interventions: Value<number>;
  readonly bound: readonly string[];
  /** The runs whose cost the agent could not price (bug-016); absent when there is none. */
  readonly unpriced?: readonly string[];
  /** M-K3 (task-040), over the runs that recorded their setup; absent when none did. */
  readonly setup_cost_eur?: Value<number>;
  readonly setup_wall_time_ms?: Value<number>;
  /** The manual's tokens (REQ-RUN-12), over the runs that recorded them. */
  readonly manual_tokens?: Value<number>;
}

/** One scenario version in one arm with one model: its runs and what they measured. */
export interface Group {
  readonly scenario: string;
  readonly version: string;
  readonly arm: string;
  readonly model: string;
  readonly runs: readonly string[];
  readonly n: number;
  /** A single run (experiment design §4.6): a preliminary result, with no variance. */
  readonly preliminary: boolean;
  /** The runs that count as losses (REQ-SCO-10, adr-004), with why. */
  readonly losses: readonly { readonly run: string; readonly reason: string }[];
  readonly metrics: {
    readonly m_q1: { readonly steps: readonly StepAggregate[]; readonly final: SnapshotAggregate };
    readonly holdout: HoldoutAggregate;
    readonly cost: CostAggregate;
    /** A public suite's tests failing at a step and not at the previous step it is scored at. */
    readonly regressions: readonly {
      readonly suite: string;
      readonly step: number;
      readonly value: Value<number>;
    }[];
    /** Each check on each of its steps (REQ-SCO-06, task-035): a tally of one per run, passed or not. */
    readonly checks: readonly CheckAggregate[];
    /** M-F1 (REQ-SCO-12, task-039), when the group's scenario lists decisions. */
    readonly m_f1?: MF1Aggregate;
    /** M-F2 (REQ-SCO-12, task-039), when the group's runs were scored with it. */
    readonly m_f2?: MF2Aggregate;
    /** M-D3 from the seed (REQ-SCO-12, task-039), when the group's runs were scored with it. */
    readonly m_d3?: MD3Aggregate;
    /** M-D1 (REQ-SCO-19, task-198), when the group's scenario declares defects. */
    readonly m_d1?: MDAggregate;
    /** M-D2 (REQ-SCO-19, task-198), when the group's scenario declares non-defects. */
    readonly m_d2?: MDAggregate;
    /** The regression rate per step (REQ-SCO-17, task-198), when the group's scenario declares a shipped suite. */
    readonly regression?: RegressionAggregate;
    /** M-Q2 (REQ-SCO-04, task-041), when the group's runs were scored with it. */
    readonly m_q2?: MQ2Aggregate;
    /** S5's judged figures (REQ-RES-13, task-213), when the group's scenario declares judged items. */
    readonly m_a?: MAAggregate;
    /** M-R1–M-R3 (REQ-SCO-07 as amended in 1.17, task-042): a value only from two runs sharing their pins. */
    readonly m_r: MRAggregate;
    /** M-V1–M-V3 (REQ-SCO-16, task-150), when a run of the group recorded a review loop; absent otherwise. */
    readonly m_v?: MVAggregate;
    /** pass^k (dl-040): what every run of the group passed, beside the mean; absent when no run has a check. */
    readonly pass_k?: PassK;
  };
}

/** A check step passed in every run that reached it, and the runs that kept every check (dl-040, plan-006 row 5). */
export interface PassK {
  readonly checks: readonly { readonly id: string; readonly step: number; readonly all_passed: boolean }[];
  /** Runs whose every check step passed (one not reached counts as not kept), of the runs scored with checks. */
  readonly runs_all_checks: Tally;
}

/** A loop's sessions' M-K1 and M-K2 across a group (REQ-SCO-16's M-V3), and the runs whose cost is a bound. */
export interface LoopCostAggregate {
  readonly cost_eur: Value<number>;
  readonly cost_usd: Value<number>;
  readonly tokens_input: Value<number>;
  readonly tokens_output: Value<number>;
  readonly tokens_cache_creation: Value<number>;
  readonly tokens_cache_read: Value<number>;
  readonly wall_time_ms: Value<number>;
  readonly turns: Value<number>;
  readonly interventions: Value<number>;
  readonly bound: readonly string[];
}

/**
 * M-V1–M-V3 across a group (REQ-SCO-16, experiment design 1.13 §4.7, task-150), from each run's `review/`. M-V1 over
 * the loops that closed `clean`, with their median; those not clean by the cap named apart, never valued as the cap;
 * every other outcome named by outcome. M-V2 over the runs with a finding after round 1. M-V3 over the loops that ran.
 */
export interface MVAggregate {
  readonly max_rounds: number;
  readonly rounds_to_clean: Value<number> & { readonly median?: number };
  readonly not_clean: readonly string[];
  readonly no_value: readonly { readonly outcome: string; readonly runs: readonly string[] }[];
  readonly fix_induced: Value<{ readonly fix_induced: number; readonly findings: number }>;
  readonly fix_induced_undefined: readonly string[];
  readonly cost: {
    readonly reviewer: LoopCostAggregate;
    readonly fixer: LoopCostAggregate;
    readonly total: LoopCostAggregate;
  };
  /** The group's runs that recorded no loop, beside runs that did; absent when there is none. */
  readonly not_recorded?: readonly string[];
}

/** One run's loop as the site shows it (REQ-RES-02 as amended in 1.58): its rounds' findings, never their why. */
export interface ReviewLoopEntry {
  readonly run: string;
  readonly outcome: string;
  readonly reason?: string;
  readonly reviewer: {
    readonly agent: string;
    readonly version: string;
    readonly model: string;
    readonly effort: string;
  };
  readonly max_rounds: number;
  readonly rounds: readonly StoredRound[];
}

/** The pins M-R compares, each recorded per run: every other pin is the execution's own (task-042). */
export type RecordedPin = 'scenario_hash' | 'harness_commit' | 'scorer' | 'm_r2_version';

/** A pairwise Jaccard similarity: each pair of runs as integers, and the mean of their ratios. */
export interface Similarity {
  readonly mean: number;
  /** M-R2's version, 1 or 2 (REQ-SCO-07 as amended in 1.49, task-129); absent on M-R3. */
  readonly version?: number;
  readonly pairs: readonly {
    readonly runs: readonly [string, string];
    readonly intersection: number;
    readonly union: number;
  }[];
}

/**
 * M-R1–M-R3 across a group (experiment design §4.5): the runs compared — those that reached their final
 * snapshot — and those that did not. No value from fewer than two, or when a recorded pin differs, which
 * is named; M-R2 and M-R3 only when every run compared was scored with their inputs. No threshold.
 */
export interface MRAggregate {
  readonly n: number;
  readonly runs: readonly string[];
  readonly not_reached: readonly string[];
  readonly pins_differ?: readonly RecordedPin[];
  /**
   * M-R1–M-R3 are not measured (REQ-SCO-07 as amended in 1.70): a compared run of a full hold-out version whose
   * `score.private.json` the private copy does not hold. Names the runs, never a test.
   */
  readonly not_measured?: { readonly reason: string; readonly runs: readonly string[] };
  /** The public hidden tests with the same verdict in every run compared, of the census. */
  readonly m_r1?: { readonly agree: number; readonly total: number };
  readonly m_r2?: Similarity;
  readonly m_r3?: Similarity;
}

/**
 * M-Q2 across a group (task-041): each indicator apart, as the integers it is a ratio of, over the runs
 * that measured something; no composite. The runs with no final snapshot, and those that changed no
 * source file, are named apart: nothing was measured, so nothing is counted.
 */
export interface MQ2Aggregate {
  readonly lint: Value<{ readonly findings: number; readonly lines: number }>;
  readonly complexity_mean: Value<{ readonly sum: number; readonly functions: number }>;
  readonly complexity_max: Value<number>;
  readonly duplication: Value<{ readonly duplicated_lines: number; readonly lines: number }>;
  readonly coverage: Value<{ readonly covered: number; readonly total: number }>;
  readonly not_reached: readonly string[];
  readonly not_applicable: readonly string[];
}

/**
 * M-F1 across a group (task-039): the share of decisions respected or revised, and each decision as a
 * tally of one per run with how many runs had each outcome. A final not reached is a loss: nothing
 * consistent (task-034's rule for M-Q1), and the run is listed.
 */
export interface MF1Aggregate {
  readonly share: Value<Tally>;
  readonly decisions: readonly {
    readonly id: string;
    readonly consistent: Value<Tally>;
    readonly outcomes: { readonly respected: number; readonly revised: number; readonly failed: number };
  }[];
  readonly not_reached: readonly string[];
}

/** M-F2 across a group: each step after the first, its cost in euro and its M-Q1, and the runs that never reached it. */
export interface MF2Aggregate {
  readonly steps: readonly {
    readonly step: number;
    readonly cost_eur: Value<number>;
    readonly m_q1: Value<Tally>;
    readonly not_reached: readonly string[];
  }[];
}

/** M-D3 across a group: regressions per run; a final not reached loses every test that passed on the seed. */
export interface MD3Aggregate {
  readonly value: Value<number>;
  readonly not_reached: readonly string[];
}

/**
 * M-D1 or M-D2 across a group (REQ-SCO-19): each run's items passed over declared; a final not reached is a loss,
 * nothing passed (as M-F1), and the run is listed.
 */
export interface MDAggregate {
  readonly share: Value<Tally>;
  readonly not_reached: readonly string[];
}

/** A judged ratio across a group's runs: each run's count over its total, the unsettled items counted apart. */
export interface MAShare {
  readonly share: Value<Tally>;
  readonly unsettled: number;
}

/** Who made a judgment's three judges: what says whether a second vendor read the output (T19). */
export interface JudgePanelVendors {
  readonly vendors: readonly string[];
  readonly third: string;
}

/**
 * S5's figures across a group (REQ-RES-13, task-213), from `score.json`'s `m_a`: M-A1 and M-A2 over the runs whose judged
 * values stand, M-A3 over every run, the share of disputed items, and each judge's own figures with the count of its
 * `unanswered` items and whether it shares the run's vendor (T19). A run with no judgment, and one whose judge version
 * has no passed calibration (REQ-SCO-22), are named and never valued. Counts and ratios only: no item, no reason.
 */
export interface MAAggregate {
  readonly judge_version?: string;
  readonly not_judged: readonly string[];
  readonly not_calibrated: readonly string[];
  readonly m_a1?: MAShare;
  readonly m_a2?: MAShare;
  readonly m_a3: Value<number>;
  readonly disputed?: Value<Tally>;
  /** The vendors of the two panel judges, sorted, and of the third pass, as the campaign pins them (task-222, T19). */
  readonly panel?: JudgePanelVendors;
  readonly judges: readonly {
    readonly model: string;
    readonly shares_vendor: boolean;
    readonly m_a1: Value<Tally>;
    readonly m_a2: Value<Tally>;
    readonly unanswered: number;
  }[];
}

/**
 * The regression rate per step across a group (REQ-SCO-17): per step, the hidden and the shipped rates of the runs that
 * have one (never pooled), and the runs for which the step is not comparable; the runs with no regression of each
 * kind, over the runs scored, as pass^k is counted beside the mean; and the shipped files each run changed.
 */
export interface RegressionAggregate {
  readonly steps: readonly {
    readonly step: number;
    readonly hidden: Value<number>;
    readonly shipped: Value<number>;
    readonly not_comparable: readonly string[];
  }[];
  /** Over the runs with at least one comparable step: a run that stopped at step 1 has no regression to count. */
  readonly zero_regression: Tally;
  readonly zero_regression_shipped: Tally;
  /** The runs left out of the two counts above, for having no comparable step. */
  readonly no_comparable_step?: readonly string[];
  readonly shipped_changed: Value<number>;
}

/** A check across the runs of a group that scored it (task-035). */
export interface CheckAggregate {
  readonly id: string;
  readonly kind: string;
  readonly steps: readonly {
    readonly step: number;
    readonly passed: Value<Tally>;
    /** A directive check's violations (M-E1, task-037), per run that reached the step. */
    readonly violations?: Value<number>;
    readonly not_reached: readonly string[];
  }[];
}

/** `aggregate.json`, version 2 (F5.1; task-129): no timestamp, keys and entries in a fixed order (REQ-SCO-03). */
export interface AggregateFile {
  readonly aggregate_version: number;
  readonly campaign: string;
  readonly execution: number;
  /** The campaign's default model: the groups' model; every other model's runs are `slices` (T14). */
  readonly model: string;
  readonly groups: readonly Group[];
  readonly slices: readonly Group[];
  /** M-K3 (REQ-SCO-08 as amended in 1.49, task-129): each arm's one-off cost per scenario version, every model's. */
  readonly m_k3: readonly MK3[];
  /** M-K4 (REQ-SCO-08 as amended in 1.49, task-129): each arm against the baseline of its scenario version and model. */
  readonly break_even: readonly BreakEven[];
  /**
   * Each harness against its own docs control (REQ-SCO-14, task-068). Absent in an aggregate written before it, which
   * the site reads as "not measured".
   */
  readonly controls?: readonly ControlComparison[];
  /**
   * The weak model with a harness against the strong model without it (REQ-SCO-15, dl-032, task-121): across models,
   * apart from the same-model comparisons (T14). Absent with one model, with no pair, or in an aggregate written before.
   */
  readonly parity?: ParitySection;
  /**
   * The planned runs that never started (REQ-CLI-06 as amended, task-080), by name: an execution the maintainer
   * declared final while it was stopped. Absent when every planned run ran, or the plan cannot be read.
   */
  readonly not_run?: readonly string[];
  /** Each run's review loop (REQ-SCO-16, task-150), in run order; absent when no run recorded one. */
  readonly review_loops?: readonly ReviewLoopEntry[];
  /**
   * The repetition campaigns whose runs this aggregate joined to the execution's own (dl-040, REQ-RES-03 as amended in
   * 1.61), as `<campaign>/<execution>`. Absent when none was joined.
   */
  readonly joined?: readonly string[];
}

/** One side of a control comparison: its `n`, the mean of its runs' figures and their range. */
export interface ControlSide {
  readonly n: number;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
}

/** One metric of a control comparison: the harness against its control, or why it is not compared. */
export type ControlMetric =
  | {
      readonly metric: MetricId;
      readonly outcome: Outcome;
      /** The harness's mean less the control's. */
      readonly delta: number;
      readonly certainty: Certainty;
      readonly harness: ControlSide;
      readonly control: ControlSide;
    }
  | { readonly metric: MetricId; readonly note: string };

/**
 * A harness arm against the docs control generated from it (REQ-SCO-14), on one scenario version and the campaign's
 * model: every metric of the category map both groups measure, by the rules the site compares with the baseline.
 */
export interface ControlComparison {
  readonly scenario: string;
  readonly version: string;
  readonly model: string;
  readonly harness: string;
  readonly control: string;
  readonly runs: { readonly harness: readonly string[]; readonly control: readonly string[] };
  readonly metrics: readonly ControlMetric[];
}

/**
 * M-K3 for one arm of one scenario version (REQ-SCO-08 as amended in 1.49, task-129): the configuration's cost, recorded
 * once by a configured variant (F7.5, none before W18), plus the mean setup cost of the arm's runs of the version, every
 * model's; the runs that recorded no setup left out, and an arm with neither at 0.
 */
export interface MK3 {
  readonly scenario: string;
  readonly version: string;
  readonly arm: string;
  readonly configuration_eur: number;
  /** Present when no configuration cost was recorded for the arm. */
  readonly configuration?: 'not recorded';
  readonly setup_mean_eur: number;
  readonly value: number;
  readonly runs: readonly string[];
  readonly n: number;
}

/** What M-K4 reads of one run: its final M-Q1 (0 when not reached) and its reached steps' costs, a kill at its bound. */
export interface BreakEvenRun {
  readonly name: string;
  readonly finalMQ1: number;
  readonly stepCosts: readonly number[];
}

/** One side of an M-K4 comparison: the runs it read, their `n`, and their figures' mean and range when it has any. */
export interface BreakEvenSide {
  readonly runs: readonly string[];
  readonly n: number;
  readonly mean?: number;
  readonly min?: number;
  readonly max?: number;
}

/** One of M-K4's two comparisons, by REQ-RES-03's rule, or not measured when a side has no run it can read. */
export interface BreakEvenComparison {
  readonly outcome: Reported | 'not measured';
  readonly baseline: BreakEvenSide;
  readonly arm: BreakEvenSide;
}

/** Why M-K4 is not applicable (REQ-SCO-08 as amended in 1.49). */
export type BreakEvenReason = 'quality' | 'not measured' | 'saving within variance';

/**
 * M-K4 for one arm (experiment design 1.11 §4.2, REQ-SCO-08 as amended in 1.49, task-129): a number of runs, never, or
 * not applicable with its reason; the M-K3 it divides, and both comparisons it read, each with its runs and `n`.
 */
export interface BreakEven {
  readonly scenario: string;
  readonly version: string;
  readonly model: string;
  readonly arm: string;
  readonly value: number | 'not applicable' | 'never';
  readonly reason?: BreakEvenReason;
  readonly m_k3_eur: number;
  readonly quality: BreakEvenComparison;
  readonly step_cost: BreakEvenComparison;
}

// What aggregation reads of a score.json (task-027): its own schema, as results/ cannot import scoring/.
const tally = z.object({ passed: z.number().int(), total: z.number().int() });
const suite = tally.extend({ id: z.string(), failed: z.array(z.string()).optional() });
const step = z.union([
  z.object({ n: z.number().int(), not_reached: z.literal(true) }),
  z.object({ n: z.number().int(), suites: z.array(suite), m_q1: tally.optional() }),
]);
const final = z.union([
  z.object({ not_reached: z.literal(true) }),
  z.object({ step: z.number().int(), suites: z.array(suite), m_q1: tally.optional() }),
]);
const costFigures = z.object({
  tokens: z.object({
    input: z.number(),
    output: z.number(),
    cache_creation: z.number(),
    cache_read: z.number(),
  }),
  cost_usd: z.number(),
  cost_eur: z.number(),
  cost_reported: z.boolean(),
  cost_priced: z.literal(false).optional(),
  wall_time_ms: z.number(),
  turns: z.number(),
  interventions: z.number(),
});
/** M-D1 or M-D2 as a score stores it (REQ-SCO-19): the items by id, or not reached. */
const mDScore = z.union([
  z.object({ not_reached: z.literal(true) }),
  z.object({
    passed: z.number().int(),
    total: z.number().int(),
    items: z.array(z.object({ id: z.string(), passed: z.boolean() })),
  }),
]);
/** A settled or per-judge M-A figure as a score stores it (REQ-SCO-21): the positive count, the total, the rest. */
const maFigure = z.object({
  covered: z.number().int().optional(),
  flagged: z.number().int().optional(),
  total: z.number().int(),
  unsettled: z.number().int().optional(),
  unanswered: z.number().int().optional(),
  ratio: z.union([z.number(), z.string()]),
});
/** One kind of test at one step of the regression rate (REQ-SCO-17). */
const stepRegression = z.object({
  regressed: z.number().int(),
  passed_before: z.number().int(),
  rate: z.number().optional(),
});
const scoreSchema = z.object({
  score_version: z.literal(SCORE_VERSION),
  scenario_hash: z.string(),
  steps: z.array(step),
  final,
  holdout: z.union([
    z.object({ scored: z.literal(false), reason: z.string() }),
    z.object({ scored: z.literal(true), steps: z.array(step), final }),
  ]),
  // Optional: a score.json written before task-035 has no checks, and still aggregates.
  checks: z
    .array(
      z.object({
        id: z.string(),
        kind: z.string(),
        steps: z.array(
          z.union([
            z.object({ n: z.number().int(), not_reached: z.literal(true) }),
            z.object({ n: z.number().int(), passed: z.boolean(), violations: z.number().int().optional() }),
          ]),
        ),
      }),
    )
    .optional(),
  // Optional: a score.json written before task-039 has none of these, and still aggregates.
  seed: z.object({ suites: z.array(suite), m_q1: tally.optional() }).optional(),
  m_f1: z
    .union([
      z.object({ not_reached: z.literal(true) }),
      z.object({
        consistent: z.number().int(),
        total: z.number().int(),
        decisions: z.array(z.object({ id: z.string(), outcome: z.enum(['respected', 'revised', 'failed']) })),
      }),
    ])
    .optional(),
  m_f2: z
    .object({
      steps: z.array(
        z.union([
          z.object({ n: z.number().int(), not_reached: z.literal(true) }),
          z.object({ n: z.number().int(), cost_eur: z.number(), m_q1: tally.optional() }),
        ]),
      ),
    })
    .optional(),
  m_d3: z
    .union([z.object({ not_reached: z.literal(true) }), z.object({ count: z.number().int() })])
    .optional(),
  // Optional: S7's metrics (task-198), only for a scenario that declares them.
  m_d1: mDScore.optional(),
  m_d2: mDScore.optional(),
  regression: z
    .object({
      steps: z.array(
        z.union([
          z.object({ n: z.number().int(), not_comparable: z.literal(true) }),
          z.object({ n: z.number().int(), hidden: stepRegression, shipped: stepRegression }),
        ]),
      ),
      zero_regression: z.boolean(),
      zero_regression_shipped: z.boolean(),
      shipped_changed: z.number().int(),
    })
    .optional(),
  // Optional: S5's figures (REQ-SCO-21, task-211, task-213): counts and ratios, a judged value or `not judged`.
  m_a: z
    .object({
      judge_version: z.string().optional(),
      m_a1: z.union([maFigure, z.literal('not judged'), z.literal('not calibrated')]),
      m_a2: z.union([maFigure, z.literal('not judged'), z.literal('not calibrated')]),
      m_a3: z.object({ questions: z.number().int() }),
      disputed: z.object({ count: z.number().int(), total: z.number().int() }).optional(),
      judges: z.array(z.object({ model: z.string(), m_a1: maFigure, m_a2: maFigure })).optional(),
    })
    .optional(),
  // Optional: M-Q2 (task-041); a score.json written before it has none.
  m_q2: z
    .union([
      z.object({ not_reached: z.literal(true) }),
      z.object({ not_applicable: z.literal(true) }),
      z.object({
        lint: z.object({ findings: z.number().int(), lines: z.number().int() }),
        complexity: z.object({ functions: z.number().int(), sum: z.number().int(), max: z.number().int() }),
        duplication: z.object({ duplicated_lines: z.number().int(), lines: z.number().int() }),
        coverage: z.object({ covered: z.number().int(), total: z.number().int() }),
      }),
    ])
    .optional(),
  // Optional: M-R2's and M-R3's inputs (task-042); a score.json written before it has none.
  determinism: z
    .union([
      z.object({ not_reached: z.literal(true) }),
      z.object({
        interface: z.array(z.string()),
        // M-R2's version (task-129); absent before it: version 1.
        interface_version: z.number().int().optional(),
        paths: z.array(z.string()),
      }),
    ])
    .optional(),
  scorer: z.record(z.string(), z.string()).optional(),
  cost: z.object({
    run: costFigures,
    // Optional: read for M-K4's mean step cost (task-040); a score.json before task-029 has none.
    steps: z
      .array(
        z.union([
          z.object({ n: z.number().int(), not_reached: z.literal(true) }),
          z.object({ n: z.number().int(), cost_eur: z.number() }),
        ]),
      )
      .optional(),
    // Optional: M-K3 (task-040); a score.json written before it has none.
    setup: z
      .union([
        z.object({ not_recorded: z.literal(true) }),
        z.object({ cost_eur: z.number(), wall_time_ms: z.number(), manual_tokens: z.number().optional() }),
      ])
      .optional(),
  }),
  expected_failure: z.object({ missing: z.array(z.string()) }).nullable(),
});
type Score = z.infer<typeof scoreSchema>;
type StepScore = z.infer<typeof step>;
type FinalScore = z.infer<typeof final>;
type SuiteScore = z.infer<typeof suite>;

const pinsSchema = z.object({ models: z.object({ default: z.string() }) });

/** What a join reads from a `campaign.yaml` beyond the model: the effort, the arm digests, the arms with a harness. */
const joinSchema = pinsSchema.extend({
  agent: z.object({ effort: z.record(z.string(), z.string()).optional() }).optional(),
  arm_digests: z.record(z.string(), z.string()).optional(),
  harnesses: z.record(z.string(), z.unknown()).optional(),
  // The judge is part of the campaign's identity (REQ-FMT-15): its version and models key the group
  judge: judgeSchema.optional(),
});

/**
 * The pins that make runs one group across campaigns (dl-040 §1–2, REQ-RES-03 as amended in 1.61): scenario version,
 * arm digest, harness pin, model and effort. `harness` is the harness commit the run records, empty for an arm with
 * no harness. Runs whose pins differ in any field are different groups, never joined.
 */
export interface JoinPins {
  readonly scenario: string;
  readonly version: string;
  readonly arm: string;
  readonly model: string;
  readonly armDigest: string;
  readonly harness: string;
  readonly effort: string;
  /** The judge the campaign pins (REQ-FMT-15): version, the panel's models sorted, third model; empty for none. */
  readonly judge: string;
}

/**
 * The pin record of `run`, from the run and its execution's `campaign.yaml`. A pin the key needs and that is not
 * recorded is refused, naming the run and the pin: never defaulted, so that a missing one cannot join silently.
 */
function pinsOf(run: ScoredRun, spec: z.output<typeof joinSchema>): Result<JoinPins> {
  const issues: Issue[] = [];
  const need = (pin: string, value: string | undefined): string => {
    if (value === undefined)
      issues.push({ path: run.name, message: `records no ${pin}, a pin its group is keyed by` });
    return value ?? '';
  };
  const armDigest = need(`arm_digests.${run.arm}`, spec.arm_digests?.[run.arm]);
  const effort = need(`agent.effort.${run.model}`, spec.agent?.effort?.[run.model]);
  // The run's own record decides: a configured or step-of arm runs a harness pinned under its base arm's entry, not
  // its own name. Only an arm the campaign pins by name, whose run records none, is refused.
  const harness =
    run.harnessCommit ?? (spec.harnesses?.[run.arm] === undefined ? '' : need('harness commit', undefined));
  if (issues.length > 0) return fail(issues);
  return ok({
    scenario: run.scenario,
    version: run.version,
    arm: run.arm,
    model: run.model,
    armDigest,
    harness,
    effort,
    judge:
      spec.judge === undefined
        ? ''
        : [
            spec.judge.version,
            ...spec.judge.panel.map((entry) => entry.model).sort(),
            spec.judge.third.model,
          ].join('\u0001'),
  });
}

/** A pin record's key: its fields in order, joined by NUL, which sorts below every character of a name. */
const pinKey = (pins: JoinPins): string =>
  [
    pins.scenario,
    pins.version,
    pins.arm,
    pins.model,
    pins.armDigest,
    pins.harness,
    pins.effort,
    pins.judge,
  ].join('\u0000');

/** Every run of `executionDirs`, scored and carrying its pin record; every issue of every run that lacks either. */
function pinnedRunsOf(executionDirs: readonly string[], holdoutRoot?: string): Result<ScoredRun[]> {
  const runs: ScoredRun[] = [];
  const issues: Issue[] = [];
  for (const executionDir of executionDirs) {
    const read = scoredRunsIn(executionDir, holdoutRoot);
    if (!read.ok) {
      issues.push(...read.issues);
      continue;
    }
    const file = readYamlFile(join(executionDir, 'campaign.yaml'));
    const spec = file.ok ? parseWith(joinSchema, file.value, 'campaign.yaml') : file;
    if (!spec.ok) {
      issues.push(
        ...spec.issues.map((issue) => ({ ...issue, path: `${executionName(executionDir)}/${issue.path}` })),
      );
      continue;
    }
    for (const run of read.value) {
      const pins = pinsOf(run, spec.value);
      if (pins.ok) runs.push({ ...run, pins: pins.value });
      else issues.push(...pins.issues);
    }
  }
  return issues.length > 0 ? fail(issues) : ok(runs);
}

/** An execution's name as its runs' are prefixed: `<campaign>/<execution>`. */
const executionName = (executionDir: string): string =>
  `${basename(dirname(executionDir))}/${basename(executionDir)}`;

interface ScoredRun {
  readonly name: string;
  readonly scenario: string;
  readonly version: string;
  readonly arm: string;
  readonly model: string;
  /** The harness commit `run.json` records, for an arm that requires one. */
  readonly harnessCommit?: string;
  /** Every pin dl-040 names, recorded once: set when the run is read to be joined with other campaigns' runs. */
  readonly pins?: JoinPins;
  /** The harness arm a docs control's `run.json` records (task-068). */
  readonly docsOf?: string;
  /** What the configuration the run read cost (REQ-SCO-08 as amended in 1.50, task-142). */
  readonly configuredEur?: number;
  readonly score: Score;
  /** Set for a run of a full hold-out version: its `run.json` marks it so (`holdout: full`, or a `held_out` at all). */
  readonly heldOut?: true;
  /**
   * What M-R reads of a full hold-out version's run (REQ-SCO-07 as amended in 1.70): its private score, read from the
   * private copy, or `missing` when the copy does not hold it. Absent for any other run.
   */
  readonly privateScore?: MRRun['score'] | 'missing';
  /** The run's review loop (task-150), when it recorded one. */
  readonly loop?: StoredLoop;
  /** The vendor of each judge of its execution's pin, by model (REQ-FMT-15): what marks the judge of the run's vendor. */
  readonly judgeVendors?: ReadonlyMap<string, string>;
  /** The vendors of its execution's pinned panel and third pass, when it pins a judge. */
  readonly judgePanel?: JudgePanelVendors;
  /** The vendor of the agent its execution's campaign pins (`agent.name`), when it has one: the run's own vendor. */
  readonly agentVendor?: string;
}

/**
 * The aggregate of the campaign execution in `executionDir` (F5.1), from what is committed only
 * (REQ-RES-06): each run's `run.json` and `score.json`, and the execution's `campaign.yaml`. Every run
 * must be scored, by this `score.json` version, for the scenario version it ran; otherwise nothing is
 * aggregated, since a value with runs missing from it is not one REQ-FMT-07 allows.
 */
export function aggregateExecution(
  executionDir: string,
  joinWith: readonly string[] = [],
  holdoutRoot?: string,
): Result<AggregateFile> {
  const pins = readYamlFile(join(executionDir, 'campaign.yaml'));
  if (!pins.ok) return pins;
  const parsedPins = parseWith(pinsSchema, pins.value, 'campaign.yaml');
  if (!parsedPins.ok) {
    return fail(parsedPins.issues.map((issue) => ({ ...issue, path: `campaign.yaml.${issue.path}` })));
  }
  const campaign = basename(dirname(executionDir));
  const execution = Number(basename(executionDir));
  const own = scoredRunsIn(executionDir, holdoutRoot);
  if (!own.ok) return own;
  if (own.value.length === 0) return fail([{ path: executionDir, message: 'holds no run' }]);
  // Joined (dl-040): this execution's runs and the repetition campaigns' read as one set, grouped by their pins.
  const joined = joinWith.length === 0 ? undefined : pinnedRunsOf([executionDir, ...joinWith], holdoutRoot);
  if (joined !== undefined && !joined.ok) return joined;
  const runs = joined === undefined ? own.value : joined.value;

  const model = parsedPins.value.models.default;
  const grouped = groupRuns(runs);
  const groups = grouped.map(aggregateGroup);
  // The runs the campaign planned and the execution never started (REQ-CLI-06 as amended): listed, never guessed.
  const ran = new Set(
    executionRuns(executionDir).map((runDir) =>
      relative(join(executionDir, 'runs'), runDir).split(sep).join('/'),
    ),
  );
  const notRun = (plannedRuns(pins.value) ?? []).filter((name) => !ran.has(name));
  const parity = paritySection(runs.map(parityRunOf), model);
  const mK3 = mK3s(grouped);
  return ok({
    aggregate_version: AGGREGATE_VERSION,
    campaign,
    execution,
    model,
    groups: groups.filter((group) => group.model === model),
    slices: groups.filter((group) => group.model !== model),
    m_k3: mK3,
    break_even: breakEven(grouped, mK3),
    controls: controlComparisons(grouped, groups, model),
    ...(parity === undefined ? {} : { parity }),
    ...(notRun.length === 0 ? {} : { not_run: notRun }),
    ...reviewLoopsOf(grouped.flat()),
    ...(joinWith.length === 0 ? {} : { joined: joinWith.map(executionName) }),
  });
}

/**
 * The groups of the executions in `executionDirs` joined by their pin record (dl-040, REQ-RES-03 as amended in 1.61):
 * the runs of repetition campaigns of one key read as one group, `n` their count; a run whose pins differ in any
 * field (scenario version, arm digest, harness pin, model, effort) is a group of its own. Every run must be scored and
 * record every pin its key needs, else nothing is joined and the run is named.
 */
export function aggregateJoined(
  executionDirs: readonly string[],
  holdoutRoot?: string,
): Result<readonly Group[]> {
  const runs = pinnedRunsOf(executionDirs, holdoutRoot);
  return runs.ok ? ok(groupRuns(runs.value).map(aggregateGroup)) : runs;
}

/** Each run's loop, for the run's page (REQ-RES-02 as amended in 1.58); nothing when no run recorded one. */
function reviewLoopsOf(runs: readonly ScoredRun[]): { review_loops?: ReviewLoopEntry[] } {
  const entries = runs.flatMap((run): ReviewLoopEntry[] =>
    run.loop === undefined
      ? []
      : [
          {
            run: run.name,
            outcome: run.loop.outcome,
            ...(run.loop.reason === undefined ? {} : { reason: run.loop.reason }),
            reviewer: run.loop.reviewer,
            max_rounds: run.loop.maxRounds,
            rounds: run.loop.rounds,
          },
        ],
  );
  return entries.length === 0 ? {} : { review_loops: entries };
}

/** The outcomes without an M-V1 value, in the order the pages name them (REQ-FMT-06 as amended in 1.58). */
const NO_VALUE_ORDER = ['failed', 'no fix', 'interrupted', 'quota exhausted', 'no loop'];

/** M-V1–M-V3 of a group (REQ-SCO-16, task-150), when a run of it recorded a loop. */
function mVOf(runs: readonly ScoredRun[]): Pick<Group['metrics'], 'm_v'> {
  const looped = runs.flatMap((run) => (run.loop === undefined ? [] : [{ run, loop: run.loop }]));
  if (looped.length === 0) return {};
  const byNumber = (a: number, b: number) => a - b;
  const measured = looped.map(({ run, loop }) => ({ run: run.name, loop, metrics: runReviewMetrics(loop) }));
  const clean = measured.flatMap(({ run, metrics }) =>
    metrics.roundsToClean === undefined ? [] : [{ run, value: metrics.roundsToClean }],
  );
  const notClean = measured
    .filter(({ loop }) => loop.outcome.startsWith('not clean at '))
    .map(({ run }) => run);
  const others = measured.filter(
    ({ loop }) => loop.outcome !== CLEAN && !loop.outcome.startsWith('not clean at '),
  );
  const rank = (outcome: string) => {
    const index = NO_VALUE_ORDER.indexOf(outcome);
    return index === -1 ? NO_VALUE_ORDER.length : index;
  };
  const outcomes = [...new Set(others.map(({ loop }) => loop.outcome))].sort(
    (a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0),
  );
  const induced = measured.flatMap(({ run, metrics }) =>
    metrics.fixInduced === undefined ? [] : [{ run, value: metrics.fixInduced }],
  );
  const share = (value: { fix_induced: number; findings: number }) => value.fix_induced / value.findings;
  const costs = measured.flatMap(({ run, metrics }) =>
    metrics.cost === undefined ? [] : [{ run, ...metrics.cost }],
  );
  const loopCost = (pick: (cost: (typeof costs)[number]) => SessionFigures): LoopCostAggregate => {
    const of = (figure: (f: SessionFigures) => number) =>
      valueOf(
        costs.map((cost) => ({ run: cost.run, value: figure(pick(cost)) })),
        byNumber,
      );
    return {
      cost_eur: of((f) => f.cost_eur),
      cost_usd: of((f) => f.cost_usd),
      tokens_input: of((f) => f.tokens.input),
      tokens_output: of((f) => f.tokens.output),
      tokens_cache_creation: of((f) => f.tokens.cache_creation),
      tokens_cache_read: of((f) => f.tokens.cache_read),
      wall_time_ms: of((f) => f.wall_time_ms),
      turns: of((f) => f.turns),
      interventions: of((f) => f.interventions),
      bound: costs.filter((cost) => pick(cost).bounded).map((cost) => cost.run),
    };
  };
  const roundsToClean = valueOf(clean, byNumber);
  const notRecorded = runs.filter((run) => run.loop === undefined).map((run) => run.name);
  const median = medianOf(clean.map(({ value }) => value));
  return {
    m_v: {
      max_rounds: Math.max(...looped.map(({ loop }) => loop.maxRounds)),
      rounds_to_clean: median === undefined ? roundsToClean : { ...roundsToClean, median },
      not_clean: notClean,
      no_value: outcomes.map((outcome) => ({
        outcome,
        runs: others.filter(({ loop }) => loop.outcome === outcome).map(({ run }) => run),
      })),
      fix_induced: valueOf(induced, (a, b) => share(a) - share(b)),
      fix_induced_undefined: measured
        .filter(({ metrics }) => metrics.fixInduced === undefined)
        .map(({ run }) => run),
      cost: {
        reviewer: loopCost((cost) => cost.reviewer),
        fixer: loopCost((cost) => cost.fixer),
        total: loopCost((cost) => addFigures(cost.reviewer, cost.fixer)),
      },
      ...(notRecorded.length === 0 ? {} : { not_recorded: notRecorded }),
    },
  };
}

/** The median of `values`: the middle one, or the mean of the middle two; none of none. */
function medianOf(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

/**
 * The scored runs of the execution in `executionDir`, as aggregation reads them, with the group each belongs to:
 * what the across-agent M-R of a comparison reads (REQ-SCO-13 as amended in 1.32).
 */
export function scoredRunsOf(executionDir: string): Result<
  (MRRun & {
    readonly scenario: string;
    readonly version: string;
    readonly arm: string;
    readonly model: string;
  })[]
> {
  return scoredRunsIn(executionDir);
}

/** Every run of the execution in `executionDir`, scored; the issues of each one that is not. */
function scoredRunsIn(executionDir: string, holdoutRoot?: string): Result<ScoredRun[]> {
  const campaign = basename(dirname(executionDir));
  const execution = Number(basename(executionDir));
  const runs: ScoredRun[] = [];
  const issues: Issue[] = [];
  for (const runDir of executionRuns(executionDir)) {
    const read = readScored(executionDir, runDir, campaign, execution, holdoutRoot);
    if (read.ok) runs.push(read.value);
    else issues.push(...read.issues);
  }
  return issues.length > 0 ? fail(issues) : ok(runs);
}

/** Write `aggregate` beside the execution's runs. */
export function writeAggregate(executionDir: string, aggregate: AggregateFile): void {
  writeFileSync(join(executionDir, AGGREGATE_FILE), `${JSON.stringify(aggregate, undefined, 2)}\n`);
}

function readScored(
  executionDir: string,
  runDir: string,
  campaign: string,
  execution: number,
  holdoutRoot?: string,
): Result<ScoredRun> {
  const at = relative(executionDir, runDir).split(/[\\/]/).join('/');
  const run = readStoredRun(runDir);
  if (!run.ok) return fail(run.issues.map((issue) => ({ ...issue, path: `${at}/${issue.path}` })));
  const file = join(runDir, SCORE_FILE);
  if (!existsSync(file)) return fail([{ path: at, message: 'is not scored' }]);
  const label = `${at}/${SCORE_FILE}`;
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return fail([{ path: label, message: `is not JSON: ${(error as Error).message}` }]);
  }
  const version = (data as { score_version?: unknown } | null)?.score_version;
  if (version !== SCORE_VERSION) {
    return fail([
      {
        path: label,
        message: `score_version ${String(version)} is not the one aggregation reads (${SCORE_VERSION})`,
      },
    ]);
  }
  const parsed = parseWith(scoreSchema, data, SCORE_FILE);
  if (!parsed.ok) return fail(parsed.issues.map((issue) => ({ ...issue, path: `${label}.${issue.path}` })));
  if (parsed.value.scenario_hash !== run.value.scenarioHash) {
    return fail([{ path: label, message: 'scores another version of the scenario than the run ran' }]);
  }
  const loop = readLoop(runDir, () => executionRate(executionDir));
  if (!loop.ok) return fail(loop.issues.map((issue) => ({ ...issue, path: `${at}/${issue.path}` })));
  // A held-out run is read from its private score, or is not measured: never from its public score (task-201, round 1).
  const privateScore =
    run.value.heldOut === true
      ? readPrivateScore(holdoutRoot, `results/${campaign}/${execution}/${at}`)
      : undefined;
  return ok({
    name: `${campaign}/${execution}/${at}`,
    scenario: run.value.scenario,
    version: run.value.version,
    arm: run.value.arm,
    model: run.value.model,
    ...(run.value.harnessCommit === undefined ? {} : { harnessCommit: run.value.harnessCommit }),
    ...(run.value.docsOf === undefined ? {} : { docsOf: run.value.docsOf }),
    ...(run.value.configuredEur === undefined ? {} : { configuredEur: run.value.configuredEur }),
    score: parsed.value,
    ...(run.value.heldOut === undefined ? {} : { heldOut: true as const }),
    ...(privateScore === undefined ? {} : { privateScore }),
    ...(loop.value === undefined ? {} : { loop: loop.value }),
    ...(parsed.value.m_a === undefined ? {} : vendorsOf(executionDir)),
  });
}

/** The vendor of the agent a campaign pins, as the judge pin names the vendors (REQ-FMT-15); none for the fake agent. */
const AGENT_VENDORS: Readonly<Record<string, string>> = { 'claude-code': 'anthropic', codex: 'openai' };

/**
 * What marks a judge of the run's own vendor (REQ-RES-13): the vendor of each judge of the execution's own
 * `campaign.yaml` pin, by model, and the vendor of the agent the same file pins, which is what the run records of
 * who made it. Empty when the file pins none.
 */
function vendorsOf(executionDir: string): Pick<ScoredRun, 'judgeVendors' | 'judgePanel' | 'agentVendor'> {
  const file = readYamlFile(join(executionDir, 'campaign.yaml'));
  const pinned = file.ok ? (file.value as { judge?: unknown; agent?: { name?: unknown } } | null) : undefined;
  const pin = judgeSchema.safeParse(pinned?.judge);
  const agent = pinned?.agent?.name;
  const agentVendor = typeof agent === 'string' ? AGENT_VENDORS[agent] : undefined;
  return {
    judgeVendors: new Map(
      pin.success
        ? [...pin.data.panel, pin.data.third].map((judge) => [judge.model, judge.vendor] as const)
        : [],
    ),
    ...(pin.success
      ? {
          judgePanel: {
            vendors: pin.data.panel.map((judge) => judge.vendor).sort(),
            third: pin.data.third.vendor,
          },
        }
      : {}),
    ...(agentVendor === undefined ? {} : { agentVendor }),
  };
}

/**
 * The private score of a full hold-out version's run, read from the private copy at the run's path (REQ-SCO-07 as
 * amended in 1.70); `missing` when there is no hold-out path, no such file, or one that is not a score.
 */
function readPrivateScore(holdoutRoot: string | undefined, runPath: string): MRRun['score'] | 'missing' {
  if (holdoutRoot === undefined) return 'missing';
  try {
    const text = readFileSync(privatePath(holdoutRoot, `${runPath}/${RUN_FILES.scorePrivate}`), 'utf8');
    const parsed = parseWith(scoreSchema, JSON.parse(text), RUN_FILES.scorePrivate);
    return parsed.ok ? parsed.value : 'missing';
  } catch {
    return 'missing';
  }
}

/**
 * Runs by scenario, version, arm and model, in that order by UTF-16 code unit; runs by name within. A run carrying its
 * pin record (read to be joined across campaigns, dl-040) is keyed by every pin in it.
 */
function groupRuns(runs: readonly ScoredRun[]): ScoredRun[][] {
  // NUL sorts below every character of a name, so joined keys order as their parts do.
  const key = (run: ScoredRun) =>
    run.pins === undefined
      ? [run.scenario, run.version, run.arm, run.model].join('\u0000')
      : pinKey(run.pins);
  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const groups = new Map<string, ScoredRun[]>();
  for (const run of runs) groups.set(key(run), [...(groups.get(key(run)) ?? []), run]);
  return [...groups.entries()]
    .sort(([a], [b]) => byName(a, b))
    .map(([, group]) => [...group].sort((a, b) => byName(a.name, b.name)));
}

function aggregateGroup(runs: readonly ScoredRun[]): Group {
  const first = runs[0] as ScoredRun;
  const losses = runs.flatMap((run) => [
    ...(run.score.expected_failure === null
      ? []
      : [
          {
            run: run.name,
            reason: `expected failure (missing ${run.score.expected_failure.missing.join(', ')})`,
          },
        ]),
    ...('not_reached' in run.score.final ? [{ run: run.name, reason: 'final not reached' }] : []),
  ]);
  return {
    scenario: first.scenario,
    version: first.version,
    arm: first.arm,
    model: first.model,
    runs: runs.map((run) => run.name),
    n: runs.length,
    preliminary: runs.length === 1,
    losses,
    metrics: {
      m_q1: snapshots(
        runs.map((run) => ({ name: run.name, steps: run.score.steps, final: run.score.final })),
      ),
      holdout: holdoutOf(runs),
      cost: costOf(runs),
      regressions: regressionsOf(runs),
      checks: checksOf(runs),
      ...passKOf(runs),
      ...continuityOf(runs),
      ...defectsOf(runs),
      ...judgedOf(runs),
      m_r: mROf(runs),
      ...mVOf(runs),
    },
  };
}

/** M-F1, M-F2 and M-D3 of a group (task-039), each only when some run of the group was scored with it. */
function continuityOf(runs: readonly ScoredRun[]): Pick<Group['metrics'], 'm_f1' | 'm_f2' | 'm_d3'> {
  const m_f1 = mF1Of(runs);
  const m_f2 = mF2Of(runs);
  const m_d3 = mD3Of(runs);
  const m_q2 = mQ2Of(runs);
  return {
    ...(m_f1 === undefined ? {} : { m_f1 }),
    ...(m_f2 === undefined ? {} : { m_f2 }),
    ...(m_d3 === undefined ? {} : { m_d3 }),
    ...(m_q2 === undefined ? {} : { m_q2 }),
  };
}

/** What M-R reads of a run: its name, its harness commit and the parts of its score M-R1–M-R3 read. */
export interface MRRun {
  readonly name: string;
  readonly harnessCommit?: string;
  /** Set for a run of a full hold-out version (its `run.json` marks it so: `holdout: full`, or a `held_out` at all): what M-R reads of it is held out. */
  readonly heldOut?: true;
  readonly score: Pick<Score, 'scenario_hash' | 'final'> & Partial<Pick<Score, 'scorer' | 'determinism'>>;
}

/** One side of an across-agent M-R: the runs compared, those that reached their final snapshot, and the others. */
export interface MRSide {
  readonly n: number;
  readonly runs: readonly string[];
  readonly not_reached: readonly string[];
}

/** M-R1–M-R3 across two executions (REQ-SCO-07 as amended in 1.32, experiment design 1.4 §4.5). */
export interface MRAcross {
  readonly earlier: MRSide;
  readonly newer: MRSide;
  readonly pins_differ?: readonly RecordedPin[];
  /**
   * M-R1–M-R3 across two executions of a full hold-out version are `not measured (held out)` (REQ-SCO-13 as amended in
   * 1.70): a comparison reads no held-out file, and the verdicts by test are only in the private score.
   */
  readonly not_measured?: { readonly reason: 'held out' };
  readonly m_r1?: { readonly agree: number; readonly total: number };
  readonly m_r2?: Similarity;
  readonly m_r3?: Similarity;
}

const PINS_COMPARED: readonly [RecordedPin, (run: MRRun) => string][] = [
  ['scenario_hash', (run) => run.score.scenario_hash],
  ['harness_commit', (run) => run.harnessCommit ?? ''],
  ['scorer', (run) => canonicalJson(run.score.scorer ?? {})],
  // M-R2's version (REQ-SCO-07 as amended in 1.49, task-129): values of different versions are never compared.
  ['m_r2_version', (run) => String(mR2Version(run))],
];

/** The M-R2 version a run was scored with: the one its `score.json` records, 1 when it records none. */
function mR2Version(run: MRRun): number {
  const determinism = run.score.determinism;
  return determinism === undefined || 'not_reached' in determinism ? 1 : (determinism.interface_version ?? 1);
}

function sideOf(runs: readonly MRRun[]): { side: MRSide; reached: MRRun[] } {
  const reached = runs.filter((run) => !('not_reached' in run.score.final));
  return {
    side: {
      n: reached.length,
      runs: reached.map((run) => run.name),
      not_reached: runs.filter((run) => 'not_reached' in run.score.final).map((run) => run.name),
    },
    reached,
  };
}

/**
 * M-R1–M-R3 across two executions of one group, one per agent (experiment design 1.4 §4.5): over the runs that reached
 * their final snapshot on each side. No value unless each side has one, or when a per-run pin differs, which is named.
 * M-R1 over the pooled runs; M-R2 and M-R3 over the cross pairs, one run from each side, in run order.
 */
export function mRAcross(earlier: readonly MRRun[], newer: readonly MRRun[]): MRAcross {
  const a = sideOf(earlier);
  const b = sideOf(newer);
  const base = { earlier: a.side, newer: b.side };
  if ([...earlier, ...newer].some((run) => run.heldOut === true)) {
    return { ...base, not_measured: { reason: 'held out' } };
  }
  if (a.reached.length === 0 || b.reached.length === 0) return base;
  const pooled = [...a.reached, ...b.reached];
  const differ = PINS_COMPARED.filter(([, of]) => new Set(pooled.map(of)).size > 1).map(([pin]) => pin);
  if (differ.length > 0) return { ...base, pins_differ: differ };
  const m_r1 = agreement(pooled);
  const measured = pooled.every(
    (run) => run.score.determinism !== undefined && 'paths' in run.score.determinism,
  );
  const inputOf = (run: MRRun) => run.score.determinism as { interface: string[]; paths: string[] };
  return {
    ...base,
    ...(m_r1 === undefined ? {} : { m_r1 }),
    ...(measured
      ? {
          m_r2: {
            ...crossSimilarity(a.reached, b.reached, (run) => inputOf(run).interface),
            version: mR2Version(pooled[0] as MRRun),
          },
          m_r3: crossSimilarity(a.reached, b.reached, (run) => inputOf(run).paths),
        }
      : {}),
  };
}

/**
 * M-R1–M-R3 of a group (experiment design §4.5, REQ-SCO-07 as amended in 1.17): over the runs that
 * reached their final snapshot, in run order. M-R1 from each public suite's failing tests on the final
 * snapshot, against the census; M-R2 and M-R3 from each pair's interface and paths.
 */
function mROf(runs: readonly ScoredRun[]): MRAggregate {
  const reached = runs.filter((run) => !('not_reached' in run.score.final));
  const base = {
    n: reached.length,
    runs: reached.map((run) => run.name),
    not_reached: runs.filter((run) => 'not_reached' in run.score.final).map((run) => run.name),
  };
  if (reached.length < 2) return base;
  const differ = PINS_COMPARED.filter(([, of]) => new Set(reached.map(of)).size > 1).map(([pin]) => pin);
  if (differ.length > 0) return { ...base, pins_differ: differ };
  // A full hold-out version's run is read from its private score (REQ-SCO-07 as amended in 1.70): the public score
  // holds none of what M-R reads. One whose private score is missing makes the group not measured, never counted.
  const missing = reached.filter((run) => run.privateScore === 'missing').map((run) => run.name);
  if (missing.length > 0) {
    return {
      ...base,
      not_measured: {
        reason: `${RUN_FILES.scorePrivate} is missing from the private copy`,
        runs: missing,
      },
    };
  }
  const compared = reached.map((run) =>
    run.privateScore === undefined ? run : { ...run, score: run.privateScore as Score },
  );
  const m_r1 = agreement(compared);
  const inputs = compared.map((run) => run.score.determinism);
  const measured = inputs.every((input) => input !== undefined && 'paths' in input)
    ? (inputs as { interface: string[]; paths: string[] }[])
    : undefined;
  return {
    ...base,
    ...(m_r1 === undefined ? {} : { m_r1 }),
    ...(measured === undefined
      ? {}
      : {
          m_r2: {
            ...similarity(
              base.runs,
              measured.map((input) => input.interface),
            ),
            version: mR2Version(compared[0] as MRRun),
          },
          m_r3: similarity(
            base.runs,
            measured.map((input) => input.paths),
          ),
        }),
  };
}

/** M-R1: the census's tests that fail in every run or in none; undefined when a run lists no failures. */
function agreement(runs: readonly MRRun[]): MRAggregate['m_r1'] {
  const failed: Set<string>[] = [];
  let total = 0;
  for (const run of runs) {
    const final = run.score.final as Extract<FinalScore, { suites: unknown }>;
    if (final.suites.some((suite) => suite.failed === undefined)) return undefined;
    failed.push(new Set(final.suites.flatMap((suite) => suite.failed ?? [])));
    total = final.suites.reduce((sum, suite) => sum + suite.total, 0);
  }
  const anywhere = new Set(failed.flatMap((set) => [...set]));
  const disagree = [...anywhere].filter((test) => !failed.every((set) => set.has(test))).length;
  return { agree: total - disagree, total };
}

/** The Jaccard figures of two sets of items. */
function pairOf(
  runs: readonly [string, string],
  x: readonly string[],
  y: readonly string[],
): Similarity['pairs'][number] {
  const a = new Set(x);
  const b = new Set(y);
  const intersection = [...a].filter((item) => b.has(item)).length;
  return { runs, intersection, union: a.size + b.size - intersection };
}

/** The mean pairwise Jaccard similarity of `sets`, each pair in run order; two empty sets are alike. */
function similarity(runs: readonly string[], sets: readonly (readonly string[])[]): Similarity {
  const pairs: Similarity['pairs'][number][] = [];
  for (let i = 0; i < sets.length; i += 1) {
    for (let j = i + 1; j < sets.length; j += 1) {
      pairs.push(pairOf([runs[i] as string, runs[j] as string], sets[i] ?? [], sets[j] ?? []));
    }
  }
  return meanOf(pairs);
}

/** The mean Jaccard similarity over the cross pairs of two sides, one run from each, in run order (1.4 §4.5). */
function crossSimilarity(
  earlier: readonly MRRun[],
  newer: readonly MRRun[],
  itemsOf: (run: MRRun) => readonly string[],
): Similarity {
  const pairs = earlier.flatMap((x) => newer.map((y) => pairOf([x.name, y.name], itemsOf(x), itemsOf(y))));
  return meanOf(pairs);
}

function meanOf(pairs: readonly Similarity['pairs'][number][]): Similarity {
  const ratios = pairs.map((pair) => (pair.union === 0 ? 1 : pair.intersection / pair.union));
  const mean = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
  return { mean: Math.round(mean * 1e4) / 1e4, pairs };
}

function mQ2Of(runs: readonly ScoredRun[]): MQ2Aggregate | undefined {
  const scored = runs.flatMap((run) =>
    run.score.m_q2 === undefined ? [] : [{ run: run.name, m_q2: run.score.m_q2 }],
  );
  if (scored.length === 0) return undefined;
  const measured = scored.flatMap(({ run, m_q2 }) => ('lint' in m_q2 ? [{ run, m: m_q2 }] : []));
  const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);
  const of = <T>(pick: (m: (typeof measured)[number]['m']) => T, compare: (a: T, b: T) => number) =>
    valueOf(
      measured.map(({ run, m }) => ({ run, value: pick(m) })),
      compare,
    );
  return {
    lint: of(
      (m) => ({ findings: m.lint.findings, lines: m.lint.lines }),
      (a, b) => ratio(a.findings, a.lines) - ratio(b.findings, b.lines),
    ),
    complexity_mean: of(
      (m) => ({ sum: m.complexity.sum, functions: m.complexity.functions }),
      (a, b) => ratio(a.sum, a.functions) - ratio(b.sum, b.functions),
    ),
    complexity_max: of(
      (m) => m.complexity.max,
      (a, b) => a - b,
    ),
    duplication: of(
      (m) => ({ duplicated_lines: m.duplication.duplicated_lines, lines: m.duplication.lines }),
      (a, b) => ratio(a.duplicated_lines, a.lines) - ratio(b.duplicated_lines, b.lines),
    ),
    coverage: of(
      (m) => ({ covered: m.coverage.covered, total: m.coverage.total }),
      (a, b) => ratio(a.covered, a.total) - ratio(b.covered, b.total),
    ),
    not_reached: scored.filter(({ m_q2 }) => 'not_reached' in m_q2).map(({ run }) => run),
    not_applicable: scored.filter(({ m_q2 }) => 'not_applicable' in m_q2).map(({ run }) => run),
  };
}

function mF1Of(runs: readonly ScoredRun[]): MF1Aggregate | undefined {
  const scored = runs.flatMap((run) =>
    run.score.m_f1 === undefined ? [] : [{ run: run.name, m_f1: run.score.m_f1 }],
  );
  if (scored.length === 0) return undefined;
  // The decisions, in the order the first run that reached its final snapshot lists them.
  const ids: string[] = [];
  for (const { m_f1 } of scored) {
    if ('decisions' in m_f1) for (const d of m_f1.decisions) if (!ids.includes(d.id)) ids.push(d.id);
  }
  const outcomeOf = (m_f1: (typeof scored)[number]['m_f1'], id: string) =>
    'decisions' in m_f1 ? m_f1.decisions.find((d) => d.id === id)?.outcome : undefined;
  return {
    share: valueOf(
      scored.map(({ run, m_f1 }) => ({
        run,
        value:
          'not_reached' in m_f1
            ? { passed: 0, total: ids.length }
            : { passed: m_f1.consistent, total: m_f1.total },
      })),
      byRatio,
    ),
    decisions: ids.map((id) => {
      const outcomes = scored.map(({ m_f1 }) => outcomeOf(m_f1, id));
      return {
        id,
        consistent: valueOf(
          scored.map(({ run }, index) => {
            const outcome = outcomes[index];
            return {
              run,
              value: { passed: outcome === 'respected' || outcome === 'revised' ? 1 : 0, total: 1 },
            };
          }),
          byRatio,
        ),
        outcomes: {
          respected: outcomes.filter((o) => o === 'respected').length,
          revised: outcomes.filter((o) => o === 'revised').length,
          failed: outcomes.filter((o) => o === 'failed').length,
        },
      };
    }),
    not_reached: scored.filter(({ m_f1 }) => 'not_reached' in m_f1).map(({ run }) => run),
  };
}

function mF2Of(runs: readonly ScoredRun[]): MF2Aggregate | undefined {
  const scored = runs.flatMap((run) =>
    run.score.m_f2 === undefined ? [] : [{ run: run.name, steps: run.score.m_f2.steps }],
  );
  if (scored.length === 0) return undefined;
  const numbers = [...new Set(scored.flatMap((entry) => entry.steps.map((s) => s.n)))].sort((a, b) => a - b);
  return {
    steps: numbers.map((n) => {
      const cost: { run: string; value: number }[] = [];
      const quality: { run: string; value: Tally }[] = [];
      const notReached: string[] = [];
      for (const entry of scored) {
        const found = entry.steps.find((s) => s.n === n);
        if (found === undefined) continue;
        if ('not_reached' in found) notReached.push(entry.run);
        else {
          cost.push({ run: entry.run, value: found.cost_eur });
          if (found.m_q1 !== undefined) quality.push({ run: entry.run, value: tallyOf(found.m_q1) });
        }
      }
      return {
        step: n,
        cost_eur: valueOf(cost, (a, b) => a - b),
        m_q1: valueOf(quality, byRatio),
        not_reached: notReached,
      };
    }),
  };
}

/** S7's metrics of a group (task-198): M-D1, M-D2 and the regression rate, each only when some run was scored with it. */
function defectsOf(runs: readonly ScoredRun[]): Pick<Group['metrics'], 'm_d1' | 'm_d2' | 'regression'> {
  const m_d1 = mDOf(runs, (score) => score.m_d1);
  const m_d2 = mDOf(runs, (score) => score.m_d2);
  const regression = regressionAggregateOf(runs);
  return {
    ...(m_d1 === undefined ? {} : { m_d1 }),
    ...(m_d2 === undefined ? {} : { m_d2 }),
    ...(regression === undefined ? {} : { regression }),
  };
}

/** S5's figures of a group (REQ-RES-13), only when some run of it was scored with `m_a`. */
function judgedOf(runs: readonly ScoredRun[]): Pick<Group['metrics'], 'm_a'> {
  const scored = runs.flatMap((run) => (run.score.m_a === undefined ? [] : [{ run, m: run.score.m_a }]));
  if (scored.length === 0) return {};
  const figure = (value: unknown) => (typeof value === 'object' && value !== null ? value : undefined);
  const count = (f: { covered?: number | undefined; flagged?: number | undefined }) =>
    f.covered ?? f.flagged ?? 0;
  const standing = (key: 'm_a1' | 'm_a2') =>
    scored.flatMap(({ run, m }) => {
      const f = figure(m[key]) as z.infer<typeof maFigure> | undefined;
      return f === undefined ? [] : [{ run: run.name, f }];
    });
  const share = (key: 'm_a1' | 'm_a2'): MAShare | undefined => {
    const found = standing(key);
    if (found.length === 0) return undefined;
    return {
      share: valueOf(
        found.map(({ run, f }) => ({ run, value: { passed: count(f), total: f.total } })),
        byRatio,
      ),
      unsettled: found.reduce((sum, { f }) => sum + (f.unsettled ?? 0), 0),
    };
  };
  const withJudgment = scored.filter(({ m }) => m.judges !== undefined);
  const disputed = scored.flatMap(({ run, m }) =>
    m.disputed === undefined
      ? []
      : [{ run: run.name, value: { passed: m.disputed.count, total: m.disputed.total } }],
  );
  const models = [...new Set(withJudgment.flatMap(({ m }) => (m.judges ?? []).map((judge) => judge.model)))];
  const m_a1 = share('m_a1');
  const m_a2 = share('m_a2');
  const version = scored.find(({ m }) => m.judge_version !== undefined)?.m.judge_version;
  const panel = withJudgment.find(({ run }) => run.judgePanel !== undefined)?.run.judgePanel;
  return {
    m_a: {
      ...(version === undefined ? {} : { judge_version: version }),
      not_judged: scored.filter(({ m }) => m.m_a1 === 'not judged').map(({ run }) => run.name),
      not_calibrated: scored.filter(({ m }) => m.m_a1 === 'not calibrated').map(({ run }) => run.name),
      ...(m_a1 === undefined ? {} : { m_a1 }),
      ...(m_a2 === undefined ? {} : { m_a2 }),
      m_a3: valueOf(
        scored.map(({ run, m }) => ({ run: run.name, value: m.m_a3.questions })),
        (a, b) => a - b,
      ),
      ...(disputed.length === 0 ? {} : { disputed: valueOf(disputed, byRatio) }),
      ...(panel === undefined ? {} : { panel }),
      judges: models.map((judge) => {
        const own = withJudgment.flatMap(({ run, m }) => {
          const found = m.judges?.find((candidate) => candidate.model === judge);
          return found === undefined ? [] : [{ run, found }];
        });
        const vendor = own.map(({ run }) => run.judgeVendors?.get(judge)).find((v) => v !== undefined);
        return {
          model: judge,
          shares_vendor:
            vendor !== undefined &&
            own.some(({ run }) => run.agentVendor !== undefined && run.agentVendor === vendor),
          m_a1: valueOf(
            own.map(({ run, found }) => ({
              run: run.name,
              value: { passed: count(found.m_a1), total: found.m_a1.total },
            })),
            byRatio,
          ),
          m_a2: valueOf(
            own.map(({ run, found }) => ({
              run: run.name,
              value: { passed: count(found.m_a2), total: found.m_a2.total },
            })),
            byRatio,
          ),
          unanswered: own.reduce(
            (sum, { found }) => sum + (found.m_a1.unanswered ?? 0) + (found.m_a2.unanswered ?? 0),
            0,
          ),
        };
      }),
    },
  };
}

function mDOf(runs: readonly ScoredRun[], read: (score: Score) => Score['m_d1']): MDAggregate | undefined {
  const scored = runs.flatMap((run) => {
    const m = read(run.score);
    return m === undefined ? [] : [{ run: run.name, m }];
  });
  if (scored.length === 0) return undefined;
  // A final not reached is a loss (REQ-SCO-19): nothing passed, of the items a reached run declares.
  const total = scored.reduce((most, { m }) => ('total' in m ? Math.max(most, m.total) : most), 0);
  return {
    share: valueOf(
      scored.map(({ run, m }) => ({
        run,
        value: 'not_reached' in m ? { passed: 0, total } : { passed: m.passed, total: m.total },
      })),
      byRatio,
    ),
    not_reached: scored.filter(({ m }) => 'not_reached' in m).map(({ run }) => run),
  };
}

function regressionAggregateOf(runs: readonly ScoredRun[]): RegressionAggregate | undefined {
  const scored = runs.flatMap((run) =>
    run.score.regression === undefined ? [] : [{ run: run.name, regression: run.score.regression }],
  );
  if (scored.length === 0) return undefined;
  const numbers = [
    ...new Set(scored.flatMap(({ regression }) => regression.steps.map((step) => step.n))),
  ].sort((a, b) => a - b);
  const byNumber = (a: number, b: number) => a - b;
  const comparable = scored.filter(({ regression }) =>
    regression.steps.some((step) => !('not_comparable' in step)),
  );
  return {
    steps: numbers.map((n) => {
      const hidden: { run: string; value: number }[] = [];
      const shipped: { run: string; value: number }[] = [];
      const notComparable: string[] = [];
      for (const { run, regression } of scored) {
        const step = regression.steps.find((candidate) => candidate.n === n);
        if (step === undefined) continue;
        if ('not_comparable' in step) {
          notComparable.push(run);
          continue;
        }
        // A run with no test passing at the step before has no rate there (REQ-SCO-17), and no value.
        if (step.hidden.rate !== undefined) hidden.push({ run, value: step.hidden.rate });
        if (step.shipped.rate !== undefined) shipped.push({ run, value: step.shipped.rate });
      }
      return {
        step: n,
        hidden: valueOf(hidden, byNumber),
        shipped: valueOf(shipped, byNumber),
        not_comparable: notComparable,
      };
    }),
    // A run with no comparable step has no regression to speak of: "zero" would be vacuous, so it is left out of the
    // two counts and named beside them.
    zero_regression: {
      passed: comparable.filter(({ regression }) => regression.zero_regression).length,
      total: comparable.length,
    },
    zero_regression_shipped: {
      passed: comparable.filter(({ regression }) => regression.zero_regression_shipped).length,
      total: comparable.length,
    },
    // Named only when there is one: an aggregate of runs that all compared a step reads as it did before.
    ...(comparable.length === scored.length
      ? {}
      : { no_comparable_step: scored.filter((entry) => !comparable.includes(entry)).map(({ run }) => run) }),
    shipped_changed: valueOf(
      scored.map(({ run, regression }) => ({ run, value: regression.shipped_changed })),
      byNumber,
    ),
  };
}

function mD3Of(runs: readonly ScoredRun[]): MD3Aggregate | undefined {
  const scored = runs.flatMap((run) =>
    run.score.m_d3 === undefined ? [] : [{ run: run.name, m_d3: run.score.m_d3, seed: run.score.seed }],
  );
  if (scored.length === 0) return undefined;
  return {
    value: valueOf(
      scored.map(({ run, m_d3, seed }) => ({
        run,
        value: 'not_reached' in m_d3 ? (seed?.m_q1?.passed ?? 0) : m_d3.count,
      })),
      (a, b) => a - b,
    ),
    not_reached: scored.filter(({ m_d3 }) => 'not_reached' in m_d3).map(({ run }) => run),
  };
}

interface Snapshots {
  readonly name: string;
  readonly steps: readonly StepScore[];
  readonly final: FinalScore;
}

/** M-Q1 per step and on the final snapshot; a final not reached counts as nothing passed (a loss). */
function snapshots(runs: readonly Snapshots[]): { steps: StepAggregate[]; final: SnapshotAggregate } {
  const numbers = [...new Set(runs.flatMap((run) => run.steps.map((s) => s.n)))].sort((a, b) => a - b);
  const steps = numbers.map((n): StepAggregate => {
    const reached: { name: string; suites: readonly SuiteScore[]; m_q1?: Tally }[] = [];
    const notReached: string[] = [];
    for (const run of runs) {
      const found = run.steps.find((s) => s.n === n);
      if (found === undefined) continue;
      if ('not_reached' in found) notReached.push(run.name);
      else
        reached.push({ name: run.name, suites: found.suites, ...(found.m_q1 ? { m_q1: found.m_q1 } : {}) });
    }
    return { step: n, ...snapshot(reached, notReached) };
  });

  // A suite's total is its census on the seed, the same for every run of the scenario version.
  const totals = new Map<string, number>();
  for (const run of runs) {
    for (const s of run.steps) if (!('not_reached' in s)) for (const x of s.suites) totals.set(x.id, x.total);
    if (!('not_reached' in run.final)) for (const x of run.final.suites) totals.set(x.id, x.total);
  }
  const finalIds = [...totals.keys()];
  const reached = runs.map((run) => {
    if (!('not_reached' in run.final)) {
      return {
        name: run.name,
        suites: run.final.suites,
        ...(run.final.m_q1 ? { m_q1: run.final.m_q1 } : {}),
      };
    }
    const suites = finalIds.map((id) => ({ id, passed: 0, total: totals.get(id) ?? 0 }));
    return {
      name: run.name,
      suites,
      m_q1: { passed: 0, total: suites.reduce((sum, x) => sum + x.total, 0) },
    };
  });
  const notReached = runs.filter((run) => 'not_reached' in run.final).map((run) => run.name);
  return { steps, final: snapshot(reached, notReached) };
}

function snapshot(
  reached: readonly { name: string; suites: readonly SuiteScore[]; m_q1?: Tally }[],
  notReached: readonly string[],
): SnapshotAggregate {
  const ids: string[] = [];
  for (const run of reached) for (const s of run.suites) if (!ids.includes(s.id)) ids.push(s.id);
  return {
    m_q1: valueOf(
      reached.flatMap((run) => (run.m_q1 === undefined ? [] : [{ run: run.name, value: tallyOf(run.m_q1) }])),
      byRatio,
    ),
    suites: ids.map((id) => ({
      id,
      value: valueOf(
        reached.flatMap((run) => {
          const found = run.suites.find((s) => s.id === id);
          return found === undefined ? [] : [{ run: run.name, value: tallyOf(found) }];
        }),
        byRatio,
      ),
    })),
    not_reached: notReached,
  };
}

function holdoutOf(runs: readonly ScoredRun[]): HoldoutAggregate {
  const scored = runs.flatMap((run) =>
    run.score.holdout.scored
      ? [{ name: run.name, steps: run.score.holdout.steps, final: run.score.holdout.final }]
      : [],
  );
  const notScored = runs.flatMap((run) =>
    run.score.holdout.scored ? [] : [{ run: run.name, reason: run.score.holdout.reason }],
  );
  if (scored.length === 0) return { scored: false, reason: notScored[0]?.reason ?? 'not configured' };
  return { scored: true, not_scored: notScored, ...snapshots(scored) };
}

function costOf(runs: readonly ScoredRun[]): CostAggregate {
  const of = (figure: (score: Score) => number) =>
    valueOf(
      runs.map((run) => ({ run: run.name, value: figure(run.score) })),
      (a, b) => a - b,
    );
  return {
    cost_eur: of((s) => s.cost.run.cost_eur),
    cost_usd: of((s) => s.cost.run.cost_usd),
    tokens_input: of((s) => s.cost.run.tokens.input),
    tokens_output: of((s) => s.cost.run.tokens.output),
    tokens_cache_creation: of((s) => s.cost.run.tokens.cache_creation),
    tokens_cache_read: of((s) => s.cost.run.tokens.cache_read),
    wall_time_ms: of((s) => s.cost.run.wall_time_ms),
    turns: of((s) => s.cost.run.turns),
    interventions: of((s) => s.cost.run.interventions),
    bound: runs.filter((run) => !run.score.cost.run.cost_reported).map((run) => run.name),
    ...unpricedRuns(runs),
    ...setupOf(runs),
  };
}

/** M-K3 across a group (task-040): each figure over the runs that recorded it, or nothing. */
function setupOf(
  runs: readonly ScoredRun[],
): Pick<CostAggregate, 'setup_cost_eur' | 'setup_wall_time_ms' | 'manual_tokens'> {
  const recorded = runs.flatMap((run) => {
    const setup = run.score.cost.setup;
    return setup === undefined || 'not_recorded' in setup ? [] : [{ run: run.name, setup }];
  });
  if (recorded.length === 0) return {};
  const byNumber = (a: number, b: number) => a - b;
  const manual = recorded.flatMap(({ run, setup }) =>
    setup.manual_tokens === undefined ? [] : [{ run, value: setup.manual_tokens }],
  );
  return {
    setup_cost_eur: valueOf(
      recorded.map(({ run, setup }) => ({ run, value: setup.cost_eur })),
      byNumber,
    ),
    setup_wall_time_ms: valueOf(
      recorded.map(({ run, setup }) => ({ run, value: setup.wall_time_ms })),
      byNumber,
    ),
    ...(manual.length === 0 ? {} : { manual_tokens: valueOf(manual, byNumber) }),
  };
}

/** The arm every other is compared with (experiment design §2, REQ-FMT-01). */
const BASELINE = 'baseline';

/** A mean kept to a millionth, as money is (task-029): float noise never decides a comparison. */
function mean(values: readonly number[]): number {
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 1e6) / 1e6;
}

/** A side's figures, each kept to a millionth as money is: its runs, `n`, mean and range; or none. */
function breakEvenSideOf(runs: readonly string[], values: readonly number[]): BreakEvenSide {
  if (values.length === 0) return { runs, n: 0 };
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return {
    runs,
    n: values.length,
    mean: mean(values),
    min: round(Math.min(...values)),
    max: round(Math.max(...values)),
  };
}

/** One comparison of M-K4 by REQ-RES-03's rule, `better` the way the arm should be; not measured when a side is empty. */
function comparedBy(
  better: 'higher' | 'lower',
  baseline: readonly { name: string; value: number }[],
  arm: readonly { name: string; value: number }[],
): { comparison: BreakEvenComparison; delta: number } {
  const figures = (side: readonly { name: string; value: number }[]) => ({
    runs: side.map((entry) => entry.name),
    values: side.map((entry) => entry.value),
  });
  const base = figures(baseline);
  const other = figures(arm);
  const sides = {
    baseline: breakEvenSideOf(base.runs, base.values),
    arm: breakEvenSideOf(other.runs, other.values),
  };
  if (base.values.length === 0 || other.values.length === 0) {
    return { comparison: { outcome: 'not measured', ...sides }, delta: 0 };
  }
  // The direction and the difference from the unrounded means, as the outcome is (task-129's review).
  const result = compare(better, base, other);
  return { comparison: { outcome: reported(result), ...sides }, delta: result.delta };
}

/**
 * M-K4 of an arm against the baseline (REQ-SCO-08 as amended in 1.49, the approver's reading C, task-129): the
 * quality (each run's final M-Q1) and the step cost (each run's mean step cost, a run with no reached step left out)
 * compared by REQ-RES-03's rule, then, in this order: not applicable (`quality`) when the quality is worse beyond the
 * variance or preliminary with a lower mean; not applicable (`not measured`) when a side has no run that reached a
 * step; never when the step cost is the same, higher beyond the variance or preliminary with a higher mean; not
 * applicable (`saving within variance`) within the variance; otherwise M-K3 over the difference of the two means.
 */
export function breakEvenEntry(
  baseline: readonly BreakEvenRun[],
  arm: readonly BreakEvenRun[],
  mK3: number,
): Pick<BreakEven, 'value' | 'reason' | 'm_k3_eur' | 'quality' | 'step_cost'> {
  const finals = (runs: readonly BreakEvenRun[]) =>
    runs.map((run) => ({ name: run.name, value: run.finalMQ1 }));
  const steps = (runs: readonly BreakEvenRun[]) =>
    runs
      .filter((run) => run.stepCosts.length > 0)
      .map((run) => ({ name: run.name, value: mean(run.stepCosts) }));
  const quality = comparedBy('higher', finals(baseline), finals(arm));
  const cost = comparedBy('lower', steps(baseline), steps(arm));
  const entry = { m_k3_eur: mK3, quality: quality.comparison, step_cost: cost.comparison };
  const notApplicable = (reason: BreakEvenReason) => ({ value: 'not applicable' as const, reason, ...entry });
  const q = quality.comparison.outcome;
  // `delta` is the arm's mean less the baseline's: a lower quality is negative, a higher step cost positive.
  if (q === 'worse' || (q === 'preliminary' && quality.delta < 0)) return notApplicable('quality');
  const c = cost.comparison.outcome;
  if (c === 'not measured') return notApplicable('not measured');
  if (c === 'same' || c === 'worse' || (c === 'preliminary' && cost.delta > 0)) {
    return { value: 'never', ...entry };
  }
  if (c === 'within the variance') return notApplicable('saving within variance');
  return { value: Math.round((mK3 / -cost.delta) * 1e6) / 1e6, ...entry };
}

/** M-K3 of one arm of one scenario version (REQ-SCO-08 as amended in 1.49): `configurationEur` when recorded (F7.5). */
export function mK3Of(
  runs: readonly { readonly name: string; readonly setupEur?: number }[],
  configurationEur?: number,
): Omit<MK3, 'scenario' | 'version' | 'arm'> {
  const recorded = runs.filter((run) => run.setupEur !== undefined);
  const setup = recorded.length === 0 ? 0 : mean(recorded.map((run) => run.setupEur as number));
  const configuration = configurationEur ?? 0;
  return {
    configuration_eur: configuration,
    ...(configurationEur === undefined ? { configuration: 'not recorded' as const } : {}),
    setup_mean_eur: setup,
    value: Math.round((configuration + setup) * 1e6) / 1e6,
    runs: recorded.map((run) => run.name),
    n: recorded.length,
  };
}

/** What M-K4 reads of a scored run; undefined when it was scored before step costs were recorded (task-029). */
function breakEvenRun(run: ScoredRun): BreakEvenRun | undefined {
  const { steps } = run.score.cost;
  if (steps === undefined) return undefined;
  const m = 'not_reached' in run.score.final ? undefined : run.score.final.m_q1;
  return {
    name: run.name,
    finalMQ1: m === undefined || m.total === 0 ? 0 : m.passed / m.total,
    stepCosts: steps.flatMap((step) => ('not_reached' in step ? [] : [step.cost_eur])),
  };
}

/** M-K3 of every arm of every scenario version, every model's runs together, in a fixed order. */
function mK3s(grouped: readonly ScoredRun[][]): MK3[] {
  const byKey = new Map<string, ScoredRun[]>();
  for (const runs of grouped) {
    for (const run of runs) {
      const key = [run.scenario, run.version, run.arm].join('\u0000');
      byKey.set(key, [...(byKey.get(key) ?? []), run]);
    }
  }
  return [...byKey.keys()].sort().map((key) => {
    const runs = byKey.get(key) as ScoredRun[];
    const first = runs[0] as ScoredRun;
    const setups = runs.map((run) => {
      const setup = run.score.cost.setup;
      return setup === undefined || 'not_recorded' in setup
        ? { name: run.name }
        : { name: run.name, setupEur: setup.cost_eur };
    });
    // The configuration's cost, recorded once per run that read it (REQ-SCO-08 as amended in 1.50): counted once.
    const configured = runs.find((run) => run.configuredEur !== undefined)?.configuredEur;
    return { scenario: first.scenario, version: first.version, arm: first.arm, ...mK3Of(setups, configured) };
  });
}

/**
 * M-K4 (REQ-SCO-08 as amended in 1.49, task-129): each arm but the baseline against the baseline of its scenario version
 * and model, by {@link breakEvenEntry}, with its M-K3. Left out without a baseline, or when a run of either side was
 * scored before step costs were recorded.
 */
function breakEven(grouped: readonly ScoredRun[][], mK3: readonly MK3[]): BreakEven[] {
  const key = (run: ScoredRun) => [run.scenario, run.version, run.model].join('\u0000');
  const baselines = new Map<string, ScoredRun[]>();
  for (const runs of grouped) {
    const first = runs[0] as ScoredRun;
    if (first.arm === BASELINE) baselines.set(key(first), runs);
  }
  const entries: BreakEven[] = [];
  for (const runs of grouped) {
    const first = runs[0] as ScoredRun;
    const reference = baselines.get(key(first));
    if (first.arm === BASELINE || reference === undefined) continue;
    const base = reference.map(breakEvenRun);
    const arm = runs.map(breakEvenRun);
    if (base.includes(undefined) || arm.includes(undefined)) continue;
    const cost = mK3.find(
      (m) => m.scenario === first.scenario && m.version === first.version && m.arm === first.arm,
    );
    entries.push({
      scenario: first.scenario,
      version: first.version,
      model: first.model,
      arm: first.arm,
      ...breakEvenEntry(base as BreakEvenRun[], arm as BreakEvenRun[], cost?.value ?? 0),
    });
  }
  const order = (e: BreakEven) => [e.scenario, e.version, e.model, e.arm].join('\u0000');
  return entries.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

/** For each public suite, at each step after the first it is scored at: its tests newly failing there. */
function regressionsOf(runs: readonly ScoredRun[]): Group['metrics']['regressions'] {
  const suiteSteps = new Map<string, number[]>();
  for (const run of runs) {
    for (const s of run.score.steps) {
      if ('not_reached' in s) continue;
      for (const x of s.suites) {
        const steps = suiteSteps.get(x.id) ?? [];
        if (!steps.includes(s.n)) steps.push(s.n);
        suiteSteps.set(x.id, steps);
      }
    }
  }
  const failedAt = (run: ScoredRun, n: number, id: string): readonly string[] | undefined => {
    const s = run.score.steps.find((candidate) => candidate.n === n);
    if (s === undefined || 'not_reached' in s) return undefined;
    return s.suites.find((x) => x.id === id)?.failed;
  };
  return [...suiteSteps.entries()].flatMap(([id, steps]) => {
    const sorted = [...steps].sort((a, b) => a - b);
    return sorted.slice(1).map((n, index) => {
      const previous = sorted[index] as number;
      return {
        suite: id,
        step: n,
        value: valueOf(
          runs.flatMap((run) => {
            const before = failedAt(run, previous, id);
            const now = failedAt(run, n, id);
            if (before === undefined || now === undefined) return [];
            return [{ run: run.name, value: now.filter((test) => !before.includes(test)).length }];
          }),
          (a, b) => a - b,
        ),
      };
    });
  });
}

/**
 * Each check a run of the group scored, in the order the runs first declare them, on each of its steps:
 * the runs that reached the step, each a tally of one (passed or not), and those that never did. A loss
 * keeps its checks, as it keeps M-Q1 (task-034).
 */
function checksOf(runs: readonly ScoredRun[]): CheckAggregate[] {
  const order: { id: string; kind: string }[] = [];
  for (const run of runs) {
    for (const check of run.score.checks ?? []) {
      if (!order.some((known) => known.id === check.id)) order.push({ id: check.id, kind: check.kind });
    }
  }
  return order.map(({ id, kind }) => {
    const found = runs.flatMap((run) => {
      const check = (run.score.checks ?? []).find((candidate) => candidate.id === id);
      return check === undefined ? [] : [{ run: run.name, steps: check.steps }];
    });
    const numbers = [...new Set(found.flatMap((entry) => entry.steps.map((s) => s.n)))].sort((a, b) => a - b);
    return {
      id,
      kind,
      steps: numbers.map((n) => {
        const reached: { run: string; value: Tally }[] = [];
        const violations: { run: string; value: number }[] = [];
        const notReached: string[] = [];
        for (const entry of found) {
          const s = entry.steps.find((candidate) => candidate.n === n);
          if (s === undefined) continue;
          if ('not_reached' in s) notReached.push(entry.run);
          else {
            reached.push({ run: entry.run, value: { passed: s.passed ? 1 : 0, total: 1 } });
            if (s.violations !== undefined) violations.push({ run: entry.run, value: s.violations });
          }
        }
        return {
          step: n,
          passed: valueOf(reached, byRatio),
          ...(violations.length === 0 ? {} : { violations: valueOf(violations, (a, b) => a - b) }),
          not_reached: notReached,
        };
      }),
    };
  });
}

/** pass^k of a group (dl-040): over the runs scored with checks; nothing when none was. */
function passKOf(runs: readonly ScoredRun[]): Pick<Group['metrics'], 'pass_k'> {
  const scored = runs.filter((run) => (run.score.checks ?? []).length > 0);
  if (scored.length === 0) return {};
  const checks = checksOf(runs).flatMap((check) =>
    check.steps.map((step) => ({
      id: check.id,
      step: step.step,
      all_passed:
        step.not_reached.length === 0 &&
        step.passed.n > 0 &&
        step.passed.values.every((tally) => tally.passed === tally.total),
    })),
  );
  const kept = scored.filter((run) =>
    (run.score.checks ?? []).every((check) =>
      check.steps.every((step) => !('not_reached' in step) && step.passed),
    ),
  );
  return { pass_k: { checks, runs_all_checks: { passed: kept.length, total: scored.length } } };
}

function tallyOf(t: Tally): Tally {
  return { passed: t.passed, total: t.total };
}

/** Lower ratio first; a suite with no test counts as nothing passed. */
function byRatio(a: Tally, b: Tally): number {
  const ratio = (t: Tally) => (t.total === 0 ? 0 : t.passed / t.total);
  return ratio(a) - ratio(b);
}

/** A Value from each run's figure, in the order given; the first lowest and first highest from two runs. */
function valueOf<T>(
  entries: readonly { run: string; value: T }[],
  compare: (a: T, b: T) => number,
): Value<T> {
  const value = { n: entries.length, runs: entries.map((e) => e.run), values: entries.map((e) => e.value) };
  if (entries.length < 2) return value;
  let min = entries[0]?.value as T;
  let max = min;
  for (const entry of entries.slice(1)) {
    if (compare(entry.value, min) < 0) min = entry.value;
    if (compare(entry.value, max) > 0) max = entry.value;
  }
  return { ...value, min, max };
}

/** The category map's metrics, once each, in the map's order (C, D, E, F). */
const CONTROL_METRICS: readonly MapEntry[] = [
  ...Object.values(CATEGORY_MAP)
    .flat()
    .filter((entry, index, all) => all.findIndex((other) => other.id === entry.id) === index),
  // The review loop's metrics (REQ-SCO-16, task-150): compared with the docs control when both sides measure them.
  ...REVIEW_METRICS,
];

/**
 * REQ-SCO-14 (task-068): each docs control's group whose runs record `docs_of`, against the group of that harness arm
 * on the same scenario version and the campaign's model. Slices are left out, as the site's comparisons are.
 */
function controlComparisons(
  grouped: readonly ScoredRun[][],
  groups: readonly Group[],
  model: string,
): ControlComparison[] {
  const comparisons: ControlComparison[] = [];
  grouped.forEach((runs, index) => {
    const [first] = runs as [ScoredRun, ...ScoredRun[]];
    // Paired only when every run of the group records the same docs_of: a group mixing runs from before task-068
    // with later ones pairs nothing, rather than counting runs that recorded no pairing.
    const harnessArm = first.docsOf;
    if (harnessArm === undefined || first.model !== model) return;
    if (runs.some((run) => run.docsOf !== harnessArm)) return;
    const control = groups[index] as Group;
    const harness = groups.find(
      (group) =>
        group.arm === harnessArm &&
        group.scenario === control.scenario &&
        group.version === control.version &&
        group.model === control.model,
    );
    if (harness === undefined) return;
    comparisons.push({
      scenario: control.scenario,
      version: control.version,
      model: control.model,
      harness: harness.arm,
      control: control.arm,
      runs: { harness: harness.runs, control: control.runs },
      metrics: CONTROL_METRICS.flatMap((entry) => controlMetric(entry, harness, control)),
    });
  });
  const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return comparisons.sort(
    (a, b) =>
      byCodeUnit(a.scenario, b.scenario) ||
      byCodeUnit(a.version, b.version) ||
      byCodeUnit(a.harness, b.harness),
  );
}

function controlMetric(entry: MapEntry, harness: Group, control: Group): ControlMetric[] {
  const harnessFigures = readMetric(entry.id, harness);
  const controlFigures = readMetric(entry.id, control);
  if (harnessFigures === undefined || controlFigures === undefined) return [];
  // M-V1 with a loop that has no value on either side is not compared (task-150): the counts are named instead.
  const withheld = [
    ...(harnessFigures.withheld === undefined ? [] : [`${harness.arm} has ${harnessFigures.withheld}`]),
    ...(controlFigures.withheld === undefined ? [] : [`${control.arm} has ${controlFigures.withheld}`]),
  ];
  if (withheld.length > 0) return [{ metric: entry.id, note: `not compared: ${withheld.join('; ')}` }];
  // M-E1 with a run that did not reach a directive check's step is not comparable, in the site's words.
  const lost = [
    ...(harnessFigures.unreached ?? []).map((entry) => ({ ...entry, arm: harness.arm })),
    ...(controlFigures.unreached ?? []).map((entry) => ({ ...entry, arm: control.arm })),
  ];
  if (lost.length > 0) {
    // Each run named with its arm: both groups have an r1, and the note sits under the harness's value.
    const why = lost
      .map((entry) => {
        const run = `${entry.arm} ${entry.run.split('/').at(-1) ?? entry.run}`;
        return entry.step === undefined
          ? `${run} was not scored with the directive checks`
          : `${run} did not reach step ${entry.step}`;
      })
      .join('; ');
    return [{ metric: entry.id, note: `not comparable: ${why}` }];
  }
  // A side with no run's figure (M-V2 when every loop closed in round 1, any M-V of `no loop` runs) is not measured:
  // a comparison with n = 0 would state an outcome from nothing (task-150's review); after M-E1's
  // note, which names its unreached runs even when none reached.
  if (harnessFigures.values.length === 0 || controlFigures.values.length === 0) return [];
  const result = compare(entry.better, controlFigures, harnessFigures);
  const side = ({
    n,
    mean,
    min,
    max,
  }: {
    n: number;
    mean: number;
    min: number;
    max: number;
  }): ControlSide => ({
    n,
    mean,
    min,
    max,
  });
  return [
    {
      metric: entry.id,
      outcome: result.outcome,
      delta: result.delta,
      certainty: result.certainty,
      harness: side(result.other),
      control: side(result.baseline),
    },
  ];
}

/** The runs whose cost the agent could not price (bug-016), as `cost.unpriced`; nothing when there is none. */
function unpricedRuns(runs: readonly ScoredRun[]): { unpriced?: string[] } {
  const unpriced = runs.filter((run) => run.score.cost.run.cost_priced === false).map((run) => run.name);
  return unpriced.length === 0 ? {} : { unpriced };
}

/** What the parity comparison reads of a scored run (REQ-SCO-15, task-121): its keys and its figures as shares. */
function parityRunOf(run: ScoredRun): ParityRun {
  const shareOf = (m: Tally | undefined) => (m === undefined || m.total === 0 ? 0 : m.passed / m.total);
  const final = 'not_reached' in run.score.final ? 0 : shareOf(run.score.final.m_q1);
  const { holdout } = run.score;
  const holdoutShare = !holdout.scored
    ? undefined
    : 'not_reached' in holdout.final
      ? 0
      : shareOf(holdout.final.m_q1);
  const checkSteps = (run.score.checks ?? []).flatMap((check) =>
    check.steps.flatMap((s) => ('not_reached' in s ? [] : [s.passed])),
  );
  const { tokens } = run.score.cost.run;
  return {
    name: run.name,
    scenario: run.scenario,
    version: run.version,
    arm: run.arm,
    model: run.model,
    harness: run.harnessCommit !== undefined,
    ...(run.docsOf === undefined ? {} : { docsOf: run.docsOf }),
    mQ1: final,
    ...(holdoutShare === undefined ? {} : { holdout: holdoutShare }),
    ...(checkSteps.length === 0 ? {} : { checks: checkSteps.filter(Boolean).length / checkSteps.length }),
    costEur: run.score.cost.run.cost_eur,
    wallTimeMs: run.score.cost.run.wall_time_ms,
    tokens: {
      input: tokens.input,
      output: tokens.output,
      cacheCreation: tokens.cache_creation,
      cacheRead: tokens.cache_read,
    },
  };
}
