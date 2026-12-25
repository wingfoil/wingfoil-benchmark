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

/** One campaign's pins as `campaign.yaml` records them (dl-040): digest, effort, and the arms it pins a harness for. */
interface Pins {
  digest?: string | null;
  effort?: string | null;
  harnesses?: string[];
  /** A further arm the campaign pins a digest for. */
  digestOf?: string;
  /** The judge the campaign pins (REQ-FMT-15): its version, third model and the panel's models in file order. */
  judge?: { version: string; third?: string; panel?: [string, string] };
}
const judgePinned = (judge: NonNullable<Pins['judge']>): string => {
  const [first, second] = judge.panel ?? ['judge-a', 'judge-b'];
  const vendor = (model: string) => (model === 'judge-a' || model === 'judge-c' ? 'anthropic' : 'openai');
  return (
    `judge:\n  version: ${judge.version}\n  panel:\n    - { vendor: ${vendor(first)}, model: ${first} }\n` +
    `    - { vendor: ${vendor(second)}, model: ${second} }\n` +
    `  third: { vendor: anthropic, model: ${judge.third ?? 'judge-c'} }\n`
  );
};
const pinned = (over: Pins = {}): string =>
  (over.judge === undefined ? '' : judgePinned(over.judge)) +
  'models:\n  default: model-a\n' +
  (over.effort === null ? '' : `agent:\n  effort:\n    model-a: ${over.effort ?? 'medium'}\n`) +
  (over.digest === null
    ? ''
    : `arm_digests:\n  baseline: ${over.digest ?? 'aaaaaaaaaaaa'}\n  wingfoil: ${over.digest ?? 'bbbbbbbbbbbb'}\n`) +
  (over.digestOf === undefined ? '' : `  ${over.digestOf}: dddddddddddd\n`) +
  ((over.harnesses ?? []).length === 0
    ? ''
    : 'harnesses:\n' +
      (over.harnesses ?? []).map((arm) => `  ${arm}:\n    tool: wingfoil\n    version: v0.3.0\n`).join(''));

/** Three campaigns of the same key under one results/, one run each, each with its own pins. */
function three(specs: [RunSpec, RunSpec, RunSpec], pins: [Pins, Pins, Pins] = [{}, {}, {}]): string[] {
  const first = execution([specs[0]], pinned(pins[0]));
  const results = dirname(dirname(first));
  return [
    first,
    execution([specs[1]], pinned(pins[1]), OTHER, results),
    execution([specs[2]], pinned(pins[2]), THIRD, results),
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

  it('is what an execution aggregates to when it joins its repetition campaigns: one group at n = 3', () => {
    const dirs = three([run(1, { keep: true }), run(1, { keep: true }), run(1, { keep: false })]);
    const result = aggregateExecution(dirs[0] as string, dirs.slice(1));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.groups.map((g) => g.n)).toEqual([3]);
    expect(result.value.joined).toEqual([`${OTHER}/1`, `${THIRD}/1`]);
    expect(result.value.groups[0]?.metrics.pass_k?.runs_all_checks).toEqual({ passed: 2, total: 3 });
  });

  it('leaves the execution at its own n when it joins nothing', () => {
    const dirs = three([run(1, {}), run(1, {}), run(1, {})]);
    const result = aggregateExecution(dirs[0] as string);
    expect(result.ok && result.value.groups.map((g) => g.n)).toEqual([1]);
    expect(result.ok && result.value).not.toHaveProperty('joined');
  });

  const wingfoil = { harnesses: ['wingfoil'] };
  const wf = (extra: Partial<RunSpec> = {}) => run(1, {}, { arm: 'wingfoil', ...extra });

  it('keeps a run whose harness commit differs as a group of its own, never joined', () => {
    const dirs = three(
      [wf({ harnessCommit: 'aaa' }), wf({ harnessCommit: 'aaa' }), wf({ harnessCommit: 'bbb' })],
      [wingfoil, wingfoil, wingfoil],
    );
    const result = aggregateJoined(dirs);
    expect(result.ok && result.value.map((g) => g.n)).toEqual([2, 1]);
  });

  it('keys an arm that shares another entry on the harness commit its run records (task-173 review F4)', () => {
    // wingfoil-runner runs the harness pinned under harnesses.wingfoil: its campaign pins none under its own name.
    const step = (harnessCommit: string) => run(1, {}, { arm: 'wingfoil-runner', harnessCommit });
    const own: Pins = { digestOf: 'wingfoil-runner', harnesses: ['wingfoil'] };
    const result = aggregateJoined(three([step('aaa'), step('aaa'), step('bbb')], [own, own, own]));
    expect(result.ok && result.value.map((g) => g.n)).toEqual([2, 1]);
  });

  it('keeps a run whose arm digest differs as a group of its own', () => {
    const dirs = three([run(1, {}), run(1, {}), run(1, {})], [{}, {}, { digest: 'cccccccccccc' }]);
    const result = aggregateJoined(dirs);
    expect(result.ok && result.value.map((g) => g.n)).toEqual([2, 1]);
  });

  it('keeps a run whose effort differs as a group of its own', () => {
    const dirs = three([run(1, {}), run(1, {}), run(1, {})], [{}, {}, { effort: 'high' }]);
    const result = aggregateJoined(dirs);
    // 'high' sorts before 'medium' by code unit: the lone run's group first.
    expect(result.ok && result.value.map((g) => g.n)).toEqual([1, 2]);
  });

  describe("the judge's pin is part of the key (REQ-FMT-15, task-213 review round 3)", () => {
    const groupsOf = (pins: [Pins, Pins, Pins]) => {
      const result = aggregateJoined(three([run(1, {}), run(1, {}), run(1, {})], pins));
      return result.ok ? result.value.map((g) => g.n).sort() : result.issues;
    };

    it('keeps runs judged by another version, or by another third model, as groups of their own', () => {
      const j1 = { judge: { version: 'j1' } };
      expect(groupsOf([j1, j1, { judge: { version: 'j2' } }])).toEqual([1, 2]);
      expect(groupsOf([j1, j1, { judge: { version: 'j1', third: 'judge-d' } }])).toEqual([1, 2]);
      expect(groupsOf([j1, j1, { judge: { version: 'j1', panel: ['judge-a', 'judge-e'] } }])).toEqual([1, 2]);
    });

    it('joins the runs of one judge, whatever the order of its panel, and keeps a campaign with no judge as it was', () => {
      const j1 = { judge: { version: 'j1' } };
      expect(groupsOf([j1, j1, { judge: { version: 'j1', panel: ['judge-b', 'judge-a'] } }])).toEqual([3]);
      expect(groupsOf([{}, {}, {}])).toEqual([3]);
      // A campaign that pins a judge is not the same group as one that pins none
      expect(groupsOf([{}, {}, j1])).toEqual([1, 2]);
    });
  });

  describe('refuses, naming the run and the pin, a run that lacks a pin the key needs', () => {
    const refusal = (dirs: string[]) => {
      const result = aggregateJoined(dirs);
      return result.ok
        ? 'joined'
        : result.issues.map((issue) => `${issue.path}: ${issue.message}`).join('\n');
    };

    it('no arm digest in its campaign file', () => {
      const dirs = three([run(1, {}), run(1, {}), run(1, {})], [{}, { digest: null }, {}]);
      expect(refusal(dirs)).toMatch(/arm_digests\.baseline/);
      expect(refusal(dirs)).toContain(OTHER);
    });

    it('no effort for its model in its campaign file', () => {
      const dirs = three([run(1, {}), run(1, {}), run(1, {})], [{}, {}, { effort: null }]);
      expect(refusal(dirs)).toMatch(/agent\.effort\.model-a/);
      expect(refusal(dirs)).toContain(THIRD);
    });

    it('no harness commit in its run, when its campaign pins a harness for the arm', () => {
      const dirs = three(
        [wf({ harnessCommit: 'aaa' }), wf(), wf({ harnessCommit: 'aaa' })],
        [wingfoil, wingfoil, wingfoil],
      );
      expect(refusal(dirs)).toMatch(/harness/);
      expect(refusal(dirs)).toContain(OTHER);
    });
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
