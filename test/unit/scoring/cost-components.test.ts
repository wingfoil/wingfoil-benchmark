import { describe, expect, it } from 'vitest';

import type { ComponentLabels, CostFigures, CostScore, StepCost } from '../../../src/scoring/index.js';
import {
  COMPONENTS,
  attributeCost,
  compareComponents,
  estimateBase,
  stepCacheFigures,
} from '../../../src/scoring/index.js';

function figures(eur: number, cacheRead: number, input = 10, creation = 0): CostFigures {
  return {
    tokens: { input, output: 5, cache_creation: creation, cache_read: cacheRead },
    cost_usd: eur * 2,
    cost_eur: eur,
    cost_reported: true,
    wall_time_ms: 1,
    turns: 1,
    interventions: 0,
  };
}

function step(n: number, f: CostFigures): StepCost {
  return { n, outcome: 'completed', ...f };
}

function score(steps: readonly StepCost[], setupEur = 0.5): CostScore {
  let total = 0;
  for (const s of steps) if ('cost_eur' in s) total += s.cost_eur;
  return {
    usd_to_eur: 0.5,
    steps,
    run: figures(total, 0),
    setup:
      setupEur === 0
        ? { not_recorded: true }
        : {
            tokens: figures(0, 0).tokens,
            cost_usd: 1,
            cost_eur: setupEur,
            wall_time_ms: 1,
            turns: 1,
          },
  };
}

function unwrap<T>(r: { ok: true; value: T } | { ok: false; issues: readonly { message: string }[] }): T {
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  return r.value;
}

describe('attributeCost (dl-033, REQ-SCO-13)', () => {
  it('places what the records show and reports the rest as unattributed, never spread', () => {
    const run = score([step(1, figures(4, 100))]);
    const attributed = attributeCost(run, {
      fixed_context_eur: 1,
      calls: [
        { component: 'exploration', cost_eur: 0.75 },
        { component: 'the-work', cost_eur: 1.25 },
      ],
    });

    expect(attributed.total_eur).toBe(4);
    expect(attributed.components['fixed-context']).toBe(1);
    // The setup is apart from the run's sums (M-K3): reported, never taken from the remainder.
    expect(attributed.components.setup).toBe(0.5);
    expect(attributed.components.exploration).toBe(0.75);
    expect(attributed.components['the-work']).toBe(1.25);
    expect(attributed.components.recovery).toBe(0);
    expect(attributed.unattributed_eur).toBe(1);
  });

  it('reports everything as unattributed when the run recorded no breakdown', () => {
    const attributed = attributeCost(score([step(1, figures(3, 0))], 0), {});
    expect(attributed.unattributed_eur).toBe(3);
    expect(Object.keys(attributed.components)).toEqual([...COMPONENTS]);
  });

  it('never lets attributions exceed the total: the excess is flagged, not a negative remainder', () => {
    const attributed = attributeCost(score([step(1, figures(1, 0))], 0), {
      calls: [{ component: 'the-work', cost_eur: 2 }],
    });
    expect(attributed.over_attributed).toBe(true);
    expect(attributed.unattributed_eur).toBe(0);
  });
});

const WING_LABELS: ComponentLabels = {
  'fixed-context': { kind: 'base', direction: 'disadvantage' },
  setup: { kind: 'base', direction: 'disadvantage' },
  exploration: { kind: 'specific', direction: 'advantage' },
  'the-work': { kind: 'base', direction: 'none' },
  'process-recording': { kind: 'specific', direction: 'disadvantage' },
  'gates-and-approvals': { kind: 'specific', direction: 'disadvantage' },
  recovery: { kind: 'specific', direction: 'none' },
};

/** The baseline arm has no process to record or gate, and explores more: not the wingfoil arm's labels. */
const BASE_LABELS: ComponentLabels = {
  ...WING_LABELS,
  exploration: { kind: 'specific', direction: 'disadvantage' },
  'process-recording': { kind: 'specific', direction: 'none' },
  'gates-and-approvals': { kind: 'specific', direction: 'none' },
};

const ARM_LABELS = { wingfoil: WING_LABELS, baseline: BASE_LABELS };

describe('compareComponents (dl-033 points 2 and 4)', () => {
  const wing = attributeCost(score([step(1, figures(6, 0))], 0.5), {
    fixed_context_eur: 2,
    calls: [
      { component: 'the-work', cost_eur: 1 },
      { component: 'gates-and-approvals', cost_eur: 1 },
      { component: 'process-recording', cost_eur: 0.5 },
    ],
  });
  const base = attributeCost(score([step(1, figures(3, 0))], 0), {
    fixed_context_eur: 0.5,
    calls: [
      { component: 'the-work', cost_eur: 1 },
      { component: 'exploration', cost_eur: 1 },
    ],
  });
  const compare = () =>
    unwrap(compareComponents({ arm: 'wingfoil', cost: wing }, { arm: 'baseline', cost: base }, ARM_LABELS));

  it('reports the total ratio and each component difference, base apart from specific', () => {
    const c = compare();
    expect(c.total_ratio).toBe(2);
    expect(c.differences['fixed-context']).toBe(1.5);
    expect(c.differences.exploration).toBe(-1);
    expect(c.differences['gates-and-approvals']).toBe(1);
    expect(c.base_difference_eur).toBe(2);
    expect(c.specific_difference_eur).toBe(0.5);
    expect(c.unattributed_difference_eur).toBe(1);
  });

  it("states each component's label for each arm, so one arm's advantage is not the other's", () => {
    const c = compare();
    expect(c.labels.wingfoil?.exploration.direction).toBe('advantage');
    expect(c.labels.baseline?.exploration.direction).toBe('disadvantage');
  });

  it('sums each arm by its own labels: a component base for one arm and specific for the other', () => {
    const odd = {
      wingfoil: WING_LABELS,
      baseline: { ...BASE_LABELS, exploration: { kind: 'base', direction: 'none' } },
    } as const;
    const c = unwrap(
      compareComponents({ arm: 'wingfoil', cost: wing }, { arm: 'baseline', cost: base }, odd),
    );
    // wingfoil base 2 + 0.5 + 1 = 3.5; baseline base 0.5 + 1 + 1 = 2.5; wingfoil specific 1.5, baseline 0.
    expect(c.base_difference_eur).toBe(1);
    expect(c.specific_difference_eur).toBe(1.5);
  });

  it('reports the fixed context of each arm on its own (dl-033 point 5)', () => {
    expect(compare().fixed_context).toEqual({ wingfoil: 2, baseline: 0.5 });
  });

  it('refuses two arms of one name: their fixed contexts would collapse', () => {
    const r = compareComponents({ arm: 'a', cost: wing }, { arm: 'a', cost: base }, { a: WING_LABELS });
    expect(r.ok).toBe(false);
  });

  it('refuses an arm that has no labels', () => {
    const r = compareComponents(
      { arm: 'wingfoil', cost: wing },
      { arm: 'baseline', cost: base },
      { wingfoil: WING_LABELS },
    );
    expect(r.ok).toBe(false);
  });

  it('has no ratio when the second arm cost nothing', () => {
    const zero = attributeCost(score([step(1, figures(0, 0))], 0), {});
    const c = unwrap(
      compareComponents({ arm: 'wingfoil', cost: wing }, { arm: 'baseline', cost: zero }, ARM_LABELS),
    );
    expect(c.total_ratio).toBeNull();
  });
});

describe('estimateBase (dl-033 point 4: the base from the scenarios whose specific components are small)', () => {
  const pair = (scenario: string, wingExploration: number, wingWork: number, baseWork: number) => {
    const wing = attributeCost(score([step(1, figures(20, 0))], 0), {
      fixed_context_eur: 2,
      calls: [
        { component: 'the-work', cost_eur: wingWork },
        { component: 'exploration', cost_eur: wingExploration },
      ],
    });
    const base = attributeCost(score([step(1, figures(20, 0))], 0), {
      fixed_context_eur: 1,
      calls: [{ component: 'the-work', cost_eur: baseWork }],
    });
    return {
      scenario,
      comparison: unwrap(
        compareComponents({ arm: 'wingfoil', cost: wing }, { arm: 'baseline', cost: base }, ARM_LABELS),
      ),
    };
  };

  it('uses only scenarios whose specific cost is a small share of the pair, and takes their median', () => {
    const estimate = estimateBase([
      pair('s1', 0, 5, 4), // base difference (2 + 5) - (1 + 4) = 2
      pair('s2', 1, 6, 4), // 3, specific 1 of 40: small
      pair('s3', 0, 9, 4), // 6
      pair('s10', 15, 5, 4), // specific 15 of 40: large, left out
    ]);
    expect(estimate.scenarios).toEqual(['s1', 's2', 's3']);
    expect(estimate.base_difference_eur).toBe(3);
  });

  it('has no estimate when every scenario has large specific components', () => {
    const estimate = estimateBase([pair('s10', 15, 5, 4)]);
    expect(estimate.base_difference_eur).toBeNull();
    expect(estimate.scenarios).toEqual([]);
  });

  it('takes the mean of the two middle values', () => {
    expect(estimateBase([pair('s1', 0, 5, 4), pair('s2', 0, 9, 4)]).base_difference_eur).toBe(4);
  });
});

describe('stepCacheFigures (criterion 3a)', () => {
  it('gives each step its cache hit rate and flags one far below its arm', () => {
    const run = score([
      step(1, figures(1, 900, 50, 50)), // 900 / 1000 = 0.9
      step(2, figures(1, 950, 25, 25)), // 0.95
      step(3, figures(1, 100, 450, 450)), // 0.1: broken cache
    ]);
    const c = stepCacheFigures(run, { rulesTokens: new Map([[1, 100]]) });

    expect(c.steps.map((s) => s.hit_rate)).toEqual([0.9, 0.95, 0.1]);
    expect(c.arm_hit_rate).toBeCloseTo(1950 / 3000, 10);
    expect(c.steps.map((s) => s.flagged)).toEqual([false, false, true]);
    expect(c.steps[0]?.rules_share).toBe(0.1);
    expect(c.steps[1]?.rules_share).toBeNull();
  });

  it('skips a step the run never reached', () => {
    const run = score([{ n: 1, not_reached: true }, step(2, figures(1, 10))]);
    expect(stepCacheFigures(run, {}).steps.map((s) => s.n)).toEqual([2]);
  });
});
