import { fail, ok, testsDecision } from '../core/index.js';
import type { OracleItem, Result } from '../core/index.js';

import type { FinalScore, StepScore } from './score.js';

/**
 * S7's metrics (requirements 1.70, task-198): the regression rate per step (REQ-SCO-17) and M-D1 and M-D2
 * (REQ-SCO-19). Pure functions of what scoring already holds, deterministic as REQ-SCO-03: sets of test keys, no clock,
 * a rate kept as its two integers and rounded once.
 */

/** One step's tests in one group of suites: those scored and those of them that failed; or that it was not reached. */
export type StepTests =
  | { readonly n: number; readonly tests: readonly string[]; readonly failed: readonly string[] }
  | { readonly n: number; readonly not_reached: true };

/**
 * One kind of test at one step: the tests that passed at the step before and fail now, over those that passed at the
 * step before (both scored at the two steps). No `rate` when none passed before (REQ-SCO-17: no rate for k).
 */
export interface StepRegression {
  readonly regressed: number;
  readonly passed_before: number;
  readonly rate?: number;
}

/** A step after the first: its hidden and shipped regressions apart, or "not comparable" when it or the step before was not reached. */
export type RegressionStep =
  | { readonly n: number; readonly hidden: StepRegression; readonly shipped: StepRegression }
  | { readonly n: number; readonly not_comparable: true };

/**
 * The regression rate per step of a run (REQ-SCO-17): per step k ≥ 2, the hidden and the shipped tests apart; the run's
 * two flags, true when no step has a regression of that kind; and the count of the shipped files the run changed
 * from the seed's, never their paths.
 */
export interface RegressionScore {
  readonly steps: readonly RegressionStep[];
  readonly zero_regression: boolean;
  readonly zero_regression_shipped: boolean;
  readonly shipped_changed: number;
}

/** A rate's decimal places: the one rounding, made once at the end. */
const RATE_PLACES = 4;

/**
 * The regression rate per step (REQ-SCO-17): `hidden` and `shipped` list the same steps, in order. A test that failed
 * at k − 1 and passes at k is a repair and is counted nowhere: a repair is never netted against a regression.
 */
export function regressionOf(input: {
  readonly hidden: readonly StepTests[];
  readonly shipped: readonly StepTests[];
  readonly shippedChanged: number;
}): RegressionScore {
  const steps = input.hidden.slice(1).map((current, index): RegressionStep => {
    const before = input.hidden[index] as StepTests;
    const shippedBefore = input.shipped[index];
    const shippedNow = input.shipped[index + 1];
    if (
      'not_reached' in current ||
      'not_reached' in before ||
      shippedBefore === undefined ||
      shippedNow === undefined ||
      'not_reached' in shippedBefore ||
      'not_reached' in shippedNow
    ) {
      return { n: current.n, not_comparable: true };
    }
    return {
      n: current.n,
      hidden: between(before, current),
      shipped: between(shippedBefore, shippedNow),
    };
  });
  const none = (kind: 'hidden' | 'shipped') =>
    steps.every((step) => 'not_comparable' in step || step[kind].regressed === 0);
  return {
    steps,
    zero_regression: none('hidden'),
    zero_regression_shipped: none('shipped'),
    shipped_changed: input.shippedChanged,
  };
}

type Reached = Extract<StepTests, { tests: readonly string[] }>;

/** The tests passing at `before` and failing at `now`, over those passing at `before`, among the tests scored at both. */
function between(before: Reached, now: Reached): StepRegression {
  const scoredNow = new Set(now.tests);
  const failedBefore = new Set(before.failed);
  const failedNow = new Set(now.failed);
  const passedBefore = before.tests.filter((key) => !failedBefore.has(key) && scoredNow.has(key));
  const regressed = passedBefore.filter((key) => failedNow.has(key)).length;
  if (passedBefore.length === 0) return { regressed, passed_before: 0 };
  const scale = 10 ** RATE_PLACES;
  return {
    regressed,
    passed_before: passedBefore.length,
    rate: Math.round((regressed * scale) / passedBefore.length) / scale,
  };
}

/**
 * Each step's tests as {@link regressionOf} reads them: the census keys of the suites scored at it (`census`, by suite
 * id) and those of them that failed.
 */
export function stepTests(
  steps: readonly StepScore[],
  census: ReadonlyMap<string, readonly string[]>,
): StepTests[] {
  return steps.map((step) =>
    'not_reached' in step
      ? { n: step.n, not_reached: true }
      : {
          n: step.n,
          tests: step.suites.flatMap((suite) => census.get(suite.id) ?? []),
          failed: step.suites.flatMap((suite) => suite.failed),
        },
  );
}

/**
 * M-D1 or M-D2 (REQ-SCO-19): the items whose hidden tests all pass on the final snapshot, over the items declared, and
 * each item by its id with passed or failed; or that the final snapshot was not reached.
 */
export type MDScore =
  | {
      readonly passed: number;
      readonly total: number;
      readonly items: readonly { readonly id: string; readonly passed: boolean }[];
    }
  | { readonly not_reached: true };

/** The last element of a test key (`file > describe > name`): the test's own name. */
function nameOf(key: string): string {
  return key.slice(key.lastIndexOf(' > ') + 3);
}

/**
 * M-D1 (`defects`) or M-D2 (`non_defects`) (REQ-SCO-19), from `tests`, the hidden census's keys: an item passes when
 * every test named `<id>:` passes on the final snapshot. Undefined when the oracle declares no such item; an oracle
 * error, never a zero, when a declared item has no hidden test.
 */
export function mDItems(
  field: 'defects' | 'non_defects',
  items: readonly OracleItem[],
  tests: readonly string[],
  final: FinalScore,
): Result<MDScore | undefined> {
  if (items.length === 0) return ok(undefined);
  const own = (id: string) => tests.filter((key) => testsDecision(nameOf(key), id));
  const untested = items.find((item) => own(item.id).length === 0);
  if (untested !== undefined) {
    return fail([
      { path: `oracle.${field}[${untested.id}]`, message: `has no hidden test named '${untested.id}: …'` },
    ]);
  }
  if ('not_reached' in final) return ok({ not_reached: true });
  const failing = new Set(final.suites.flatMap((suite) => suite.failed));
  const scored = items.map((item) => ({
    id: item.id,
    passed: own(item.id).every((key) => !failing.has(key)),
  }));
  return ok({ passed: scored.filter((item) => item.passed).length, total: scored.length, items: scored });
}
