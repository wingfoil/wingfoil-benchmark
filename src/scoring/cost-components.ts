import { fail, ok } from '../core/index.js';
import type { Result } from '../core/index.js';

import type { CostScore } from './cost.js';

/**
 * dl-033's catalogue of cost components (REQ-SCO-13), each defined by what a transcript or a run's files show,
 * never by one harness's format.
 */
export const COMPONENTS = [
  'fixed-context',
  'setup',
  'exploration',
  'the-work',
  'process-recording',
  'gates-and-approvals',
  'recovery',
] as const;

export type Component = (typeof COMPONENTS)[number];

/** A component's per-arm label, written before the runs (dl-033 point 2). */
export interface ComponentLabel {
  readonly kind: 'base' | 'specific';
  readonly direction: 'advantage' | 'disadvantage' | 'none';
}

export type ComponentLabels = Readonly<Record<Component, ComponentLabel>>;

/** A part of a run's cost a record places in a component (tool calls priced from the transcript). */
export interface ComponentCall {
  readonly component: Exclude<Component, 'setup' | 'fixed-context'>;
  readonly cost_eur: number;
}

/** What the run's records place, beyond what `score.json`'s cost already holds. */
export interface Attribution {
  /** The session's first input, priced (manual, rules, directives, Memory read at start). */
  readonly fixed_context_eur?: number;
  readonly calls?: readonly ComponentCall[];
}

/** A run's cost by component, and what no record could place. */
export interface AttributedCost {
  readonly total_eur: number;
  readonly components: Readonly<Record<Component, number>>;
  /** The run's cost no record places: reported as such, never spread over the components. */
  readonly unattributed_eur: number;
  /** True when the placed parts exceed the run's total: the records disagree, and nothing is negative. */
  readonly over_attributed: boolean;
}

/** Money is kept to a millionth of a unit, as `cost.ts` keeps it. */
function money(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * Attribute a run's cost to the catalogue. The setup is M-K3's, apart from the run's sums, so it is reported
 * but never taken from the remainder; the rest of the run's cost, less what the records place, is `unattributed`.
 */
export function attributeCost(cost: CostScore, attribution: Attribution): AttributedCost {
  const components = Object.fromEntries(COMPONENTS.map((name) => [name, 0])) as Record<Component, number>;
  components['fixed-context'] = money(attribution.fixed_context_eur ?? 0);
  components.setup = 'not_recorded' in cost.setup ? 0 : money(cost.setup.cost_eur);
  for (const call of attribution.calls ?? []) {
    components[call.component] = money(components[call.component] + call.cost_eur);
  }
  const placed = money(
    COMPONENTS.filter((name) => name !== 'setup').reduce((sum, name) => sum + components[name], 0),
  );
  const total = cost.run.cost_eur;
  return {
    total_eur: total,
    components,
    unattributed_eur: Math.max(0, money(total - placed)),
    over_attributed: placed > total,
  };
}

/**
 * The mean of several runs' attributed costs, component by component: the repetitions of one group (REQ-SCO-04).
 * One run is its own mean. Over-attribution in any run is kept; the mean of nothing is nothing.
 */
export function meanCost(costs: readonly AttributedCost[]): AttributedCost {
  const n = costs.length;
  const mean = (pick: (cost: AttributedCost) => number): number =>
    n === 0 ? 0 : money(costs.reduce((sum, cost) => sum + pick(cost), 0) / n);
  return {
    total_eur: mean((cost) => cost.total_eur),
    components: Object.fromEntries(
      COMPONENTS.map((name) => [name, mean((cost) => cost.components[name])]),
    ) as Record<Component, number>,
    unattributed_eur: mean((cost) => cost.unattributed_eur),
    over_attributed: costs.some((cost) => cost.over_attributed),
  };
}

/** One arm's attributed cost. */
export interface ArmCost {
  readonly arm: string;
  readonly cost: AttributedCost;
}

/** Two arms compared: the total ratio and its components, base apart from specific (dl-033 point 4). */
export interface ComponentComparison {
  /** A's total over B's; null when B cost nothing. */
  readonly total_ratio: number | null;
  /** A less B, by component, in euros. */
  readonly differences: Readonly<Record<Component, number>>;
  /** A's base components less B's, each arm's by its own labels. */
  readonly base_difference_eur: number;
  /** A's specific components less B's, each arm's by its own labels. */
  readonly specific_difference_eur: number;
  readonly unattributed_difference_eur: number;
  /** Each arm's fixed context on its own: a docs control's is a treatment, not a process cost (point 5). */
  readonly fixed_context: Readonly<Record<string, number>>;
  /** The labels each arm's components were read by (dl-033 point 2): an advantage for one is not the other's. */
  readonly labels: Readonly<Record<string, ComponentLabels>>;
  /** The specific components of both arms, summed: how much of the pair is scenario-specific. */
  readonly specific_cost_eur: number;
  /** Both arms' totals, summed. */
  readonly compared_total_eur: number;
}

/** The cost an arm holds in the components of one kind, by that arm's own labels. */
function costOfKind(arm: ArmCost, labels: ComponentLabels, kind: ComponentLabel['kind']): number {
  return money(
    COMPONENTS.filter((name) => labels[name].kind === kind).reduce(
      (s, name) => s + arm.cost.components[name],
      0,
    ),
  );
}

/**
 * Compare arm `a` with arm `b` by component. `labels` is keyed by arm name: each arm's components are labelled for
 * that arm (dl-033 point 2), so an advantage for one and a disadvantage for the other can both be stated. Refused
 * (never guessed) when the two arms share a name, or an arm has no labels.
 */
export function compareComponents(
  a: ArmCost,
  b: ArmCost,
  labels: Readonly<Record<string, ComponentLabels>>,
): Result<ComponentComparison> {
  if (a.arm === b.arm) {
    return fail([{ path: 'arm', message: `two arms of one name (${a.arm}): their figures would collapse` }]);
  }
  const missing = [a.arm, b.arm].filter((arm) => labels[arm] === undefined);
  if (missing.length > 0) {
    return fail(missing.map((arm) => ({ path: `labels.${arm}`, message: 'an arm has no component labels' })));
  }
  const labelsA = labels[a.arm] as ComponentLabels;
  const labelsB = labels[b.arm] as ComponentLabels;
  const differences = Object.fromEntries(
    COMPONENTS.map((name) => [name, money(a.cost.components[name] - b.cost.components[name])]),
  ) as Record<Component, number>;
  return ok({
    total_ratio: b.cost.total_eur === 0 ? null : a.cost.total_eur / b.cost.total_eur,
    differences,
    base_difference_eur: money(costOfKind(a, labelsA, 'base') - costOfKind(b, labelsB, 'base')),
    specific_difference_eur: money(costOfKind(a, labelsA, 'specific') - costOfKind(b, labelsB, 'specific')),
    unattributed_difference_eur: money(a.cost.unattributed_eur - b.cost.unattributed_eur),
    fixed_context: {
      [a.arm]: a.cost.components['fixed-context'],
      [b.arm]: b.cost.components['fixed-context'],
    },
    labels: { [a.arm]: labelsA, [b.arm]: labelsB },
    specific_cost_eur: money(costOfKind(a, labelsA, 'specific') + costOfKind(b, labelsB, 'specific')),
    compared_total_eur: money(a.cost.total_eur + b.cost.total_eur),
  });
}

/** A scenario's comparison of the same two arms. */
export interface ScenarioComparison {
  readonly scenario: string;
  readonly comparison: ComponentComparison;
}

/** A scenario whose specific components are at most this share of the pair's cost counts as "small" (dl-033 point 4). */
export const SMALL_SPECIFIC_SHARE = 0.1;

/** The base difference estimated across scenarios, and which scenarios it rests on. */
export interface BaseEstimate {
  /** The median of the chosen scenarios' base differences, A less B; null when no scenario qualifies. */
  readonly base_difference_eur: number | null;
  /** The scenarios used, in the order given. */
  readonly scenarios: readonly string[];
}

/**
 * The base part of the arms' difference (dl-033 point 4), estimated from the scenarios whose specific components are
 * absent or small (at most `SMALL_SPECIFIC_SHARE` of the pair's cost): the median of their base differences. A
 * scenario with large specific components says little of the base and is left out; none qualifying gives no estimate.
 */
export function estimateBase(scenarios: readonly ScenarioComparison[]): BaseEstimate {
  const chosen = scenarios.filter(
    ({ comparison }) =>
      comparison.compared_total_eur > 0 &&
      comparison.specific_cost_eur / comparison.compared_total_eur <= SMALL_SPECIFIC_SHARE,
  );
  const sorted = chosen.map(({ comparison }) => comparison.base_difference_eur).sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  const base =
    sorted.length === 0
      ? null
      : sorted.length % 2 === 1
        ? (sorted[middle] as number)
        : money(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2);
  return { base_difference_eur: base, scenarios: chosen.map((s) => s.scenario) };
}

/** A step whose cache hit rate is below this share of its arm's is flagged (criterion 3a). */
export const LOW_CACHE_SHARE = 0.5;

export interface StepCache {
  readonly n: number;
  /** cache reads over all input tokens (fresh, cache-creating, cache-reading). */
  readonly hit_rate: number;
  /** The share of the step's input tokens spent reading rules and decisions; null where records cannot tell. */
  readonly rules_share: number | null;
  readonly flagged: boolean;
}

export interface CacheFigures {
  readonly arm_hit_rate: number;
  readonly steps: readonly StepCache[];
}

/** Input tokens the records tell were rules and decisions, by step number. */
export interface CacheRequest {
  readonly rulesTokens?: ReadonlyMap<number, number>;
}

function hitRate(tokens: { input: number; cache_creation: number; cache_read: number }): number {
  const all = tokens.input + tokens.cache_creation + tokens.cache_read;
  return all === 0 ? 0 : tokens.cache_read / all;
}

/**
 * Per step, the prompt-cache hit rate and the share of input tokens reading rules and decisions, from the
 * usage records alone; a step whose rate is far below its arm's is flagged (task-175, criterion 3a).
 */
export function stepCacheFigures(cost: CostScore, request: CacheRequest): CacheFigures {
  const reached = cost.steps.flatMap((step) => ('tokens' in step ? [step] : []));
  const arm = hitRate(
    reached.reduce(
      (sum, s) => ({
        input: sum.input + s.tokens.input,
        cache_creation: sum.cache_creation + s.tokens.cache_creation,
        cache_read: sum.cache_read + s.tokens.cache_read,
      }),
      { input: 0, cache_creation: 0, cache_read: 0 },
    ),
  );
  const steps = reached.map((s): StepCache => {
    const rate = hitRate(s.tokens);
    const all = s.tokens.input + s.tokens.cache_creation + s.tokens.cache_read;
    const rules = request.rulesTokens?.get(s.n);
    return {
      n: s.n,
      hit_rate: rate,
      rules_share: rules === undefined || all === 0 ? null : rules / all,
      flagged: rate < arm * LOW_CACHE_SHARE,
    };
  });
  return { arm_hit_rate: arm, steps };
}
