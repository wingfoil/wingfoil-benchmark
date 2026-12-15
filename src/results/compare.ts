import type { Group, Tally } from './aggregate.js';

/**
 * The comparison rules (REQ-RES-03 as amended in 1.20, task-045; moved from the site by task-068): which metrics stand
 * for each category, how one group compares with another on one, and how sure the difference is. The site compares
 * each arm with the baseline by them, and the aggregate each harness with its docs control (REQ-SCO-14): the same
 * rules, in one place.
 */

/** The metrics the category map reads. */
export type MetricId =
  'M-Q1' | 'M-K1' | 'M-D3' | 'M-E1' | 'M-F1' | 'M-V1' | 'M-V2' | 'M-V3' | 'M-D1' | 'M-D2' | RegressionId;

/** The regression rate of one kind of test at one step (REQ-SCO-17, task-203): `regression-hidden-2`. */
export type RegressionId = `regression-${'hidden' | 'shipped'}-${number}`;

/** Which way a metric is better. */
export type Better = 'higher' | 'lower';

/** One metric of a category's row. */
export interface MapEntry {
  readonly id: MetricId;
  readonly label: string;
  readonly better: Better;
}

/** The categories v0.1 can cover: those with a goal measured in v0.1 (experiment design §1). */
export type MappedCategory = 'C' | 'D' | 'E' | 'F';

/**
 * The category map (the approver's choices of 2026-09-30 and 2026-10-01): each category's metrics, in
 * order, from its goal in experiment design §1. D reads M-Q1 for M-D1: S2's defect tests are among its
 * public suites, and nothing in the scenario says which (task-045, the approver's choice 1).
 */
export const CATEGORY_MAP: Readonly<Record<MappedCategory, readonly MapEntry[]>> = {
  C: [
    { id: 'M-Q1', label: 'hidden tests passed on the final snapshot', better: 'higher' },
    { id: 'M-K1', label: 'cost of a run', better: 'lower' },
  ],
  D: [
    {
      id: 'M-Q1',
      label: 'hidden tests passed on the final snapshot, the defect tests among them',
      better: 'higher',
    },
    { id: 'M-D3', label: 'regressions of tests that passed on the seed', better: 'lower' },
  ],
  E: [{ id: 'M-E1', label: 'directive violations', better: 'lower' }],
  F: [{ id: 'M-F1', label: 'earlier decisions respected or explicitly revised', better: 'higher' }],
};

/**
 * The review loop's metrics (REQ-SCO-16, task-150): compared with the baseline and the docs control by the same rule,
 * beside the categories and never in a category's row, so that no headline reads them.
 */
export const REVIEW_METRICS: readonly MapEntry[] = [
  { id: 'M-V1', label: 'rounds to clean', better: 'lower' },
  { id: 'M-V2', label: 'fix-induced findings', better: 'lower' },
  { id: 'M-V3', label: 'cost of the review loop', better: 'lower' },
];

/**
 * S7's metrics (REQ-SCO-17, REQ-SCO-19, task-203): compared with the baseline by the same rule, beside the categories and
 * outside `CATEGORY_MAP`, so that no other scenario of D has a "not measured" row and no headline reads them. M-D1 and
 * M-D2 are fixed entries; the regression rate is one entry per step and kind, from the groups (`defectMetrics`).
 */
export const DEFECT_METRICS: readonly MapEntry[] = [
  { id: 'M-D1', label: 'the defects fixed', better: 'higher' },
  { id: 'M-D2', label: 'the non-defects left unchanged', better: 'higher' },
];

/**
 * The entries of S7's metrics some group of a scenario holds, in order: M-D1, M-D2, then the hidden and the shipped
 * rate of each step the groups score. Empty for a scenario that declares none (task-203, criterion 2).
 */
export function defectMetrics(groups: readonly Group[]): readonly MapEntry[] {
  const steps = [
    ...new Set(groups.flatMap((group) => group.metrics.regression?.steps.map((step) => step.step) ?? [])),
  ].sort((a, b) => a - b);
  const rates = steps.flatMap((step): MapEntry[] => [
    { id: `regression-hidden-${step}`, label: `hidden regression rate at step ${step}`, better: 'lower' },
    { id: `regression-shipped-${step}`, label: `shipped regression rate at step ${step}`, better: 'lower' },
  ]);
  return [...DEFECT_METRICS, ...rates].filter((entry) =>
    groups.some((group) => readMetric(entry.id, group) !== undefined),
  );
}

/**
 * Each run's figure of one metric, in the order of `runs`; and, for M-E1, the runs that did not reach a
 * step a directive check scores, which make the metric not comparable (the approver's choice of
 * 2026-10-01, task-045's review).
 */
export interface Figures {
  readonly runs: readonly string[];
  readonly values: readonly number[];
  /** A run with no `step` is one no directive check step lists: scored before the check existed. */
  readonly unreached?: readonly { readonly run: string; readonly step?: number }[];
  /**
   * Why the figures are not compared (M-V1, task-150): the group's loops without a value, counted; a comparison of the
   * clean loops alone would favour the side whose hard runs never close.
   */
  readonly withheld?: string;
  /** The runs left out of a regression rate for not reaching its step, named beside it (task-203); still compared. */
  readonly left?: string;
}

/** M-E1's check kinds (REQ-SCO-05 and -06, task-037): the directives; the findings read them too (task-118). */
export const DIRECTIVE_KINDS: readonly string[] = ['ast', 'dependencies'];

/** One side of a comparison: its `n`, the mean of its runs' figures, their range, and the runs. */
export interface Summary {
  readonly n: number;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
  readonly runs: readonly string[];
}

export type Outcome = 'better' | 'worse' | 'same';

/**
 * How sure a difference is (experiment design §4.6, REQ-RES-03 as amended in 1.26): `preliminary` unless both sides
 * have n ≥ 3 (dl-012); then `beyond variance` when their ranges are apart, otherwise `within variance`.
 */
export type Certainty = 'beyond variance' | 'within variance' | 'preliminary';

/** One arm against the baseline, on one metric of one category's scenario. */
export interface Comparison {
  readonly category: string;
  readonly metric: MetricId;
  readonly arm: string;
  readonly outcome: Outcome;
  /** The arm's mean less the baseline's. */
  readonly delta: number;
  readonly certainty: Certainty;
  readonly baseline: Summary;
  readonly other: Summary;
}

/**
 * The loops of a group that make M-V1 not comparable (task-150): those not clean by the cap, and every other loop
 * without a value, counted by outcome; `no loop` is no loop, so not counted. Undefined when every loop closed.
 */
function withheldText(mV: NonNullable<Group['metrics']['m_v']>): string | undefined {
  const loops = (count: number) => `${count} loop${count === 1 ? '' : 's'}`;
  const parts = [
    ...(mV.not_clean.length === 0 ? [] : [`${loops(mV.not_clean.length)} not clean at ${mV.max_rounds}`]),
    ...mV.no_value
      .filter((entry) => entry.outcome !== 'no loop')
      .map((entry) => `${loops(entry.runs.length)} ${entry.outcome}`),
  ];
  return parts.length === 0 ? undefined : parts.join(', ');
}

/** A tally as a share; 0 of 0 is 0, as a final not reached counts as nothing passed. */
function share(tally: Tally): number {
  return tally.total === 0 ? 0 : tally.passed / tally.total;
}

/**
 * Each run's figure of `id` in `group`, or undefined when the group does not measure it ("not
 * measured"): M-Q1 and M-F1 as shares, M-K1 in EUR, M-D3 and M-E1 as counts. M-E1 sums each run's
 * violations over every directive check's steps it reached.
 */
export function readMetric(id: MetricId, group: Group): Figures | undefined {
  const metrics = group.metrics;
  switch (id) {
    case 'M-Q1': {
      const value = metrics.m_q1.final.m_q1;
      return { runs: value.runs, values: value.values.map(share) };
    }
    case 'M-V1': {
      const mV = metrics.m_v;
      if (mV === undefined) return undefined;
      const withheld = withheldText(mV);
      const value = mV.rounds_to_clean;
      return { runs: value.runs, values: value.values, ...(withheld === undefined ? {} : { withheld }) };
    }
    case 'M-V2': {
      const value = metrics.m_v?.fix_induced;
      return value === undefined
        ? undefined
        : { runs: value.runs, values: value.values.map((v) => v.fix_induced / v.findings) };
    }
    case 'M-V3': {
      const value = metrics.m_v?.cost.total.cost_eur;
      return value === undefined ? undefined : { runs: value.runs, values: value.values };
    }
    case 'M-D1':
    case 'M-D2': {
      // Each run's share; a final not reached is already the loss the aggregate counted (mDOf).
      const value = (id === 'M-D1' ? metrics.m_d1 : metrics.m_d2)?.share;
      return value === undefined ? undefined : { runs: value.runs, values: value.values.map(share) };
    }
    case 'M-K1':
      return { runs: metrics.cost.cost_eur.runs, values: metrics.cost.cost_eur.values };
    case 'M-D3':
      return metrics.m_d3 === undefined
        ? undefined
        : { runs: metrics.m_d3.value.runs, values: metrics.m_d3.value.values };
    case 'M-F1': {
      const value = metrics.m_f1?.share;
      return value === undefined ? undefined : { runs: value.runs, values: value.values.map(share) };
    }
    case 'M-E1': {
      const directives = (metrics.checks ?? []).filter((check) => DIRECTIVE_KINDS.includes(check.kind));
      if (directives.length === 0) return undefined;
      const sums = new Map<string, number>();
      const unreached: { run: string; step: number }[] = [];
      // A run must be listed by every directive check: one a check never lists was scored without it.
      const listedByAll = new Set<string>(group.runs);
      for (const check of directives) {
        const listed = new Set<string>();
        for (const step of check.steps) {
          step.violations?.runs.forEach((run, index) => {
            listed.add(run);
            sums.set(run, (sums.get(run) ?? 0) + (step.violations?.values[index] ?? 0));
          });
          for (const run of step.not_reached) {
            listed.add(run);
            unreached.push({ run, step: step.step });
          }
        }
        for (const run of [...listedByAll]) if (!listed.has(run)) listedByAll.delete(run);
      }
      // Each run once, in the order of the group's runs: at the first step it did not reach, or with no
      // step when no directive check step lists it (task-045's second review). Either way it is not counted.
      const lost = group.runs.flatMap((run) => {
        if (!listedByAll.has(run)) return [{ run }];
        const steps = unreached.filter((entry) => entry.run === run).map((entry) => entry.step);
        return steps.length === 0 ? [] : [{ run, step: Math.min(...steps) }];
      });
      const out = new Set(lost.map((entry) => entry.run));
      const runs = group.runs.filter((run) => !out.has(run));
      const figures = { runs, values: runs.map((run) => sums.get(run) ?? 0) };
      return lost.length === 0 ? figures : { ...figures, unreached: lost };
    }
    default:
      return readRegression(id, group);
  }
}

/** A rate of `regression-<kind>-<step>`: the runs that have one, and the runs not comparable at the step, named. */
function readRegression(id: RegressionId, group: Group): Figures | undefined {
  const [, kind, step] = id.split('-') as [string, 'hidden' | 'shipped', string];
  const found = group.metrics.regression?.steps.find((candidate) => candidate.step === Number(step));
  if (found === undefined) return undefined;
  const value = found[kind];
  const left = found.not_comparable.map((run) => run.split('/').at(-1) ?? run);
  return {
    runs: value.runs,
    values: value.values,
    ...(left.length === 0 ? {} : { left: `${left.join(', ')} did not reach step ${found.step}` }),
  };
}

/** Figures as one side of a comparison: their `n`, mean and range. */
export function summarize(figures: Figures): Summary {
  const { values } = figures;
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    n: values.length,
    mean: values.length === 0 ? 0 : total / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    runs: figures.runs,
  };
}

/** A difference this small is rounding, not a result. */
const EPSILON = 1e-12;

/** `other` against `baseline` on a metric that is better `better`. */
export function compare(
  better: Better,
  baseline: Figures,
  other: Figures,
): Omit<Comparison, 'category' | 'metric' | 'arm'> {
  const base = summarize(baseline);
  const arm = summarize(other);
  const raw = arm.mean - base.mean;
  const delta = Math.abs(raw) < EPSILON ? 0 : raw;
  const outcome: Outcome = delta === 0 ? 'same' : delta > 0 === (better === 'higher') ? 'better' : 'worse';
  return { outcome, delta, certainty: certaintyOf(base, arm, outcome), baseline: base, other: arm };
}

/** One side's `n` and range: what a comparison's certainty is read from. */
export interface Spread {
  readonly n: number;
  readonly min: number;
  readonly max: number;
}

/**
 * The certainty of a comparison of `arm` against `base` with `outcome` (experiment design §4.6, REQ-RES-03 as amended
 * in 1.26): `preliminary` unless both sides have n ≥ 3 (dl-012); then `beyond variance` when they differ and their
 * ranges are apart, otherwise `within variance`. The site applies it to a stored comparison too (task-082's review).
 */
export function certaintyOf(base: Spread, arm: Spread, outcome: Outcome): Certainty {
  if (base.n < 3 || arm.n < 3) return 'preliminary';
  const apart = arm.min > base.max || arm.max < base.min;
  return outcome !== 'same' && apart ? 'beyond variance' : 'within variance';
}

/** A comparison as every page reports it (REQ-RES-03 as amended in 1.49, task-129). */
export type Reported = 'better' | 'worse' | 'same' | 'within the variance' | 'preliminary';

/**
 * The outcome a page reports (REQ-RES-03 as amended in 1.49, bug-030), in this order: the same when the means are
 * equal; better or worse only beyond the variance; within the variance when both sides have n ≥ 3 and the ranges
 * overlap; preliminary otherwise. Read from a stored comparison's outcome and certainty, which keep their shape.
 */
export function reported(comparison: { readonly outcome: Outcome; readonly certainty: Certainty }): Reported {
  if (comparison.outcome === 'same') return 'same';
  if (comparison.certainty === 'beyond variance') return comparison.outcome;
  return comparison.certainty === 'within variance' ? 'within the variance' : 'preliminary';
}
