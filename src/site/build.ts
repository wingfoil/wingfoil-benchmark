import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { fail, historyCli, ok, systemProcess } from '../core/index.js';
import type { HistoryPort, Result } from '../core/index.js';
import { readJudgements } from '../results/index.js';

import { acrossAgents, acrossAgentsFile, acrossAgentsPage } from './across-agents.js';
import type { AggregateView } from './across-agents.js';
import { comparisonFile, comparisonPage, crossModel, executionName, readComparisons } from './comparisons.js';
import {
  COST_COMPONENTS_PAGE,
  costComponentsPage,
  costComponentsSummary,
  readCostComponents,
} from './cost-components.js';
import { eligibilityPage } from './eligibility.js';
import { EXTERNAL_EVIDENCE_PAGE, externalEvidencePage } from './external-evidence.js';
import { JUDGEMENTS_PAGE, judgementCount, judgementSummary, judgementsPage } from './judgements.js';
import { methodPages } from './method.js';
import { siteModel } from './model.js';
import { builtExecutions, loadCatalog, loadProfiles, profileFile, rootIndex } from './profiles.js';
import { parityPage } from './parity.js';
import {
  categoryFile,
  categoryPage,
  landingPage,
  PARITY_FILE,
  plainHeadlines,
  profilePage,
  runPage,
  runPagePath,
  STYLE,
  title,
} from './render.js';

/** Where the site is written, in the repository (REQ-ARC-03). */
export const SITE = 'site';

/** What a build wrote: the execution's directory under `site/`, its pages, and the headline. */
export interface SiteBuild {
  readonly directory: string;
  readonly pages: number;
  readonly headlines: readonly string[];
}

/**
 * Build the site of the aggregated execution `<campaign-id>/<n>` into `site/` of `root` (REQ-CLI-09 and
 * REQ-RES-02 as amended in 1.20 and 1.21, task-045 and task-046): `site/<campaign-id>/<n>/` is replaced whole, and
 * `site/index.html` and `site/style.css` are rewritten; another execution's directory is left as it is,
 * so its permanent URL keeps its pages. Nothing is written when the model refuses. `siteDir` is `site/` of
 * `root`, or another directory to build into (task-047: publishing compares `site/` with a fresh build).
 */
export async function buildSite(
  root: string,
  execution: string,
  siteDir: string = join(root, SITE),
  history: HistoryPort = historyCli(systemProcess),
): Promise<Result<SiteBuild>> {
  const model = siteModel(root, execution);
  if (!model.ok) return model;
  const method = await methodPages(root, execution, model.value, history);
  if (!method.ok) return method;
  const eligibility = eligibilityPage(root, model.value);
  if (!eligibility.ok) return eligibility;
  // The external evidence (REQ-RES-09 as amended in 1.64, task-181): context from other sources, apart from every result.
  const evidence = externalEvidencePage(root, model.value);
  if (!evidence.ok) return evidence;
  // The comparisons whose newer side is this execution (REQ-RES-07, task-084): a page each, linked from the landing page.
  const comparisons = readComparisons(root, model.value.campaign, model.value.execution);
  if (!comparisons.ok) return comparisons;
  // The result profiles (REQ-RES-08, task-085): a page each, linked from the landing page.
  const profiles = loadProfiles(root);
  if (!profiles.ok) return profiles;
  // An across-agents comparison (REQ-RES-07 as amended in 1.36, task-104) reads the two aggregates and the catalogue's
  // notes; any other comparison its rows alone.
  const catalog = loadCatalog(root);
  if (!catalog.ok) return catalog;
  const self = `${model.value.campaign}/${model.value.execution}`;
  // The maintainer's judgements, when the execution has them (REQ-SCO-06 as amended in 1.49, task-128).
  const judgements = readJudgements(
    join(root, 'results', model.value.campaign, String(model.value.execution)),
  );
  if (!judgements.ok) {
    const at = `results/${self}`;
    return fail(judgements.issues.map((issue) => ({ ...issue, path: `${at}/${issue.path}` })));
  }
  const judged = judgements.value;
  // The cost by component, when `bench cost-components` wrote it for this execution (REQ-RES-02 as amended in 1.62).
  const components = readCostComponents(
    join(root, 'results', model.value.campaign, String(model.value.execution)),
  );
  if (!components.ok) {
    const at = `results/${self}`;
    return fail(components.issues.map((issue) => ({ ...issue, path: `${at}/${issue.path}` })));
  }
  const costComponents = components.value;
  const aggregateOf = (campaign: string, n: number): Result<AggregateView> => {
    const file = join(root, 'results', campaign, String(n), 'aggregate.json');
    try {
      return ok(JSON.parse(readFileSync(file, 'utf8')) as AggregateView);
    } catch (error) {
      return fail([
        {
          path: `results/${campaign}/${n}/aggregate.json`,
          message: `cannot be read: ${(error as Error).message}`,
        },
      ]);
    }
  };
  const comparisonPages: [string, string][] = [];
  for (const comparison of comparisons.value) {
    if (!acrossAgents(comparison)) {
      comparisonPages.push([comparisonFile(comparison), comparisonPage(comparison)]);
      continue;
    }
    const earlier = aggregateOf(comparison.earlier.campaign, comparison.earlier.execution);
    if (!earlier.ok) return earlier;
    const newer = aggregateOf(comparison.newer.campaign, comparison.newer.execution);
    if (!newer.ok) return newer;
    const notes = catalog.value.get(self)?.notes ?? [];
    comparisonPages.push([
      acrossAgentsFile(comparison),
      acrossAgentsPage(comparison, earlier.value, newer.value, notes),
    ]);
  }
  const pages: [string, string][] = [
    [
      'index.html',
      landingPage(
        model.value,
        comparisons.value.map((comparison) => ({
          file: acrossAgents(comparison) ? acrossAgentsFile(comparison) : comparisonFile(comparison),
          label: executionName(comparison.earlier),
          crossModel: crossModel(comparison),
          acrossAgents: acrossAgents(comparison),
        })),
        profiles.value.map((profile) => ({ ...profile, file: profileFile(profile) })),
        catalog.value.get(self)?.notes ?? [],
        judged === undefined
          ? undefined
          : { file: JUDGEMENTS_PAGE, summary: judgementSummary(judgementCount(judged)) },
        costComponents === undefined
          ? undefined
          : { file: COST_COMPONENTS_PAGE, summary: costComponentsSummary(costComponents) },
      ),
    ],
    ...(costComponents === undefined
      ? []
      : [
          [COST_COMPONENTS_PAGE, costComponentsPage(title(model.value), costComponents)] as [
            string,
            string,
          ],
        ]),
    ...(judged === undefined
      ? []
      : [[JUDGEMENTS_PAGE, judgementsPage(title(model.value), judged)] as [string, string]]),
    ...profiles.value.map((profile): [string, string] => [
      profileFile(profile),
      profilePage(model.value, profile),
    ]),
    ...model.value.categories.map((row): [string, string] => [
      categoryFile(row.category),
      categoryPage(model.value, row),
    ]),
    ...(model.value.parity === undefined
      ? []
      : [[PARITY_FILE, parityPage(title(model.value), model.value.parity)] as [string, string]]),
    ['method.html', method.value.method],
    ['eligibility.html', eligibility.value],
    [EXTERNAL_EVIDENCE_PAGE, evidence.value],
    ...comparisonPages,
    ...[...method.value.material].map(([name, text]): [string, string] => [`material/${name}`, text]),
    // A page for each run with a review loop (REQ-RES-02 as amended in 1.58, task-150).
    ...(model.value.reviewLoops ?? []).map((loop): [string, string] => [
      runPagePath(loop.run, model.value),
      runPage(model.value, loop),
    ]),
  ];
  const directory = `${SITE}/${model.value.campaign}/${model.value.execution}/`;
  // Every execution built under site/, this one included, with the day each ended (REQ-RES-02 as amended,
  // task-085): read before anything is written, so that a record that cannot be read leaves site/ as it was.
  const index = rootIndex(root, [...new Set([...builtExecutions(siteDir), self])]);
  if (!index.ok) return index;
  const target = join(siteDir, model.value.campaign, String(model.value.execution));
  rmSync(target, { recursive: true, force: true });
  mkdirSync(join(target, 'material'), { recursive: true });
  for (const [name, text] of pages) {
    mkdirSync(dirname(join(target, name)), { recursive: true });
    writeFileSync(join(target, name), text);
  }
  writeFileSync(join(siteDir, 'index.html'), index.value);
  writeFileSync(join(siteDir, 'style.css'), STYLE);
  return ok({ directory, pages: pages.length, headlines: plainHeadlines(model.value) });
}
