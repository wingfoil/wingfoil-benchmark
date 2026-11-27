// The review loop's metrics in the aggregate (task-150, REQ-SCO-16): the fix's lines, the outcomes without a value,
// the loops' records, the reviewer's bound, the comparisons, and nothing changed for an execution without loops.
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { aggregateExecution, fixLines, readMetric } from '../../../src/results/index.js';
import type { AggregateFile, Group } from '../../../src/results/index.js';
import { CAMPAIGN, execution } from '../../support/aggregate-fixture.js';
import type { RunSpec } from '../../support/aggregate-fixture.js';
import { fixerUsageRecord } from '../../../src/runner/review-records.js';
import {
  cleanAt,
  loopFinding,
  notCleanAt5,
  patchChanging,
  writeReviewLoop,
} from '../../support/loop-records.js';

const PINS = 'models:\n  default: model-a\ncurrency:\n  usd_to_eur: 0.5\n';
const ONE_STEP = [[{ id: 'orders', passed: 1, total: 1 }]];

function runDir(dir: string, arm: string, r = 1): string {
  return join(dir, 'runs', 'T3@1.0', arm, 'model-a', `r${r}`);
}

function nameOf(arm: string, r = 1): string {
  return `${CAMPAIGN}/1/runs/T3@1.0/${arm}/model-a/r${r}`;
}

function aggregated(dir: string): AggregateFile {
  const aggregate = aggregateExecution(dir);
  if (!aggregate.ok) throw new Error(JSON.stringify(aggregate.issues));
  return aggregate.value;
}

function groupOf(aggregate: AggregateFile, arm: string): Group {
  const group = aggregate.groups.find((candidate) => candidate.arm === arm);
  if (group === undefined) throw new Error(`no group of ${arm}`);
  return group;
}

describe("a fix's lines (fixLines, REQ-SCO-16's M-V2)", () => {
  it('reads the lines a hunk added or changed, on the new side', () => {
    expect(fixLines(patchChanging('src/cart.ts', 10, 14))).toEqual(
      new Map([['src/cart.ts', [10, 11, 12, 13, 14]]]),
    );
  });

  it('reads every line of an added file', () => {
    const patch =
      'diff --git a/src/new.ts b/src/new.ts\nnew file mode 100644\n--- /dev/null\n+++ b/src/new.ts\n' +
      '@@ -0,0 +1,3 @@\n+one\n+two\n+three\n';
    expect(fixLines(patch)).toEqual(new Map([['src/new.ts', [1, 2, 3]]]));
  });

  it('reads no line where a hunk only deleted, nor of a deleted file', () => {
    const patch =
      'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -4,3 +4,2 @@\n keep\n-gone\n keep\n' +
      'diff --git a/src/b.ts b/src/b.ts\ndeleted file mode 100644\n--- a/src/b.ts\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-x\n-y\n';
    expect(fixLines(patch)).toEqual(new Map());
  });

  it("reads a renamed file's changed lines under its new path, and skips a binary file", () => {
    const patch =
      'diff --git a/src/old.ts b/src/renamed.ts\nsimilarity index 90%\nrename from src/old.ts\nrename to src/renamed.ts\n' +
      '--- a/src/old.ts\n+++ b/src/renamed.ts\n@@ -1,3 +1,3 @@\n same\n-was\n+is\n same\n' +
      'diff --git a/logo.png b/logo.png\nBinary files a/logo.png and b/logo.png differ\n';
    expect(fixLines(patch)).toEqual(new Map([['src/renamed.ts', [2]]]));
  });

  it('reads a path git quoted, its octal bytes as UTF-8 and its escapes', () => {
    const patch =
      'diff --git "a/src/caf\\303\\251.ts" "b/src/caf\\303\\251.ts"\n--- "a/src/caf\\303\\251.ts"\n' +
      '+++ "b/src/caf\\303\\251.ts"\n@@ -1 +1 @@\n-a\n+b\n' +
      'diff --git "a/a\\tb.ts" "b/a\\tb.ts"\n--- "a/a\\tb.ts"\n+++ "b/a\\tb.ts"\n@@ -3 +3 @@\n-x\n+y\n' +
      'diff --git a/with space.ts b/with space.ts\n--- a/with space.ts\t\n+++ b/with space.ts\t\n@@ -2 +2 @@\n-p\n+q\n' +
      '\\ No newline at end of file\n' +
      'diff --git "a/x\\t😀.ts" "b/x\\t😀.ts"\n--- "a/x\\t😀.ts"\n+++ "b/x\\t😀.ts"\n@@ -5 +5 @@\n-m\n+n\n' +
      // A lone trailing backslash, which git never writes, is kept as one.
      'diff --git a/y b/y\n--- a/y\n+++ "b/end\\"\n@@ -1 +1 @@\n-o\n+p\n';
    expect(fixLines(patch)).toEqual(
      new Map([
        ['src/café.ts', [1]],
        ['a\tb.ts', [3]],
        ['with space.ts', [2]],
        ['x\t😀.ts', [5]],
        ['end\\', [1]],
      ]),
    );
  });

  it('counts every hunk of a file, each from its own start', () => {
    const patch =
      'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c\n' +
      '@@ -20,2 +21,2 @@\n x\n-y\n+z\n';
    expect(fixLines(patch)).toEqual(new Map([['src/a.ts', [2, 22]]]));
  });
});

describe("the loop's metrics in the aggregate (task-150, REQ-SCO-16)", () => {
  it('counts every outcome without a value apart, by outcome, never as a round', () => {
    const outcomes = ['failed', 'no fix', 'interrupted', 'quota exhausted', 'no loop'];
    const dir = execution(
      outcomes.map((_, index) => ({ arm: 'baseline', r: index + 1, steps: ONE_STEP })),
      PINS,
    );
    outcomes.forEach((outcome, index) =>
      writeReviewLoop(runDir(dir, 'baseline', index + 1), {
        outcome,
        reason: `why ${outcome}`,
        rounds: outcome === 'no loop' ? [] : [{ findings: null }],
      }),
    );
    const mV = groupOf(aggregated(dir), 'baseline').metrics.m_v;
    expect(mV?.rounds_to_clean).toEqual({ n: 0, runs: [], values: [] });
    expect(mV?.not_clean).toEqual([]);
    expect(mV?.no_value).toEqual(
      outcomes.map((outcome, index) => ({ outcome, runs: [nameOf('baseline', index + 1)] })),
    );
    // `no loop` has no loop, so no cost: M-V3 reads the four loops that ran.
    expect(mV?.cost.total.cost_eur.runs).toEqual([1, 2, 3, 4].map((r) => nameOf('baseline', r)));
  });

  it("stores each run's loop for the site: outcome, reason, reviewer, and each finding without its why", () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    writeReviewLoop(runDir(dir, 'baseline'), {
      outcome: 'clean',
      rounds: [
        {
          findings: [loopFinding('blocker', 'src/cart.ts', 12, 'Refund skips the ledger')],
          fix: { patch: patchChanging('src/cart.ts', 10, 14) },
        },
        { findings: [loopFinding('nit', 'README.md', null, 'A typo')] },
      ],
    });
    const aggregate = aggregated(dir);
    expect(aggregate.review_loops).toEqual([
      {
        run: nameOf('baseline'),
        outcome: 'clean',
        reviewer: { agent: 'claude-code', version: '2.1.0', model: 'reviewer-model', effort: 'high' },
        max_rounds: 5,
        rounds: [
          {
            n: 1,
            fixed: true,
            findings: [
              { severity: 'blocker', file: 'src/cart.ts', line: 12, title: 'Refund skips the ledger' },
            ],
          },
          {
            n: 2,
            fixed: false,
            findings: [{ severity: 'nit', file: 'README.md', line: null, title: 'A typo' }],
          },
        ],
      },
    ]);
    expect(JSON.stringify(aggregate)).not.toContain('Because of');
  });

  // task-169 AC 3, closed by ruling N-031: no execution carries a hold-out marker (task-150 deviation 1, REQ-CLI-10:
  // `campaign run` never reads the hold-out), so REQ-RES-02's excluded branch has no trigger. This pins today's
  // behaviour: every run's loop findings are published, whatever the arm.
  it('publishes the findings of every run with a loop, in every arm (no hold-out branch exists)', () => {
    const dir = execution(
      [
        { arm: 'baseline', steps: ONE_STEP },
        { arm: 'wingfoil', steps: ONE_STEP, harnessCommit: 'abc1234' },
      ],
      PINS,
    );
    for (const arm of ['baseline', 'wingfoil'])
      writeReviewLoop(runDir(dir, arm), {
        outcome: 'clean',
        rounds: [{ findings: [loopFinding('blocker', 'src/cart.ts', 3, `Finding of ${arm}`)] }],
      });
    const loops = aggregated(dir).review_loops ?? [];
    expect(loops.map((loop) => loop.run)).toEqual([nameOf('baseline'), nameOf('wingfoil')]);
    expect(loops.map((loop) => loop.rounds[0]?.findings?.map((finding) => finding.title))).toEqual([
      ['Finding of baseline'],
      ['Finding of wingfoil'],
    ]);
  });

  it("names a reviewer's session counted at its bound, and counts it at the bound", () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    writeReviewLoop(runDir(dir, 'baseline'), {
      outcome: 'failed',
      reason: "round 1's reviewer was killed at its time cap",
      rounds: [{ findings: null, reviewerEur: 0.01, reviewerBoundEur: 0.4 }],
    });
    const cost = groupOf(aggregated(dir), 'baseline').metrics.m_v?.cost;
    expect(cost?.reviewer.cost_eur.values).toEqual([0.4]);
    expect(cost?.reviewer.bound).toEqual([nameOf('baseline')]);
    expect(cost?.total.bound).toEqual([nameOf('baseline')]);
  });

  it('keeps a reported cost above its bound, names the session bound all the same, and converts a fixer’s bound', () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    const run = runDir(dir, 'baseline');
    writeReviewLoop(run, {
      outcome: 'failed',
      reason: "round 1's fixer was killed at its time cap",
      rounds: [
        {
          findings: [loopFinding('blocker', 'src/a.ts', 3)],
          reviewerEur: 0.3,
          reviewerBoundEur: 0.2,
          fix: { patch: patchChanging('src/a.ts', 1, 2), eur: 0.01 },
        },
      ],
    });
    // The fixer was killed: its bound, 0.5 USD, above the 0.02 USD it reported, converted at 0.5 EUR per USD.
    const usage = { inputTokens: 1, outputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 };
    writeFileSync(
      join(run, 'review', '1', 'fixer-usage.json'),
      JSON.stringify({
        usage: { ...usage, costUsd: 0.02, costEur: 0.01, turns: 1, durationMs: 10 },
        cost_bound_usd: 0.5,
        interventions: [{ step: 2, kind: 'approval', reply: 'Approved. Proceed.' }],
        outcome: 'failed',
      }),
    );
    const cost = groupOf(aggregated(dir), 'baseline').metrics.m_v?.cost;
    expect(cost?.reviewer.cost_eur.values).toEqual([0.3]);
    expect(cost?.reviewer.bound).toEqual([nameOf('baseline')]);
    expect(cost?.fixer.cost_eur.values).toEqual([0.25]);
    expect(cost?.fixer.cost_usd.values).toEqual([0.5]);
    expect(cost?.fixer.interventions.values).toEqual([1]);
    expect(cost?.fixer.bound).toEqual([nameOf('baseline')]);
  });

  it('counts a round directory loop.json does not list in M-V3, as a session that ran', () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    const run = runDir(dir, 'baseline');
    writeReviewLoop(run, cleanAt(1));
    // A second round whose reviewer ran and was refused before it could be listed: its usage still counts.
    writeReviewLoop(join(dir, 'scratch'), {
      outcome: 'failed',
      rounds: [{ findings: null, reviewerEur: 0.07 }],
    });
    mkdirSync(join(run, 'review', '2'), { recursive: true });
    copyFileSync(
      join(dir, 'scratch', 'review', '1', 'reviewer-usage.json'),
      join(run, 'review', '2', 'reviewer-usage.json'),
    );
    expect(groupOf(aggregated(dir), 'baseline').metrics.m_v?.cost.reviewer.cost_eur.values).toEqual([0.08]);
  });

  it('names the runs of a group with loops that recorded none', () => {
    const dir = execution(
      [1, 2].map((r) => ({ arm: 'baseline', r, steps: ONE_STEP })),
      PINS,
    );
    writeReviewLoop(runDir(dir, 'baseline', 1), cleanAt(1));
    expect(groupOf(aggregated(dir), 'baseline').metrics.m_v?.not_recorded).toEqual([nameOf('baseline', 2)]);
  });

  it('refuses a loop record it cannot read, naming the file', () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    writeReviewLoop(runDir(dir, 'baseline'), cleanAt(1));
    writeFileSync(join(runDir(dir, 'baseline'), 'review', 'loop.json'), '{"outcome": 3}');
    const aggregate = aggregateExecution(dir);
    expect(aggregate.ok).toBe(false);
    if (!aggregate.ok)
      expect(aggregate.issues[0]?.path).toBe('runs/T3@1.0/baseline/model-a/r1/review/loop.json');
  });

  it('writes the same aggregate as before for an execution without loops, and the same figures beside a loop', () => {
    const runs: RunSpec[] = [
      { arm: 'baseline', steps: ONE_STEP, costEur: 0.5 },
      { arm: 'wingfoil', steps: ONE_STEP, costEur: 0.7, harnessCommit: 'abc1234' },
    ];
    const dir = execution(runs, PINS);
    const before = aggregated(dir);
    expect(before.review_loops).toBeUndefined();
    expect(before.groups.every((group) => group.metrics.m_v === undefined)).toBe(true);
    expect(Object.keys(before)).not.toContain('review_loops');

    writeReviewLoop(runDir(dir, 'baseline'), cleanAt(2));
    writeReviewLoop(runDir(dir, 'wingfoil'), notCleanAt5());
    const after = aggregated(dir);
    // The aggregate with the loop's fields taken out: a copy through JSON, its keys deleted.
    const strip = (aggregate: AggregateFile): unknown => {
      const copy = JSON.parse(JSON.stringify(aggregate)) as {
        review_loops?: unknown;
        groups: { metrics: { m_v?: unknown } }[];
      };
      delete copy.review_loops;
      for (const group of copy.groups) delete group.metrics.m_v;
      return copy;
    };
    expect(strip(after)).toEqual(strip(before));
    expect(JSON.stringify(strip(after))).toBe(JSON.stringify(before));

    // The records removed again, the aggregate is byte for byte the first.
    for (const arm of ['baseline', 'wingfoil']) rmSync(join(runDir(dir, arm), 'review'), { recursive: true });
    expect(JSON.stringify(aggregated(dir))).toBe(JSON.stringify(before));
    expect(readdirSync(runDir(dir, 'baseline'))).not.toContain('review');
  });
});

describe("the loop's metrics compared (task-150, REQ-SCO-16, REQ-SCO-14)", () => {
  /** A harness, its docs control and the baseline, each with the loops `specs` gives it. */
  function compared(specs: Record<string, Parameters<typeof writeReviewLoop>[1][]>): AggregateFile {
    const runs: RunSpec[] = Object.entries(specs).flatMap(([arm, loops]) =>
      loops.map((_, index) => ({
        arm,
        r: index + 1,
        steps: ONE_STEP,
        ...(arm === 'wingfoil' ? { harnessCommit: 'abc1234' } : {}),
        ...(arm === 'wingfoil-docs' ? { docsOf: 'wingfoil' } : {}),
      })),
    );
    const dir = execution(runs, PINS);
    for (const [arm, loops] of Object.entries(specs)) {
      loops.forEach((spec, index) => writeReviewLoop(runDir(dir, arm, index + 1), spec));
    }
    return aggregated(dir);
  }

  it('reads M-V1 to M-V3 as figures, M-V2 as shares over the runs that have one', () => {
    const aggregate = compared({ baseline: [cleanAt(1), cleanAt(3)] });
    const group = groupOf(aggregate, 'baseline');
    expect(readMetric('M-V1', group)?.values).toEqual([1, 3]);
    expect(readMetric('M-V2', group)?.values).toEqual([0]);
    expect(readMetric('M-V3', group)?.values.length).toBe(2);
    expect(readMetric('M-V1', group)?.withheld).toBeUndefined();
  });

  it('withholds M-V1 when a loop has no value, naming the counts', () => {
    const aggregate = compared({ baseline: [cleanAt(1), notCleanAt5(), { outcome: 'failed', reason: 'x' }] });
    expect(readMetric('M-V1', groupOf(aggregate, 'baseline'))?.withheld).toBe(
      '1 loop not clean at 5, 1 loop failed',
    );
  });

  it('compares a harness with its docs control on the three, by the same rule', () => {
    const aggregate = compared({
      wingfoil: [cleanAt(1), cleanAt(1)],
      'wingfoil-docs': [cleanAt(2), cleanAt(3)],
    });
    const metrics = aggregate.controls?.[0]?.metrics ?? [];
    const v1 = metrics.find((metric) => metric.metric === 'M-V1');
    expect(v1).toMatchObject({ outcome: 'better', delta: -1.5, certainty: 'preliminary' });
    expect(metrics.map((metric) => metric.metric)).toEqual(expect.arrayContaining(['M-V1', 'M-V3']));
    // The harness's loops all closed in round 1: it has no M-V2, so no comparison of it with n = 0 (task-150's
    // review), and nothing in the comparisons is null.
    expect(metrics.map((metric) => metric.metric)).not.toContain('M-V2');
    expect(JSON.stringify(aggregate.controls)).not.toContain('null');
  });

  it('compares nothing with a docs control whose runs ran no loop', () => {
    const aggregate = compared({
      wingfoil: [cleanAt(2)],
      'wingfoil-docs': [{ outcome: 'no loop', reason: 'failed' }],
    });
    const ids = (aggregate.controls?.[0]?.metrics ?? []).map((metric) => metric.metric);
    expect(ids.filter((id) => id.startsWith('M-V'))).toEqual([]);
    expect(JSON.stringify(aggregate.controls)).not.toContain('null');
  });

  it("says why M-V1 is not compared with a docs control when a side's loop has no value", () => {
    const aggregate = compared({
      wingfoil: [cleanAt(1), notCleanAt5()],
      'wingfoil-docs': [cleanAt(2), cleanAt(3)],
    });
    const v1 = aggregate.controls?.[0]?.metrics.find((metric) => metric.metric === 'M-V1');
    expect(v1).toEqual({ metric: 'M-V1', note: 'not compared: wingfoil has 1 loop not clean at 5' });
  });
});

// bug-051: the runner wrote the fixer's interventions as a list and the reader required a number, and no test fed one
// to the other. These write the round with the runner's own writer.
describe("a fixer round as the runner records it (bug-051, REQ-FMT-06's fixer's usage and interventions)", () => {
  const usage = {
    inputTokens: 10,
    outputTokens: 1446,
    cacheCreationInputTokens: 11110,
    cacheReadInputTokens: 92718,
    costUsd: 0.04,
    costEur: 0.02,
    turns: 5,
    durationMs: 17253,
  };

  function loopWithFix(dir: string): string {
    const run = runDir(dir, 'baseline');
    writeReviewLoop(run, {
      outcome: 'no fix',
      reason: "round 1's fix changed nothing the reviewer reads",
      rounds: [
        {
          findings: [loopFinding('should-fix', 'src/a.ts', 3)],
          fix: { patch: patchChanging('src/a.ts', 1, 2) },
        },
      ],
    });
    return run;
  }

  it("reads the runner's record of a fixer round and counts its interventions, the list's length", () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    const run = loopWithFix(dir);
    const interventions = [
      { step: 2, kind: 'approval' as const, reply: 'Approved. Proceed.' },
      { step: 2, kind: 'question' as const, reply: 'Use your best judgement.' },
    ];
    writeFileSync(
      join(run, 'review', '1', 'fixer-usage.json'),
      fixerUsageRecord({ usage, interventions, outcome: 'completed' }, []),
    );
    const cost = groupOf(aggregated(dir), 'baseline').metrics.m_v?.cost;
    expect(cost?.fixer.interventions.values).toEqual([2]);
    expect(cost?.fixer.cost_eur.values).toEqual([0.02]);
  });

  it('reads a fixer round with no intervention, as `dry-runs/213` stored it', () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    const run = loopWithFix(dir);
    writeFileSync(
      join(run, 'review', '1', 'fixer-usage.json'),
      fixerUsageRecord({ usage, interventions: [], outcome: 'completed' }, []),
    );
    expect(groupOf(aggregated(dir), 'baseline').metrics.m_v?.cost.fixer.interventions.values).toEqual([0]);
  });

  it('refuses a count where the list belongs, naming the file: no runner ever wrote one', () => {
    const dir = execution([{ arm: 'baseline', steps: ONE_STEP }], PINS);
    const run = loopWithFix(dir);
    writeFileSync(
      join(run, 'review', '1', 'fixer-usage.json'),
      JSON.stringify({ usage, interventions: 1, outcome: 'completed' }),
    );
    const aggregate = aggregateExecution(dir);
    expect(aggregate.ok).toBe(false);
    if (!aggregate.ok) expect(JSON.stringify(aggregate.issues)).toContain('review/1/fixer-usage.json');
  });
});
