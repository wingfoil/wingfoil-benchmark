import { describe, expect, it } from 'vitest';

import type { Group } from '../../../src/results/index.js';
import type { CategoryRow, SiteModel } from '../../../src/site/model.js';
import { categoryPage, landingPage } from '../../../src/site/render.js';
import { CATEGORY_MAP, compare, summarize } from '../../../src/site/rules.js';
import type { MapEntry } from '../../../src/site/rules.js';

/** A group as the pages read it: its runs, losses, final suites and hold-out. */
function group(
  arm: string,
  extra: Partial<{ model: string; losses: Group['losses']; scored: boolean }> = {},
): Group {
  const runs = ['r1', 'r2', 'r3'].map((r) => `abcdef012345/1/runs/S1@1.0/${arm}/${extra.model ?? 'm'}/${r}`);
  const tally = {
    n: 3,
    runs,
    values: [
      { passed: 1, total: 2 },
      { passed: 2, total: 2 },
      { passed: 2, total: 2 },
    ],
  };
  return {
    scenario: 'S1',
    version: '1.0',
    arm,
    model: extra.model ?? 'm',
    runs,
    n: 3,
    preliminary: false,
    losses: extra.losses ?? [],
    metrics: {
      m_q1: { steps: [], final: { m_q1: tally, suites: [{ id: 'pointer', value: tally }], not_reached: [] } },
      holdout:
        extra.scored === false
          ? { scored: false, reason: 'no hold-out given' }
          : { scored: true, not_scored: [], steps: [], final: { m_q1: tally, suites: [], not_reached: [] } },
    },
  } as unknown as Group;
}

const S1 = { id: 'S1', version: '1.0', primary: 'C' as const, secondary: ['D' as const], hash: 'sha256:s1' };

/** A model of S1 in two arms with three runs each: wingfoil's M-Q1 apart from the baseline's, its cost not measured. */
function model(): SiteModel {
  const baseline = group('baseline', { scored: false });
  const wingfoil = group('wingfoil', {
    losses: [
      {
        run: 'abcdef012345/1/runs/S1@1.0/wingfoil/m/r3',
        reason: 'expected failure (missing workflow-engine)',
      },
    ],
  });
  const low = { runs: ['a', 'b', 'c'], values: [0.1, 0.2, 0.3] };
  const high = { runs: ['d', 'e', 'f'], values: [0.8, 0.9, 1] };
  const result = compare('higher', low, high);
  const comparison = { category: 'C', metric: 'M-Q1' as const, arm: 'wingfoil', ...result };
  const [q1, k1] = CATEGORY_MAP.C;
  const c: CategoryRow = {
    category: 'C',
    secondary: [],
    scenarios: [
      {
        scenario: S1,
        groups: [baseline, wingfoil],
        metrics: [
          {
            entry: q1 as MapEntry,
            values: [
              { arm: 'baseline', summary: summarize(low) },
              { arm: 'wingfoil', summary: result.other, comparison },
            ],
          },
          { entry: k1 as MapEntry, values: [{ arm: 'baseline' }, { arm: 'wingfoil' }] },
        ],
      },
    ],
  };
  const d: CategoryRow = { category: 'D', scenarios: [], secondary: [S1] };
  return {
    campaign: 'abcdef012345',
    execution: 1,
    model: 'm',
    arms: ['baseline', 'wingfoil'],
    runs: 9,
    sliceRuns: 3,
    records: [],
    categories: [c, d],
    comparisons: [comparison],
    slices: [group('wingfoil', { model: 'other-model' })],
  };
}

describe('an arm reported apart, from a hand-built model (task-186)', () => {
  /** The hand-built model with its harness arm reported apart, its scenario and its slice reviewed. */
  function apartModel(): SiteModel {
    const base = model();
    const [c, d] = base.categories as [CategoryRow, CategoryRow];
    const groups = (c.scenarios[0]?.groups ?? []).map((g) =>
      g.arm === 'wingfoil' ? ({ ...g, metrics: { ...g.metrics, m_v: {} } } as unknown as Group) : g,
    );
    const scenario = {
      ...(c.scenarios[0] as CategoryRow['scenarios'][number]),
      groups,
      review: { metrics: [], reviewers: ['m'] },
    };
    const run = groups.find((g) => g.arm === 'wingfoil')?.runs[0] as string;
    return {
      ...base,
      apart: { wingfoil: 'wingfoil-runner 1.0 · ccccccc' },
      categories: [{ ...c, scenarios: [scenario] }, d],
      reviewLoops: [{ run, reviewer: { model: 'm' } }] as unknown as NonNullable<SiteModel['reviewLoops']>,
    };
  }

  it("shows its slice and its review loop in its own section only, the section's ids its own", () => {
    const m = apartModel();
    const page = categoryPage(m, m.categories[0] as CategoryRow);
    const at = page.indexOf('<h2 id="reported-apart">');
    const [main, apart] = [page.slice(0, at), page.slice(at)];
    expect(main).not.toContain('review-loop-S1@1.0');
    expect(main).not.toContain('Other models (slices)');
    expect(apart).toContain('<h3 id="review-loop-S1@1.0-apart">');
    expect(apart).toContain('<h2>Other models (slices), reported apart</h2>');
    expect(apart).toContain('other-model');
  });

  it('keeps its section when the category holds only its slice', () => {
    const m = apartModel();
    const [c, d] = m.categories as [CategoryRow, CategoryRow];
    const scenario = c.scenarios[0] as CategoryRow['scenarios'][number];
    const row = {
      ...c,
      scenarios: [{ ...scenario, groups: scenario.groups.filter((g) => g.arm === 'baseline') }],
    };
    const page = categoryPage({ ...m, categories: [row, d] }, row);
    expect(page).toContain('<h2>Other models (slices), reported apart</h2>');
    expect(page).not.toContain('(reported apart)</h2>');
  });
});

describe('the pages, from a hand-built model (task-045)', () => {
  it("shows the catalogue's notes, escaped, under the framing, and nothing for an execution without (task-108)", () => {
    const page = landingPage(model(), [], [], ['Costs are API-equivalent <not spent>.', 'Preliminary.']);
    expect(page).toContain(
      '<ul class="notes">\n<li>Costs are API-equivalent &lt;not spent&gt;.</li>\n<li>Preliminary.</li>\n</ul>\n',
    );
    expect(page.indexOf('class="framing"')).toBeLessThan(page.indexOf('class="notes"'));
    expect(landingPage(model())).not.toContain('class="notes"');
  });

  it('shows a range from n = 3, beyond variance, not measured, a loss with its reason, and a hold-out not scored', () => {
    const page = landingPage(model());
    expect(page).toContain('<span class="range">range 10.0%–30.0%</span>');
    // Beyond the variance, the symbol says how sure it is (REQ-RES-03 as amended in 1.49, task-129)
    expect(page).toContain('<span class="outcome" data-outcome="better">▲ better</span></div>');
    expect(page).toContain('<div class="value"><span class="metric">M-K1</span> not measured</div>');
    expect(page).toContain('loss: r3: expected failure (missing workflow-engine)');
    expect(page).toContain('<span class="holdout">hold-out</span> not scored');
    // The chart's whisker shows the range of three runs; the second arm is hatched, not only coloured
    expect(page).toContain('<line class="whisker"');
    expect(page).toContain('fill="url(#hatch-1)"');
    // One class attribute per element: a second one is dropped by the browser, and the first arm's fill with it
    expect(page).not.toMatch(/class="[^"]*" class=/);
    expect(page).toContain('<rect class="bar arm-0"');
    expect(page).toContain(
      'Campaign abcdef012345, execution 1: 9 runs of m; 3 runs of other models, reported apart.',
    );
  });

  it('lists a scenario on its secondary categories pages, without covering them', () => {
    const m = model();
    const d = categoryPage(m, m.categories[1] as CategoryRow);
    expect(d).toContain('not covered in this campaign');
    expect(d).toContain('S1@1.0: primary category <a href="category-c.html">C</a>');
  });

  it('reports a slice apart from the campaign model, on its category page', () => {
    const m = model();
    const c = categoryPage(m, m.categories[0] as CategoryRow);
    expect(c).toContain('Other models (slices)');
    expect(c).toContain('wingfoil, other-model: M-Q1 1/2, 2/2, 2/2 (n = 3)');
    expect(c).toContain('loss: expected failure (missing workflow-engine)');
    expect(c).toContain('pointer 1/2, 2/2, 2/2');
  });

  it('charts M-Q1 for every covered scenario, whatever its category map reads (E and F included)', () => {
    const m = model();
    const f: CategoryRow = {
      category: 'F',
      secondary: [],
      scenarios: [
        {
          scenario: { id: 'S3', version: '1.0', primary: 'F', secondary: [], hash: 'sha256:s3' },
          groups: [group('baseline'), group('wingfoil')],
          metrics: [
            { entry: CATEGORY_MAP.F[0] as MapEntry, values: [{ arm: 'baseline' }, { arm: 'wingfoil' }] },
          ],
        },
      ],
    };
    const page = landingPage({ ...m, categories: [...m.categories, f] });
    const chart = page.slice(page.indexOf('<svg '), page.indexOf('</svg>'));
    // Two scenarios (C's S1 and F's S3), two arms: four bars, each with its figure; no "not measured"
    expect(chart.match(/<rect class="bar/g)).toHaveLength(4);
    expect(chart).not.toContain('not measured');
    expect(chart).toContain('F · S3@1.0');
  });

  it('marks a comparison preliminary even when the arm itself has more than one run', () => {
    const m = model();
    const one = { runs: ['a'], values: [0.5] };
    const three = { runs: ['d', 'e', 'f'], values: [0.8, 0.9, 1] };
    const result = compare('higher', one, three);
    const comparison = { category: 'C', metric: 'M-Q1' as const, arm: 'wingfoil', ...result };
    const c = m.categories[0] as CategoryRow;
    const scenario = c.scenarios[0] as CategoryRow['scenarios'][number];
    const row: CategoryRow = {
      ...c,
      scenarios: [
        {
          ...scenario,
          metrics: [
            {
              entry: CATEGORY_MAP.C[0] as MapEntry,
              values: [
                { arm: 'baseline', summary: summarize(one) },
                { arm: 'wingfoil', summary: result.other, comparison },
              ],
            },
          ],
        },
      ],
    };
    const page = landingPage({ ...m, categories: [row], comparisons: [comparison] });
    expect(page).toContain('<span class="outcome" data-outcome="preliminary">preliminary</span></div>');
  });

  it('gives each hold-out value its n, and shows a note in place of a value', () => {
    const m = model();
    const c = m.categories[0] as CategoryRow;
    const scenario = c.scenarios[0] as CategoryRow['scenarios'][number];
    const row: CategoryRow = {
      ...c,
      scenarios: [
        {
          ...scenario,
          metrics: [
            {
              entry: CATEGORY_MAP.C[0] as MapEntry,
              values: [
                { arm: 'baseline', note: 'not comparable: r1 did not reach step 2' },
                { arm: 'wingfoil' },
              ],
            },
          ],
        },
      ],
    };
    const page = landingPage({ ...m, categories: [row] });
    expect(page).toContain(
      '<span class="holdout">hold-out</span> 1/2, 2/2, 2/2 <span class="n">n = 3</span>',
    );
    expect(page).toContain(
      '<span class="metric">M-Q1</span> <span class="note">not comparable: r1 did not reach step 2</span></div>',
    );
  });

  it('escapes every value from the aggregate or a scenario on every page', () => {
    const m = model();
    const hostile = '<b>&"x\'';
    const escaped = '&lt;b&gt;&amp;&quot;x&#39;';
    const bad = group(hostile, {
      losses: [{ run: `abcdef012345/1/runs/S1@1.0/${hostile}/m/r1`, reason: hostile }],
    });
    const c = m.categories[0] as CategoryRow;
    const scenario = c.scenarios[0] as CategoryRow['scenarios'][number];
    const row: CategoryRow = {
      ...c,
      scenarios: [
        { ...scenario, scenario: { ...scenario.scenario, id: hostile }, groups: [bad], metrics: [] },
      ],
    };
    const odd: SiteModel = {
      ...m,
      model: hostile,
      campaign: hostile,
      arms: [hostile],
      categories: [row],
      slices: [],
    };
    for (const page of [landingPage(odd), categoryPage(odd, row)]) {
      expect(page).not.toContain('<b>');
      expect(page).toContain(escaped);
    }
  });

  it('gives every arm a fill, and eight arms eight different hatchings and colours', () => {
    const m = model();
    const arms = ['baseline', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
    const page = landingPage({ ...m, arms });
    const pairs = [1, 2, 3, 4, 5, 6, 7, 8].map((index) => {
      const match = new RegExp(
        `<pattern id="hatch-${index}"[^>]*patternTransform="rotate\\((\\d+)\\)"><rect class="(arm-\\d)"`,
      ).exec(page);
      expect(match, `hatch-${index}`).not.toBeNull();
      return `${match?.[1]} ${match?.[2]}`;
    });
    // The first seven hatched arms differ from each other and from the plain first arm's colour alone;
    // the eighth repeats the first, and the legend's names still tell them apart
    expect(new Set(pairs.slice(0, 7)).size).toBe(7);
    expect(pairs[7]).toBe(pairs[0]);
  });
});

describe('a harness against its docs control on a category page (REQ-SCO-14, task-068)', () => {
  function withAgainst(
    against: NonNullable<CategoryRow['scenarios'][number]['metrics'][number]['values'][number]['against']>,
  ) {
    const base = model();
    const [c, ...rest] = base.categories as [CategoryRow, ...CategoryRow[]];
    const [row] = c.scenarios as [CategoryRow['scenarios'][number]];
    const [q1, ...metrics] = row.metrics as [CategoryRow['scenarios'][number]['metrics'][number]];
    const values = q1.values.map((value) => (value.arm === 'wingfoil' ? { ...value, against } : value));
    return categoryPage(
      {
        ...base,
        categories: [{ ...c, scenarios: [{ ...row, metrics: [{ ...q1, values }, ...metrics] }] }, ...rest],
      },
      { ...c, scenarios: [{ ...row, metrics: [{ ...q1, values }, ...metrics] }] },
    );
  }

  it('shows the delta, outcome and certainty, a note, or not measured, escaped', () => {
    const compared = withAgainst({
      control: 'baseline-docs',
      metric: {
        metric: 'M-Q1',
        outcome: 'worse',
        delta: -0.25,
        certainty: 'within variance',
        harness: { n: 2, mean: 0.5, min: 0.5, max: 0.5 },
        control: { n: 2, mean: 0.75, min: 0.75, max: 0.75 },
      },
    });
    expect(compared).toContain(
      '<div class="value against"><span class="metric">against baseline-docs</span> <span class="delta">',
    );
    expect(compared).toContain(
      '<span class="outcome" data-outcome="within the variance">within the variance</span></div>',
    );
    expect(
      withAgainst({ control: 'baseline-docs', metric: { metric: 'M-Q1', note: 'not comparable: r2 <x>' } }),
    ).toContain('against baseline-docs: <span class="note">not comparable: r2 &lt;x&gt;</span>');
    expect(withAgainst({ control: 'speckit-docs' })).toContain('against speckit-docs: not measured');
    expect(withAgainst({})).toContain('against its docs control: not measured');
  });
});

describe('the harness beside an arm on the pages (T15, task-082 reviews)', () => {
  const label = 'wingfoil 0.2.2 · 12537b6';

  it('labels the slice line of a harness arm', () => {
    const built = { ...model(), harnesses: { wingfoil: label } };
    const page = categoryPage(built, built.categories[0] as CategoryRow);
    expect(page).toContain(`<li>wingfoil <span class="harness">${label}</span>, other-model: M-Q1 `);
  });

  it('makes the chart as wide as its legend, so that no arm is clipped', () => {
    const arms = ['baseline', 'baseline-docs', 'bmad', 'bmad-docs', 'speckit', 'speckit-docs', 'wingfoil'];
    const built: SiteModel = {
      ...model(),
      arms,
      harnesses: { bmad: 'bmad 1.0.0 · aaaaaaa', speckit: 'speckit 1.1.0 · f1d3a4f', wingfoil: label },
    };
    const page = landingPage(built);
    const width = Number(/viewBox="0 0 (\d+(?:\.\d+)?) /.exec(page)?.[1]);
    const last = /<text class="arm" x="(\d+(?:\.\d+)?)" y="\d+">wingfoil \(([^<]*)\)<\/text>/.exec(page);
    expect(last?.[2]).toBe(label);
    expect(Number(last?.[1]) + 7 * `wingfoil (${label})`.length).toBeLessThanOrEqual(width);
  });
});

describe('the landing page link to a comparison (REQ-RES-07, task-084 review)', () => {
  it('links each comparison, escaped, marked cross-model where it is', () => {
    const page = landingPage(model(), [
      { file: 'compare-x"-1.html', label: 'campaign <x>, execution 1', crossModel: true },
    ]);
    expect(page).toContain(
      '<li><a href="compare-x&quot;-1.html">campaign &lt;x&gt;, execution 1</a> <span class="cross-model">cross-model</span></li>',
    );
  });
});

describe('a one-arm landing page (REQ-RES-07 as amended in 1.36, task-104)', () => {
  it('says that no harness is compared, in place of the framing and the headlines, and links its comparisons first', () => {
    const one = { ...model(), arms: ['baseline'] } as SiteModel;
    const html = landingPage(one, [
      {
        file: 'across-agents-81ebb2691f9c-1.html',
        label: 'campaign 81ebb2691f9c, execution 1',
        crossModel: true,
        acrossAgents: true,
      },
    ]);
    expect(html).toContain('Baseline only: no harness is compared in this execution.');
    expect(html).not.toContain('Harness, not model');
    expect(html.indexOf('across-agents-81ebb2691f9c-1.html')).toBeLessThan(html.indexOf('<svg'));
  });

  it("puts the catalogue's notes after the framing and before its across-agents comparisons (task-108)", () => {
    const one = { ...model(), arms: ['baseline'] } as SiteModel;
    const link = {
      file: 'across-agents-81ebb2691f9c-1.html',
      label: 'x',
      crossModel: false,
      acrossAgents: true,
    };
    const html = landingPage(one, [link], [], ['A note.']);
    expect(html.indexOf('class="framing"')).toBeLessThan(html.indexOf('class="notes"'));
    expect(html.indexOf('class="notes"')).toBeLessThan(html.indexOf('<h2>Compared across agents</h2>'));
  });
});

describe('the landing page’s link to the parity page (REQ-RES-12, task-121)', () => {
  it('links the parity page in a section of its own when the aggregate measured it, and not otherwise', () => {
    const parity = {
      local_profiles: { assumption: 'Assumptions.', profiles: [] },
      entries: [],
      unmatched: [],
      summary: [],
    };
    const page = landingPage({ ...model(), parity });
    expect(page).toContain(
      '<h2>Across models</h2>\n<ul>\n<li><a href="parity.html">Weak model with the harness against the strong ' +
        'model without it (across models)</a></li>\n</ul>\n',
    );
    expect(landingPage(model())).not.toContain('parity.html');
  });
});
