import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { fail, ok, parseWith } from '../core/index.js';
import type { Result } from '../core/index.js';

import { escapeHtml, page } from './render.js';

const e = escapeHtml;

/**
 * The page of an execution's cost by component (REQ-RES-02 as amended in 1.65, dl-033, task-184), beside its landing
 * page: each arm against the baseline, from `cost-components.json` (REQ-SCO-13 as amended in 1.62, task-175; written by
 * `bench cost-components`, which
 * `src/site` does not import: the file is the contract).
 */
export const COST_COMPONENTS_PAGE = 'cost-components.html';

/** The execution's file, beside `aggregate.json`. */
const COST_COMPONENTS_FILE = 'cost-components.json';

const labelSchema = z.object({ kind: z.enum(['base', 'specific']), direction: z.string() });
const labelsSchema = z.record(z.string(), labelSchema);

const entrySchema = z.object({
  scenario: z.string(),
  version: z.string(),
  model: z.string(),
  arm: z.string(),
  against: z.string(),
  total_ratio: z.number().nullable(),
  differences: z.record(z.string(), z.number()),
  base_difference_eur: z.number(),
  specific_difference_eur: z.number(),
  unattributed_difference_eur: z.number(),
  fixed_context: z.record(z.string(), z.number()),
  labels: z.record(z.string(), labelsSchema),
  specific_cost_eur: z.number(),
  compared_total_eur: z.number(),
  runs: z.object({ arm: z.number(), against: z.number() }),
  coverage: z.object({ attributed_steps: z.number(), steps: z.number() }),
});

const fileObject = z.object({
  cost_components_version: z.number(),
  campaign: z.string(),
  execution: z.number(),
  components: z.array(z.string()),
  comparisons: z.array(entrySchema),
  base_estimates: z.array(
    z.object({
      arm: z.string(),
      against: z.string(),
      model: z.string(),
      base_difference_eur: z.number().nullable(),
      scenarios: z.array(z.string()),
    }),
  ),
  cache: z.array(
    z.object({
      run: z.string(),
      scenario: z.string(),
      version: z.string(),
      model: z.string(),
      arm: z.string(),
      arm_hit_rate: z.number(),
      steps: z.array(
        z.object({
          n: z.number().int(),
          hit_rate: z.number(),
          rules_share: z.number().nullable(),
          flagged: z.boolean(),
        }),
      ),
    }),
  ),
  cache_notes: z.array(z.string()),
});

/**
 * The page prints both arms' fixed context and each arm's label of every component: a comparison that lacks one is
 * refused by name, never shown as a measured zero or a dash.
 */
const fileSchema = fileObject.superRefine((file, ctx) => {
  file.comparisons.forEach((entry, i) => {
    for (const arm of [entry.arm, entry.against]) {
      if (entry.fixed_context[arm] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['comparisons', i, 'fixed_context', arm],
          message: `the fixed context of ${arm} is missing`,
        });
      }
      const armLabels = entry.labels[arm];
      if (armLabels === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['comparisons', i, 'labels', arm],
          message: `the labels of ${arm} are missing`,
        });
        continue;
      }
      for (const component of file.components) {
        if (armLabels[component] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['comparisons', i, 'labels', arm, component],
            message: `the label of ${component} for ${arm} is missing`,
          });
        }
      }
    }
  });
});

/** What the page reads of `cost-components.json`. */
export type CostComponentsView = z.output<typeof fileSchema>;

/**
 * An execution's `cost-components.json`, or `undefined` when it has none (it is made on demand, and needs the
 * transcripts of this machine). A file that cannot be read or does not hold what the page prints is refused by name.
 */
export function readCostComponents(executionDir: string): Result<CostComponentsView | undefined> {
  const file = join(executionDir, COST_COMPONENTS_FILE);
  if (!existsSync(file)) return ok(undefined);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return fail([{ path: COST_COMPONENTS_FILE, message: `cannot be read: ${(error as Error).message}` }]);
  }
  const parsed = parseWith(fileSchema, data, COST_COMPONENTS_FILE);
  if (!parsed.ok) {
    return fail(parsed.issues.map((issue) => ({ ...issue, path: `${COST_COMPONENTS_FILE}.${issue.path}` })));
  }
  return ok(parsed.value);
}

const euro = (value: number | undefined) => (value === undefined ? 'not measured' : `${value.toFixed(4)} €`);
const times = (value: number | null) =>
  value === null ? 'no ratio (the baseline cost nothing)' : `${value.toFixed(2)}×`;

/** The count as the landing page links it. */
export function costComponentsSummary(view: CostComponentsView): string {
  const steps = view.comparisons.reduce((sum, entry) => sum + entry.coverage.steps, 0);
  const attributed = view.comparisons.reduce((sum, entry) => sum + entry.coverage.attributed_steps, 0);
  const n = view.comparisons.length;
  return `${n} comparison${n === 1 ? '' : 's'} by component; ${attributed} of ${steps} steps attributed from transcripts`;
}

/** Both arms' labels of a component, each by its own arm's name: one arm's expectation is never the other's. */
function labelsOf(entry: CostComponentsView['comparisons'][number], component: string): string {
  return [entry.arm, entry.against]
    .map((arm) => {
      return `${arm}: ${entry.labels[arm]?.[component]?.direction ?? '—'}`;
    })
    .join('; ');
}

function entrySection(
  entry: CostComponentsView['comparisons'][number],
  components: readonly string[],
): string {
  const rows = components
    .map((component) => {
      const kinds = [entry.arm, entry.against].map((arm) => entry.labels[arm]?.[component]?.kind ?? '—');
      const kind =
        kinds[0] === kinds[1] ? (kinds[0] ?? '—') : `${entry.arm} ${kinds[0]}, ${entry.against} ${kinds[1]}`;
      return (
        `<tr><th scope="row">${e(component)}</th><td>${e(kind)}</td>` +
        `<td>${euro(entry.differences[component])}</td><td>${e(labelsOf(entry, component))}</td></tr>\n`
      );
    })
    .join('');
  const fixed = [entry.arm, entry.against]
    .map((arm) => `${arm} ${euro(entry.fixed_context[arm])}`)
    .join(', ');
  return (
    `<h2>${e(entry.scenario)}@${e(entry.version)}: ${e(entry.arm)} against ${e(entry.against)} (${e(entry.model)})</h2>\n` +
    `<p>Total ratio ${e(times(entry.total_ratio))}, from ${entry.runs.arm} and ${entry.runs.against} run` +
    `${entry.runs.arm + entry.runs.against === 2 ? '' : 's'} (means). ` +
    `${entry.coverage.attributed_steps} of ${entry.coverage.steps} steps were attributed from transcripts.</p>\n` +
    '<table>\n<thead><tr><th>Component</th><th>Base or specific</th><th>Difference</th>' +
    '<th>Expected (each arm by its own label)</th></tr></thead>\n' +
    `<tbody>\n${rows}` +
    `<tr><th scope="row">base components, summed</th><td></td><td>${euro(entry.base_difference_eur)}</td><td></td></tr>\n` +
    `<tr><th scope="row">specific components, summed</th><td></td><td>${euro(entry.specific_difference_eur)}</td><td></td></tr>\n` +
    `<tr><th scope="row">unattributed</th><td></td><td>${euro(entry.unattributed_difference_eur)}</td>` +
    '<td>no record places it; never spread over the components</td></tr>\n' +
    '</tbody>\n</table>\n' +
    `<p class="fixed-context">Fixed context on its own: ${e(fixed)}. A docs control's is a treatment (every role's ` +
    'directives), not a process cost.</p>\n'
  );
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

/** One run's per-step cache hit rates, a low-cache step flagged, and the rules share only where the records tell it. */
function cacheSection(run: CostComponentsView['cache'][number]): string {
  const rows = run.steps
    .map(
      (step) =>
        `<tr${step.flagged ? ' class="low-cache"' : ''}><th scope="row">${step.n}</th><td>${percent(step.hit_rate)}</td>` +
        `<td>${step.rules_share === null ? 'not told apart' : percent(step.rules_share)}</td>` +
        `<td>${step.flagged ? 'low cache' : ''}</td></tr>\n`,
    )
    .join('');
  return (
    `<h3>${e(run.run)} (${e(run.scenario)}@${e(run.version)}, ${e(run.arm)}, ${e(run.model)})</h3>\n` +
    `<p>Run hit rate ${percent(run.arm_hit_rate)}.</p>\n` +
    '<table>\n<thead><tr><th>Step</th><th>Cache hit rate</th><th>Rules and decisions share</th><th>Flag</th></tr></thead>\n' +
    `<tbody>\n${rows}</tbody>\n</table>\n`
  );
}

/**
 * Each arm against the baseline by component (dl-033), one section a comparison, the base estimated across scenarios
 * after them. The figures are an apportionment of each step's recorded cost by token weight, never a list price, and
 * no published value changes.
 */
export function costComponentsPage(heading: string, view: CostComponentsView): string {
  const estimates = view.base_estimates
    .map(
      (estimate) =>
        `<tr><th scope="row">${e(estimate.arm)} against ${e(estimate.against)} (${e(estimate.model)})</th>` +
        (estimate.base_difference_eur === null
          ? '<td>no scenario has small enough specific components</td><td></td>'
          : `<td>${euro(estimate.base_difference_eur)}</td><td>${e(estimate.scenarios.join(', '))}</td>`) +
        '</tr>\n',
    )
    .join('');
  return page(
    `${heading} — cost by component`,
    `<p><a href="index.html">← ${e(heading)}</a></p>\n<h1>Cost by component</h1>\n` +
      "<p>The difference between each arm's cost and the baseline's, by component (dl-033, experiment design M-K5). " +
      "Each step's recorded cost is apportioned over its messages by token weight and placed by what each tool call " +
      'did; what no transcript places is <em>unattributed</em>. These are apportionments, not list prices, and no ' +
      'published cost changes.</p>\n' +
      view.comparisons.map((entry) => entrySection(entry, view.components)).join('') +
      '<h2>The base difference, estimated across scenarios</h2>\n' +
      '<p>The median of the base differences of the scenarios whose specific components are a small share of the pair’s cost.</p>\n' +
      '<table>\n<thead><tr><th>Arm</th><th>Base difference</th><th>Scenarios used</th></tr></thead>\n' +
      `<tbody>\n${estimates}</tbody>\n</table>\n` +
      '<h2>Prompt cache by step</h2>\n' +
      '<p>The share of each step’s input tokens read from the prompt cache. A step whose rate is far below its run’s own ' +
      'is flagged as <em>low cache</em>.</p>\n' +
      view.cache_notes.map((note) => `<p class="cache-note">${e(note)}</p>\n`).join('') +
      view.cache.map(cacheSection).join(''),
    2,
  );
}
