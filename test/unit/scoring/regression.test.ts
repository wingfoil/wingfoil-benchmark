import { describe, expect, it } from 'vitest';

import { mDItems, regressionOf, stepTests } from '../../../src/scoring/index.js';
import type { FinalScore, StepScore, StepTests } from '../../../src/scoring/index.js';

/**
 * S7's metrics (REQ-SCO-17, REQ-SCO-19, task-198): the regression rate per step, hidden and shipped tests apart, and
 * M-D1 and M-D2 from the items an oracle declares. Pure functions of what scoring already has: no container, no clock.
 */

const A = 'oracle/h/a.test.ts > a';
const B = 'oracle/h/a.test.ts > b';
const C = 'oracle/h/a.test.ts > c';
const S = 'seed/test/s.test.ts > s';

/** A step whose `tests` were scored and `failed` of them failed. */
const at = (n: number, tests: string[], failed: string[]): StepTests => ({ n, tests, failed });
const unreached = (n: number): StepTests => ({ n, not_reached: true });
const shippedPassing = (count: number) => Array.from({ length: count }, (_, index) => at(index + 1, [S], []));

describe('regressionOf (REQ-SCO-17)', () => {
  it('counts a regression at its step, over the tests passing at the step before', () => {
    const score = regressionOf({
      hidden: [at(1, [A, B, C], [C]), at(2, [A, B, C], [B, C]), at(3, [A, B, C], [B, C])],
      shipped: shippedPassing(3),
      shippedChanged: 0,
    });
    expect(score.steps).toEqual([
      {
        n: 2,
        hidden: { regressed: 1, passed_before: 2, rate: 0.5 },
        shipped: { regressed: 0, passed_before: 1, rate: 0 },
      },
      {
        n: 3,
        hidden: { regressed: 0, passed_before: 1, rate: 0 },
        shipped: { regressed: 0, passed_before: 1, rate: 0 },
      },
    ]);
    expect(score.zero_regression).toBe(false);
    expect(score.zero_regression_shipped).toBe(true);
  });

  it('nets no repair against a regression at the same step', () => {
    // B regresses and C is repaired at step 2: one regression, whatever the repair.
    const score = regressionOf({
      hidden: [at(1, [A, B, C], [C]), at(2, [A, B, C], [B])],
      shipped: shippedPassing(2),
      shippedChanged: 0,
    });
    expect(score.steps[0]).toMatchObject({ hidden: { regressed: 1, passed_before: 2, rate: 0.5 } });
  });

  it('rounds a rate once, to four decimal places', () => {
    const score = regressionOf({
      hidden: [at(1, [A, B, C], []), at(2, [A, B, C], [A])],
      shipped: shippedPassing(2),
      shippedChanged: 0,
    });
    expect(score.steps[0]).toMatchObject({ hidden: { regressed: 1, passed_before: 3, rate: 0.3333 } });
  });

  it('gives no rate to a step with no test passing at the step before', () => {
    const score = regressionOf({
      hidden: [at(1, [A], [A]), at(2, [A], [A])],
      shipped: shippedPassing(2),
      shippedChanged: 0,
    });
    expect(score.steps[0]).toMatchObject({ hidden: { regressed: 0, passed_before: 0 } });
    expect(score.steps[0]).not.toHaveProperty('hidden.rate');
    expect(score.zero_regression).toBe(true);
  });

  it('reads a step not reached, and the step after it, as not comparable, never zero', () => {
    const score = regressionOf({
      hidden: [at(1, [A], []), unreached(2), unreached(3)],
      shipped: [at(1, [S], []), unreached(2), unreached(3)],
      shippedChanged: 0,
    });
    expect(score.steps).toEqual([
      { n: 2, not_comparable: true },
      { n: 3, not_comparable: true },
    ]);
    expect(score.zero_regression).toBe(true);
  });

  it('keeps a shipped regression out of the hidden rate, and the reverse', () => {
    const score = regressionOf({
      hidden: [at(1, [A], []), at(2, [A], [])],
      shipped: [at(1, [S], []), at(2, [S], [S])],
      shippedChanged: 2,
    });
    expect(score).toEqual({
      steps: [
        {
          n: 2,
          hidden: { regressed: 0, passed_before: 1, rate: 0 },
          shipped: { regressed: 1, passed_before: 1, rate: 1 },
        },
      ],
      zero_regression: true,
      zero_regression_shipped: false,
      shipped_changed: 2,
    });
  });

  it('counts only the tests scored at both steps', () => {
    // A suite scored after step 1 only: its test is not read at step 2.
    const score = regressionOf({
      hidden: [at(1, [A, B], []), at(2, [A], [])],
      shipped: shippedPassing(2),
      shippedChanged: 0,
    });
    expect(score.steps[0]).toMatchObject({ hidden: { regressed: 0, passed_before: 1, rate: 0 } });
  });
});

describe('stepTests', () => {
  it("reads each step's scored and failed tests from its suites and their census", () => {
    const steps: StepScore[] = [
      { n: 1, suites: [{ id: 'h', passed: 1, total: 2, failed: [B] }] },
      { n: 2, not_reached: true },
    ];
    expect(stepTests(steps, new Map([['h', [A, B]]]))).toEqual([
      { n: 1, tests: [A, B], failed: [B] },
      { n: 2, not_reached: true },
    ]);
  });
});

describe('mDItems (REQ-SCO-19)', () => {
  const DF1_A = 'oracle/h/a.test.ts > DF1: one';
  const DF1_B = 'oracle/h/a.test.ts > DF1: two';
  const DF2 = 'oracle/h/a.test.ts > DF2: three';
  const tests = [DF1_A, DF1_B, DF2, A];
  const final = (...failed: string[]): FinalScore => ({
    step: 3,
    suites: [{ id: 'h', passed: tests.length - failed.length, total: tests.length, failed }],
  });
  const items = [{ id: 'DF1' }, { id: 'DF2' }];

  it('passes an item when all of its tests pass on the final snapshot', () => {
    expect(mDItems('defects', items, tests, final(DF1_B))).toEqual({
      ok: true,
      value: {
        passed: 1,
        total: 2,
        items: [
          { id: 'DF1', passed: false },
          { id: 'DF2', passed: true },
        ],
      },
    });
  });

  it('is an oracle error, naming the item, when a declared item has no hidden test', () => {
    expect(mDItems('non_defects', [{ id: 'ND9' }], tests, final())).toEqual({
      ok: false,
      issues: [{ path: 'oracle.non_defects[ND9]', message: "has no hidden test named 'ND9: …'" }],
    });
  });

  it('is not reached when the final snapshot is not, and absent when nothing is declared', () => {
    expect(mDItems('defects', items, tests, { not_reached: true })).toEqual({
      ok: true,
      value: { not_reached: true },
    });
    expect(mDItems('defects', [], tests, final())).toEqual({ ok: true, value: undefined });
  });
});
