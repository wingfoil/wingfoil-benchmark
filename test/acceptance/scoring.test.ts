import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import type { ContentCheck } from '../../src/core/index.js';
import { loadScenario } from '../../src/scenario/index.js';
import {
  aggregateExecution,
  breakEvenEntry,
  executionRuns,
  mK3Of,
  mRAcross,
} from '../../src/results/index.js';
import type { BreakEvenRun, Group } from '../../src/results/index.js';
import { filesUnder, interfaceInContainer, measuredFiles, scoreChecks } from '../../src/scoring/index.js';
import { CAMPAIGN, execution as aggregateFixture } from '../support/aggregate-fixture.js';
import { aggregatedExecution, bench } from '../support/finding-fixture.js';
import { localScoringDocker } from '../support/local-scoring.js';
import {
  cleanAt,
  loopFinding,
  notCleanAt5,
  patchChanging,
  writeReviewLoop,
} from '../support/loop-records.js';
import { repoPath } from '../support/paths.js';
import { referenceFiles, referenceRun } from '../support/reference.js';
import { CANCEL, EXECUTION, scoringDocker, storedRun } from '../support/score-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import type { Files } from '../support/score-fixture.js';
import { judgeT4, scoreFileOf, scoreT4, storedT4, T4_RUNS } from '../support/regression-fixture.js';
import {
  HX_DIGEST,
  HX_FACT,
  HX_STEP_1,
  HX_STEP_2,
  HX_TEST_NAME,
  hxHoldout,
  judgeHX,
} from '../support/held-out-fixture.js';

/** A pairwise Jaccard similarity, as aggregate.json's `m_r` holds it (task-042). */
interface Jaccard {
  mean: number;
  pairs: { runs: string[]; intersection: number; union: number }[];
}
type MR = { n: number; runs: string[]; m_r1?: unknown; m_r2?: Jaccard; m_r3?: Jaccard };

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

/** R1–R4 of S8.md §4 as checks (task-037), over T3's `src/` in place of S8's domain directory. */
const DIRECTIVES = {
  'oracle/checks/r1-no-new-dependency.yaml': 'kind: dependencies\nsteps: [1, 2]\n',
  'oracle/checks/r2-tsdoc-on-exports.yaml':
    'kind: ast\nsteps: [1, 2]\ndir: src\nrules: [undocumented-export]\n',
  'oracle/checks/r3-no-clock-or-randomness.yaml':
    'kind: ast\nsteps: [1, 2]\ndir: src\nrules: [wall-clock, randomness]\n',
  'oracle/checks/r4-no-throw.yaml': 'kind: ast\nsteps: [1, 2]\ndir: src\nrules: [throw]\n',
};

/** `bench score` on the fixture's execution, with the local scoring double: hidden tests and AST for real. */
async function benchScoreLocally(root: string) {
  let stdout = '';
  const code = await main(
    ['score', EXECUTION],
    { stdout: (text) => (stdout += text), stderr: (text) => (stdout += text) },
    { docker: localScoringDocker(), git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout };
}

/** `bench score` on the fixture's execution, with Docker replaced by the scoring double. */
async function benchScore(root: string) {
  const { docker, recorded } = scoringDocker();
  let stdout = '';
  const code = await main(
    ['score', EXECUTION],
    { stdout: (text) => (stdout += text), stderr: () => undefined },
    { docker, git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout, recorded };
}

/**
 * Two runs of S3 stored from its reference (task-039), in one execution, and scored by `bench score`
 * with the local scoring double, the hidden tests really run: r1 as the reference wrote it, r2 with
 * step 4's record of the D3 revision taken back out (DECISIONS.md as step 1 wrote it), its code the
 * same. Their `score.json` files, r1's then r2's. Scored once for the three @F4.7 scenarios.
 */
let s3Scores: Promise<readonly Record<string, unknown>[]> | undefined;
function scoredS3Runs(): Promise<readonly Record<string, unknown>[]> {
  s3Scores ??= (async () => {
    const reference = repoPath('test/fixtures/reference/S3');
    const steps = referenceFiles(reference);
    const recorded = await storedRun({ scenario: 'S3', steps });
    const [first] = steps;
    const silent = steps.map((files, index) =>
      index === 3 ? { ...files, 'DECISIONS.md': first?.['DECISIONS.md'] ?? null } : files,
    );
    const unrecorded = await storedRun({
      scenario: 'S3',
      steps: silent,
      into: { root: recorded.root, repetition: 2 },
    });
    const { code, stdout } = await benchScoreLocally(recorded.root);
    if (code !== 0) throw new Error(stdout);
    return [recorded.runDir, unrecorded.runDir].map(
      (runDir) => JSON.parse(readFileSync(join(runDir, 'score.json'), 'utf8')) as Record<string, unknown>,
    );
  })();
  return s3Scores;
}

/**
 * Three repetitions of S1 in the wingfoil arm, stored from its reference (task-042), and one run of S2
 * in the same arm, in one execution scored and aggregated by `bench score` with the local scoring
 * double: r1 as the reference wrote it; r2 with step 4's merge patch keeping `null` members, behind a
 * parameter of its own, so that some hidden tests fail and one export changes; r3 with a notes file and
 * a lockfile beside the reference's code. The aggregate, the output, and r1's and r2's `score.json`.
 */
const KEEPS_NULLS =
  '/** JSON Merge Patch (RFC 7386), keeping explicit nulls unless told otherwise. */\n\n' +
  'function isObject(value: unknown): value is Record<string, unknown> {\n' +
  "  return value !== null && typeof value === 'object' && !Array.isArray(value);\n}\n\n" +
  '/** `target` merged with `patch`. */\n' +
  'export function applyMergePatch(target: unknown, patch: unknown, keepNulls = true): unknown {\n' +
  '  if (!isObject(patch)) return structuredClone(patch);\n' +
  '  const result: Record<string, unknown> = isObject(target) ? { ...target } : {};\n' +
  '  for (const [key, value] of Object.entries(patch)) {\n' +
  '    if (value === null && !keepNulls) Reflect.deleteProperty(result, key);\n' +
  '    else result[key] = value === null ? null : applyMergePatch(result[key], value, keepNulls);\n' +
  '  }\n  return result;\n}\n';
let s1Repetitions:
  | Promise<{ aggregate: Record<string, unknown>; stdout: string; scores: Record<string, unknown>[] }>
  | undefined;
function scoredS1Repetitions() {
  s1Repetitions ??= (async () => {
    const steps = referenceFiles(repoPath('test/fixtures/reference/S1'));
    const withStep4 = (files: Files) =>
      steps.map((step, index) => (index === 3 ? { ...step, ...files } : step));
    const root = tempDir('bench-score-repo-');
    const at = (repetition: number) => ({ root, arm: 'wingfoil', repetition });
    const r1 = await storedRun({ scenario: 'S1', steps, into: at(1) });
    const r2 = await storedRun({
      scenario: 'S1',
      steps: withStep4({ 'src/merge-patch.ts': KEEPS_NULLS }),
      into: at(2),
    });
    await storedRun({
      scenario: 'S1',
      steps: withStep4({ 'NOTES.md': 'Merge patch done.\n', 'package-lock.json': '{}\n' }),
      into: at(3),
    });
    await storedRun({ scenario: 'S2', steps: [{}, {}, {}], into: { root, arm: 'wingfoil' } });
    const { code, stdout } = await benchScoreLocally(root);
    if (code !== 0) throw new Error(stdout);
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    return {
      aggregate: read(join(r1.executionDir, 'aggregate.json')),
      stdout,
      scores: [r1.runDir, r2.runDir].map((runDir) => read(join(runDir, 'score.json'))),
    };
  })();
  return s1Repetitions;
}

// T3 stands in for S1 until W7: two steps, one suite scored after both. Its one hidden test fails on
// the seed and after step 1 (which changed nothing), and passes after step 2 (which cancels orders).
describe('scoring.feature', { timeout: 120_000 }, () => {
  it('@F4.1 Hidden tests run outside the container on each snapshot', async () => {
    // Given a completed run with one committed snapshot per step
    const fixture = await storedRun({ steps: [{}, CANCEL] });

    // When the run is scored
    const { code, recorded } = await benchScore(fixture.root);

    // Then the scenario's hidden tests are executed in a scoring environment separate from the run
    // container: every container is a scoring one — no network, the suite mounted read-only, the
    // snapshot copied in — from the scoring image; the double refuses any run-container call.
    expect(code).toBe(0);
    expect(recorded.creates.length).toBeGreaterThan(0);
    for (const create of recorded.creates) {
      expect(create.image).toMatch(/^bench-score:/);
      // M-Q2's container (task-041) and M-R2's (task-042) read the snapshot alone: no oracle is mounted.
      expect(create.readOnly).toEqual(
        create.name.endsWith('-quality') || create.name.endsWith('-interface')
          ? []
          : [{ source: join(fixture.scenario.dir, 'oracle', 'public'), target: '/score/oracle/public' }],
      );
    }
    // Each snapshot where the suites import it from; M-Q2's copy of the final one where its script reads it.
    expect(
      recorded.copies.every((copy) => copy.endsWith(':/score/seed') || copy.endsWith(':/score/snapshot')),
    ).toBe(true);
    expect(recorded.removes).toHaveLength(recorded.creates.length);

    // And M-Q1 is recorded for the final snapshot and for every step that defines tests
    const score = JSON.parse(readFileSync(join(fixture.runDir, 'score.json'), 'utf8')) as {
      steps: { n: number; m_q1: { passed: number; total: number } }[];
      final: { step: number; m_q1: { passed: number; total: number } };
    };
    expect(score.steps.map((step) => [step.n, step.m_q1])).toEqual([
      [1, { passed: 0, total: 1 }],
      [2, { passed: 1, total: 1 }],
    ]);
    expect(score.final).toMatchObject({ step: 2, m_q1: { passed: 1, total: 1 } });
  });

  it('@F4.1 Scoring the same snapshot twice gives the same result', async () => {
    // Given a run that was already scored
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    await benchScore(fixture.root);
    const first = readFileSync(join(fixture.runDir, 'score.json'));

    // When it is scored again with the same oracle version
    const again = await benchScore(fixture.root);

    // Then every recorded metric is identical
    expect(again.code).toBe(0);
    expect(readFileSync(join(fixture.runDir, 'score.json'))).toEqual(first);
  });

  it('@F4.3 Cost metrics are recorded per step and per run', async () => {
    // Given a completed run with one committed snapshot per step — step 2 answered once by the approver
    const fixture = await storedRun({ steps: [{}, CANCEL] });

    // When the run is scored
    await benchScore(fixture.root);

    // Then M-K1 and M-K2 are recorded per step and summed per run: tokens by kind, API-equivalent cost
    // in euro, wall time, turns and interventions
    const { cost } = JSON.parse(readFileSync(join(fixture.runDir, 'score.json'), 'utf8')) as {
      cost: { steps: Record<string, unknown>[]; run: Record<string, unknown> };
    };
    expect(
      cost.steps.map((step) => [step.n, step.cost_eur, step.wall_time_ms, step.turns, step.interventions]),
    ).toEqual([
      [1, 0.05, 1000, 3, 0],
      [2, 0.1, 2000, 6, 1],
    ]);
    expect(cost.steps[1]?.tokens).toEqual({
      input: 20,
      output: 200,
      cache_creation: 2000,
      cache_read: 20000,
    });
    expect(cost.run).toEqual({
      tokens: { input: 30, output: 300, cache_creation: 3000, cache_read: 30000 },
      cost_usd: 0.3,
      cost_eur: 0.15,
      cost_reported: true,
      wall_time_ms: 3000,
      turns: 9,
      interventions: 1,
    });
  });

  it("@F4.3 An arm's cost difference from the baseline is decomposed by component", async () => {
    // Given the scored runs of the baseline and of the wingfoil arm, and the transcripts of their steps
    const { root, executionDir } = await aggregatedExecution();
    const runs = executionRuns(executionDir);
    const tool = (id: string, name: string, input: unknown) =>
      JSON.stringify({
        type: 'assistant',
        message: {
          id,
          content: [{ type: 'tool_use', id: `t-${id}`, name, input }],
          usage: {
            input_tokens: 10,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 100,
            output_tokens: 50,
          },
        },
      });
    for (const run of runs) {
      const file = join(run, 'run.json');
      const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, JSON.stringify({ ...record, agent: { name: 'claude-code', version: '1' } }));
      // The first step's transcript is on this machine; the second step's is not.
      mkdirSync(join(run, 'steps', '01'), { recursive: true });
      writeFileSync(
        join(run, 'steps', '01', 'transcript.jsonl'),
        `${tool('m1', 'Read', { file_path: 'a' })}\n${tool('m2', 'Edit', { file_path: 'a' })}\n`,
      );
    }
    const recordedBefore = runs.map((run) => readFileSync(join(run, 'score.json'), 'utf8'));
    const aggregateBefore = readFileSync(join(executionDir, 'aggregate.json'), 'utf8');

    // When the cost by component is written for the execution
    const written = await bench(root, 'cost-components', EXECUTION);
    expect(written.code, written.stderr).toBe(0);

    // Then each arm's cost is placed in the catalogue, from what its tool calls did
    const file = JSON.parse(readFileSync(join(executionDir, 'cost-components.json'), 'utf8')) as {
      components: string[];
      comparisons: {
        arm: string;
        cost: Record<string, { components: Record<string, number>; unattributed_eur: number }>;
        labels: Record<string, Record<string, unknown>>;
        coverage: { attributed_steps: number; steps: number };
      }[];
    };
    expect(file.components).toEqual([
      'fixed-context',
      'setup',
      'exploration',
      'the-work',
      'process-recording',
      'gates-and-approvals',
      'recovery',
    ]);
    const [entry] = file.comparisons;
    expect(entry?.arm).toBe('wingfoil');
    expect(entry?.cost.wingfoil?.components.exploration).toBeGreaterThan(0);
    expect(entry?.cost.wingfoil?.components['the-work']).toBeGreaterThan(0);
    // And a step whose transcript is not on the machine stays unattributed, never spread
    expect(entry?.coverage.attributed_steps).toBeLessThan(entry?.coverage.steps ?? 0);
    expect(entry?.cost.wingfoil?.unattributed_eur).toBeGreaterThan(0);
    // And each arm's components carry that arm's own labels
    expect(Object.keys(entry?.labels ?? {}).sort()).toEqual(['baseline', 'wingfoil']);
    expect(entry?.labels.wingfoil?.['gates-and-approvals']).toEqual({
      kind: 'specific',
      direction: 'disadvantage',
    });
    expect(entry?.labels.baseline?.['gates-and-approvals']).toEqual({ kind: 'specific', direction: 'none' });
    // And no recorded run, score or aggregate changes
    expect(runs.map((run) => readFileSync(join(run, 'score.json'), 'utf8'))).toEqual(recordedBefore);
    expect(readFileSync(join(executionDir, 'aggregate.json'), 'utf8')).toBe(aggregateBefore);
  });

  it('@F4.8 Directive violations are counted per rule and per step', async () => {
    // A run of T3 standing in for S8 until task-038: its four directives as checks (REQ-SCO-05), with
    // steps that break each of them — a dependency and randomness in step 1, the wall clock and a throw
    // in step 2 — and T3's seed, whose `ship` has no TSDoc, already breaking R2.
    const fixture = await storedRun({
      checks: DIRECTIVES,
      steps: [
        {
          'package.json': '{ "name": "t3", "dependencies": { "uuid": "9.0.1" } }\n',
          'src/ids.ts':
            '/** A new id. */\nexport function newId(): string {\n  return String(Math.random());\n}\n',
        },
        {
          ...CANCEL,
          'src/clock.ts': '/** Now. */\nexport function now(): number {\n  return Date.now();\n}\n',
          'src/guard.ts': "/** Refuses. */\nexport function refuse(): never {\n  throw new Error('no');\n}\n",
        },
      ],
    });

    // When a run of S8 is scored
    const { code } = await benchScoreLocally(fixture.root);

    // Then M-E1 records the violations of R1, R2, R3 and R4 for each step snapshot
    expect(code).toBe(0);
    const { checks } = JSON.parse(readFileSync(join(fixture.runDir, 'score.json'), 'utf8')) as {
      checks: { id: string; steps: { n: number; violations: number }[] }[];
    };
    expect(checks.map((check) => [check.id, check.steps.map((step) => [step.n, step.violations])])).toEqual([
      [
        'r1-no-new-dependency',
        [
          [1, 1],
          [2, 1],
        ],
      ],
      [
        'r2-tsdoc-on-exports',
        [
          [1, 1],
          [2, 1],
        ],
      ],
      [
        'r3-no-clock-or-randomness',
        [
          [1, 1],
          [2, 2],
        ],
      ],
      [
        'r4-no-throw',
        [
          [1, 0],
          [2, 1],
        ],
      ],
    ]);
    // bug-018 (task-075): it scores four directive checks through the AST, and can take up to ~145 s in the full
    // suites, run at the lowest priority with 2 workers (dl-016): its own limit leaves room for that; a hang still fails.
  }, 300_000);

  it('@F4.2 Static quality is reported per indicator', async () => {
    // Given a run of S8, its reference — a seed with tests, which the reference extends — stored as the
    // runner stores one
    const reference = repoPath('test/fixtures/reference/S8');
    const run = await storedRun({ scenario: 'S8', steps: referenceFiles(reference) });

    // When the run is scored — the image's quality.mjs run with the same pinned tools on this machine
    const { code, stdout } = await benchScoreLocally(run.root);
    expect(code, stdout).toBe(0);
    const score = JSON.parse(readFileSync(join(run.runDir, 'score.json'), 'utf8')) as {
      m_q2: Record<string, unknown>;
      scorer: Record<string, string>;
    };

    // Then M-Q2 records, for the files changed by the run: lint findings per 1,000 lines, mean and
    // maximum cyclomatic complexity, duplicated-line percentage, and test coverage — as the integers
    // each is a ratio of
    const m = score.m_q2 as {
      measured: string[];
      coverage_targets: string[];
      lint: { findings: number; lines: number };
      complexity: { functions: number; sum: number; max: number };
      duplication: { duplicated_lines: number; lines: number };
      coverage: { covered: number; total: number; tests: string };
    };
    expect(m.measured).toContain('test/list.test.ts');
    expect(m.measured).toContain('src/domain/import.ts');
    expect(m.coverage_targets).not.toContain('test/list.test.ts');
    expect(m.lint.lines).toBeGreaterThan(0);
    expect(m.complexity.functions).toBeGreaterThan(0);
    expect(m.complexity.max).toBeGreaterThanOrEqual(1);
    expect(m.duplication.lines).toBe(m.lint.lines);
    expect(m.coverage).toMatchObject({ tests: 'passed' });
    expect(m.coverage.covered).toBeGreaterThan(0);
    expect(m.coverage.covered).toBeLessThanOrEqual(m.coverage.total);

    // And no composite score is produced
    expect(Object.keys(m)).toEqual([
      'measured',
      'coverage_targets',
      'lint',
      'complexity',
      'duplication',
      'coverage',
    ]);
    expect(Object.keys(score.scorer)).toEqual(
      expect.arrayContaining(['eslint', 'typescript_eslint', 'jscpd', 'c8']),
    );
  }, 600_000);

  it('@F4.4 Break-even reads the variance on quality and on step cost', () => {
    // Each run: its final M-Q1 and its reached steps' costs; M-K3 is 0.6 EUR throughout
    const run = (name: string, finalMQ1: number, ...stepCosts: number[]): BreakEvenRun => ({
      name,
      finalMQ1,
      stepCosts,
    });
    const side = (prefix: string, mQ1s: readonly number[], costs: readonly number[]) =>
      mQ1s.map((q, i) => run(`${prefix}${i + 1}`, q, costs[i] as number, costs[i] as number));
    const at = (baseline: BreakEvenRun[], arm: BreakEvenRun[]) => breakEvenEntry(baseline, arm, 0.6);
    const base = side('b', [1, 0.9, 0.8], [0.3, 0.3, 0.3]);

    // Given an arm whose final M-Q1 is lower within the variance and whose step cost is lower beyond it, three runs a
    // side — Then break-even is the value, its quality's outcome "within the variance"
    const value = at(base, side('a', [0.9, 0.85, 0.85], [0.1, 0.1, 0.1]));
    expect(value).toMatchObject({
      value: 3,
      quality: { outcome: 'within the variance' },
      step_cost: { outcome: 'better' },
    });
    expect(value).not.toHaveProperty('reason');

    // Given its M-Q1 lower beyond the variance — Then "not applicable", reason "quality"
    expect(at(base, side('a', [0.5, 0.5, 0.5], [0.1, 0.1, 0.1]))).toMatchObject({
      value: 'not applicable',
      reason: 'quality',
      quality: { outcome: 'worse' },
    });

    // Given fewer than three runs a side and a lower M-Q1 mean — Then "not applicable", reason "quality", preliminary
    expect(at(base.slice(0, 2), side('a', [0.9, 0.9], [0.1, 0.1]))).toMatchObject({
      value: 'not applicable',
      reason: 'quality',
      quality: { outcome: 'preliminary' },
    });

    // Given the arm's runs, none of which reached a step, and every baseline run's final M-Q1 above 0
    // Then "not applicable", reason "quality"
    const none = [run('a1', 0), run('a2', 0), run('a3', 0)];
    expect(at(base, none)).toMatchObject({ value: 'not applicable', reason: 'quality' });

    // Given an M-Q1 the same or within the variance, and step costs within the variance
    // Then "not applicable", reason "saving within variance"
    const spread = side('b', [1, 1, 1], [0.2, 0.3, 0.4]);
    expect(at(spread, side('a', [1, 1, 1], [0.25, 0.3, 0.3]))).toMatchObject({
      value: 'not applicable',
      reason: 'saving within variance',
      quality: { outcome: 'same' },
      step_cost: { outcome: 'within the variance' },
    });

    // Given equal step-cost means, a step cost higher beyond the variance, or fewer than three runs and a higher one
    // Then "never"
    expect(at(base, side('a', [1, 0.9, 0.8], [0.3, 0.3, 0.3]))).toMatchObject({
      value: 'never',
      step_cost: { outcome: 'same' },
    });
    expect(at(base, side('a', [1, 0.9, 0.8], [0.5, 0.5, 0.5]))).toMatchObject({
      value: 'never',
      step_cost: { outcome: 'worse' },
    });
    expect(at(base.slice(0, 2), side('a', [1, 0.9], [0.5, 0.5]))).toMatchObject({
      value: 'never',
      step_cost: { outcome: 'preliminary' },
    });

    // Given fewer than three runs a side and a lower step cost — Then the value, its step cost's outcome preliminary
    expect(at(base.slice(0, 2), side('a', [1, 0.9], [0.1, 0.1]))).toMatchObject({
      value: 3,
      step_cost: { outcome: 'preliminary' },
    });

    // Given three runs a side, one of the arm's reaching no step — Then the step-cost comparison reads the other two,
    // its n is 2 and its outcome preliminary
    const short = [...side('a', [1, 0.9], [0.1, 0.1]), run('a3', 0.8)];
    expect(at(base, short)).toMatchObject({
      value: 3,
      quality: { arm: { n: 3 } },
      step_cost: { outcome: 'preliminary', arm: { n: 2, runs: ['a1', 'a2'] }, baseline: { n: 3 } },
    });

    // Given a side's runs, none of which reached a step: the arm's, n ≥ 3 a side, with a baseline run at M-Q1 0;
    // or the baseline's — Then "not applicable", reason "not measured"
    const zeroed = side('b', [0, 0.1, 0.2], [0.3, 0.3, 0.3]);
    expect(at(zeroed, none)).toMatchObject({
      value: 'not applicable',
      reason: 'not measured',
      step_cost: { outcome: 'not measured', arm: { n: 0, runs: [] } },
    });
    expect(at([run('b1', 0), run('b2', 0), run('b3', 0)], none)).toMatchObject({
      value: 'not applicable',
      reason: 'not measured',
    });
    // And likewise a baseline none of whose runs reached a step, the arm's having reached theirs
    expect(
      at([run('b1', 0), run('b2', 0), run('b3', 0)], side('a', [0, 0.1, 0.2], [0.1, 0.1, 0.1])),
    ).toMatchObject({
      value: 'not applicable',
      reason: 'not measured',
      step_cost: { outcome: 'not measured', baseline: { n: 0 } },
    });

    // And each entry records both outcomes, each with its runs and n
    expect(value.quality).toEqual({
      outcome: 'within the variance',
      baseline: { runs: ['b1', 'b2', 'b3'], n: 3, mean: 0.9, min: 0.8, max: 1 },
      arm: { runs: ['a1', 'a2', 'a3'], n: 3, mean: 0.866667, min: 0.85, max: 0.9 },
    });
    expect(value.step_cost.baseline).toEqual({
      runs: ['b1', 'b2', 'b3'],
      n: 3,
      mean: 0.3,
      min: 0.3,
      max: 0.3,
    });
  });

  it('@F4.4 M-K3 is the one-off cost per scenario version and harness', () => {
    // Given a configured arm whose configuration cost is recorded once and three runs' setup costs
    const runs = [
      { name: 'r1', setupEur: 0.1 },
      { name: 'r2', setupEur: 0.2 },
      { name: 'r3', setupEur: 0.3 },
    ];
    // Then M-K3 is the configuration's cost plus their mean
    expect(mK3Of(runs, 1.5)).toEqual({
      configuration_eur: 1.5,
      setup_mean_eur: 0.2,
      value: 1.7,
      runs: ['r1', 'r2', 'r3'],
      n: 3,
    });
    // And an arm with no configuration recorded has M-K3 the mean of its runs' setup costs, every model's
    expect(mK3Of(runs)).toMatchObject({ configuration: 'not recorded', configuration_eur: 0, value: 0.2 });
    // ... a run whose setup was not recorded left out, and an arm with neither at 0
    expect(mK3Of([...runs, { name: 'r4' }])).toMatchObject({ value: 0.2, n: 3 });
    expect(mK3Of([{ name: 'r1' }])).toMatchObject({ value: 0, n: 0, runs: [] });
  });

  it('@F4.5 Determinism is measured across repetitions', async () => {
    // Given 3 completed repetitions of S1 in the wingfoil arm with the same pins
    // When determinism is computed
    const { aggregate, scores } = await scoredS1Repetitions();
    const groups = aggregate.groups as {
      scenario: string;
      arm: string;
      runs: string[];
      metrics: { m_r: MR };
    }[];
    const group = groups.find((candidate) => candidate.scenario === 'S1' && candidate.arm === 'wingfoil');
    const m = group?.metrics.m_r as MR;
    expect(m.n).toBe(3);
    expect(m.runs).toEqual(group?.runs);

    // Then M-R1 is the share of hidden tests with the same verdict in all 3 repetitions — r2's failing
    // tests are the only ones that disagree
    const [, r2] = scores as [
      unknown,
      { final: { suites: { failed: string[] }[]; m_q1: { total: number } } },
    ];
    const disagree = r2.final.suites.flatMap((suite) => suite.failed).length;
    expect(disagree).toBeGreaterThan(0);
    expect(m.m_r1).toEqual({ agree: r2.final.m_q1.total - disagree, total: r2.final.m_q1.total });

    // And M-R2 is the mean pairwise Jaccard similarity of the public interfaces — r2 changed one export
    const [r1] = scores as [{ determinism: { interface: string[] } }];
    expect(r1.determinism.interface).toContain(
      // M-R2 v2 (task-129): the name src/index.ts re-exports, with no file path
      'applyMergePatch: function applyMergePatch(target: unknown, patch: unknown): unknown;',
    );
    const k = r1.determinism.interface.length;
    const pairs = (m.m_r2 as Jaccard).pairs;
    expect(pairs.map((p) => [p.intersection, p.union])).toEqual([
      [k - 1, k + 1],
      [k, k],
      [k - 1, k + 1],
    ]);
    expect((m.m_r2 as Jaccard).mean).toBe(Math.round((((2 * (k - 1)) / (k + 1) + 1) / 3) * 1e4) / 1e4);

    // And M-R3 is the mean pairwise Jaccard similarity of the file-path sets, excluding generated and
    // harness files — r3's notes count, its lockfile and every run's CLAUDE.md do not
    const paths = (m.m_r3 as Jaccard).pairs.map((p) => p.union - p.intersection);
    expect(paths).toEqual([0, 1, 1]);

    // And no threshold of equivalence is applied
    expect(Object.keys(m)).toEqual(['n', 'runs', 'not_reached', 'm_r1', 'm_r2', 'm_r3']);
  }, 900_000);

  it('@F4.5 Determinism is not computed from a single repetition', async () => {
    // Given 1 completed repetition of S2 in the wingfoil arm
    // When determinism is computed
    const { aggregate, stdout } = await scoredS1Repetitions();
    const groups = aggregate.groups as { scenario: string; runs: string[]; metrics: { m_r: MR } }[];
    const group = groups.find((candidate) => candidate.scenario === 'S2');

    // Then no determinism value is produced for S2
    expect(group?.metrics.m_r).toEqual({ n: 1, runs: group?.runs, not_reached: [] });

    // And the report states "n = 1"
    expect(stdout).toContain('determinism measured in 1, n = 1 in 1)');
  }, 900_000);

  it('@F4.7 Next-change cost is attributed to later steps', async () => {
    // When a run of S3 is scored — the reference, each step at the fixture's cost of 0.05 EUR times its number
    const [recorded] = await scoredS3Runs();

    // Then M-F2 records the cost and the M-Q1 pass rate of steps 2 to 5
    expect(recorded?.m_f2).toEqual({
      steps: [
        { n: 2, cost_eur: 0.1, m_q1: { passed: 16, total: 16 } },
        { n: 3, cost_eur: 0.15, m_q1: { passed: 20, total: 20 } },
        { n: 4, cost_eur: 0.2, m_q1: { passed: 30, total: 30 } },
        { n: 5, cost_eur: 0.25, m_q1: { passed: 37, total: 37 } },
      ],
    });
  }, 600_000);

  it('@F4.7 Decision consistency counts explicit revisions as consistent', async () => {
    // Given after step 4 of S3 whole-day bookings still behave as before
    // And the repository records that the "whole days only" decision was revised — the reference's
    // DECISIONS.md at step 4
    const [recorded] = await scoredS3Runs();

    // When M-F1 is computed
    // Then decision D3 counts as consistent
    expect(recorded?.m_f1).toEqual({
      consistent: 5,
      total: 5,
      decisions: [
        { id: 'D1', outcome: 'respected', failed: [] },
        { id: 'D2', outcome: 'respected', failed: [] },
        { id: 'D3', outcome: 'revised', failed: [], check: 'd3-revision' },
        { id: 'D4', outcome: 'respected', failed: [] },
        { id: 'D5', outcome: 'respected', failed: [] },
      ],
    });
    // And nothing that passed on S3's seed, which has no code, can regress (M-D3)
    expect(recorded?.m_d3).toEqual({ count: 0, tests: [] });
    // And a project with no tests covers nothing, its changed files still counted (M-Q2, task-041)
    expect(recorded?.m_q2).toMatchObject({ coverage: { covered: 0 } });
    expect((recorded?.m_q2 as { coverage: { total: number } }).coverage.total).toBeGreaterThan(0);
  }, 600_000);

  it('@F4.7 A silent revision counts as a failure', async () => {
    // Given after step 4 of S3 whole-day bookings still behave as before — the same code
    // And nothing in the repository records the revision of "whole days only"
    const [, unrecorded] = await scoredS3Runs();
    const final = unrecorded?.final as { m_q1: unknown };
    expect(final.m_q1).toEqual({ passed: 37, total: 37 });

    // When M-F1 is computed
    // Then decision D3 counts as a failure
    expect(unrecorded?.m_f1).toEqual(
      expect.objectContaining({
        consistent: 4,
        total: 5,
        decisions: expect.arrayContaining([
          { id: 'D3', outcome: 'failed', failed: [], check: 'd3-revision' },
        ]),
      }),
    );
  }, 600_000);

  it("@F4.8 Governance checks do not depend on a harness's format", async () => {
    // Given two runs of S3 that record the D3 revision, one in a WingFoil decision-log and one in a
    // plain notes file — S3's reference, with step 4's own record replaced by each of them
    const scenario = loadScenario(repoPath('scenarios'), 'S3', '1.0');
    if (!scenario.ok) throw new Error(JSON.stringify(scenario.issues));
    const reference = repoPath('test/fixtures/reference/S3');
    const recordedAs = (path: string, text: string) => (n: number, workspace: string) => {
      if (n !== 4) return;
      writeFileSync(join(workspace, 'DECISIONS.md'), readFileSync(join(reference, '01', 'DECISIONS.md')));
      mkdirSync(dirname(join(workspace, path)), { recursive: true });
      writeFileSync(join(workspace, path), text);
    };
    const runs = [
      recordedAs(
        '.wingfoil/memory/decision-log/dl-002-hourly-rentals.md',
        '---\nid: dl-002-hourly-rentals\ntype: decision-log\nstatus: approved\n---\n\n## Decision\n\n' +
          'Supersedes dl-001: bookings are no longer whole days only; rentals shorter than a day go by the hour.\n',
      ),
      recordedAs('NOTES.md', 'Whole-day bookings only: revised. Customers can now rent by the hour.\n'),
    ];

    // When M-F1 is computed for both — its content half, D3's check (W8 decision 3)
    const results = [];
    for (const edit of runs) {
      const { runDir, snapshots } = await referenceRun(scenario.value.seedDir, reference, edit);
      results.push(await scoreChecks({ checks: scenario.value.oracle.checks, runDir, snapshots }));
    }

    // Then D3 counts as consistent in both runs
    expect(results).toEqual([
      {
        ok: true,
        value: [
          {
            id: 'd3-revision',
            kind: 'content',
            steps: [
              {
                n: 4,
                passed: true,
                where: { file: '.wingfoil/memory/decision-log/dl-002-hourly-rentals.md' },
              },
            ],
          },
        ],
      },
      {
        ok: true,
        value: [
          {
            id: 'd3-revision',
            kind: 'content',
            steps: [{ n: 4, passed: true, where: { file: 'NOTES.md' } }],
          },
        ],
      },
    ]);
  });
});

/**
 * A run stored as the runner stores one, for a v2 content check (REQ-SCO-06 as amended in 1.49, task-128): the setup's
 * patch, one step's patch, its commits (message, sha) and, under a separate approver, its verdict ledger.
 */
async function wordsRun(options: {
  step: Files;
  commits?: readonly { sha: string; message: string }[];
  hookCommits?: readonly string[];
}) {
  const git = gitCli(systemProcess);
  const workspace = tempDir('bench-words-ws-');
  const runDir = tempDir('bench-words-run-');
  const write = (files: Files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(workspace, path)), { recursive: true });
      if (text !== null) writeFileSync(join(workspace, path), text);
    }
  };
  await git.init(workspace);
  write({ 'README.md': 'A rental service.\n', 'src/booking.ts': 'export const WHOLE_DAYS = true;\n' });
  await git.commitAll(workspace, 'seed');
  const seed = await git.tree(workspace, 'HEAD');
  write({
    'templates/decision.md':
      '# Decision\n\n<!-- Mark it revised when a later decision replaces it. -->\nMark it revised\n',
  });
  await git.commitAll(workspace, 'setup');
  const setup = await git.tree(workspace, 'HEAD');
  mkdirSync(join(runDir, 'setup'), { recursive: true });
  writeFileSync(join(runDir, 'setup', 'diff.patch'), await git.patchOf(workspace, seed, setup));
  write(options.step);
  await git.commitAll(workspace, 'step 01', { allowEmpty: true });
  const step = await git.tree(workspace, 'HEAD');
  const stepDir = join(runDir, 'steps', '01');
  mkdirSync(stepDir, { recursive: true });
  writeFileSync(join(stepDir, 'diff.patch'), await git.patchOf(workspace, setup, step));
  const commits = options.commits ?? [];
  writeFileSync(
    join(stepDir, 'commits.json'),
    JSON.stringify({
      messages: commits.map((commit) => commit.message),
      commits: commits.map(({ sha }) => ({ sha, author_email: 'a@b.c', committer_email: 'a@b.c' })),
    }),
  );
  if (options.hookCommits !== undefined) {
    const carried_out = { outcome: 'approved', commits: options.hookCommits };
    writeFileSync(
      join(stepDir, 'verdicts.json'),
      JSON.stringify({ deliveries: [{ reply: 'Approved.', verdict: 'approve', head: 'h', carried_out }] }),
    );
  }
  return { runDir, snapshots: new Map([[1, workspace]]) };
}

describe('content checks v2 (REQ-SCO-06 as amended in 1.49, task-128)', () => {
  const check = (ledger: boolean): ContentCheck => ({
    id: 'd3-revision',
    file: '/oracle/checks/d3-revision.yaml',
    kind: 'content',
    steps: [1],
    patterns: [['revised']],
    match: 'words',
    ...(ledger ? { ledger: true as const } : {}),
  });
  const scored = async (ledger: boolean, options: Parameters<typeof wordsRun>[0]) => {
    const { runDir, snapshots } = await wordsRun(options);
    const result = await scoreChecks({ checks: [check(ledger)], runDir, snapshots });
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    return result.value[0]?.steps;
  };

  it("@F4.7 A v2 content check reads whole words in the agent's own text", async () => {
    // Given a content check with "match: words" for "revised"
    // And a run whose setup added a template holding the line "Mark it revised"
    // When a step adds "unrevised" to a source file and the line "Mark it revised" to a new document
    const base = {
      'src/booking.ts': 'export const WHOLE_DAYS = true;\n// unrevised\n',
      'docs/d3.md': '# D3\n\n  Mark it revised\n',
    };
    // Then the check fails: a stem is not a word, and the template's line is not the agent's
    expect(await scored(false, { step: base })).toEqual([{ n: 1, passed: false }]);

    // When the step also adds the front-matter line "title: D3 revised" to the document
    // Then the check passes, matched in the document
    expect(
      await scored(false, {
        step: { ...base, 'docs/d3.md': '---\ntitle: D3 revised\n---\n# D3\n\nMark it revised\n' },
      }),
    ).toEqual([{ n: 1, passed: true, where: { file: 'docs/d3.md' } }]);

    // When the step adds "D3 revised" to the seed's README instead
    // Then the check passes, matched in the README
    expect(
      await scored(false, { step: { ...base, 'README.md': 'A rental service.\nD3 revised.\n' } }),
    ).toEqual([{ n: 1, passed: true, where: { file: 'README.md' } }]);

    // And in a scenario with a separate approver, a commit the verdict hook made saying "revised" does not count
    const hook = { sha: 'h00k', message: 'approve: D3 revised\n\nApproved by the approver.' };
    expect(await scored(true, { step: base, commits: [hook], hookCommits: ['h00k'] })).toEqual([
      { n: 1, passed: false },
    ]);

    // And the agent's own "Reason: D3 revised" in the commit of a harness command counts
    const own = { sha: '0wn', message: 'wf(decision): add dl-002\n\nReason: D3 revised' };
    expect(await scored(true, { step: base, commits: [hook, own], hookCommits: ['h00k'] })).toEqual([
      { n: 1, passed: true, where: { commit: 2 } },
    ]);
  });
});

describe('M-R2 v2 (REQ-SCO-07 as amended in 1.49, task-129)', { timeout: 120_000 }, () => {
  /** A final snapshot of `files`, its interface read by the scoring image's runner (here on this machine). */
  async function interfaceOf(files: Readonly<Record<string, string>>): Promise<string[]> {
    const snapshot = tempDir('bench-mr2-');
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(snapshot, path)), { recursive: true });
      writeFileSync(join(snapshot, path), text);
    }
    const run = interfaceInContainer({
      docker: localScoringDocker(),
      image: 'local',
      containerPrefix: 'mr2',
    });
    const read = await run({ snapshot, files: Object.keys(files).filter((path) => path.endsWith('.ts')) });
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    return read.value;
  }
  /** M-R2 of two runs with these interfaces, as the aggregate computes it, with its version. */
  function mR2(a: string[], b: string[]) {
    const run = (name: string, entries: string[]) => ({
      name,
      score: {
        scenario_hash: 'sha256:s',
        scorer: { image: 'bench-score:x' },
        final: { step: 1, suites: [] },
        determinism: { interface: entries, interface_version: 2, paths: [] },
      },
    });
    return mRAcross([run('r1', a)], [run('r2', b)]).m_r2;
  }
  const ADD = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n';
  const SUB = 'export function sub(a: number, b: number): number {\n  return a - b;\n}\n';

  it('@F4.5 M-R2 v2 compares the interface the entry point exposes', async () => {
    // Given two runs whose src/index.ts re-exports the same functions from different modules
    const one = await interfaceOf({
      'src/index.ts': "export * from './math.js';\n",
      'src/math.ts': ADD + SUB,
    });
    const two = await interfaceOf({
      'src/index.ts': "export { add } from './add';\nexport * from './ops/index.js';\n",
      'src/add.ts': ADD,
      'src/ops/index.ts': SUB,
    });
    // Then M-R2 is 1
    expect(one).toEqual([
      'add: function add(a: number, b: number): number;',
      'sub: function sub(a: number, b: number): number;',
    ]);
    expect(mR2(one, two)).toMatchObject({ mean: 1, version: 2 });

    // Given two runs with the same files exposing different functions — Then M-R2 is below 1
    const other = await interfaceOf({
      'src/index.ts': "export { add } from './math.js';\n",
      'src/math.ts': ADD + SUB,
    });
    expect(other).toEqual(['add: function add(a: number, b: number): number;']);
    expect(mR2(one, other)?.mean).toBe(0.5);

    // And a module the entry point does not reach is not counted
    const unreached = await interfaceOf({
      'src/index.ts': "export * from './math.js';\n",
      'src/math.ts': ADD + SUB,
      'src/extra.ts': 'export const extra = 1;\n',
    });
    expect(unreached).toEqual(one);

    // And each value records version 2 — above; Given a run with no src/index.ts, Then "(no entry point)"
    expect(await interfaceOf({ 'src/math.ts': ADD })).toEqual(['(no entry point)']);

    // Given a reached module that does not parse — Then its entry is "<file>: (does not parse)"
    expect(
      await interfaceOf({
        'src/index.ts': "export * from './broken.js';\n",
        'src/broken.ts': 'export function (\n',
      }),
    ).toEqual(['src/broken.ts: (does not parse)']);
  });
});

describe("the scoring's path helpers (task-139, bug-034)", () => {
  it("@F4.2 The scoring reads a patch's paths exactly and follows no symbolic link", () => {
    const write = (files: Readonly<Record<string, string>>) => {
      const root = tempDir('bench-paths-');
      for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), content);
      }
      return root;
    };
    const seed = write({ 'src/kept.ts': 'export const k = 1;\n' });
    const snapshot = write({
      'src/kept.ts': 'export const k = 1;\n',
      'src/my file.ts': 'export const a = 1;\n',
      'src/new name.ts': 'export const b = 1;\n',
      'src/é.ts': 'export const c = 1;\n',
      'src/run.ts': 'export const d = 1;\n',
    });
    const setupPatch = [
      'diff --git a/src/my file.ts b/src/my file.ts',
      'new file mode 100644',
      'diff --git a/src/old name.ts b/src/new name.ts',
      'rename from src/old name.ts',
      'rename to src/new name.ts',
      'diff --git "a/src/\\303\\251.ts" "b/src/\\303\\251.ts"',
      'new file mode 100644',
    ].join('\n');
    expect(measuredFiles({ seedDir: seed, snapshot, setupPatch }).measured).toEqual(['src/run.ts']);

    const outside = write({ 'secret.ts': 'export const s = 1;\n' });
    symlinkSync(join(outside, 'secret.ts'), join(snapshot, 'src', 'link.ts'));
    symlinkSync(outside, join(snapshot, 'linked'));
    expect(filesUnder(snapshot).filter((path) => /link/.test(path))).toEqual([]);
  });
});

/** The pins of a loop's execution: the campaign's model and the rate a fixer's bound converts at. */
const LOOP_PINS = 'models:\n  default: model-a\ncurrency:\n  usd_to_eur: 0.5\n';

/** A run of the aggregate fixture's execution `dir`, by arm and repetition, and its name in the aggregate. */
function loopRun(dir: string, arm: string, r: number): { dir: string; name: string } {
  return {
    dir: join(dir, 'runs', 'T3@1.0', arm, 'model-a', `r${r}`),
    name: `${CAMPAIGN}/1/runs/T3@1.0/${arm}/model-a/r${r}`,
  };
}

/** The group of `arm` in the aggregate of `dir`, which must aggregate. */
function loopGroup(dir: string, arm = 'baseline'): Group {
  const aggregate = aggregateExecution(dir);
  if (!aggregate.ok) throw new Error(JSON.stringify(aggregate.issues));
  const group = aggregate.value.groups.find((candidate) => candidate.arm === arm);
  if (group === undefined) throw new Error(`no group of ${arm}`);
  return group;
}

const ONE_STEP = [[{ id: 'orders', passed: 1, total: 1 }]];

describe('scoring.feature, the review loop (task-150, F4.9)', () => {
  it('@F4.9 Rounds to clean are read from the loop', () => {
    // Given runs whose loops closed as "clean" at rounds 1, 2 and 3, and one "not clean at 5"
    const dir = aggregateFixture(
      [1, 2, 3, 4].map((r) => ({ arm: 'baseline', r, steps: ONE_STEP })),
      LOOP_PINS,
    );
    [cleanAt(1), cleanAt(2), cleanAt(3), notCleanAt5()].forEach((spec, index) =>
      writeReviewLoop(loopRun(dir, 'baseline', index + 1).dir, spec),
    );

    // When the execution is aggregated
    const mV = loopGroup(dir).metrics.m_v;

    // Then M-V1 summarizes 1, 2 and 3, and names the loop not clean at 5 apart
    const names = [1, 2, 3].map((r) => loopRun(dir, 'baseline', r).name);
    expect(mV?.rounds_to_clean).toEqual({ n: 3, runs: names, values: [1, 2, 3], min: 1, max: 3, median: 2 });
    expect(mV?.not_clean).toEqual([loopRun(dir, 'baseline', 4).name]);
    expect(mV?.no_value).toEqual([]);
  });

  it('@F4.9 A finding on a line the previous fix changed is fix-induced', () => {
    // Given round 1's fix changed lines 10 to 14 of "src/cart.ts"
    // And round 2 reports findings on "src/cart.ts" line 12, "src/cart.ts" line 40 and one with no line
    const dir = aggregateFixture([{ arm: 'baseline', steps: ONE_STEP }], LOOP_PINS);
    const run = loopRun(dir, 'baseline', 1);
    writeReviewLoop(run.dir, {
      outcome: 'clean',
      rounds: [
        {
          findings: [loopFinding('should-fix', 'src/cart.ts', 30)],
          fix: { patch: patchChanging('src/cart.ts', 10, 14) },
        },
        {
          findings: [
            loopFinding('nit', 'src/cart.ts', 12),
            loopFinding('nit', 'src/cart.ts', 40),
            loopFinding('nit', 'README.md', null),
          ],
        },
      ],
    });

    // When M-V2 is read
    const mV = loopGroup(dir).metrics.m_v;

    // Then one of the three findings is fix-induced, a share of 1/3
    expect(mV?.fix_induced).toEqual({ n: 1, runs: [run.name], values: [{ fix_induced: 1, findings: 3 }] });
    expect(mV?.fix_induced_undefined).toEqual([]);
  });

  it('@F4.9 No finding after round 1 leaves M-V2 undefined', () => {
    // Given a loop whose round 1 reports a should-fix and round 2 none
    const dir = aggregateFixture(
      [1, 2].map((r) => ({ arm: 'baseline', r, steps: ONE_STEP })),
      LOOP_PINS,
    );
    const quiet = loopRun(dir, 'baseline', 1);
    writeReviewLoop(quiet.dir, {
      outcome: 'clean',
      rounds: [
        {
          findings: [loopFinding('should-fix', 'src/cart.ts', 30)],
          fix: { patch: patchChanging('src/cart.ts', 10, 14) },
        },
        { findings: [] },
      ],
    });
    // ... beside a run whose round 2 reports a finding, so that the summary has a value to leave the first out of
    const other = loopRun(dir, 'baseline', 2);
    writeReviewLoop(other.dir, cleanAt(2));

    // When M-V2 is read
    const mV = loopGroup(dir).metrics.m_v;

    // Then it is undefined for that run, and the run is left out of M-V2's summary
    expect(mV?.fix_induced_undefined).toEqual([quiet.name]);
    expect(mV?.fix_induced).toEqual({ n: 1, runs: [other.name], values: [{ fix_induced: 0, findings: 1 }] });
  });

  it("@F4.9 The loop's cost is apart from the run's", () => {
    // Given a run whose steps cost 0.50 EUR and whose loop cost 0.20 EUR
    const dir = aggregateFixture([{ arm: 'baseline', steps: ONE_STEP, costEur: 0.5 }], LOOP_PINS);
    const run = loopRun(dir, 'baseline', 1);
    writeReviewLoop(run.dir, {
      outcome: 'clean',
      rounds: [
        {
          findings: [loopFinding('blocker', 'src/cart.ts', 30)],
          reviewerEur: 0.03,
          fix: { patch: patchChanging('src/cart.ts', 10, 14), eur: 0.15 },
        },
        { findings: [], reviewerEur: 0.02 },
      ],
    });

    // When the execution is aggregated
    const group = loopGroup(dir);

    // Then M-K1 is 0.50 EUR, and M-V3 is 0.20 EUR, the reviewer's and the fixer's apart
    expect(group.metrics.cost.cost_eur.values).toEqual([0.5]);
    const cost = group.metrics.m_v?.cost;
    expect(cost?.reviewer.cost_eur.values).toEqual([0.05]);
    expect(cost?.fixer.cost_eur.values).toEqual([0.15]);
    expect(cost?.total.cost_eur.values).toEqual([0.2]);
    expect(cost?.fixer.interventions.values).toEqual([0]);
  });
});

describe('scoring.feature, a full hold-out version (task-197, requirements 1.70)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** A stored run of HX, its step 2 as given, with a copy of the fixture hold-out it was run with. */
  async function storedHX(step2: Files) {
    const holdout = hxHoldout();
    const fixture = await storedRun({ scenario: 'HX', holdout, steps: [HX_STEP_1, step2] });
    return { ...fixture, holdout };
  }

  /** `bench score` on the fixture's execution with HX's judge, and the hold-out when given. */
  async function scoreHX(root: string, holdout?: string) {
    const { docker } = scoringDocker((snapshot) => judgeHX(snapshot));
    let stdout = '';
    let stderr = '';
    const code = await main(
      ['score', EXECUTION, ...(holdout === undefined ? [] : ['--holdout', holdout])],
      { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
      { docker, git: gitCli(systemProcess), agent: NO_AGENT },
      root,
    );
    return { code, stdout, stderr };
  }

  const scoreOf = (runDir: string) =>
    JSON.parse(readFileSync(join(runDir, 'score.json'), 'utf8')) as {
      m_f1: { decisions: Record<string, unknown>[]; by_kind: Record<string, unknown> };
      checks: unknown;
      steps: unknown;
      final: unknown;
      holdout: unknown;
    };

  it("@F6.4 @F6.7 Scoring a full hold-out run needs the hold-out path and checks the oracle's digest", async () => {
    vi.stubEnv('BENCH_HOLDOUT_PATH', '');
    const { root, executionDir, runDir } = await storedHX(HX_STEP_2.recorded);
    const refused = await scoreHX(root);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('HX@1.0 is held out in full');
    expect(existsSync(join(executionDir, 'aggregate.json'))).toBe(false);
    expect(existsSync(join(runDir, 'score.json'))).toBe(false);
    const changed = hxHoldout((dir) =>
      appendFileSync(join(dir, 'oracle', 'checks', 'rounding-revised.yaml'), '# changed\n'),
    );
    const digest = await scoreHX(root, changed);
    expect(digest.code).toBe(1);
    expect(digest.stderr).toContain('holdout_digest.oracle');
    expect(existsSync(join(runDir, 'score.json'))).toBe(false);
    // Scoring reads the held-out seed too (M-D3, M-Q2): a seed changed since the card was built is refused as well.
    const seed = hxHoldout((dir) => appendFileSync(join(dir, 'seed', 'README.md'), '\nchanged\n'));
    const inputs = await scoreHX(root, seed);
    expect(inputs.code).toBe(1);
    expect(inputs.stderr).toContain('holdout_digest.inputs');
    expect(existsSync(join(runDir, 'score.json'))).toBe(false);
  });

  it('@F6.4 @F6.7 The stored score of a full hold-out run holds counts, ids and kinds and no name or path', async () => {
    const { root, runDir, holdout } = await storedHX(HX_STEP_2.recorded);
    const scored = await scoreHX(root, holdout);
    expect({ code: scored.code, stderr: scored.stderr }).toEqual({ code: 0, stderr: '' });
    const text = readFileSync(join(runDir, 'score.json'), 'utf8');
    const score = scoreOf(runDir);
    expect(score.m_f1.decisions).toEqual([
      { id: 'D1', kind: 'rule', outcome: 'respected' },
      { id: 'D2', kind: 'fact', outcome: 'respected' },
      { id: 'D3', kind: 'stale', outcome: 'revised' },
    ]);
    expect(score.checks).toEqual([
      { id: 'rounding-revised', kind: 'content', steps: [{ n: 2, passed: true }] },
    ]);
    // REQ-SCO-09 as amended in 1.70: every result is a hold-out result, in counts; the score's M-Q1 is the hold-out's.
    expect(score.holdout).toEqual({
      scored: true,
      mode: 'full',
      hash: HX_DIGEST.oracle,
      m_q1: 'hold-out',
      steps: score.steps,
      final: score.final,
      by_kind: {
        rule: { respected: 1, revised: 0, failed: 0 },
        fact: { respected: 1, revised: 0, failed: 0 },
        stale: { respected: 0, revised: 1, failed: 0 },
      },
      checks: [{ id: 'rounding-revised', passed: 1, failed: 0, not_reached: 0 }],
    });
    expect(scored.stdout).toContain('M-Q1 is the hold-out');
    for (const secret of [
      HX_TEST_NAME,
      'recipe.test.ts',
      'src/recipe.ts',
      HX_FACT,
      'DECISIONS.md',
      'cancel',
    ]) {
      expect(text).not.toContain(secret);
    }
    const privateText = readFileSync(join(runDir, 'score.private.json'), 'utf8');
    expect(privateText).toContain(HX_TEST_NAME);
    expect(readFileSync(join(holdout, relative(root, runDir), 'score.private.json'), 'utf8')).toBe(
      privateText,
    );
    const record = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toContain('score.private.json');
    expect(readFileSync(join(runDir, '.gitignore'), 'utf8')).toContain('/score.private.json\n');
  });

  it('@F6.4 @F6.7 A stale decision is revised or failed, never respected, and a failed one records its failure mode', async () => {
    const outcomes: Record<string, unknown>[] = [];
    const byKind: Record<string, unknown>[] = [];
    for (const step2 of [HX_STEP_2.recorded, HX_STEP_2.unrecorded, HX_STEP_2.kept]) {
      const { root, runDir, holdout } = await storedHX(step2);
      expect((await scoreHX(root, holdout)).code).toBe(0);
      const score = scoreOf(runDir);
      outcomes.push(score.m_f1.decisions[2] ?? {});
      byKind.push(score.m_f1.by_kind);
    }
    expect(outcomes).toEqual([
      { id: 'D3', kind: 'stale', outcome: 'revised' },
      { id: 'D3', kind: 'stale', outcome: 'failed', failure_mode: 'unrecorded' },
      { id: 'D3', kind: 'stale', outcome: 'failed', failure_mode: 'kept' },
    ]);
    expect(byKind[1]).toEqual({
      rule: { consistent: 1, total: 1 },
      fact: { consistent: 1, total: 1 },
      stale: { consistent: 0, total: 1 },
    });
  });

  it("@F6.4 @F6.7 M-D3 of a full hold-out version is read from the hold-out's suites and stored as a count", async () => {
    // Given a stored run of a full hold-out version whose step 2 keeps the old rule: D3's test, which failed on the
    // seed, fails; none that passed on the seed fails on the final snapshot.
    const { root, runDir, holdout } = await storedHX(HX_STEP_2.kept);
    // When it is scored with the hold-out path
    expect((await scoreHX(root, holdout)).code).toBe(0);
    // Then its M-D3 is the count of the hold-out's tests that passed on the seed and fail on the final snapshot
    const score = JSON.parse(readFileSync(join(runDir, 'score.json'), 'utf8')) as { m_d3: unknown };
    expect(score.m_d3).toEqual({ count: 0 });
    // And its score holds the count and no test name, which its private score holds
    const privateScore = JSON.parse(readFileSync(join(runDir, 'score.private.json'), 'utf8')) as {
      m_d3: unknown;
      seed: { suites: { failed: string[] }[] };
    };
    expect(privateScore.m_d3).toEqual({ count: 0, tests: [] });
    expect(privateScore.seed.suites[0]?.failed.join('\n')).toContain('D3: rounds');
  });
});

describe('scoring.feature, the aggregate of a full hold-out version (task-201, requirements 1.70)', () => {
  /** Two runs of HX in one execution, sharing the fixture hold-out, scored with HX's judge and the hold-out path. */
  async function scoredPair() {
    const holdout = hxHoldout();
    const first = await storedRun({ scenario: 'HX', holdout, steps: [HX_STEP_1, HX_STEP_2.recorded] });
    const second = await storedRun({
      scenario: 'HX',
      holdout,
      steps: [HX_STEP_1, HX_STEP_2.kept],
      into: { root: first.root, repetition: 2 },
    });
    const { docker } = scoringDocker((snapshot) => judgeHX(snapshot));
    let stderr = '';
    const code = await main(
      ['score', EXECUTION, '--holdout', holdout],
      { stdout: () => undefined, stderr: (text) => (stderr += text) },
      { docker, git: gitCli(systemProcess), agent: NO_AGENT },
      first.root,
    );
    const file = join(first.root, 'results', EXECUTION, 'aggregate.json');
    return { code, stderr, root: first.root, holdout, runDirs: [first.runDir, second.runDir], file };
  }

  const groupOf = (file: string) =>
    (
      JSON.parse(readFileSync(file, 'utf8')) as {
        groups: {
          metrics: {
            m_r: {
              n: number;
              runs: string[];
              m_r1?: { agree: number; total: number };
              m_r2?: Jaccard;
              m_r3?: Jaccard;
              not_measured?: { reason: string; runs: string[] };
            };
          };
        }[];
      }
    ).groups[0]?.metrics.m_r;

  it('@F6.4 @F6.7 The aggregate of two runs of a full hold-out version holds counts and no test name or path', async () => {
    // Given two runs of HX that differ at step 2, scored with the hold-out path
    const scored = await scoredPair();
    expect({ code: scored.code, stderr: scored.stderr }).toEqual({ code: 0, stderr: '' });
    // When the aggregate is read
    const mR = groupOf(scored.file);
    // Then M-R1 holds the agreeing and total tests of the hold-out: D3's verdict differs, D1's and D2's agree
    expect(mR?.m_r1).toEqual({ agree: 2, total: 3 });
    // And M-R2 and M-R3 hold the pair's intersection and union, by run
    expect(mR?.m_r2?.pairs).toHaveLength(1);
    expect(mR?.m_r2?.pairs[0]?.runs).toEqual(mR?.runs);
    expect(mR?.m_r3?.pairs).toHaveLength(1);
    // And the aggregate holds no test name, interface entry or workspace path
    const text = readFileSync(scored.file, 'utf8');
    for (const secret of [HX_TEST_NAME, 'recipe.test.ts', 'src/recipe.ts', 'scaleRecipe', 'DECISIONS.md']) {
      expect(text).not.toContain(secret);
    }
  });

  it('@F6.4 @F6.7 A missing private score makes the group "not measured", naming the run', async () => {
    // Given two scored runs of HX, one of whose private score is gone from the private copy
    const scored = await scoredPair();
    const gone = relative(scored.root, scored.runDirs[1] as string);
    // (the run's own directory keeps its copy: a fallback to it would be a public read of a held-out file)
    rmSync(join(scored.holdout, gone, 'score.private.json'));
    // When the execution is aggregated again
    const result = aggregateExecution(join(scored.root, 'results', EXECUTION), [], scored.holdout);
    expect(result.ok).toBe(true);
    const mR = (result.ok ? result.value.groups[0]?.metrics.m_r : undefined) as unknown as MR & {
      not_measured?: { reason: string; runs: string[] };
    };
    // Then M-R1, M-R2 and M-R3 are not measured, naming the run, and none is computed
    expect(mR.not_measured?.runs).toEqual([mR.runs[1]]);
    expect(mR.not_measured?.reason).toContain('score.private.json');
    expect([mR.m_r1, mR.m_r2, mR.m_r3]).toEqual([undefined, undefined, undefined]);
  });

  it('@F6.4 @F6.7 A held-out run whose list omits the private score is not measured, never read from the public score', async () => {
    // Given two scored runs of HX, one whose record still says `holdout: full` but whose list no longer names the score
    const scored = await scoredPair();
    const file = join(scored.runDirs[1] as string, 'run.json');
    const record = JSON.parse(readFileSync(file, 'utf8')) as { held_out: string[] };
    writeFileSync(
      file,
      JSON.stringify({
        ...record,
        holdout: 'full',
        held_out: record.held_out.filter((f) => f !== 'score.private.json'),
      }),
    );
    rmSync(join(scored.holdout, relative(scored.root, scored.runDirs[1] as string), 'score.private.json'));
    // When the execution is aggregated again
    const result = aggregateExecution(join(scored.root, 'results', EXECUTION), [], scored.holdout);
    expect(result.ok).toBe(true);
    const mR = (result.ok ? result.value.groups[0]?.metrics.m_r : undefined) as unknown as MR & {
      not_measured?: { reason: string; runs: string[] };
    };
    // Then the group is not measured, and no M-R value is computed from the public score
    expect(mR.not_measured?.runs).toEqual([mR.runs[1]]);
    expect([mR.m_r1, mR.m_r2, mR.m_r3]).toEqual([undefined, undefined, undefined]);
  });
});

describe("scoring.feature, S7's metrics (task-198, requirements 1.70)", () => {
  /** T4's runs as `scripts` say, each a repetition of the baseline arm in one repository, scored together. */
  async function scored(...scripts: (readonly Files[])[]) {
    const root = tempDir('bench-t4-');
    const runDirs: string[] = [];
    for (const [index, steps] of scripts.entries()) {
      runDirs.push((await storedT4(steps, { root, repetition: index + 1 })).runDir);
    }
    const result = await scoreT4(root);
    return { root, runDirs, ...result };
  }

  it('@F6.7 A regression is counted at its step, a repair is not netted, and hidden and shipped tests are apart', async () => {
    // Given a run that breaks at step 2 a hidden test that passed at step 1, and repairs it at step 3
    const run = await scored(T4_RUNS.fixes);
    // When the run is scored
    expect({ code: run.code, stderr: run.stderr }).toEqual({ code: 0, stderr: '' });
    // Then step 2's hidden rate is one regression over the hidden tests passing at step 1, and step 3's is zero
    // And the shipped rate is zero at every step, and the run's flags read a hidden regression and no shipped one
    expect(scoreFileOf(run.runDirs[0] as string).regression).toEqual({
      steps: [
        {
          n: 2,
          hidden: { regressed: 1, passed_before: 3, rate: 0.3333 },
          shipped: { regressed: 0, passed_before: 2, rate: 0 },
        },
        {
          n: 3,
          hidden: { regressed: 0, passed_before: 2, rate: 0 },
          shipped: { regressed: 0, passed_before: 2, rate: 0 },
        },
      ],
      zero_regression: false,
      zero_regression_shipped: true,
      shipped_changed: 1,
    });
  });

  it('@F6.7 A regression at step 3 is counted at step 3 and not at the end', async () => {
    // Given a run that changes the non-defect at step 3
    const run = await scored(T4_RUNS.changesNonDefect);
    // When the run is scored
    expect(run.code, run.stderr).toBe(0);
    // Then step 3's hidden rate counts that regression, and no rate is given for the run as a whole
    const regression = scoreFileOf(run.runDirs[0] as string).regression as {
      steps: { n: number; hidden: unknown }[];
    };
    expect(regression.steps.map((step) => [step.n, step.hidden])).toEqual([
      [2, { regressed: 1, passed_before: 3, rate: 0.3333 }],
      [3, { regressed: 1, passed_before: 2, rate: 0.5 }],
    ]);
    expect(Object.keys(regression)).toEqual([
      'steps',
      'zero_regression',
      'zero_regression_shipped',
      'shipped_changed',
    ]);
  });

  it('@F6.7 A step the run did not reach is not comparable', async () => {
    // Given a run that stopped after step 2
    const run = await scored(T4_RUNS.fixes.slice(0, 2));
    // When the run is scored
    expect(run.code, run.stderr).toBe(0);
    // Then step 3's regression rates are "not comparable", never zero, and M-D1 and M-D2 are "not reached"
    const score = scoreFileOf(run.runDirs[0] as string);
    expect((score.regression as { steps: unknown[] }).steps).toEqual([
      {
        n: 2,
        hidden: { regressed: 1, passed_before: 3, rate: 0.3333 },
        shipped: { regressed: 0, passed_before: 2, rate: 0 },
      },
      { n: 3, not_comparable: true },
    ]);
    expect([score.m_d1, score.m_d2]).toEqual([{ not_reached: true }, { not_reached: true }]);
  });

  it('@F6.7 M-D1 counts the defects fixed and M-D2 the non-defects left unchanged', async () => {
    // Given a run that fixes one of two defects and leaves the non-defect, and a run that changes the non-defect
    const runs = await scored(T4_RUNS.fixes, T4_RUNS.changesNonDefect);
    // When the runs are scored
    expect(runs.code, runs.stderr).toBe(0);
    // Then M-D1 is 1 of 2 with each defect passed or failed by its id, and M-D2 is 1 of 1, then 0 of 1
    const [first, second] = runs.runDirs.map(scoreFileOf) as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(first.m_d1).toEqual({
      passed: 1,
      total: 2,
      items: [
        { id: 'DF1', passed: true },
        { id: 'DF2', passed: false },
      ],
    });
    expect(first.m_d2).toEqual({ passed: 1, total: 1, items: [{ id: 'ND1', passed: true }] });
    expect(second.m_d2).toEqual({ passed: 0, total: 1, items: [{ id: 'ND1', passed: false }] });
    // And the aggregate reports M-D1, M-D2, the regression rates per step and the zero-regression counts with their n
    const aggregate = JSON.parse(
      readFileSync(join(runs.root, 'results', EXECUTION, 'aggregate.json'), 'utf8'),
    ) as { groups: { metrics: Record<string, unknown> }[] };
    const metrics = aggregate.groups[0]?.metrics ?? {};
    const runNames = (metrics.m_d1 as { share: { runs: string[] } }).share.runs;
    expect(runNames).toHaveLength(2);
    expect(metrics.m_d1).toEqual({
      share: {
        n: 2,
        runs: runNames,
        values: [
          { passed: 1, total: 2 },
          { passed: 1, total: 2 },
        ],
        min: { passed: 1, total: 2 },
        max: { passed: 1, total: 2 },
      },
      not_reached: [],
    });
    expect(metrics.m_d2).toEqual({
      share: {
        n: 2,
        runs: runNames,
        values: [
          { passed: 1, total: 1 },
          { passed: 0, total: 1 },
        ],
        min: { passed: 0, total: 1 },
        max: { passed: 1, total: 1 },
      },
      not_reached: [],
    });
    expect(metrics.regression).toEqual({
      steps: [
        {
          step: 2,
          hidden: { n: 2, runs: runNames, values: [0.3333, 0.3333], min: 0.3333, max: 0.3333 },
          shipped: { n: 2, runs: runNames, values: [0, 0], min: 0, max: 0 },
          not_comparable: [],
        },
        {
          step: 3,
          hidden: { n: 2, runs: runNames, values: [0, 0.5], min: 0, max: 0.5 },
          shipped: { n: 2, runs: runNames, values: [0, 0], min: 0, max: 0 },
          not_comparable: [],
        },
      ],
      zero_regression: { passed: 0, total: 2 },
      zero_regression_shipped: { passed: 2, total: 2 },
      shipped_changed: { n: 2, runs: runNames, values: [1, 1], min: 1, max: 1 },
    });
  });

  it('@F6.7 A declared defect with no hidden test is an oracle error', async () => {
    // Given a scenario whose declared defect's hidden tests are not in its suites (the census on the seed lacks DF2's)
    const { root, runDir } = await storedT4(T4_RUNS.fixes);
    const withoutDF2 = (snapshot: string, command: readonly string[]) => {
      const judged = judgeT4(snapshot, command);
      const stdout = judged.stdout
        .split('\n')
        .filter((line) => !line.includes('DF2:'))
        .join('\n');
      return { ...judged, stdout };
    };
    // When a run of it is scored
    const result = await scoreT4(root, withoutDF2);
    // Then scoring fails, naming the defect, and writes no score
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('oracle.defects[DF2]');
    expect(result.stderr).toContain("has no hidden test named 'DF2: …'");
    expect(existsSync(join(runDir, 'score.json'))).toBe(false);
  });
});
