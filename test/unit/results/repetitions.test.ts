import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';

import { aggregateExecution, aggregateJoined } from '../../../src/results/index.js';
import { CAMPAIGN, execution } from '../../support/aggregate-fixture.js';
import type { RunSpec, Suite } from '../../support/aggregate-fixture.js';

/** dl-040, task-174: repetition campaigns of the same key join into one group; pass^k beside the mean (REQ-RES-03). */
const suite: Suite = { id: 'a', passed: 1, total: 1 };
const check = (id: string, passed: boolean) => ({
  id,
  kind: 'content',
  steps: [{ n: 1, passed, where: { file: 'NOTES.md' } }],
});
const run = (r: number, passes: Record<string, boolean>, extra: Partial<RunSpec> = {}): RunSpec => ({
  scenario: 'S8',
  arm: 'baseline',
  r,
  steps: [[suite]],
  checks: Object.entries(passes).map(([id, passed]) => check(id, passed)),
  ...extra,
});
const OTHER = 'c0ffee000002';
const THIRD = 'c0ffee000003';

/** Three campaigns of the same key under one results/, one run each. */
function three(specs: [RunSpec, RunSpec, RunSpec]): string[] {
  const first = execution([specs[0]]);
  const results = dirname(dirname(first));
  return [
    first,
    execution([specs[1]], undefined, OTHER, results),
    execution([specs[2]], undefined, THIRD, results),
  ];
}

describe('pass^k beside the mean (dl-040, plan-006 triage row 5)', () => {
  /** The group of three runs where `flaky` fails once. */
  const flakyGroup = () => {
    const aggregated = aggregateExecution(
      execution([
        run(1, { keep: true, flaky: true }),
        run(2, { keep: true, flaky: false }),
        run(3, { keep: true, flaky: true }),
      ]),
    );
    return aggregated.ok ? aggregated.value.groups[0] : undefined;
  };

  it('reports, per check step, whether every run passed it', () => {
    expect(flakyGroup()?.metrics.pass_k?.checks).toEqual([
      { id: 'keep', step: 1, all_passed: true },
      { id: 'flaky', step: 1, all_passed: false },
    ]);
  });

  it('reports the share of runs that passed every check, next to the per-check share', () => {
    const group = flakyGroup();
    expect(group?.metrics.pass_k?.runs_all_checks).toEqual({ passed: 2, total: 3 });
    expect(group?.metrics.checks.find((c) => c.id === 'flaky')?.steps[0]?.passed.values).toEqual([
      { passed: 1, total: 1 },
      { passed: 0, total: 1 },
      { passed: 1, total: 1 },
    ]);
  });

  it('is absent for a group none of whose runs has a check', () => {
    const result = aggregateExecution(execution([{ arm: 'baseline', steps: [[suite]] }]));
    expect(result.ok && result.value.groups[0]?.metrics).not.toHaveProperty('pass_k');
  });
});

describe('aggregateJoined: runs of the same key from several campaigns (dl-040, REQ-RES-03)', () => {
  it('joins three campaigns of one run each into one group at n = 3, each run named by its own campaign', () => {
    const dirs = three([run(1, { keep: true }), run(1, { keep: true }), run(1, { keep: false })]);
    const result = aggregateJoined(dirs);
    expect(result.ok).toBe(true);
    const groups = result.ok ? result.value : [];
    expect(groups).toHaveLength(1);
    expect(groups[0]?.n).toBe(3);
    expect(groups[0]?.preliminary).toBe(false);
    expect(groups[0]?.runs.map((name) => name.split('/')[0])).toEqual([CAMPAIGN, OTHER, THIRD]);
    expect(groups[0]?.metrics.pass_k?.runs_all_checks).toEqual({ passed: 2, total: 3 });
  });

  it('keeps a run whose harness commit differs as a group of its own, never joined', () => {
    const dirs = three([
      run(1, {}, { harnessCommit: 'aaa' }),
      run(1, {}, { harnessCommit: 'aaa' }),
      run(1, {}, { harnessCommit: 'bbb' }),
    ]);
    const result = aggregateJoined(dirs);
    expect(result.ok && result.value.map((g) => g.n)).toEqual([2, 1]);
  });

  it('keeps a run whose scenario version differs as a group of its own', () => {
    const dirs = three([run(1, {}), run(1, {}), run(1, {}, { version: '1.1' })]);
    const result = aggregateJoined(dirs);
    expect(result.ok && result.value.map((g) => [g.version, g.n])).toEqual([
      ['1.0', 2],
      ['1.1', 1],
    ]);
  });

  it('refuses when an execution cannot be aggregated', () => {
    const result = aggregateJoined([execution([run(1, {}, { scoredHash: 'sha256:other' })])]);
    expect(result.ok).toBe(false);
  });
});
