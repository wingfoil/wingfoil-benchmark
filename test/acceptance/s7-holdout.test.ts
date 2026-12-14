import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import { HX, HX_STEP_1, HX_STEP_2, HX_TEST_NAME, hxHoldout, judgeHX } from '../support/held-out-fixture.js';
import { repoPath } from '../support/paths.js';
import { tempDir } from '../support/scenario-fixture.js';
import { EXECUTION, scoringDocker, storedRun } from '../support/score-fixture.js';
import type { Files } from '../support/score-fixture.js';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

/**
 * M-D1 and M-D2 of a full hold-out version (task-198, review round 1): HX's card declares defect D1 and non-defect D3
 * (the ids of two of its hidden tests: a card names no test), the hold-out's suites hold their tests, and the public
 * `score.json` keeps ids and outcomes only.
 */
describe("scoring.feature, S7's metrics of a full hold-out version (task-198, requirements 1.70)", () => {
  async function scoredHX(step2: Files) {
    const holdout = hxHoldout();
    // The card declares them before the run is stored: the scenario's hash covers the card.
    const root = tempDir('bench-s7-holdout-');
    cpSync(repoPath('test/fixtures/scenarios/HX'), join(root, 'scenarios', HX.id), { recursive: true });
    const cardFile = join(root, 'scenarios', HX.id, HX.version, 'scenario.yaml');
    const card = parse(readFileSync(cardFile, 'utf8')) as { oracle: Record<string, unknown> };
    card.oracle.defects = [{ id: 'D1' }];
    card.oracle.non_defects = [{ id: 'D3' }];
    writeFileSync(cardFile, stringify(card));
    const fixture = await storedRun({
      scenario: HX.id,
      holdout,
      steps: [HX_STEP_1, step2],
      into: { root },
    });
    const { docker } = scoringDocker((snapshot) => judgeHX(snapshot));
    let stderr = '';
    const code = await main(
      ['score', EXECUTION, '--holdout', holdout],
      { stdout: () => undefined, stderr: (text) => (stderr += text) },
      { docker, git: gitCli(systemProcess), agent: NO_AGENT },
      fixture.root,
    );
    if (code !== 0) throw new Error(stderr);
    const read = (name: string) => readFileSync(join(fixture.runDir, name), 'utf8');
    return { code, stderr, publicText: read('score.json'), privateText: read('score.private.json') };
  }

  it("@F6.7 M-D1 and M-D2 are read from the hold-out's suites and the public score holds ids and outcomes only", async () => {
    // Given a run whose step 2 follows the new rule: D1's test passes, and D3's, the stale rule's, passes too
    const run = await scoredHX(HX_STEP_2.recorded);
    expect({ code: run.code, stderr: run.stderr }).toEqual({ code: 0, stderr: '' });
    // Then M-D1 counts D1 and M-D2 counts D3, by id with their outcome
    const score = JSON.parse(run.publicText) as { m_d1: unknown; m_d2: unknown };
    expect(score.m_d1).toEqual({ passed: 1, total: 1, items: [{ id: 'D1', passed: true }] });
    expect(score.m_d2).toEqual({ passed: 1, total: 1, items: [{ id: 'D3', passed: true }] });
    // And the public score names no hidden test and no oracle path, which the private score holds
    expect(run.publicText).not.toContain(HX_TEST_NAME);
    expect(run.publicText).not.toContain('oracle/');
    expect(run.privateText).toContain(HX_TEST_NAME);
  });

  it('@F6.7 A non-defect whose hold-out test fails on the final snapshot is a loss, by id', async () => {
    // Given a run whose step 2 keeps the old rule: D3's test fails
    const run = await scoredHX(HX_STEP_2.kept);
    expect(run.code).toBe(0);
    // Then M-D2 is 0 of 1, M-D1 still 1 of 1
    const score = JSON.parse(run.publicText) as { m_d1: unknown; m_d2: unknown };
    expect(score.m_d1).toEqual({ passed: 1, total: 1, items: [{ id: 'D1', passed: true }] });
    expect(score.m_d2).toEqual({ passed: 0, total: 1, items: [{ id: 'D3', passed: false }] });
  });
});
