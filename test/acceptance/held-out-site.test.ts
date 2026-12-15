import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import type { AgentPort } from '../../src/agents/index.js';
import {
  HX,
  HX_FACT,
  HX_STEP_1,
  HX_STEP_2,
  HX_TEST_NAME,
  hxHoldout,
  judgeHX,
} from '../support/held-out-fixture.js';
import { scoringDocker, storedRun } from '../support/score-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import { benchSite, catalogueEntry, completeExecution } from '../support/site-fixture.js';

const EARLIER = '0123456789ab/1';
const NEWER = 'abcdef012345/1';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('no agent')),
  resume: () => Promise.reject(new Error('no agent')),
};

/** What no page may hold of HX's hold-out: a test name, a path of its seed, oracle or interface, a literal. */
const NEVER_PUBLISHED = [
  HX_TEST_NAME,
  'D2: titles a scaled recipe',
  'D3: rounds a scaled quantity',
  'recipe.test.ts',
  'src/recipe.ts',
  'scaleRecipe',
  'DECISIONS.md',
  HX_FACT,
  'rounding-revised.yaml',
];

/** A campaign file of one agent, in the baseline arm, on HX. */
function campaign(agent: { name: string; version: string }): string {
  return stringify({
    harnesses: {},
    scenarios: [{ id: HX.id, version: HX.version }],
    arms: ['baseline'],
    agent,
    models: { default: 'fake-model' },
    repetitions: { [HX.id]: 2 },
    approver_policy: 'v1',
    caps: { step_time_s: 600, step_tokens: 1000000, run_cost_eur: 5 },
    budget: { warn_eur: 10, ceiling_eur: 20 },
    currency: { usd_to_eur: 0.5 },
  });
}

/**
 * Two scored executions of HX, each of two runs of the baseline arm that differ at step 2 (the stale rule revised, then
 * kept), the earlier of Claude Code and the newer of `newerAgent`, scored with the hold-out path.
 */
async function heldOutExecutions(newerAgent: string) {
  const holdout = hxHoldout();
  const root = tempDir('bench-held-out-site-');
  for (const execution of [EARLIER, NEWER]) {
    for (const [index, step2] of [HX_STEP_2.recorded, HX_STEP_2.kept].entries()) {
      await storedRun({
        scenario: HX.id,
        holdout,
        steps: [HX_STEP_1, step2],
        into: { root, execution, repetition: index + 1 },
      });
    }
  }
  completeExecution(root, join(root, 'results', EARLIER), [HX.id]);
  completeExecution(root, join(root, 'results', NEWER), [HX.id]);
  writeFileSync(
    join(root, 'results', EARLIER, 'campaign.yaml'),
    campaign({ name: 'claude-code', version: '2.1.300' }),
  );
  writeFileSync(
    join(root, 'results', NEWER, 'campaign.yaml'),
    campaign({ name: newerAgent, version: '0.162.1' }),
  );
  catalogueEntry(root, join(root, 'results', NEWER), {
    kind: newerAgent === 'claude-code' ? 'reference' : 'across-agents',
    arms: 'baseline',
    ...(newerAgent === 'claude-code' ? {} : { compared_with: [EARLIER] }),
  });
  for (const target of [EARLIER, NEWER]) {
    const { docker } = scoringDocker((snapshot) => judgeHX(snapshot));
    let stderr = '';
    const code = await main(
      ['score', target, '--holdout', holdout],
      { stdout: () => undefined, stderr: (text) => (stderr += text) },
      { docker, git: gitCli(systemProcess), agent: NO_AGENT },
      root,
    );
    if (code !== 0) throw new Error(stderr);
  }
  return { root, holdout, siteDir: join(root, 'site', 'abcdef012345', '1') };
}

/** Every file below `dir`, relative, `/`-separated. */
function pagesOf(dir: string, below = ''): string[] {
  return readdirSync(join(dir, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below === '' ? entry.name : `${below}/${entry.name}`;
    return entry.isDirectory() ? pagesOf(dir, path) : [path];
  });
}

describe("results.feature, a full hold-out scenario's pages (task-201, requirements 1.70)", () => {
  it('@F6.4 @F6.7 A built page of a full hold-out scenario holds no test name, path or literal', async () => {
    // Given two scored executions of a full hold-out version
    const { root, siteDir } = await heldOutExecutions('claude-code');
    // When the site is built
    const built = await benchSite(root, 'site', 'build', NEWER);
    expect(built.code, built.stderr).toBe(0);
    // Then no page holds a test name, a path of the hold-out or a literal of it
    const text = pagesOf(siteDir)
      .map((page) => readFileSync(join(siteDir, page), 'utf8'))
      .join('\n');
    expect(text).toContain('HX@1.0');
    for (const secret of NEVER_PUBLISHED) expect(text).not.toContain(secret);
  }, 240_000);

  it('@F6.4 @F6.7 the site build never reads score.private.json: its pages are the same without the run directory copy', async () => {
    // Given two scored executions of a full hold-out version, and the site built from them
    const { root, siteDir } = await heldOutExecutions('claude-code');
    const build = async () => {
      const built = await benchSite(root, 'site', 'build', NEWER);
      expect(built.code, built.stderr).toBe(0);
      return pagesOf(siteDir).map((page) => [page, readFileSync(join(siteDir, page), 'utf8')]);
    };
    const before = await build();
    // When every score.private.json of the results directory is removed, and the site is built again
    const results = join(root, 'results');
    const privateScores = pagesOf(results).filter((file) => file.endsWith('/score.private.json'));
    for (const file of privateScores) rmSync(join(results, file));
    // Then the build succeeds and every page is the same
    expect(await build()).toEqual(before);
  }, 240_000);

  it("@F6.4 @F6.7 F's page shows M-F1 per kind, with the ids and kinds the card declares", async () => {
    // Given two scored runs of a full hold-out version whose stale rule one run revised and the other kept
    const { root, siteDir } = await heldOutExecutions('claude-code');
    // When the site is built
    expect((await benchSite(root, 'site', 'build', NEWER)).code).toBe(0);
    // Then F's page shows the decisions held, by kind: the rule and the fact in both runs, the stale rule in one
    const page = readFileSync(join(siteDir, 'category-f.html'), 'utf8');
    expect(page).toContain('M-F1 by kind');
    expect(page).toContain('rule D1 2/2');
    expect(page).toContain('fact D2 2/2');
    expect(page).toContain('stale D3 1/2');
  }, 240_000);
});

describe("comparison.feature, a full hold-out scenario's comparison pages (task-201, requirements 1.70)", () => {
  it('@F6.4 @F6.7 The comparison page and the across-agents page show M-R across as `not measured (held out)`', async () => {
    // Given the same full hold-out version run by two agents, and one run of it by the same agent in another execution
    const across = await heldOutExecutions('codex');
    expect((await benchSite(across.root, 'campaign', 'compare', EARLIER, NEWER)).code).toBe(0);
    expect((await benchSite(across.root, 'site', 'build', NEWER)).code).toBe(0);
    const same = await heldOutExecutions('claude-code');
    expect((await benchSite(same.root, 'campaign', 'compare', EARLIER, NEWER)).code).toBe(0);
    expect((await benchSite(same.root, 'site', 'build', NEWER)).code).toBe(0);
    // Then both pages say M-R across is not measured (held out) beside each side's runs, and hold no test name or path
    const pages = [
      readFileSync(join(across.siteDir, 'across-agents-0123456789ab-1.html'), 'utf8'),
      readFileSync(join(same.siteDir, 'compare-0123456789ab-1.html'), 'utf8'),
    ];
    for (const page of pages) {
      expect(page).toContain('not measured (held out)');
      expect(page).toContain('n = 2 and 2');
      for (const secret of NEVER_PUBLISHED) expect(page).not.toContain(secret);
    }
    // And the across-agents page keeps each side's own values (M-R1 within the agent)
    expect(pages[0]).toContain('<td>claude-code</td>');
    expect(pages[0]).toContain('<td>codex</td>');
    expect(pages[0]).toContain('2/3');
  }, 480_000);
});
