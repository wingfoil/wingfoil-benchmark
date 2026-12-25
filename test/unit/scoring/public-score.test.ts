import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { publicScore, SCORE_FILE_KEYS, writeScore } from '../../../src/scoring/index.js';
import { tempDir } from '../../support/scenario-fixture.js';
import type { ScoreFile } from '../../../src/scoring/index.js';

/** A score with every key of `score.json`, its values as small as `publicScore` reads them. */
const VALUES: Readonly<Record<string, unknown>> = {
  score_version: 1,
  scenario: 'HX',
  version: '1.0',
  scenario_hash: 'sha256:0',
  scorer: { image: 'bench-score:0' },
  seed: { suites: [{ id: 'unit', passed: 0, total: 1, tests: [{ name: 'a hidden name', passed: false }] }] },
  steps: [],
  final: { suites: [] },
  holdout: { scored: false },
  checks: [],
  m_f1: { not_reached: true },
  m_f2: { not_reached: true },
  m_d3: { count: 0, names: ['an interface name'] },
  // S7's metrics (task-198): ids, counts and rates only, kept whole in the public score (REQ-SCO-09 as amended in 1.70).
  m_d1: { passed: 1, total: 1, items: [{ id: 'DF1', passed: true }] },
  m_d2: { not_reached: true },
  regression: { steps: [], zero_regression: true, zero_regression_shipped: true, shipped_changed: 0 },
  // S5's metrics (task-211): counts and ratios only, kept whole in the public score (REQ-SCO-21).
  m_a: { m_a1: 'not judged', m_a2: 'not judged', m_a3: { questions: 0 } },
  m_q2: { measured: ['src/a.ts'], coverage_targets: ['src/a.ts'], lint_errors: 0 },
  determinism: { files: ['src/a.ts'] },
  cost: { steps: [] },
  expected_failure: null,
};

describe("the public score's keys (task-197's review round 2, nit N1)", () => {
  it('names every key of score.json once (REQ-SCO-03)', () => {
    expect(new Set(SCORE_FILE_KEYS).size).toBe(SCORE_FILE_KEYS.length);
    expect([...SCORE_FILE_KEYS].sort()).toEqual(Object.keys(VALUES).sort());
  });

  it('writes a score in that one order whatever the order it is built in (round 3, N7)', () => {
    const dir = tempDir('bench-score-order-');
    const reversed = Object.fromEntries(Object.entries(VALUES).reverse()) as unknown as ScoreFile;
    writeScore(dir, reversed);
    const written = JSON.parse(readFileSync(join(dir, 'score.json'), 'utf8')) as Record<string, unknown>;
    expect(Object.keys(written)).toEqual([...SCORE_FILE_KEYS]);
  });

  it("keeps score.json's order whatever the order of the score it is given, determinism dropped", () => {
    const reversed = Object.fromEntries(Object.entries(VALUES).reverse()) as unknown as ScoreFile;
    expect(Object.keys(publicScore(reversed))).toEqual(
      SCORE_FILE_KEYS.filter((key) => key !== 'determinism'),
    );
  });

  it('holds no name of the full score: the tallies, the count and the measures only', () => {
    const text = JSON.stringify(publicScore(VALUES as unknown as ScoreFile));
    expect(text).not.toContain('a hidden name');
    expect(text).not.toContain('an interface name');
    expect(text).not.toContain('src/a.ts');
  });
});
