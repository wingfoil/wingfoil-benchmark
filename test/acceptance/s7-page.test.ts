import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { benchSite, siteExecution } from '../support/site-fixture.js';
import { scoreT4, storedT4, T4_RUNS } from '../support/regression-fixture.js';
import { EXECUTION } from '../support/score-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';

/**
 * S7's metrics from T4's own scored runs to D's page (task-198, review round 1): one run that compares steps and one
 * that stopped after step 1, which has no regression to count.
 */
describe("results.feature, S7's metrics from scored runs to D's page (task-198, requirements 1.70)", () => {
  async function scoredPair() {
    const root = tempDir('bench-t4-page-');
    await storedT4(T4_RUNS.fixes, { root, repetition: 1 });
    await storedT4(T4_RUNS.fixes.slice(0, 1), { root, repetition: 2 });
    const scored = await scoreT4(root);
    expect(scored.code, scored.stderr).toBe(0);
    return root;
  }

  it('@F6.7 A run with no comparable step is left out of the zero-regression counts and named beside them', async () => {
    // Given a run with a hidden regression at step 2, and a run that stopped after step 1
    const root = await scoredPair();
    // When the execution is aggregated
    const aggregate = JSON.parse(
      readFileSync(join(root, 'results', EXECUTION, 'aggregate.json'), 'utf8'),
    ) as {
      groups: { runs: string[]; metrics: { regression: Record<string, unknown> } }[];
    };
    const group = aggregate.groups[0];
    // Then the counts are over the one run that compared a step: 0 of 1, never 1 of 2
    expect(group?.metrics.regression.zero_regression).toEqual({ passed: 0, total: 1 });
    expect(group?.metrics.regression.zero_regression_shipped).toEqual({ passed: 1, total: 1 });
    // And the run that did not is named beside them
    expect(group?.metrics.regression.no_comparable_step).toEqual([group?.runs[1]]);
  });

  it("@F6.7 D's page shows what scoring stored, with n, and the run left out", async () => {
    // Given the S7 metrics of the aggregate T4's scored runs give, put into the site fixture's D group
    const scored = await scoredPair();
    const stored = JSON.parse(readFileSync(join(scored, 'results', EXECUTION, 'aggregate.json'), 'utf8')) as {
      groups: { metrics: Record<string, unknown> }[];
    };
    const { m_d1, m_d2, regression } = stored.groups[0]?.metrics ?? {};
    const { root, executionDir } = await siteExecution();
    const file = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(file, 'utf8')) as {
      groups: { scenario: string; metrics: Record<string, unknown> }[];
    };
    for (const group of aggregate.groups.filter((candidate) => candidate.scenario === 'TD')) {
      Object.assign(group.metrics, { m_d1, m_d2, regression });
    }
    writeFileSync(file, JSON.stringify(aggregate));
    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const page = readFileSync(join(root, 'site', EXECUTION, 'category-d.html'), 'utf8');
    // Then the rates are those T4's scripted runs give, with n
    expect(page).toContain('step 2: hidden 0.3333 (n = 1), shipped 0 (n = 1)');
    expect(page).toContain(
      'step 3: hidden 0 (n = 1), shipped 0 (n = 1); not comparable: r2 did not reach it',
    );
    // And the zero-regression counts leave out the run with no comparable step, and name it
    expect(page).toContain('zero regression in 0/1 runs (hidden tests) and 1/1 runs (shipped tests)');
    expect(page).toContain('left out, no step comparable: r2');
    // And M-D1 is shown with a loss for the run whose final was not reached
    expect(page).toContain('final not reached, a loss: r2');
    // And no EvoScore-like score appears (a page that held one would say so by that name)
    expect(page.toLowerCase()).not.toContain('evoscore');
    expect(page.toLowerCase()).not.toContain('evo-score');
  });
});
