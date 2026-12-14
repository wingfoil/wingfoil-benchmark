import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { benchSite, siteExecution } from '../support/site-fixture.js';
import { scoreT4, storedT4, T4_RUNS } from '../support/regression-fixture.js';
import { EXECUTION } from '../support/score-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';

describe('results.feature, S7 page, review round 2 of task-198', () => {
  it('@F6.7 E: when no run compared a step, D\'s page says so instead of "0/0 runs"', async () => {
    // Given two runs that stopped after step 1
    const scoredRoot = tempDir('bench-t4-page2-');
    await storedT4(T4_RUNS.fixes.slice(0, 1), { root: scoredRoot, repetition: 1 });
    await storedT4(T4_RUNS.fixes.slice(0, 1), { root: scoredRoot, repetition: 2 });
    const scored = await scoreT4(scoredRoot);
    expect(scored.code, scored.stderr).toBe(0);
    const stored = JSON.parse(
      readFileSync(join(scoredRoot, 'results', EXECUTION, 'aggregate.json'), 'utf8'),
    ) as { groups: { metrics: Record<string, unknown> }[] };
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
    // Then the page says no run compared a step, and shows no 0/0
    expect(page).toContain('no run compared a step');
    expect(page).not.toContain('0/0 runs');
  });
});
