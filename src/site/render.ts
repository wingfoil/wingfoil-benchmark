import type { Category } from '../core/index.js';
import type { Group, ReviewLoopEntry, Tally } from '../results/index.js';

import type { CategoryRow, MetricRow, ScenarioRow, SiteModel } from './model.js';
import {
  formatDelta,
  formatFigure,
  headlineSentence,
  notCoveredSentence,
  readMetric,
  reported,
  summarize,
} from './rules.js';
import type { ArmValue } from './model.js';
import type { Comparison, MetricId, Summary } from './rules.js';

/**
 * The site's pages as text (REQ-RES-02 and REQ-RES-03 as amended in 1.20, task-045): static HTML and one
 * stylesheet, no script. Every value from the aggregate or a scenario is escaped. No date: the same
 * model gives the same bytes (REQ-NFR-05).
 */

/** The goals of experiment design §1, by category: the name, the question, and the release that covers it. */
export const CATEGORY_GOALS: Readonly<Record<Category, { name: string; question: string; release: string }>> =
  {
    A: {
      name: 'Inception & Specification',
      question: 'Does the harness improve turning ambiguous input into requirements?',
      release: 'v0.3',
    },
    B: {
      name: 'Planning & Management',
      question: 'Does the harness produce plans that another session can execute?',
      release: 'v0.3',
    },
    C: {
      name: 'Development',
      question: 'Does the harness improve how well an agent implements a specification?',
      release: 'v0.1',
    },
    D: {
      name: 'Maintenance & Quality',
      question: 'Does the harness improve finding and fixing defects without regressions?',
      release: 'v0.1',
    },
    E: {
      name: 'Governance & Compliance',
      question: 'Does the harness keep the work within declared rules?',
      release: 'v0.1',
    },
    F: {
      name: 'Knowledge & Continuity',
      question: 'Does the harness carry decisions and domain knowledge across fresh sessions?',
      release: 'v0.1',
    },
    G: {
      name: 'Collaboration',
      question: 'Does the harness reduce conflicts between parallel agents?',
      release: 'v1.0',
    },
  };

const NOT_COVERED = 'not covered in this campaign';

/** The parity page's file, beside the landing page (REQ-RES-12, task-121). */
export const PARITY_FILE = 'parity.html';

/** The parity page's heading, and the landing page's link to it. */
export const PARITY_HEADING =
  'Weak model with the harness against the strong model without it (across models)';

/** Escape every character HTML gives a meaning to. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const e = escapeHtml;

/** A page: its title, its body, and how far it sits below `site/` (for the stylesheet's path). */
export function page(title: string, body: string, depth: number): string {
  return (
    '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<title>${e(title)}</title>\n<link rel="stylesheet" href="${'../'.repeat(depth)}style.css">\n</head>\n` +
    `<body>\n<main>\n${body}</main>\n</body>\n</html>\n`
  );
}

/** The page's file name of a category. */
export function categoryFile(category: Category): string {
  return `category-${category.toLowerCase()}.html`;
}

export function title(model: SiteModel): string {
  return `WingFoil Benchmark — campaign ${model.campaign}, execution ${model.execution}`;
}

/**
 * An arm's name, and beside it the harness its runs recorded (T15, REQ-RES-03 as amended in 1.26, task-082): on every
 * line and column that carries its values. The baseline and the docs controls have none.
 */
function armHtml(model: SiteModel, arm: string): string {
  const label = model.harnesses?.[arm];
  return label === undefined ? e(arm) : `${e(arm)} <span class="harness">${e(label)}</span>`;
}

/** A value's `n`, its `preliminary` badge at n = 1, and its range from n = 3 (experiment design §4.6). */
function nOf(metric: MetricId, summary: Summary): string {
  const badge = summary.n === 1 ? ' <span class="badge">preliminary</span>' : '';
  const range =
    summary.n >= 3
      ? ` <span class="range">range ${e(`${formatFigure(metric, summary.min)}–${formatFigure(metric, summary.max)}`)}</span>`
      : '';
  return `<span class="n">n = ${summary.n}</span>${badge}${range}`;
}

/** One value; on the landing page, labelled with its metric, so that a cell reads on its own. */
function valueHtml(metric: MetricId, value: ArmValue, labelled = false): string {
  const label = labelled ? `<span class="metric">${metric}</span> ` : '';
  const note = value.note === undefined ? '' : `<span class="note">${e(value.note)}</span>`;
  if (value.summary === undefined)
    return `<div class="value">${label}${note === '' ? 'not measured' : note}</div>`;
  const figure = `${label}${e(formatFigure(metric, value.summary.mean))} ${nOf(metric, value.summary)}`;
  const comparison = value.comparison;
  if (comparison === undefined) return `<div class="value">${figure}${note === '' ? '' : ` ${note}`}</div>`;
  return (
    `<div class="value">${figure} <span class="delta">${e(formatDelta(metric, comparison.delta))}</span> ` +
    `${outcomeHtml(comparison)}${certaintyHtml(comparison, value.summary.n)}${note === '' ? '' : ` ${note}`}</div>`
  );
}

/**
 * A harness arm against its own docs control (REQ-SCO-14, task-068), in the comparison's markup: the delta, the
 * outcome and the certainty, as against the baseline; "not measured" when the aggregate holds none.
 */
function againstHtml(metric: MetricId, value: ArmValue): string {
  const against = value.against;
  if (against === undefined) return '';
  if (against.control === undefined)
    return '<div class="value against">against its docs control: not measured</div>';
  const label = `against ${e(against.control)}`;
  const compared = against.metric;
  if (compared === undefined) return `<div class="value against">${label}: not measured</div>`;
  if ('note' in compared)
    return `<div class="value against">${label}: <span class="note">${e(compared.note)}</span></div>`;
  return (
    `<div class="value against"><span class="metric">${label}</span> <span class="delta">${e(formatDelta(metric, compared.delta))}</span> ` +
    `${outcomeHtml(compared)}${certaintyHtml(compared, compared.harness.n)}</div>`
  );
}

/**
 * The certainty beside an outcome, when the outcome's word does not already say it (task-129): only beside "the same",
 * which may be within the variance or preliminary; and not when the value's own badge says preliminary (n = 1).
 */
function certaintyHtml(comparison: Pick<Comparison, 'outcome' | 'certainty'>, n: number): string {
  if (reported(comparison) !== 'same') return '';
  const badged = comparison.certainty === 'preliminary' && n === 1;
  return badged ? '' : ` <span class="certainty">${e(comparison.certainty)}</span>`;
}

/**
 * Every outcome in one markup (REQ-RES-03 as amended in 1.49, task-129): the same element and class, told apart by its
 * word, and a symbol for better, worse (beyond the variance only) and the same; none within the variance or preliminary.
 */
function outcomeHtml(comparison: Pick<Comparison, 'outcome' | 'certainty'>): string {
  const outcome = reported(comparison);
  const symbol = { better: '▲ ', worse: '▼ ', same: '= ', 'within the variance': '', preliminary: '' }[
    outcome
  ];
  return `<span class="outcome" data-outcome="${e(outcome)}">${symbol}${e(outcome)}</span>`;
}

function tallies(values: readonly Tally[]): string {
  return values.map((tally) => `${tally.passed}/${tally.total}`).join(', ');
}

/** A group's hold-out final counts, marked; or that the hold-out was not scored. */
function holdoutHtml(group: Group | undefined, labelled = false): string {
  if (group === undefined) return '';
  const label = labelled ? '<span class="metric">M-Q1</span> ' : '';
  const holdout = group.metrics.holdout;
  if (!holdout.scored)
    return `<div class="value">${label}<span class="holdout">hold-out</span> not scored</div>`;
  const value = holdout.final.m_q1;
  return `<div class="value">${label}<span class="holdout">hold-out</span> ${e(tallies(value.values))} <span class="n">n = ${value.n}</span></div>`;
}

/** A group's losses (REQ-SCO-10): each run, and why — an expected failure names the missing capability. */
function lossesHtml(group: Group | undefined): string {
  if (group === undefined || group.losses.length === 0) return '';
  const items = group.losses.map((loss) => `${e(shortRun(loss.run))}: ${e(loss.reason)}`).join('; ');
  return `<div class="value losses">loss${group.losses.length === 1 ? '' : 'es'}: ${items}</div>`;
}

function shortRun(run: string): string {
  return run.split('/').at(-1) ?? run;
}

function categoryHeading(category: Category): string {
  return `${category} — ${CATEGORY_GOALS[category].name}`;
}

/**
 * One category's row of the landing page, all of it in one `<tr>`: the category and its scenarios, then
 * a cell per arm, each value labelled with its metric.
 */
function rowHtml(model: SiteModel, row: CategoryRow): string {
  const link = `<a href="${categoryFile(row.category)}">${e(categoryHeading(row.category))}</a>`;
  if (row.scenarios.length === 0) {
    return (
      `<tr id="category-${row.category}" class="not-covered"><th scope="row">${link}</th>` +
      `<td colspan="${model.arms.length}">${NOT_COVERED}</td></tr>\n`
    );
  }
  const names = row.scenarios
    .map(
      (scenario) => `<div class="value">${e(`${scenario.scenario.id}@${scenario.scenario.version}`)}</div>`,
    )
    .join('');
  const cells = model.arms
    .map(
      (arm) =>
        `<td>${row.scenarios.map((scenario) => armCell(scenario, arm, row.scenarios.length > 1)).join('')}</td>`,
    )
    .join('');
  return `<tr id="category-${row.category}"><th scope="row">${link}${names}</th>${cells}</tr>\n`;
}

/** An arm's values on one scenario: each metric of the map, the hold-out, the losses. */
function armCell(scenario: ScenarioRow, arm: string, named: boolean): string {
  const group = scenario.groups.find((candidate) => candidate.arm === arm);
  const name = named
    ? `<div class="scenario">${e(`${scenario.scenario.id}@${scenario.scenario.version}`)}</div>`
    : '';
  if (scenario.metrics.length === 0)
    return `${name}<div class="value">no metric of the category map yet</div>`;
  const metrics = scenario.metrics
    .map((metric: MetricRow) =>
      valueHtml(metric.entry.id, metric.values.find((v) => v.arm === arm) ?? { arm }, true),
    )
    .join('');
  return name + metrics + holdoutHtml(group, true) + lossesHtml(group);
}

function headlines(model: SiteModel, arms: readonly string[], emphasis: (text: string) => string): string[] {
  return arms
    .filter((arm) => arm !== 'baseline')
    .map((arm) =>
      headlineSentence(
        arm,
        model.comparisons.filter((comparison) => comparison.arm === arm),
        emphasis,
      ),
    );
}

/** The arms of the headline, the chart and the table, and those reported apart from them (dl-037 B, task-186). */
function armSplit(model: SiteModel): { main: readonly string[]; apart: readonly string[] } {
  const isApart = (arm: string) => model.apart?.[arm] !== undefined;
  return { main: model.arms.filter((arm) => !isApart(arm)), apart: model.arms.filter(isApart) };
}

/**
 * The headline sentences in plain text, one per arm but the baseline, those of the arms reported apart after them and
 * marked so, then the categories not covered.
 */
export function plainHeadlines(model: SiteModel): string[] {
  const gaps = notCoveredSentence(notCovered(model));
  const { main, apart } = armSplit(model);
  const plain = (text: string) => text;
  return [
    ...headlines(model, main, plain),
    ...headlines(model, apart, plain).map((sentence) => `Reported apart: ${sentence}`),
    ...(gaps === '' ? [] : [gaps]),
  ];
}

function notCovered(model: SiteModel): Category[] {
  return model.categories.filter((row) => row.scenarios.length === 0).map((row) => row.category);
}

const CHART = {
  width: 640,
  height: 250,
  legend: 24,
  top: 44,
  bottom: 44,
  left: 40,
  bar: 44,
  gap: 10,
  groupGap: 36,
};

/** An arm's fill in the chart: the first arm plain, every other one hatched as well as coloured. */
function armFill(base: string, armIndex: number): string {
  return armIndex === 0 ? ` class="${base} arm-0"` : ` class="${base}" fill="url(#hatch-${armIndex})"`;
}

/**
 * Each hatched arm's angle and colour, in order: seven distinct pairs. An eighth hatched arm repeats the
 * first, and the legend's names still tell them apart (task-045's second review).
 */
const HATCHES: readonly (readonly [number, number])[] = [
  [45, 1],
  [135, 2],
  [0, 3],
  [90, 1],
  [45, 2],
  [135, 3],
  [0, 1],
];

/**
 * The landing page's one chart (the approver's choice 3): M-Q1 on the final snapshot, per covered
 * category's scenario, a bar per arm with its value above it, its range as a whisker from n = 2 and its
 * `n` beneath. A legend names the arms; they are told apart by hatching as well as colour.
 */
function chartSvg(model: SiteModel): string {
  const scenarios = model.categories.flatMap((row) =>
    row.scenarios.map((scenario) => ({ category: row.category, scenario })),
  );
  const plot = CHART.height - CHART.top - CHART.bottom;
  const groupWidth = model.arms.length * (CHART.bar + CHART.gap) - CHART.gap;
  // Each arm's legend text, its harness beside its name (T15, task-082), and the room it takes: the chart is as wide
  // as its legend too, so that no arm's name is clipped (task-082's second review).
  const legend = model.arms.map((arm) => {
    const label = model.harnesses?.[arm];
    return label === undefined ? arm : `${arm} (${label})`;
  });
  const legendEnd = legend.reduce((x, text) => x + 20 + 7 * text.length + 24, CHART.left);
  const width = Math.max(
    CHART.width,
    CHART.left + scenarios.length * (groupWidth + CHART.groupGap),
    legendEnd,
  );
  const y = (share: number) => CHART.top + plot * (1 - share);
  const parts: string[] = [
    '<defs>',
    ...model.arms
      .slice(1)
      .map(
        (_, index) =>
          `<pattern id="hatch-${index + 1}" width="6" height="6" patternUnits="userSpaceOnUse" ` +
          `patternTransform="rotate(${hatch(index)[0]})"><rect class="arm-${hatch(index)[1]}" width="6" height="6"/>` +
          '<line class="hatch" x1="0" y1="0" x2="0" y2="6"/></pattern>',
      ),
    '</defs>',
  ];
  let legendX = CHART.left;
  model.arms.forEach((arm, armIndex) => {
    const text = legend[armIndex] ?? arm;
    parts.push(
      `<rect${armFill('swatch', armIndex)} x="${legendX}" y="${CHART.legend - 11}" width="14" height="14"/>`,
      `<text class="arm" x="${legendX + 20}" y="${CHART.legend}">${e(text)}</text>`,
    );
    legendX += 20 + 7 * text.length + 24;
  });
  parts.push(
    `<line class="axis" x1="${CHART.left}" y1="${y(0)}" x2="${width}" y2="${y(0)}"/>`,
    `<text class="tick" x="${CHART.left - 4}" y="${y(1) + 4}" text-anchor="end">100%</text>`,
    `<text class="tick" x="${CHART.left - 4}" y="${y(0.5) + 4}" text-anchor="end">50%</text>`,
    `<text class="tick" x="${CHART.left - 4}" y="${y(0) + 4}" text-anchor="end">0%</text>`,
  );
  scenarios.forEach(({ category, scenario }, index) => {
    const x0 = CHART.left + CHART.groupGap / 2 + index * (groupWidth + CHART.groupGap);
    model.arms.forEach((arm, armIndex) => {
      const middle = x0 + armIndex * (CHART.bar + CHART.gap) + CHART.bar / 2;
      // Every group has M-Q1, whatever its category's map reads (task-045's review): E and F are charted too.
      const group = scenario.groups.find((candidate) => candidate.arm === arm);
      const figures = group === undefined ? undefined : readMetric('M-Q1', group);
      const summary = figures === undefined || figures.values.length === 0 ? undefined : summarize(figures);
      if (summary === undefined) {
        parts.push(`<text class="n" x="${middle}" y="${y(0) + 14}" text-anchor="middle">not measured</text>`);
        return;
      }
      const top = y(summary.mean);
      parts.push(
        `<rect${armFill('bar', armIndex)} x="${middle - CHART.bar / 2}" y="${round(top)}" ` +
          `width="${CHART.bar}" height="${round(y(0) - top)}"><title>${e(`${legend[armIndex] ?? arm}: ${formatFigure('M-Q1', summary.mean)}, n = ${summary.n}`)}</title></rect>`,
        ...(summary.n >= 2
          ? [
              `<line class="whisker" x1="${middle}" y1="${round(y(summary.max))}" x2="${middle}" y2="${round(y(summary.min))}"/>`,
            ]
          : []),
        `<text class="figure" x="${middle}" y="${round(Math.min(top, y(summary.max)) - 4)}" text-anchor="middle">${e(formatFigure('M-Q1', summary.mean))}</text>`,
        `<text class="n" x="${middle}" y="${y(0) + 14}" text-anchor="middle">n = ${summary.n}</text>`,
      );
    });
    parts.push(
      `<text class="scenario" x="${x0 + groupWidth / 2}" y="${y(0) + 32}" text-anchor="middle">${e(`${category} · ${scenario.scenario.id}@${scenario.scenario.version}`)}</text>`,
    );
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="chart" viewBox="0 0 ${width} ${CHART.height}" ` +
    `style="max-width: ${width}px" role="img" aria-label="M-Q1 on the final snapshot, per arm and scenario">\n` +
    `${parts.join('\n')}\n</svg>`
  );
}

function hatch(index: number): readonly [number, number] {
  return HATCHES[index % HATCHES.length] as readonly [number, number];
}

function runs(count: number): string {
  return `${count} run${count === 1 ? '' : 's'}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A comparison the landing page links (REQ-RES-07, task-084): its page, the earlier execution, and whether cross-model. */
export interface ComparisonLink {
  readonly file: string;
  readonly label: string;
  readonly crossModel: boolean;
  /** Whether it is across two agents (REQ-RES-07 as amended in 1.36): linked under its own heading. */
  readonly acrossAgents?: boolean;
}

/** A profile page the landing page links (REQ-RES-08, task-085): its page, the profile's name and its categories. */
export interface ProfileLink {
  readonly file: string;
  readonly name: string;
  readonly categories: readonly Category[];
}

/**
 * The landing page (REQ-RES-03 as amended in 1.20); the comparisons whose newer side it is, each linked (REQ-RES-07), in
 * a section only an execution with a comparison has; the profile pages, each linked (REQ-RES-08); and the catalogue
 * entry's notes under the framing (REQ-RES-11 as amended in 1.39, task-108).
 */
export function landingPage(
  model: SiteModel,
  comparisons: readonly ComparisonLink[] = [],
  profiles: readonly ProfileLink[] = [],
  notes: readonly string[] = [],
  judgements?: { readonly file: string; readonly summary: string },
  costComponents?: { readonly file: string; readonly summary: string },
): string {
  // The cost by component (REQ-RES-02 as amended in 1.65, dl-033, task-184): linked, with what it rests on.
  const components =
    costComponents === undefined
      ? ''
      : `<h2>Cost by component</h2>\n<ul>\n<li><a href="${e(costComponents.file)}">${e(costComponents.summary)}</a>` +
        '</li>\n</ul>\n';
  // The maintainer's judgements of the v2 content checks (REQ-SCO-06 as amended in 1.49, task-128): counted, linked.
  const judged =
    judgements === undefined
      ? ''
      : `<h2>The maintainer's judgements</h2>\n<ul>\n<li><a href="${e(judgements.file)}">${e(judgements.summary)}</a>` +
        '</li>\n</ul>\n';
  const notesList =
    notes.length === 0
      ? ''
      : `<ul class="notes">\n${notes.map((note) => `<li>${e(note)}</li>\n`).join('')}</ul>\n`;
  const linkList = (links: readonly ComparisonLink[]) =>
    links
      .map(
        (link) =>
          `<li><a href="${e(link.file)}">${e(link.label)}</a>` +
          `${link.crossModel && link.acrossAgents !== true ? ' <span class="cross-model">cross-model</span>' : ''}</li>\n`,
      )
      .join('');
  const others = comparisons.filter((link) => link.acrossAgents !== true);
  const across = comparisons.filter((link) => link.acrossAgents === true);
  const compared =
    others.length === 0 ? '' : `<h2>Compared with earlier executions</h2>\n<ul>\n${linkList(others)}</ul>\n`;
  const acrossAgentsSection =
    across.length === 0 ? '' : `<h2>Compared across agents</h2>\n<ul>\n${linkList(across)}</ul>\n`;
  // The weak model with a harness against the strong model without it (REQ-RES-12, task-121): across models, apart.
  const paritySection =
    model.parity === undefined
      ? ''
      : `<h2>Across models</h2>\n<ul>\n<li><a href="${PARITY_FILE}">${e(PARITY_HEADING)}</a></li>\n</ul>\n`;
  const views =
    profiles.length === 0
      ? ''
      : '<h2>Views by profile</h2>\n<ul>\n' +
        profiles
          .map(
            (link) =>
              `<li><a href="${e(link.file)}">${e(link.name)}</a> (${e(link.categories.join(', '))})</li>\n`,
          )
          .join('') +
        '</ul>\n';
  // A baseline-only execution compares no harness (task-104): its across-agents comparisons come first.
  if (model.arms.length === 1) {
    return page(
      title(model),
      landingContent(model, title(model), notesList + acrossAgentsSection) +
        compared +
        judged +
        components +
        views,
      2,
    );
  }
  return page(
    title(model),
    landingContent(model, title(model), notesList) +
      compared +
      acrossAgentsSection +
      paritySection +
      judged +
      components +
      views,
    2,
  );
}

/**
 * A profile's page (REQ-RES-08, task-085): the landing page's content restricted to the profile's categories — their
 * rows, their comparisons and so their headline and chart, and the categories among them not covered — under the
 * profile's name, with a link back to the landing page. Pre-rendered: no script filters.
 */
export function profilePage(model: SiteModel, profile: Pick<ProfileLink, 'name' | 'categories'>): string {
  const mine = (category: string) => profile.categories.includes(category as Category);
  const categories = model.categories.filter((row) => mine(row.category));
  // Its counts are its own (task-085's review): the runs of its categories' scenarios, the slices' of them apart, and
  // the runs not run among them.
  const versions = new Set(
    categories.flatMap((row) => row.scenarios.map((s) => `${s.scenario.id}@${s.scenario.version}`)),
  );
  const count = (groups: readonly Group[]) =>
    groups
      .filter((group) => versions.has(`${group.scenario}@${group.version}`))
      .reduce((sum, group) => sum + group.runs.length, 0);
  const restricted: SiteModel = {
    ...model,
    categories,
    comparisons: model.comparisons.filter((comparison) => mine(comparison.category)),
    runs: count(categories.flatMap((row) => row.scenarios.flatMap((s) => s.groups))),
    sliceRuns: count(model.slices),
    ...(model.notRun === undefined
      ? {}
      : {
          notRun: model.notRun.filter((run) => {
            const primary = model.primaryOf?.[run.split('/')[0] ?? ''];
            return primary !== undefined && mine(primary);
          }),
        }),
  };
  return page(
    `${profile.name} — ${title(model)}`,
    `<p><a href="index.html">← ${e(title(model))}</a></p>\n` +
      landingContent(restricted, `${profile.name}: ${profile.categories.join(', ')}`),
    2,
  );
}

/** The table of the categories `rows`, a column per arm of `model`. */
function categoriesTable(model: SiteModel, rows: readonly CategoryRow[]): string {
  return (
    '<div class="scroll">\n<table class="categories">\n<thead><tr><th scope="col">Category</th>' +
    model.arms.map((arm) => `<th scope="col">${armHtml(model, arm)}</th>`).join('') +
    '</tr></thead>\n<tbody>\n' +
    rows.map((row) => rowHtml(model, row)).join('') +
    '</tbody>\n</table>\n</div>\n'
  );
}

/** What every page says of the arms reported apart, before their values: what ran them, and how to read them. */
function apartIntro(model: SiteModel, arms: readonly string[]): string {
  const named = arms.map((arm) => `<code>${e(arm)}</code> (${e(model.apart?.[arm] ?? '')})`).join(', ');
  return (
    '<h2 id="reported-apart">Reported apart</h2>\n' +
    `<p class="apart">An external workflow runner launched the steps of ${named}. These results are those of the ` +
    'harness driven by that runner, not the harness’s own: they are apart from the headline, the chart and the table ' +
    "of the other arms, never the wingfoil arm's headline and never a replacement for it. " +
    '<a href="method.html#wingfoil-runner-arm">What the arm is, and its hypothesis</a>.</p>\n'
  );
}

/** The landing page's section of the arms reported apart: their headlines and their table; nothing without any. */
function apartContent(model: SiteModel, arms: readonly string[]): string {
  if (arms.length === 0) return '';
  const covered = model.categories.filter((row) => row.scenarios.length > 0);
  return (
    apartIntro(model, arms) +
    headlines(model, arms, (text) => `<strong>${e(text)}</strong>`)
      .map((sentence) => `<p class="headline">${sentence}</p>\n`)
      .join('') +
    (covered.length === 0 ? '' : categoriesTable({ ...model, arms }, covered))
  );
}

/**
 * The landing page's own content, under `heading` (task-085): the framing, the headline, the chart, one row per
 * category, the legend and the counts, then the arms reported apart (task-186). A profile page is this content over a
 * model restricted to its categories.
 */
function landingContent(model: SiteModel, heading: string, intro = ''): string {
  const strong = (text: string) => `<strong>${e(text)}</strong>`;
  const gaps = notCoveredSentence(notCovered(model));
  const { main, apart } = armSplit(model);
  const shown: SiteModel = { ...model, arms: main };
  const harnessArms = main.some((arm) => arm !== 'baseline')
    ? `Only the harness around it differs: ${e(main.join(', '))}.`
    : 'The only arm with a harness here is reported apart, below.';
  // One arm (task-104): no harness is compared, so no framing of harnesses and no headline.
  const framing =
    model.arms.length === 1
      ? `<p class="framing">Baseline only: no harness is compared in this execution. Every run is the ${e(model.arms[0] ?? 'baseline')} ` +
        `arm, the agent alone with ${strong(model.model)}.</p>\n`
      : `<p class="framing">Harness, not model: every arm runs the same agent with the same model, ${strong(model.model)}. ` +
        `${harnessArms}</p>\n` +
        headlines(model, main, strong)
          .map((sentence) => `<p class="headline">${sentence}</p>\n`)
          .join('');
  return (
    `<h1>${e(heading)}</h1>\n` +
    framing +
    intro +
    (gaps === '' ? '' : `<p class="gaps">${e(gaps)}</p>\n`) +
    `<figure>\n${chartSvg(shown)}\n<figcaption>M-Q1: the share of public hidden tests passed on the final snapshot, ` +
    `per arm, with the range of its runs and their n.</figcaption>\n</figure>\n` +
    categoriesTable(shown, model.categories) +
    `<p class="legend">Each value is the mean of its runs, with its n; a single run is preliminary, and so is a ` +
    `comparison unless both sides have n ≥ 3; a range is shown from n = 3. Deltas are against the baseline. ` +
    `<a href="method.html">How to read these results</a>; ` +
    `<a href="eligibility.html">which tools are eligible, and why</a>.</p>\n` +
    `<p class="meta">Campaign ${e(model.campaign)}, execution ${model.execution}: ${runs(model.runs)} of ${e(model.model)}` +
    `${model.sliceRuns === 0 ? '' : `; ${runs(model.sliceRuns)} of other models, reported apart`}.</p>\n` +
    // The runs a stopped execution never started, once it was declared final (REQ-CLI-06 as amended, task-080).
    (model.notRun === undefined || model.notRun.length === 0
      ? ''
      : `<p class="meta">Not run: ${model.notRun.map((run) => `<code>${e(run)}</code>`).join(', ')}.</p>\n`) +
    apartContent(model, apart)
  );
}

/** One category's page: its goal, its scenarios with each arm's values and runs, or that it is not covered. */
export function categoryPage(model: SiteModel, row: CategoryRow): string {
  const goal = CATEGORY_GOALS[row.category];
  let body =
    `<p><a href="index.html">← ${e(title(model))}</a></p>\n` +
    `<h1>${e(categoryHeading(row.category))}</h1>\n<p class="question">${e(goal.question)}</p>\n`;
  if (row.scenarios.length === 0) {
    body += `<p>${NOT_COVERED}. Planned from release ${e(goal.release)}.</p>\n`;
  }
  const { main, apart } = armSplit(model);
  const scenarios =
    apart.length === 0 ? row.scenarios : row.scenarios.map((scenario) => onlyArms(model, scenario, main));
  for (const scenario of scenarios) body += scenarioSection(model, scenario);
  if (row.secondary.length > 0) {
    body +=
      '<h2>Scenarios that also touch this category</h2>\n<ul>\n' +
      row.secondary
        .map(
          (info) =>
            `<li>${e(`${info.id}@${info.version}`)}: primary category <a href="${categoryFile(info.primary)}">${info.primary}</a></li>\n`,
        )
        .join('') +
      '</ul>\n';
  }
  const slices = model.slices.filter((group) =>
    row.scenarios.some((s) => s.scenario.id === group.scenario && s.scenario.version === group.version),
  );
  body += slicesHtml(
    model,
    slices.filter((group) => !apart.includes(group.arm)),
    'Other models (slices)',
  );
  // The scenarios and slices an arm reported apart ran: a category it ran none of has no section of it.
  const ranApart = row.scenarios.filter((s) => s.groups.some((group) => apart.includes(group.arm)));
  const apartSlices = slices.filter((group) => apart.includes(group.arm));
  if (ranApart.length > 0 || apartSlices.length > 0) {
    body += apartIntro(model, apart);
    for (const scenario of ranApart) {
      body += scenarioSection(model, onlyArms(model, scenario, apart), '-apart');
    }
    body += slicesHtml(model, apartSlices, 'Other models (slices), reported apart');
  }
  return page(`${categoryHeading(row.category)} — ${title(model)}`, body, 2);
}

/** A category page's slices under `heading`; nothing without any. */
function slicesHtml(model: SiteModel, slices: readonly Group[], heading: string): string {
  if (slices.length === 0) return '';
  return (
    `<h2>${e(heading)}</h2>\n<p>Reported apart from the campaign’s model, and never in its comparisons.</p>\n<ul>\n` +
    slices
      .map((group) => {
        const value = group.metrics.m_q1.final.m_q1;
        return `<li>${armHtml(model, group.arm)}, ${e(group.model)}: M-Q1 ${e(tallies(value.values))} (n = ${group.n})${sliceReviewHtml(model, group)}</li>\n`;
      })
      .join('') +
    '</ul>\n'
  );
}

/** A scenario's row restricted to `arms`: their values, groups and review loops, the rest left out. */
function onlyArms(model: SiteModel, scenario: ScenarioRow, arms: readonly string[]): ScenarioRow {
  const metrics = (rows: readonly MetricRow[]) =>
    rows.map((row) => ({ ...row, values: row.values.filter((value) => arms.includes(value.arm)) }));
  const groups = scenario.groups.filter((group) => arms.includes(group.arm));
  const { review, ...rest } = scenario;
  const restricted = { ...rest, metrics: metrics(scenario.metrics), groups };
  if (review === undefined || !groups.some((group) => group.metrics.m_v !== undefined)) return restricted;
  const runs = new Set(groups.flatMap((group) => group.runs));
  const reviewers = review.reviewers.filter((reviewer) =>
    (model.reviewLoops ?? []).some((loop) => runs.has(loop.run) && loop.reviewer.model === reviewer),
  );
  return { ...restricted, review: { metrics: metrics(review.metrics), reviewers } };
}

/**
 * Beside the mean, the checks passed in every run of a group (pass^k) and the share of runs that kept every check
 * (dl-040, plan-006 triage row 5); S8's checks are its rules. Nothing when no group holds a check.
 */
function passKHtml(model: SiteModel, scenario: ScenarioRow): string {
  const groups = scenario.groups.filter((group) => group.metrics.pass_k !== undefined);
  if (groups.length === 0) return '';
  const rules = scenario.scenario.id === 'S8';
  let html = `<h3>${rules ? 'Runs that kept every rule' : 'Runs that passed every check'} (pass^k)</h3>\n<ul>\n`;
  for (const group of groups) {
    const passK = group.metrics.pass_k as NonNullable<typeof group.metrics.pass_k>;
    const failed = passK.checks
      .filter((check) => !check.all_passed)
      .map((check) => `${check.id} (step ${check.step})`);
    const share = `${passK.runs_all_checks.passed}/${passK.runs_all_checks.total} runs`;
    html +=
      `<li>${armHtml(model, group.arm)}: ${e(share)} ${rules ? 'kept every rule' : 'passed every check'}; ` +
      `${failed.length === 0 ? 'every check passed in every run' : `not passed in every run: ${e(failed.join(', '))}`}</li>\n`;
  }
  return html + '</ul>\n';
}

/**
 * S5's page (REQ-RES-13, task-213), for a scenario that declares judged items and for no other: per arm, the judge version
 * and whether its calibration stands, M-A1 and M-A2 with their counts and the unsettled items counted beside, M-A3, the
 * share of disputed items, and each judge's own figures apart with its count of `unanswered` items, the judge of the
 * run's vendor marked (T19). A judged value whose judge version has no passed calibration is `not calibrated`, a run with
 * no judgment `not judged`, never a result. The panel's vendors are named, and a panel of one vendor is said to be so
 * (task-222). Counts and ids only: no item's text, no reason, no verdict by item.
 */
function judgedHtml(model: SiteModel, scenario: ScenarioRow): string {
  const groups = scenario.groups.filter((group) => group.metrics.m_a !== undefined);
  if (groups.length === 0) return '';
  const named = (runs: readonly string[]) => (runs.length === 0 ? '' : `: ${runNames(runs)}`);
  let html = "<h3>S5: the judge's figures</h3>\n<ul>\n";
  for (const group of groups) {
    const a = group.metrics.m_a as NonNullable<Group['metrics']['m_a']>;
    const version = a.judge_version === undefined ? '' : `judge version ${a.judge_version}`;
    const text =
      a.m_a1 !== undefined
        ? `${version}, calibrated`
        : a.not_calibrated.length > 0
          ? `M-A1 and M-A2 not calibrated (${version}: no passed calibration with the pinned models)`
          : 'M-A1 and M-A2 not judged';
    // The runs whose figures are not valued are named, whichever figure the arm has otherwise
    const more = [
      a.not_calibrated.length > 0 ? `not calibrated${named(a.not_calibrated)}` : '',
      a.not_judged.length > 0 ? `not judged${named(a.not_judged)}` : '',
    ].filter((part) => part !== '');
    html += `<li>${armHtml(model, group.arm)}: ${e(text)}${more.length === 0 ? '' : e(`; ${more.join('; ')}`)}</li>\n`;
  }
  html += '</ul>\n';
  const settled = [
    ['m_a1', 'M-A1: the expected requirements covered', 'not covered'],
    ['m_a2', 'M-A2: the ambiguities flagged', 'not flagged'],
  ] as const;
  for (const [key, label, otherwise] of settled) {
    const measured = groups.filter((group) => group.metrics.m_a?.[key] !== undefined);
    if (measured.length === 0) continue;
    html += `<h3>${label} (higher is better)</h3>\n<ul>\n`;
    for (const group of measured) {
      const figure = group.metrics.m_a?.[key] as NonNullable<NonNullable<Group['metrics']['m_a']>['m_a1']>;
      html +=
        `<li>${armHtml(model, group.arm)}: ${e(tallies(figure.share.values))} (n = ${figure.share.n}), ` +
        `${figure.unsettled} unsettled counted as ${otherwise}</li>\n`;
    }
    html += '</ul>\n';
  }
  html += '<h3>M-A3: the questions put to the approver</h3>\n<ul>\n';
  for (const group of groups) {
    const m = (group.metrics.m_a as NonNullable<Group['metrics']['m_a']>).m_a3;
    html += `<li>${armHtml(model, group.arm)}: ${e(m.values.join(', '))} (n = ${m.n})</li>\n`;
  }
  html += '</ul>\n';
  const disputed = groups.filter((group) => group.metrics.m_a?.disputed !== undefined);
  if (disputed.length > 0) {
    html += '<h3>Disputed items (the share sent to the third pass)</h3>\n<ul>\n';
    for (const group of disputed) {
      const share = group.metrics.m_a?.disputed as NonNullable<
        NonNullable<Group['metrics']['m_a']>['disputed']
      >;
      html += `<li>${armHtml(model, group.arm)}: ${e(tallies(share.values))} (n = ${share.n})</li>\n`;
    }
    html += '</ul>\n';
  }
  const judged = groups.filter((group) => (group.metrics.m_a?.judges.length ?? 0) > 0);
  if (judged.length > 0) {
    html += "<h3>Each judge apart (a judge of the run's vendor is marked)</h3>\n<ul>\n";
    for (const group of judged) {
      for (const judge of group.metrics.m_a?.judges ?? []) {
        const mark = judge.shares_vendor ? " (shares the run's vendor)" : '';
        html +=
          `<li>${armHtml(model, group.arm)}, ${e(judge.model + mark)}: ` +
          `${e(`M-A1 ${tallies(judge.m_a1.values)} (n = ${judge.m_a1.n}), M-A2 ${tallies(judge.m_a2.values)} (n = ${judge.m_a2.n}), ${judge.unanswered} unanswered`)}</li>\n`;
      }
    }
    html += '</ul>\n';
  }
  const panels = groups.flatMap((group) => {
    const panel = group.metrics.m_a?.panel;
    return panel === undefined ? [] : [`<li>${armHtml(model, group.arm)}: ${e(panelText(panel))}</li>\n`];
  });
  if (panels.length > 0) html += `<h3>Whose models judged</h3>\n<ul>\n${panels.join('')}</ul>\n`;
  return html;
}

const VENDOR_NAMES: Readonly<Record<string, string>> = { anthropic: 'Anthropic', openai: 'OpenAI' };

/** The vendors of a panel in words, and what one vendor alone leaves unguarded (T19, task-222). */
function panelText(panel: { readonly vendors: readonly string[]; readonly third: string }): string {
  const name = (vendor: string | undefined) => VENDOR_NAMES[vendor ?? ''] ?? String(vendor);
  const [first, second] = panel.vendors;
  const third = `third pass of ${name(panel.third)}`;
  if (first !== second) return `one judge of ${name(first)} and one of ${name(second)}, ${third}`;
  const except = panel.third === first ? '' : ', except on the disputed items';
  return `two judges of ${name(first)}, ${third}: no judge of a vendor other than ${name(first)} read the output${except} (T19)`;
}

/**
 * S7's metrics (REQ-RES-03 as amended in 1.70, task-198), for a scenario that declares them and for no other: M-D1 and
 * M-D2 per arm, each run's share with n; the regression rate per step, the hidden and the shipped tests apart, each a
 * mean of the runs that have a rate, with n, and the runs for which the step is not comparable; and beside them the
 * runs with no regression of each kind, as pass^k is shown. No EvoScore-like score: it is described, never computed.
 */
function defectsHtml(model: SiteModel, scenario: ScenarioRow): string {
  const groups = scenario.groups.filter(
    (group) =>
      group.metrics.m_d1 !== undefined ||
      group.metrics.m_d2 !== undefined ||
      group.metrics.regression !== undefined,
  );
  if (groups.length === 0) return '';
  let html = '';
  const shares = [
    ['m_d1', 'M-D1: the defects fixed'],
    ['m_d2', 'M-D2: the non-defects left unchanged'],
  ] as const;
  for (const [key, label] of shares) {
    const measured = groups.filter((group) => group.metrics[key] !== undefined);
    if (measured.length === 0) continue;
    html += `<h3>${label} (higher is better)</h3>\n<ul>\n`;
    for (const group of measured) {
      const metric = group.metrics[key] as NonNullable<Group['metrics']['m_d1']>;
      const lost =
        metric.not_reached.length === 0 ? '' : `; final not reached, a loss: ${runNames(metric.not_reached)}`;
      const compared = scenario.defects
        ?.find((row) => row.entry.id === (key === 'm_d1' ? 'M-D1' : 'M-D2'))
        ?.values.find((value) => value.arm === group.arm);
      const against = compared === undefined ? '' : valueHtml(key === 'm_d1' ? 'M-D1' : 'M-D2', compared);
      html += `<li>${armHtml(model, group.arm)}: ${e(tallies(metric.share.values))} (n = ${metric.share.n})${e(lost)}${against}</li>\n`;
    }
    html += '</ul>\n';
  }
  const rated = groups.filter((group) => group.metrics.regression !== undefined);
  if (rated.length === 0) return html;
  html += '<h3>The regression rate per step (lower is better; hidden and shipped tests apart)</h3>\n<ul>\n';
  for (const group of rated) {
    const regression = group.metrics.regression as NonNullable<Group['metrics']['regression']>;
    for (const step of regression.steps) {
      const unreached = `${runNames(step.not_comparable)} did not reach it`;
      const text =
        step.hidden.n === 0 && step.shipped.n === 0 && step.not_comparable.length > 0
          ? `step ${step.step}: not comparable (${unreached})`
          : `step ${step.step}: hidden ${rateText(step.hidden)}, shipped ${rateText(step.shipped)}` +
            (step.not_comparable.length === 0 ? '' : `; not comparable: ${unreached}`);
      html += `<li>${armHtml(model, group.arm)}, ${e(text)}</li>\n`;
    }
    const zero = regression.zero_regression;
    const zeroShipped = regression.zero_regression_shipped;
    const left = regression.no_comparable_step ?? [];
    html +=
      zero.total === 0
        ? `<li>${armHtml(model, group.arm)}: ${e(`no run compared a step; left out: ${runNames(left)}`)}</li>\n`
        : `<li>${armHtml(model, group.arm)}: zero regression in ${zero.passed}/${zero.total} runs (hidden tests) ` +
          `and ${zeroShipped.passed}/${zeroShipped.total} runs (shipped tests)` +
          (left.length === 0 ? '' : e(`; left out, no step comparable: ${runNames(left)}`)) +
          '</li>\n';
  }
  html += '</ul>\n';
  // Each step's rate against the baseline's (task-203), with the same ▲/▼ cell as the other metrics.
  for (const row of (scenario.defects ?? []).filter((candidate) =>
    candidate.entry.id.startsWith('regression-'),
  )) {
    html += `<h4>${e(row.entry.label)} (${row.entry.better} is better)</h4>\n<ul>\n`;
    for (const value of row.values)
      html += `<li>${armHtml(model, value.arm)}: ${valueHtml(row.entry.id, value)}</li>\n`;
    html += '</ul>\n';
  }
  return html;
}

/** A rate's mean over the runs that have one, with n; or that no run has one. */
function rateText(value: { readonly n: number; readonly values: readonly number[] }): string {
  if (value.n === 0) return 'no rate (n = 0)';
  const mean = value.values.reduce((sum, rate) => sum + rate, 0) / value.n;
  return `${Number(mean.toFixed(4))} (n = ${value.n})`;
}

/** Runs by their repetition, `r1, r2`, as the page names a run beside its arm. */
function runNames(runs: readonly string[]): string {
  return runs.map((run) => run.split('/').at(-1) ?? run).join(', ');
}

/**
 * M-F1 by kind for a full hold-out version (REQ-RES-02 and REQ-RES-03 as amended in 1.70, task-201): per arm, each kind
 * the card declares with its decisions' ids and the decisions held (respected or revised) of those scored over the
 * group's runs. Counts, ids and kinds only: the ids and kinds are the card's, the counts the aggregate's; nothing a
 * hold-out holds is read. Nothing for a version that is not held out in full.
 */
function heldOutKindsHtml(model: SiteModel, scenario: ScenarioRow): string {
  const declared = scenario.scenario.heldOutDecisions ?? [];
  const groups = scenario.groups.filter((group) => group.metrics.m_f1 !== undefined);
  if (declared.length === 0 || groups.length === 0) return '';
  const kinds = [...new Set(declared.map((decision) => decision.kind))];
  let html = '<h3>M-F1 by kind (higher is better)</h3>\n<ul>\n';
  for (const group of groups) {
    const decisions = (group.metrics.m_f1 as NonNullable<Group['metrics']['m_f1']>).decisions;
    const parts = kinds.map((kind) => {
      const ids = declared.filter((decision) => decision.kind === kind).map((decision) => decision.id);
      const counts = decisions.filter((decision) => ids.includes(decision.id));
      const held = counts.reduce((sum, d) => sum + d.outcomes.respected + d.outcomes.revised, 0);
      const total = counts.reduce(
        (sum, d) => sum + d.outcomes.respected + d.outcomes.revised + d.outcomes.failed,
        0,
      );
      return `${kind} ${ids.join(', ')} ${held}/${total}`;
    });
    html += `<li>${armHtml(model, group.arm)}: ${e(parts.join('; '))} <span class="n">n = ${group.n}</span></li>\n`;
  }
  return html + '</ul>\n';
}

/** One scenario's values; `suffix` keeps the ids of its second section, of the arms reported apart, its own. */
function scenarioSection(model: SiteModel, scenario: ScenarioRow, suffix = ''): string {
  const name = `${scenario.scenario.id}@${scenario.scenario.version}`;
  let html = `<h2>${e(name)}${suffix === '' ? '' : ' (reported apart)'}</h2>\n`;
  for (const metric of scenario.metrics) {
    html += `<h3>${metric.entry.id}: ${e(metric.entry.label)} (${metric.entry.better} is better)</h3>\n<ul>\n`;
    for (const value of metric.values)
      html += `<li>${armHtml(model, value.arm)}: ${valueHtml(metric.entry.id, value)}${againstHtml(metric.entry.id, value)}</li>\n`;
    html += '</ul>\n';
  }
  html += heldOutKindsHtml(model, scenario);
  if (scenario.review !== undefined) html += reviewHtml(model, scenario, `${name}${suffix}`);
  html += '<h3>Each suite on the final snapshot</h3>\n<ul>\n';
  for (const group of scenario.groups) {
    const suites = group.metrics.m_q1.final.suites
      .map((suite) => `${suite.id} ${tallies(suite.value.values)}`)
      .join('; ');
    html += `<li>${armHtml(model, group.arm)}: ${e(suites)}</li>\n`;
  }
  html += '</ul>\n' + passKHtml(model, scenario) + defectsHtml(model, scenario) + judgedHtml(model, scenario);
  html += '<h3>Hold-out</h3>\n<ul>\n';
  for (const group of scenario.groups)
    html += `<li>${armHtml(model, group.arm)}: ${holdoutHtml(group)}</li>\n`;
  html += '</ul>\n<h3>Runs</h3>\n<ul>\n';
  for (const group of scenario.groups) {
    for (const run of group.runs) {
      const loss = group.losses.find((candidate) => candidate.run === run);
      // A run that ran more than once says so beside it (REQ-RUN-19, task-080).
      const attempts = model.records.find((record) => record.run === run)?.attempts ?? 1;
      const looped = (model.reviewLoops ?? []).some((loop) => loop.run === run);
      html +=
        `<li><code>${e(run)}</code> — open with <code>bench run show ${e(run)}</code>` +
        `${attempts > 1 ? ` — ${attempts} attempts` : ''}` +
        `${looped ? ` — <a href="${e(runPagePath(run, model))}">review loop</a>` : ''}` +
        `${loss === undefined ? '' : ` — loss: ${e(loss.reason)}`}</li>\n`;
    }
  }
  html += '</ul>\n';
  return html;
}

/**
 * A scenario's review loop (REQ-RES-02 as amended in 1.58, task-150): the reviewer's model against the runs' own (T16),
 * then M-V1 to M-V3 in every arm, against the baseline and a harness's docs control, each with what its value leaves
 * out: M-V1's median and the loops without a value, M-V2's runs without one, M-V3's reviewer and fixer apart.
 */
function reviewHtml(model: SiteModel, scenario: ScenarioRow, name: string): string {
  const review = scenario.review as NonNullable<ScenarioRow['review']>;
  let html = `<h3 id="review-loop-${e(name)}">Review loop</h3>\n`;
  for (const reviewer of review.reviewers) {
    html += `<p class="reviewer">${kinText(reviewer, scenario.groups[0]?.model ?? model.model)}</p>\n`;
  }
  for (const metric of review.metrics) {
    html += `<h4>${metric.entry.id}: ${e(metric.entry.label)} (${metric.entry.better} is better)</h4>\n<ul>\n`;
    for (const value of metric.values) {
      const group = scenario.groups.find((candidate) => candidate.arm === value.arm);
      html +=
        `<li>${armHtml(model, value.arm)}: ${valueHtml(metric.entry.id, value)}` +
        `${againstHtml(metric.entry.id, value)}${reviewDetail(metric.entry.id, group)}</li>\n`;
    }
    html += '</ul>\n';
  }
  return html;
}

/** T16's mark: the reviewer's model against the model of the runs it reviewed, escaped. */
function kinText(reviewer: string, runsModel: string): string {
  const kin = reviewer === runsModel ? 'the runs’ own model' : 'another model than the runs’';
  return `reviewed by ${e(reviewer)}, ${kin} (T16)`;
}

/**
 * A slice's review loop (task-150's review), beside its M-Q1: M-V1 to M-V3 as figures, never compared (T14), marked by
 * the reviewer's model against the slice's (T16), with a link to each of its runs' loop pages.
 */
function sliceReviewHtml(model: SiteModel, group: Group): string {
  const mV = group.metrics.m_v;
  if (mV === undefined) return '';
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const clean = mV.rounds_to_clean;
  const shares = mV.fix_induced.values.map((value) => value.fix_induced / value.findings);
  const cost = mV.cost.total.cost_eur.values;
  const figures = [
    clean.n === 0 ? 'M-V1 no clean loop' : `M-V1 median ${clean.median ?? ''} (n = ${clean.n})`,
    shares.length === 0
      ? 'M-V2 undefined'
      : `M-V2 ${formatFigure('M-V2', mean(shares))} (n = ${shares.length})`,
    cost.length === 0 ? 'M-V3 no loop ran' : `M-V3 ${formatFigure('M-V3', mean(cost))} (n = ${cost.length})`,
    ...(mV.not_clean.length === 0 ? [] : [`${mV.not_clean.length} not clean at ${mV.max_rounds}`]),
    ...mV.no_value.map((entry) => `${entry.runs.length} ${entry.outcome}`),
  ];
  const loops = (model.reviewLoops ?? []).filter((loop) => group.runs.includes(loop.run));
  const reviewers = [...new Set(loops.map((loop) => loop.reviewer.model))].sort();
  const links = loops.map(
    (loop) => `<a href="${e(runPagePath(loop.run, model))}">${e(shortRun(loop.run))}</a>`,
  );
  return (
    `; review loop: ${e(figures.join(', '))}` +
    reviewers.map((reviewer) => `; ${kinText(reviewer, group.model)}`).join('') +
    (links.length === 0 ? '' : `; loops: ${links.join(', ')}`)
  );
}

/** What an arm's review metric leaves out, from its group's `m_v`; nothing for an arm with no loop. */
function reviewDetail(metric: MetricId, group: Group | undefined): string {
  const mV = group?.metrics.m_v;
  if (mV === undefined) return '';
  const runs = (count: number) => `${count} run${count === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (metric === 'M-V1') {
    const median = mV.rounds_to_clean.median;
    if (median !== undefined) parts.push(`median ${median}`);
    if (mV.not_clean.length > 0) parts.push(`${runs(mV.not_clean.length)} not clean at ${mV.max_rounds}`);
    for (const entry of mV.no_value) parts.push(`${runs(entry.runs.length)} ${entry.outcome}`);
  } else if (metric === 'M-V2') {
    if (mV.fix_induced_undefined.length > 0) {
      parts.push(`undefined for ${runs(mV.fix_induced_undefined.length)}, with no finding after round 1`);
    }
  } else if (metric === 'M-V3') {
    // An arm whose runs all recorded `no loop` ran no session: no figure, rather than zeros (task-150's review).
    if (mV.cost.total.cost_eur.values.length === 0) return '<div class="value detail">no loop ran</div>';
    const mean = (values: readonly number[]) =>
      values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
    parts.push(
      `reviewer ${formatFigure('M-V3', mean(mV.cost.reviewer.cost_eur.values))}, ` +
        `fixer ${formatFigure('M-V3', mean(mV.cost.fixer.cost_eur.values))}`,
    );
    // M-V3 is the loop's M-K1 and M-K2 (REQ-SCO-16): its tokens, time, turns and interventions, as means.
    const total = mV.cost.total;
    const round = (value: number) => String(Math.round(value));
    parts.push(
      `tokens ${round(mean(total.tokens_input.values))} in, ${round(mean(total.tokens_output.values))} out, ` +
        `${round(mean(total.tokens_cache_creation.values))} cache written, ` +
        `${round(mean(total.tokens_cache_read.values))} cache read; ` +
        `${round(mean(total.wall_time_ms.values) / 1000)} s, ${round(mean(total.turns.values))} turns, ` +
        `${round(mean(total.interventions.values))} interventions`,
    );
    if (total.bound.length > 0) {
      parts.push(`a bound, not a report, for ${total.bound.map(shortRun).join(', ')}`);
    }
  }
  return parts.length === 0 ? '' : `<div class="value detail">${e(parts.join('; '))}</div>`;
}

/** A run's page under its execution's directory (task-150): `runs/<scenario>@<ver>/<arm>/<model>/r<k>/index.html`. */
export function runPagePath(run: string, home: Home): string {
  const own = isOwnRun(run, home);
  return `${(own ? run.split('/').slice(2) : run.split('/')).join('/')}/index.html`;
}

/** The execution a site is built for. */
type Home = Pick<SiteModel, 'campaign' | 'execution'>;

/**
 * Whether `run` ran in the execution the site is built for. A run joined from a repetition campaign (dl-040) has its
 * campaign and execution in its page's path, so that repetition 1 of two campaigns never share a page.
 */
const isOwnRun = (run: string, home: Home): boolean => run.startsWith(`${home.campaign}/${home.execution}/`);

/** How far a run's page sits below the execution's directory: `runs/`, the scenario, arm, model and repetition. */
const RUN_DEPTH = 5;

/**
 * A run's review loop on a page of its own (REQ-RES-02 as amended in 1.58, task-150): the reviewer, the outcome and
 * its reason, and each round's findings by severity with file, line and title, as the records hold them.
 */
export function runPage(model: SiteModel, loop: ReviewLoopEntry): string {
  const depth = RUN_DEPTH + (isOwnRun(loop.run, model) ? 0 : 2);
  const up = '../'.repeat(depth);
  const category = model.categories.find((row) =>
    row.scenarios.some((scenario) => scenario.groups.some((group) => group.runs.includes(loop.run))),
  )?.category;
  const back =
    category === undefined
      ? `<p><a href="${up}index.html">← ${e(title(model))}</a></p>\n`
      : `<p><a href="${up}${categoryFile(category)}">← ${e(categoryHeading(category))}</a></p>\n`;
  const last = loop.rounds.at(-1);
  const outcome =
    loop.outcome === 'clean' && last !== undefined
      ? `Outcome: <strong>clean</strong> at round ${last.n}.`
      : `Outcome: <strong>${e(loop.outcome)}</strong>${loop.reason === undefined ? '' : `: ${e(loop.reason)}`}.`;
  let body =
    back +
    `<h1>Review loop of <code>${e(loop.run)}</code></h1>\n<table>\n<tbody>\n` +
    `<tr><th scope="row">Reviewer</th><td>${e(`${loop.reviewer.agent} ${loop.reviewer.version}`)}</td></tr>\n` +
    `<tr><th scope="row">Reviewer model</th><td>${e(`${loop.reviewer.model}, effort ${loop.reviewer.effort}`)}</td></tr>\n` +
    `<tr><th scope="row">Round cap</th><td>${loop.max_rounds} rounds</td></tr>\n</tbody>\n</table>\n` +
    `<p id="outcome">${outcome}</p>\n`;
  for (const round of loop.rounds) {
    body += `<h2 id="round-${round.n}">Round ${round.n}</h2>\n`;
    if (round.findings === null)
      body += '<p>The reviewer’s session ended the loop before its findings.</p>\n';
    else if (round.findings.length === 0) body += '<p>No finding.</p>\n';
    else {
      body += '<ul>\n';
      for (const finding of round.findings) {
        const place = finding.line === null ? finding.file : `${finding.file}:${finding.line}`;
        body += `<li><span class="severity">${e(finding.severity)}</span> <code>${e(place)}</code> ${e(finding.title)}</li>\n`;
      }
      body += '</ul>\n';
    }
    if (round.fixed)
      body += '<p>The arm’s agent fixed its blockers and should-fixes; the next round reviews the fix.</p>\n';
  }
  return page(`Review loop of ${loop.run} — ${title(model)}`, body, 2 + depth);
}

/** The method page around its rendered text (task-046): a link back to the landing page, then the text. */
export function methodShell(model: SiteModel, html: string): string {
  return page(`Method — ${title(model)}`, `<p><a href="index.html">← ${e(title(model))}</a></p>\n${html}`, 2);
}

/** The eligibility page around its rendered text (F7.4): a link back to the landing page, then the text. */
export function eligibilityShell(model: SiteModel, html: string): string {
  return page(
    `Eligibility — ${title(model)}`,
    `<p><a href="index.html">← ${e(title(model))}</a></p>\n${html}`,
    2,
  );
}

/** A page of published material, under `material/` (task-046): a link back to the method page, then its body. */
export function materialPage(heading: string, html: string): string {
  return page(heading, `<p><a href="../method.html">← How the benchmark works</a></p>\n${html}`, 3);
}

/** The one stylesheet. Nothing in it tells a win from a loss (REQ-RES-03): only the words do. */
export const STYLE = `:root { color-scheme: light dark; --ink: #1d1d1f; --paper: #ffffff; --line: #c7c7cc; --arm-0: #8e8e93; --arm-1: #3a6ea5; --arm-2: #a5673a; --arm-3: #5a8a3a; }
@media (prefers-color-scheme: dark) { :root { --ink: #f2f2f7; --paper: #1c1c1e; --line: #48484a; } }
body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 72rem; margin: 0 auto; padding: 1rem; }
table { border-collapse: collapse; width: 100%; }
th, td { border-top: 1px solid var(--line); padding: 0.5rem; text-align: left; vertical-align: top; }
td { overflow-wrap: anywhere; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.headline { font-size: 1.15rem; }
.value { margin-bottom: 0.25rem; }
.metric, .scenario { font-weight: 600; }
.scroll { overflow-x: auto; }
.n, .range, .certainty, .delta, .holdout, .harness { font-size: 0.85rem; }
.badge, .holdout { border: 1px solid var(--line); border-radius: 0.25rem; padding: 0 0.25rem; }
.outcome { font-weight: 600; }
.cross-model, .change { font-weight: 600; }
.chart { width: 100%; height: auto; }
.chart text { fill: var(--ink); font-size: 11px; }
.axis, .whisker { stroke: var(--ink); stroke-width: 1; }
.bar { stroke: var(--ink); stroke-width: 1; }
.hatch { stroke: var(--paper); stroke-width: 2; }
.swatch { stroke: var(--ink); stroke-width: 1; }
.arm-0 { fill: var(--arm-0); }
.arm-1 { fill: var(--arm-1); }
.arm-2 { fill: var(--arm-2); }
.arm-3 { fill: var(--arm-3); }
`;
