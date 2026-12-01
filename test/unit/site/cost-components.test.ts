import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  COST_COMPONENTS_PAGE,
  costComponentsPage,
  costComponentsSummary,
  readCostComponents,
} from '../../../src/site/cost-components.js';
import type { CostComponentsView } from '../../../src/site/cost-components.js';

const COMPONENTS = [
  'fixed-context',
  'setup',
  'exploration',
  'the-work',
  'process-recording',
  'gates-and-approvals',
  'recovery',
] as const;

const label = (kind: 'base' | 'specific', direction: string) => ({ kind, direction });
const labels = (direction: string) =>
  Object.fromEntries(
    COMPONENTS.map((name) => [name, label(name === 'the-work' ? 'base' : 'specific', direction)]),
  );

function view(overrides: Partial<CostComponentsView['comparisons'][number]> = {}): CostComponentsView {
  return {
    cost_components_version: 1,
    campaign: 'abcdef012345',
    execution: 1,
    components: [...COMPONENTS],
    comparisons: [
      {
        scenario: 'S1',
        version: '1.0',
        model: 'm',
        arm: 'wingfoil',
        against: 'baseline',
        total_ratio: 2,
        differences: Object.fromEntries(COMPONENTS.map((name, i) => [name, i - 2])),
        base_difference_eur: 1.5,
        specific_difference_eur: 0.25,
        unattributed_difference_eur: 0.5,
        fixed_context: { wingfoil: 2, baseline: 0.5 },
        labels: { wingfoil: labels('disadvantage'), baseline: labels('none') },
        specific_cost_eur: 3,
        compared_total_eur: 10,
        runs: { arm: 3, against: 3 },
        coverage: { attributed_steps: 2, steps: 6 },
        ...overrides,
      },
    ],
    base_estimates: [
      {
        arm: 'wingfoil',
        against: 'baseline',
        model: 'm',
        base_difference_eur: 1.25,
        scenarios: ['S1@1.0', 'S2@1.0'],
      },
      { arm: 'speckit', against: 'baseline', model: 'm', base_difference_eur: null, scenarios: [] },
    ],
    cache: [
      {
        run: 'S1/wingfoil/1',
        scenario: 'S1',
        version: '1.0',
        model: 'm',
        arm: 'wingfoil',
        arm_hit_rate: 0.8,
        steps: [
          { n: 1, hit_rate: 0.9, rules_share: null, flagged: false },
          { n: 2, hit_rate: 0.1, rules_share: null, flagged: true },
          { n: 3, hit_rate: 0.85, rules_share: 0.25, flagged: false },
        ],
      },
    ],
    cache_notes: ['rules_share is null: the usage records give tokens per message'],
  };
}

describe('costComponentsPage (REQ-RES-02 as amended in 1.65, dl-033, task-175, task-184)', () => {
  const html = costComponentsPage('Heading', view());

  it('shows the total ratio and each component difference, base apart from specific', () => {
    expect(html).toContain('S1@1.0');
    expect(html).toContain('wingfoil');
    expect(html).toContain('2.00×');
    for (const name of COMPONENTS) expect(html).toContain(name);
    expect(html).toMatch(/base[^<]*<\/th>[\s\S]*1\.5000 €/);
    expect(html).toContain('0.2500 €');
  });

  it("states each arm's label for each component, so neither arm's expectation stands for the other's", () => {
    expect(html).toContain('wingfoil: disadvantage');
    expect(html).toContain('baseline: none');
  });

  it('reports the fixed context of each arm on its own, and what no record placed', () => {
    expect(html).toContain('wingfoil 2.0000 €');
    expect(html).toContain('baseline 0.5000 €');
    expect(html).toContain('unattributed');
    expect(html).toContain('0.5000 €');
  });

  it('says how much of the comparison rests on transcripts, and that it is an apportionment', () => {
    expect(html).toContain('2 of 6 steps');
    expect(html).toMatch(/apportion/);
  });

  it('gives the base estimate with the scenarios it rests on, or says none qualified', () => {
    expect(html).toContain('1.2500 €');
    expect(html).toContain('S1@1.0, S2@1.0');
    expect(html).toMatch(/speckit[\s\S]*no scenario/);
  });

  it('shows the cache hit rate per step, flagging the low-cache step, and the rules share where it is known', () => {
    expect(html).toContain('S1/wingfoil/1');
    expect(html).toContain('80.0%');
    expect(html).toMatch(/<tr class="low-cache"><th scope="row">2<\/th><td>10\.0%<\/td>/);
    expect(html).not.toMatch(/<tr class="low-cache"><th scope="row">1</);
    expect(html).toContain('25.0%');
    expect(html).toContain('low cache');
  });

  it('says why the rules share is not told, from the file, and leaves no invented figure', () => {
    expect(html).toContain('rules_share is null: the usage records give tokens per message');
    expect(html).toMatch(/<th scope="row">1<\/th><td>90\.0%<\/td><td>not told apart<\/td>/);
  });

  it('has no ratio to print when the baseline cost nothing', () => {
    expect(costComponentsPage('H', view({ total_ratio: null }))).toContain('no ratio');
  });

  it('escapes what it prints', () => {
    expect(costComponentsPage('<b>', view({ scenario: '<i>' }))).not.toContain('<i>');
  });
});

describe('a comparison missing a component difference', () => {
  it('prints "not measured", never a number', () => {
    const differences = Object.fromEntries(COMPONENTS.slice(1).map((name) => [name, 1]));
    const html = costComponentsPage('Heading', view({ differences }));
    expect(html).toMatch(/fixed-context<\/th>[\s\S]*?not measured/);
  });
});

describe("a file whose comparison lacks an arm's fixed context or labels", () => {
  const temp: string[] = [];
  afterEach(() => {
    for (const dir of temp.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const readWith = (overrides: Partial<CostComponentsView['comparisons'][number]>) => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-site-components-'));
    temp.push(dir);
    writeFileSync(join(dir, 'cost-components.json'), JSON.stringify(view(overrides)));
    return readCostComponents(dir);
  };

  it('refuses a missing fixed context, naming the file and the arm, rather than printing zero', () => {
    const read = readWith({ fixed_context: { wingfoil: 2 } });
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(read.issues.map((issue) => issue.path).join(' ')).toMatch(
        /^cost-components\.json.*fixed_context.*baseline/,
      );
    }
  });

  it('refuses a missing arm of the labels, and a missing component label', () => {
    expect(readWith({ labels: { wingfoil: labels('none') } }).ok).toBe(false);
    const partial = Object.fromEntries(Object.entries(labels('none')).slice(1));
    expect(readWith({ labels: { wingfoil: labels('none'), baseline: partial } }).ok).toBe(false);
  });
});

describe('costComponentsSummary', () => {
  it('counts the comparisons and the steps attributed', () => {
    expect(costComponentsSummary(view())).toBe(
      '1 comparison by component; 2 of 6 steps attributed from transcripts',
    );
  });
});

describe('readCostComponents', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const temp = () => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-site-components-'));
    made.push(dir);
    return dir;
  };

  it('is undefined for an execution without the file', () => {
    const read = readCostComponents(temp());
    expect(read).toEqual({ ok: true, value: undefined });
  });

  it('reads the file, and refuses one that is malformed, naming it', () => {
    const dir = temp();
    writeFileSync(join(dir, 'cost-components.json'), JSON.stringify(view()));
    const read = readCostComponents(dir);
    expect(read.ok && read.value?.comparisons).toHaveLength(1);
    writeFileSync(join(dir, 'cost-components.json'), '{"comparisons": 3}');
    const bad = readCostComponents(dir);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues[0]?.path).toMatch(/^cost-components\.json/);
    writeFileSync(join(dir, 'cost-components.json'), 'nope');
    expect(readCostComponents(dir).ok).toBe(false);
  });

  it('names the page', () => {
    expect(COST_COMPONENTS_PAGE).toBe('cost-components.html');
  });
});
