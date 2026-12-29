import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { campaignSchema, CATEGORIES, fail, ok, parseWith, readYamlFile } from '../core/index.js';
import type { Category, Issue, Result } from '../core/index.js';
import { AGGREGATE_FILE, AGGREGATE_VERSIONS } from '../results/index.js';
import type {
  AggregateFile,
  ControlComparison,
  ControlMetric,
  Group,
  ParitySection,
  ReviewLoopEntry,
} from '../results/index.js';
import { loadScenario } from '../scenario/index.js';

import {
  CATEGORY_MAP,
  certaintyOf,
  compare,
  defectMetrics,
  harnessLabel,
  readMetric,
  REVIEW_METRICS,
  summarize,
} from './rules.js';
import type { Comparison, Figures, MapEntry, RecordedHarness, Summary } from './rules.js';

const BASELINE = 'baseline';

/** A scenario version of the execution, with the categories its `scenario.yaml` gives it. */
export interface ScenarioInfo {
  readonly id: string;
  readonly version: string;
  readonly primary: Category;
  readonly secondary: readonly Category[];
  /** Its content hash (REQ-FMT-09), the one every run of it recorded. */
  readonly hash: string;
  /**
   * For a full hold-out version (REQ-RES-02 as amended in 1.70, task-201): the decisions its card declares, by id and
   * kind, which M-F1 by kind reads with the aggregate's counts. Absent for any other version.
   */
  readonly heldOutDecisions?: readonly { readonly id: string; readonly kind: string }[];
}

/** What a run's `run.json` records that the method page states (task-046): its manual and its harness. */
export interface RunRecord {
  readonly run: string;
  readonly arm: string;
  /** The scenario version the run ran (task-146: the configurations the method page states). */
  readonly scenario: string;
  readonly version: string;
  readonly manual?: { readonly sha256: string; readonly tokens: number };
  readonly harness?: RecordedHarness;
  /** The external workflow runner that launched the run's steps (REQ-FMT-06, task-185), as the run recorded it. */
  readonly workflowRunner?: RecordedHarness;
  /** What the arm declared of its harness (REQ-FMT-10), as the run recorded it. */
  readonly provides?: Readonly<Record<string, boolean>>;
  /** The arm's digest (REQ-FMT-13), as the run recorded it. */
  readonly armDigest?: string;
  /** How many times the run ran (REQ-RUN-19, task-080), as it recorded it. */
  readonly attempts?: number;
}

/** One arm's value of one metric: its summary and, but for the baseline, its comparison. */
export interface ArmValue {
  readonly arm: string;
  /** Undefined: the group does not measure it, or the arm has no run of the scenario. */
  readonly summary?: Summary;
  readonly comparison?: Comparison;
  /** Why there is no value or no comparison: M-E1 not comparable (the approver's choice of 2026-10-01). */
  readonly note?: string;
  /** A harness arm against its own docs control (REQ-SCO-14, task-068); absent for any other arm. */
  readonly against?: AgainstControl;
}

/**
 * A harness arm's comparison with its docs control, from the aggregate's `controls`: none recorded ("not measured"),
 * the control with no value of this metric on both sides ("not measured"), or the metric's comparison or note.
 */
export interface AgainstControl {
  readonly control?: string;
  readonly metric?: ControlMetric;
}

/** One metric of the category map on one scenario, in every arm. */
export interface MetricRow {
  readonly entry: MapEntry;
  readonly values: readonly ArmValue[];
}

/** One scenario of a category: its metrics, and each arm's group. */
export interface ScenarioRow {
  readonly scenario: ScenarioInfo;
  readonly metrics: readonly MetricRow[];
  readonly groups: readonly Group[];
  /** S7's metrics compared with the baseline (task-203): the entries some group holds; absent when none does. */
  readonly defects?: readonly MetricRow[];
  /** M-V1–M-V3 in every arm (REQ-RES-02 as amended in 1.58, task-150), when a run of the scenario had a loop. */
  readonly review?: ReviewBlock;
}

/** The review loop's metrics of one scenario, and the models its runs were reviewed by (T16). */
export interface ReviewBlock {
  readonly metrics: readonly MetricRow[];
  readonly reviewers: readonly string[];
}

/** One category A–G: covered when a scenario of the execution has it as its primary category. */
export interface CategoryRow {
  readonly category: Category;
  readonly scenarios: readonly ScenarioRow[];
  /** Scenarios that have it as a secondary category: listed, without covering it. */
  readonly secondary: readonly ScenarioInfo[];
}

/** What the site's pages are made from (task-045): the aggregate, the scenarios' categories, the rules. */
export interface SiteModel {
  readonly campaign: string;
  readonly execution: number;
  readonly model: string;
  /** The baseline first, then by name. */
  readonly arms: readonly string[];
  /** The runs of the campaign's model, and those of the slices, reported apart (T14). */
  readonly runs: number;
  readonly sliceRuns: number;
  readonly categories: readonly CategoryRow[];
  readonly comparisons: readonly Comparison[];
  readonly slices: readonly Group[];
  /** Every run's record, groups' then slices', in the aggregate's order. */
  readonly records: readonly RunRecord[];
  /** Each harness arm's label, shown beside its values (T15, task-082): `harnessLabel` of its runs' records. */
  readonly harnesses?: Readonly<Record<string, string>>;
  /**
   * The arms reported apart (REQ-RES-03 as amended in 1.68, dl-037 B, task-186): those whose runs an external workflow
   * runner launched, each with that runner's label. Absent when there is none.
   */
  readonly apart?: Readonly<Record<string, string>>;
  /** The planned runs that never started, of an execution declared final (REQ-CLI-06 as amended, task-080). */
  readonly notRun?: readonly string[];
  /**
   * Each scenario version's primary category, of the groups' and of the runs not run (task-085's review): what a
   * profile page filters the runs not run by, a scenario that never ran included.
   */
  readonly primaryOf?: Readonly<Record<string, Category>>;
  /** The weak model with a harness against the strong model without it (REQ-RES-12, task-121), when measured. */
  readonly parity?: ParitySection;
  /** Each run's review loop (REQ-RES-02 as amended in 1.58, task-150): a page each. */
  readonly reviewLoops?: readonly ReviewLoopEntry[];
}

const recordedHarness = z.object({ tool: z.string(), version: z.string().optional(), commit: z.string() });

const runRecord = z.object({
  scenario_hash: z.string(),
  manual: z.object({ sha256: z.string(), tokens: z.number() }).optional(),
  harness: recordedHarness.optional(),
  workflow_runner: recordedHarness.optional(),
  provides: z.record(z.string(), z.boolean()).optional(),
  arm_digest: z.string().optional(),
  attempts: z.number().int().optional(),
});

/** A `Value` (REQ-FMT-07) whose runs' figures are `figure`s. */
const valueOf = <T extends z.ZodType>(figure: T) =>
  z.object({ n: z.number(), runs: z.array(z.string()), values: z.array(figure) });
const tally = valueOf(z.object({ passed: z.number(), total: z.number() }));
const number = valueOf(z.number());

/**
 * A group as far as the site reads it (task-045's second review): every path `readMetric` and the pages
 * read, so that an aggregate of another shape is refused rather than thrown on.
 */
const groupShape = z.object({
  scenario: z.string(),
  version: z.string(),
  arm: z.string(),
  model: z.string(),
  runs: z.array(z.string()),
  n: z.number(),
  losses: z.array(z.object({ run: z.string(), reason: z.string() })),
  metrics: z.object({
    m_q1: z.object({
      final: z.object({ m_q1: tally, suites: z.array(z.object({ id: z.string(), value: tally })) }),
    }),
    holdout: z.union([
      z.object({ scored: z.literal(false) }),
      z.object({ scored: z.literal(true), final: z.object({ m_q1: tally }) }),
    ]),
    cost: z.object({ cost_eur: number }),
    // Absent from an aggregate written before task-035: M-E1 then reads "not measured".
    checks: z
      .array(
        z.object({
          kind: z.string(),
          steps: z.array(
            z.object({ step: z.number(), not_reached: z.array(z.string()), violations: number.optional() }),
          ),
        }),
      )
      .optional(),
    m_d3: z.object({ value: number }).optional(),
    // S7's metrics (task-198): absent in an aggregate written before them, and for a scenario that declares none.
    m_d1: z.object({ share: tally, not_reached: z.array(z.string()) }).optional(),
    m_d2: z.object({ share: tally, not_reached: z.array(z.string()) }).optional(),
    regression: z
      .object({
        steps: z.array(
          z.object({
            step: z.number(),
            hidden: number,
            shipped: number,
            not_comparable: z.array(z.string()),
          }),
        ),
        zero_regression: z.object({ passed: z.number(), total: z.number() }),
        zero_regression_shipped: z.object({ passed: z.number(), total: z.number() }),
        no_comparable_step: z.array(z.string()).optional(),
      })
      .optional(),
    m_f1: z.object({ share: tally }).optional(),
    // S5's judged figures (REQ-RES-13, task-213): absent for a scenario that declares no judged item.
    m_a: z
      .object({
        judge_version: z.string().optional(),
        not_judged: z.array(z.string()),
        not_calibrated: z.array(z.string()),
        m_a1: z.object({ share: tally, unsettled: z.number() }).optional(),
        m_a2: z.object({ share: tally, unsettled: z.number() }).optional(),
        m_a3: number,
        disputed: tally.optional(),
        // Absent in an aggregate written before task-222
        panel: z.object({ vendors: z.array(z.string()), third: z.string() }).optional(),
        judges: z.array(
          z.object({
            model: z.string(),
            shares_vendor: z.boolean(),
            m_a1: tally,
            m_a2: tally,
            unanswered: z.number(),
          }),
        ),
      })
      .optional(),
    // Absent in an aggregate written before dl-040, or when no run was scored with checks: no pass^k then.
    pass_k: z
      .object({
        checks: z.array(z.object({ id: z.string(), step: z.number(), all_passed: z.boolean() })),
        runs_all_checks: z.object({ passed: z.number(), total: z.number() }),
      })
      .optional(),
    // Absent without a review loop (task-150): then the scenario's section has no review block.
    m_v: z
      .object({
        max_rounds: z.number(),
        rounds_to_clean: number.extend({ median: z.number().optional() }),
        not_clean: z.array(z.string()),
        no_value: z.array(z.object({ outcome: z.string(), runs: z.array(z.string()) })),
        fix_induced: valueOf(z.object({ fix_induced: z.number(), findings: z.number() })),
        fix_induced_undefined: z.array(z.string()),
        cost: z.object({
          reviewer: z.object({ cost_eur: number }),
          fixer: z.object({ cost_eur: number }),
          total: z.object({
            cost_eur: number,
            tokens_input: number,
            tokens_output: number,
            tokens_cache_creation: number,
            tokens_cache_read: number,
            wall_time_ms: number,
            turns: number,
            interventions: number,
            bound: z.array(z.string()),
          }),
        }),
      })
      .optional(),
  }),
});

/** A run's loop as the run's page reads it (task-150): every field it prints. */
const reviewLoopShape = z.object({
  run: z.string(),
  outcome: z.string(),
  reason: z.string().optional(),
  reviewer: z.object({ agent: z.string(), version: z.string(), model: z.string(), effort: z.string() }),
  max_rounds: z.number(),
  rounds: z.array(
    z.object({
      n: z.number(),
      fixed: z.boolean(),
      findings: z
        .array(
          z.object({
            severity: z.enum(['blocker', 'should-fix', 'nit']),
            file: z.string(),
            line: z.number().nullable(),
            title: z.string(),
          }),
        )
        .nullable(),
    }),
  ),
});

/** One side of a control comparison (task-068): every figure the page prints. */
const side = z.object({ n: z.number(), mean: z.number(), min: z.number(), max: z.number() });

/** One cell of the parity comparison (task-121): every figure the parity page prints. */
const parityCell = z.object({
  arm: z.string(),
  model: z.string(),
  n: z.number(),
  m_q1: z.number(),
  holdout: z.number().optional(),
  checks: z.number().optional(),
  cost_eur: z.number(),
  time_ms: z.number(),
  tokens: z.object({ fresh: z.number(), cached: z.number(), output: z.number() }),
  local: z.record(z.string(), z.object({ no_cache_s: z.number(), prefix_cache_s: z.number() })),
});

/** What the site needs an aggregate to be before it reads it: its shape, not every value (task-045's review). */
const aggregateShape = z.object({
  aggregate_version: z.number().int(),
  campaign: z.string(),
  execution: z.number().int(),
  model: z.string(),
  groups: z.array(groupShape),
  slices: z.array(groupShape),
  // Absent before task-068: then each harness against its docs control reads "not measured".
  controls: z
    .array(
      z.object({
        scenario: z.string(),
        version: z.string(),
        harness: z.string(),
        control: z.string(),
        metrics: z.array(
          z.union([
            z.object({ metric: z.string(), note: z.string() }),
            z.object({
              metric: z.string(),
              outcome: z.enum(['better', 'worse', 'same']),
              delta: z.number(),
              certainty: z.enum(['beyond variance', 'within variance', 'preliminary']),
              harness: side,
              control: side,
            }),
          ]),
        ),
      }),
    )
    .optional(),
  // Absent before task-121, or with no pair of models: then no parity page. Every field the page reads is checked, so
  // that a malformed section is refused rather than thrown on.
  parity: z
    .object({
      local_profiles: z.object({
        assumption: z.string(),
        profiles: z.array(z.object({ id: z.string(), prefill: z.number(), decode: z.number() })),
      }),
      entries: z.array(
        z.object({
          scenario: z.string(),
          version: z.string(),
          harness: z.string(),
          weak_model: z.string(),
          strong_model: z.string(),
          k: z.number(),
          preliminary: z.boolean(),
          cells: z.object({ weak_harness: parityCell, strong_baseline: parityCell }).catchall(parityCell),
          quality: z.array(
            z.object({
              metric: z.string(),
              verdict: z.enum(['not worse', 'worse']),
              outcome: z.enum(['better', 'worse', 'same']),
              certainty: z.enum(['beyond variance', 'within variance', 'preliminary']),
            }),
          ),
          ratios: z.record(z.string(), z.number()),
          h_w: z.enum(['holds', 'fails']),
          break_even: z.object({ no_cache: z.string(), prefix_cache: z.string() }),
        }),
      ),
      unmatched: z.array(
        z.object({
          scenario: z.string(),
          version: z.string(),
          harness: z.string(),
          weak_model: z.string(),
          strong_model: z.string(),
          reason: z.string(),
        }),
      ),
      summary: z.array(
        z.object({
          weak_model: z.string(),
          strong_model: z.string(),
          harness: z.string(),
          holds: z.number(),
          fails: z.number(),
          preliminary: z.number(),
          unmatched: z.number(),
        }),
      ),
    })
    .optional(),
  // The planned runs never started, of a final execution (task-080): each named `<scenario>@<version>/…`.
  not_run: z.array(z.string().regex(/^[^/@]+@[^/]+\/.+/)).optional(),
  // Absent without a review loop (task-150): then no run has a page.
  review_loops: z.array(reviewLoopShape).optional(),
});

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The arms in the site's order: the baseline first, then by name (REQ-NFR-05). */
function armOrder(a: string, b: string): number {
  if (a === b) return 0;
  if (a === BASELINE) return -1;
  if (b === BASELINE) return 1;
  return byCodeUnit(a, b);
}

/**
 * The site's model of the aggregated execution `results/<execution>` in `root` (REQ-CLI-09 as amended in
 * 1.20): it reads `aggregate.json`, each run's `run.json` (its scenario hash, manual, harness and
 * capabilities) and each scenario's `scenario.yaml` under `scenarios/` for its categories; the method page
 * reads the rest (task-046). A scenario missing, or changed since its runs,
 * is refused. It reads nothing else: no oracle file, no hold-out, no transcript. Pure reading.
 */
export function siteModel(root: string, execution: string): Result<SiteModel> {
  const executionDir = join(root, 'results', execution);
  const where = `results/${execution}`;
  if (!existsSync(executionDir)) return fail([{ path: where, message: 'does not exist' }]);
  const file = join(executionDir, AGGREGATE_FILE);
  if (!existsSync(file)) {
    return fail([{ path: where, message: `has no ${AGGREGATE_FILE}: score it first (bench score)` }]);
  }
  const at = `${where}/${AGGREGATE_FILE}`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return fail([{ path: at, message: `cannot be read: ${(error as Error).message}` }]);
  }
  const shape = aggregateShape.safeParse(parsed);
  if (!shape.success) {
    const first = shape.error.issues[0];
    const detail = first === undefined ? '' : `: ${first.path.join('.')} ${first.message}`;
    return fail([{ path: at, message: `is not an aggregate this site reads${detail}` }]);
  }
  // Version 1, every execution published before task-129, still builds: the site reads nothing version 2 changed.
  if (!AGGREGATE_VERSIONS.includes(shape.data.aggregate_version)) {
    const version = shape.data.aggregate_version;
    const read = AGGREGATE_VERSIONS.join(' and ');
    return fail([
      { path: at, message: `has aggregate_version ${version}; this site reads versions ${read}` },
    ]);
  }
  const aggregate = parsed as AggregateFile;

  const all = [...aggregate.groups, ...aggregate.slices];
  const versions = [...new Set(all.map((group) => `${group.scenario}@${group.version}`))].sort(byCodeUnit);
  const scenarios = new Map<string, ScenarioInfo>();
  const records = new Map<string, RunRecord>();
  const issues: Issue[] = [];
  for (const key of versions) {
    const [id, version] = key.split('@') as [string, string];
    // The card alone: the site never reads the hold-out (REQ-CLI-10 as amended in 1.70).
    const loaded = loadScenario(join(root, 'scenarios'), id, version, { read: 'card' });
    if (!loaded.ok) {
      const reason = loaded.issues.map((issue) => issue.message).join('; ');
      issues.push({ path: key, message: `cannot be read from scenarios/${id}/${version}: ${reason}` });
      continue;
    }
    const recorded = new Set<string>();
    for (const group of all.filter((candidate) => `${candidate.scenario}@${candidate.version}` === key)) {
      for (const run of group.runs) {
        const record = readRecord(root, run);
        if (!record.ok) return record;
        recorded.add(record.value.scenario_hash);
        records.set(run, {
          run,
          arm: group.arm,
          scenario: group.scenario,
          version: group.version,
          ...(record.value.manual === undefined ? {} : { manual: record.value.manual }),
          ...(record.value.harness === undefined ? {} : { harness: record.value.harness }),
          ...(record.value.workflow_runner === undefined
            ? {}
            : { workflowRunner: record.value.workflow_runner }),
          ...(record.value.provides === undefined ? {} : { provides: record.value.provides }),
          ...(record.value.arm_digest === undefined ? {} : { armDigest: record.value.arm_digest }),
          ...(record.value.attempts === undefined ? {} : { attempts: record.value.attempts }),
        });
      }
    }
    const other = [...recorded].filter((hash) => hash !== loaded.value.hash).sort(byCodeUnit);
    if (other.length > 0) {
      issues.push({
        path: key,
        message:
          `scenarios/${id}/${version} (${loaded.value.hash}) differs from the hash its runs recorded ` +
          `(${other.join(', ')}): it changed since they ran`,
      });
      continue;
    }
    scenarios.set(key, {
      id,
      version,
      primary: loaded.value.categories.primary,
      secondary: loaded.value.categories.secondary,
      hash: loaded.value.hash,
      ...(loaded.value.holdout === 'full'
        ? {
            heldOutDecisions: loaded.value.oracle.decisions.map(({ id, kind }) => ({ id, kind })),
          }
        : {}),
    });
  }
  if (issues.length > 0) return fail(issues);

  // The runs not run's scenarios, read as the groups' are: one that cannot be read is refused, never dropped.
  const primaryOf = primaryCategories(root, scenarios, aggregate.not_run ?? []);
  if (!primaryOf.ok) return primaryOf;

  const groups = aggregate.groups;
  const arms = [...new Set(groups.map((group) => group.arm))].sort(armOrder);
  // A harness arm is one whose runs recorded a harness (REQ-RUN-14): the arms a docs control can be generated from.
  const harnessArms = new Set(
    [...records.values()].flatMap((record) => (record.harness === undefined ? [] : [record.arm])),
  );
  const infos = [...scenarios.values()];
  const comparisons: Comparison[] = [];
  const categories = CATEGORIES.map((category): CategoryRow => {
    const primary = infos.filter((info) => info.primary === category && groups.some((g) => isOf(g, info)));
    const rows = primary.map((info): ScenarioRow => {
      const own = groups.filter((group) => isOf(group, info)).sort((a, b) => armOrder(a.arm, b.arm));
      const map = (CATEGORY_MAP as Partial<Record<Category, readonly MapEntry[]>>)[category] ?? [];
      const metrics = map.map((entry) => {
        const made = metricRow(category, entry, own, arms);
        comparisons.push(...made.comparisons);
        const values = made.row.values.map((value) =>
          harnessArms.has(value.arm) && own.some((group) => group.arm === value.arm)
            ? { ...value, against: againstControl(aggregate.controls, info, value.arm, entry) }
            : value,
        );
        return { ...made.row, values };
      });
      // S7's metrics (task-203): compared by the same rule, only the entries some group holds, never in a headline.
      const held = defectMetrics(own).map((entry) => metricRow(category, entry, own, arms).row);
      const defects = held.length === 0 ? {} : { defects: held };
      // The review loop's metrics (task-150): beside the category's, compared by the same rule, never in a headline.
      if (!own.some((group) => group.metrics.m_v !== undefined))
        return { scenario: info, metrics, groups: own, ...defects };
      const review = REVIEW_METRICS.map((entry) => {
        const { row } = metricRow(category, entry, own, arms);
        const values = row.values.map((value) =>
          harnessArms.has(value.arm) && own.some((group) => group.arm === value.arm)
            ? { ...value, against: againstControl(aggregate.controls, info, value.arm, entry) }
            : value,
        );
        return { ...row, values };
      });
      const runs = new Set(own.flatMap((group) => group.runs));
      const reviewers = [
        ...new Set(
          (aggregate.review_loops ?? [])
            .filter((loop) => runs.has(loop.run))
            .map((loop) => loop.reviewer.model),
        ),
      ].sort(byCodeUnit);
      return { scenario: info, metrics, groups: own, ...defects, review: { metrics: review, reviewers } };
    });
    const secondary = infos.filter((info) => info.secondary.includes(category));
    return { category, scenarios: rows, secondary };
  });

  const count = (list: readonly Group[]) => list.reduce((sum, group) => sum + group.runs.length, 0);
  const apart = runnerLabels(all, records);
  return ok({
    campaign: aggregate.campaign,
    execution: aggregate.execution,
    model: aggregate.model,
    arms,
    runs: count(groups),
    sliceRuns: count(aggregate.slices),
    categories,
    comparisons,
    slices: aggregate.slices,
    records: all.flatMap((group) => group.runs.flatMap((run) => records.get(run) ?? [])),
    harnesses: harnessLabels(all, records, pinnedVersions(executionDir)),
    ...(Object.keys(apart).length === 0 ? {} : { apart }),
    ...(aggregate.not_run === undefined ? {} : { notRun: aggregate.not_run }),
    primaryOf: primaryOf.value,
    ...(aggregate.parity === undefined ? {} : { parity: aggregate.parity }),
    ...(aggregate.review_loops === undefined ? {} : { reviewLoops: aggregate.review_loops }),
  });
}

/** `r2 did not reach step 3; …`: the runs that make M-E1 not comparable. */
function unreachedText(unreached: Figures['unreached']): string {
  return (unreached ?? [])
    .map((entry) => {
      const run = entry.run.split('/').at(-1) ?? entry.run;
      return entry.step === undefined
        ? `${run} was not scored with the directive checks`
        : `${run} did not reach step ${entry.step}`;
    })
    .join('; ');
}

/**
 * One metric of a category's map on one scenario's groups, in every arm, and the comparisons it makes:
 * each arm but the baseline against the baseline. A metric a side lacks is no comparison; one a side
 * cannot compare (M-E1 with a run that did not reach a directive check's step) is none either, and the
 * page says why.
 */
export function metricRow(
  category: Category,
  entry: MapEntry,
  groups: readonly Group[],
  arms: readonly string[],
): { row: MetricRow; comparisons: Comparison[] } {
  const comparisons: Comparison[] = [];
  const base = groups.find((group) => group.arm === BASELINE);
  const baseFigures = base === undefined ? undefined : readMetric(entry.id, base);
  const baseLost = (baseFigures?.unreached ?? []).length > 0;
  const values = arms.map((arm): ArmValue => {
    const group = groups.find((candidate) => candidate.arm === arm);
    const figures = group === undefined ? undefined : readMetric(entry.id, group);
    if (figures === undefined) return { arm };
    // M-V1 with a loop without a value (task-150): its figures shown, not compared, and why.
    if (figures.withheld !== undefined) {
      return {
        arm,
        ...(figures.values.length === 0 ? {} : { summary: summarize(figures) }),
        note: `not compared: ${arm} has ${figures.withheld}`,
      };
    }
    if ((figures.unreached ?? []).length > 0) {
      return { arm, note: `not comparable: ${unreachedText(figures.unreached)}` };
    }
    // A regression rate's runs that did not reach its step (task-203): named beside it, the rate still compared.
    const left = figures.left === undefined ? {} : { note: `not comparable: ${figures.left}` };
    if (figures.values.length === 0) return { arm, ...left };
    const summary = summarize(figures);
    if (arm === BASELINE) return { arm, summary, ...left };
    if (baseLost) return { arm, summary, note: 'no comparison: the baseline is not comparable' };
    if (baseFigures?.withheld !== undefined) {
      return { arm, summary, note: `not compared: ${BASELINE} has ${baseFigures.withheld}` };
    }
    if (baseFigures === undefined || baseFigures.values.length === 0) return { arm, summary };
    const result = compare(entry.better, baseFigures, figures);
    const comparison: Comparison = { category, metric: entry.id, arm, ...result };
    comparisons.push(comparison);
    return { arm, summary: result.other, comparison, ...left };
  });
  return { row: { entry, values }, comparisons };
}

function isOf(group: Group, info: ScenarioInfo): boolean {
  return group.scenario === info.id && group.version === info.version;
}

/** What a run recorded in its `run.json`; the run is named by its aggregate name. */
function readRecord(root: string, run: string): Result<z.output<typeof runRecord>> {
  // Named `<campaign>/<execution>/…`, whichever campaign ran it: a run joined from a repetition campaign (dl-040) too.
  const file = join(root, 'results', ...run.split('/'), 'run.json');
  try {
    const parsed = runRecord.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    if (parsed.success) return ok(parsed.data);
    return fail([{ path: `${run}/run.json`, message: 'records no scenario_hash' }]);
  } catch (error) {
    return fail([{ path: `${run}/run.json`, message: `cannot be read: ${(error as Error).message}` }]);
  }
}

/**
 * Each arm's harness label (T15, task-082), from the runs of its groups and slices. A run that recorded no version (v0.1's
 * recorded only the commit) takes the one the campaign file pins for its arm, unless that pin is itself a commit.
 */
function harnessLabels(
  groups: readonly Group[],
  records: ReadonlyMap<string, RunRecord>,
  pinned: Readonly<Record<string, string>>,
): Record<string, string> {
  const arms = [...new Set(groups.map((group) => group.arm))].sort();
  return Object.fromEntries(
    arms.flatMap((arm) => {
      const harnesses = groups
        .filter((group) => group.arm === arm)
        .flatMap((group) => group.runs.flatMap((run) => records.get(run)?.harness ?? []))
        .map((harness) => {
          const pin = pinned[arm];
          return harness.version === undefined && pin !== undefined ? { ...harness, version: pin } : harness;
        });
      const label = harnessLabel(harnesses);
      return label === undefined ? [] : [[arm, label]];
    }),
  );
}

/** The external workflow runner's label of each arm whose runs recorded one, in the arms' order by name. */
function runnerLabels(
  groups: readonly Group[],
  records: ReadonlyMap<string, RunRecord>,
): Record<string, string> {
  const arms = [...new Set(groups.map((group) => group.arm))].sort(byCodeUnit);
  return Object.fromEntries(
    arms.flatMap((arm) => {
      const runners = groups
        .filter((group) => group.arm === arm)
        .flatMap((group) => group.runs.flatMap((run) => records.get(run)?.workflowRunner ?? []));
      const label = harnessLabel(runners);
      return label === undefined ? [] : [[arm, label]];
    }),
  );
}

/** A pin that names a commit (REQ-FMT-03): 7 to 40 hex characters. Not a version to show. */
const COMMIT_PIN = /^[0-9a-f]{7,40}$/;

/**
 * The version the execution's `campaign.yaml` pins for each harness arm, when it pins one that is not a commit, read
 * with the campaign file's own schema (REQ-FMT-01), as the method page reads it.
 */
function pinnedVersions(executionDir: string): Record<string, string> {
  const read = readYamlFile(join(executionDir, 'campaign.yaml'));
  if (!read.ok) return {};
  const parsed = parseWith(campaignSchema, read.value, 'campaign.yaml');
  if (!parsed.ok) return {};
  return Object.fromEntries(
    Object.entries(parsed.value.harnesses).flatMap(([arm, { version }]) =>
      COMMIT_PIN.test(version) ? [] : [[arm, version]],
    ),
  );
}

/**
 * Each scenario version's primary category: those the groups ran, from their scenarios already read, and those of the
 * runs not run, read from `scenarios/` (task-085's review). A version that cannot be read is refused, as a group's is.
 */
function primaryCategories(
  root: string,
  read: ReadonlyMap<string, ScenarioInfo>,
  notRun: readonly string[],
): Result<Record<string, Category>> {
  const out: Record<string, Category> = {};
  const issues: Issue[] = [];
  for (const [key, info] of read) out[key] = info.primary as Category;
  for (const key of [...new Set(notRun.map((run) => run.split('/')[0] ?? ''))].sort()) {
    if (key in out) continue;
    const [id, version] = key.split('@') as [string, string];
    const loaded = loadScenario(join(root, 'scenarios'), id, version, { read: 'card' });
    if (loaded.ok) out[key] = loaded.value.categories.primary as Category;
    else {
      const reason = loaded.issues.map((issue) => issue.message).join('; ');
      issues.push({ path: key, message: `cannot be read from scenarios/${id}/${version}: ${reason}` });
    }
  }
  return issues.length > 0 ? fail(issues) : ok(out);
}

/** The comparison of `harness` with its docs control on `entry`, for the scenario version `info` (task-068). */
export function againstControl(
  controls: readonly ControlComparison[] | undefined,
  info: { readonly id: string; readonly version: string },
  harness: string,
  entry: MapEntry,
): AgainstControl {
  const found = controls?.find(
    (candidate) =>
      candidate.scenario === info.id && candidate.version === info.version && candidate.harness === harness,
  );
  if (found === undefined) return {};
  const metric = found.metrics.find((candidate) => candidate.metric === entry.id);
  if (metric === undefined) return { control: found.control };
  // The certainty is presentation (REQ-RES-02 as amended): the current rule's, read from the stored sides, whatever an
  // older aggregate recorded (task-082's review).
  if ('note' in metric) return { control: found.control, metric };
  return {
    control: found.control,
    metric: { ...metric, certainty: certaintyOf(metric.control, metric.harness, metric.outcome) },
  };
}
