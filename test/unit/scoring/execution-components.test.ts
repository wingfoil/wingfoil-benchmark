import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  COST_COMPONENTS_FILE,
  armLabels,
  componentsOfExecution,
  writeCostComponents,
} from '../../../src/scoring/index.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bench-components-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const j = (value: unknown): string => JSON.stringify(value);

function write(path: string, text: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

/** A transcript with a Read then an Edit, 1000 tokens each. */
function transcript(): string {
  const message = (id: string, name: string, input: unknown) =>
    j({
      type: 'assistant',
      message: {
        id,
        content: [{ type: 'tool_use', id: `t-${id}`, name, input }],
        usage: {
          input_tokens: 100,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          output_tokens: 180,
        },
      },
    });
  const init = j({ type: 'system', subtype: 'init', session_id: 's' });
  return `${init}\n${message('m1', 'Read', { file_path: 'a' })}\n${message('m2', 'Edit', { file_path: 'a' })}\n`;
}

/** One stored run: its record, its score and (when `withTranscript`) its step's transcript. */
function run(
  scenario: string,
  arm: string,
  n: number,
  cost: number,
  options: { transcript?: boolean; agent?: string } = {},
): void {
  const at = `runs/${scenario}@1.0/${arm}/m/r${n}`;
  write(
    `${at}/run.json`,
    j({ scenario, version: '1.0', arm, model: 'm', agent: { name: options.agent ?? 'claude-code' } }),
  );
  const zero = { input: 0, output: 0, cache_creation: 0, cache_read: 0 };
  write(
    `${at}/score.json`,
    j({
      cost: {
        usd_to_eur: 1,
        steps: [
          {
            n: 1,
            outcome: 'completed',
            tokens: { input: 100, output: 100, cache_creation: 0, cache_read: 0 },
            cost_usd: cost,
            cost_eur: cost,
            cost_reported: true,
            wall_time_ms: 1,
            turns: 1,
            interventions: 0,
          },
        ],
        run: {
          tokens: zero,
          cost_usd: cost,
          cost_eur: cost,
          cost_reported: true,
          wall_time_ms: 1,
          turns: 1,
          interventions: 0,
        },
        setup: { not_recorded: true },
      },
    }),
  );
  // The runner names a step's folder with two digits (`steps/01`).
  if (options.transcript === true) write(`${at}/steps/01/transcript.jsonl`, transcript());
}

describe('armLabels (dl-033 point 2, written before the runs)', () => {
  it('labels a harness, its docs control and the baseline each by their own expectations', () => {
    expect(armLabels('wingfoil')['gates-and-approvals']).toEqual({
      kind: 'specific',
      direction: 'disadvantage',
    });
    expect(armLabels('wingfoil-docs')['fixed-context'].direction).toBe('disadvantage');
    expect(armLabels('wingfoil-docs')['gates-and-approvals'].direction).toBe('none');
    expect(armLabels('baseline')['fixed-context'].direction).toBe('none');
    // A configured variant is its harness' arm for the labels.
    expect(armLabels('wingfoil-configured')).toEqual(armLabels('wingfoil'));
  });
});

describe('componentsOfExecution', () => {
  it('compares each arm with the baseline by component, from the stored runs and their transcripts', () => {
    run('S1', 'baseline', 1, 2, { transcript: true });
    run('S1', 'wingfoil', 1, 4, { transcript: true });
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const [entry] = read.value.comparisons;
    expect(entry).toMatchObject({
      scenario: 'S1',
      version: '1.0',
      model: 'm',
      arm: 'wingfoil',
      against: 'baseline',
    });
    expect(entry?.total_ratio).toBe(2);
    expect(entry?.coverage).toEqual({ attributed_steps: 2, steps: 2 });
    // The transcripts give each arm exploration and work; the total is what the records say, unchanged.
    // Each message is 1000 weighted tokens, the first's 100 input ones the fixed context: 4 € × 900/2000 against 2 € × 900/2000.
    expect(entry?.differences.exploration).toBeCloseTo(0.9, 5);
    expect(entry?.fixed_context).toEqual({ wingfoil: 0.2, baseline: 0.1 });
    expect(read.value.comparisons).toHaveLength(1);
  });

  it('reads a step whose transcript is gone as unattributed, not as zero cost', () => {
    run('S1', 'baseline', 1, 2);
    run('S1', 'wingfoil', 1, 4);
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    const [entry] = read.value.comparisons;
    expect(entry?.coverage).toEqual({ attributed_steps: 0, steps: 2 });
    expect(entry?.unattributed_difference_eur).toBe(2);
  });

  it('places nothing for an agent it has no reader for', () => {
    run('S1', 'baseline', 1, 2, { transcript: true, agent: 'someone-else' });
    run('S1', 'wingfoil', 1, 4, { transcript: true, agent: 'someone-else' });
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    expect(read.value.comparisons[0]?.coverage.attributed_steps).toBe(0);
  });

  it('estimates the base per arm across the scenarios whose specific components are small, naming them', () => {
    // The transcripts here are half exploration, a specific component: a large share, so no scenario qualifies.
    run('S1', 'baseline', 1, 2, { transcript: true });
    run('S1', 'wingfoil', 1, 4, { transcript: true });
    run('S2', 'baseline', 1, 2, { transcript: true });
    run('S2', 'wingfoil', 1, 6, { transcript: true });
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    expect(read.value.base_estimates).toEqual([
      { arm: 'wingfoil', against: 'baseline', model: 'm', base_difference_eur: null, scenarios: [] },
    ]);
  });

  it('uses a scenario whose cost is all the work: its base difference is the estimate', () => {
    // Every run's whole transcript is an Edit: no specific component at all.
    for (const arm of ['baseline', 'wingfoil']) {
      for (const scenario of ['S1', 'S2']) {
        run(scenario, arm, 1, arm === 'baseline' ? 2 : 4, { transcript: true });
        write(
          `runs/${scenario}@1.0/${arm}/m/r1/steps/01/transcript.jsonl`,
          `${j({ type: 'assistant', message: { id: 'm', content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'a' } }], usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 } } })}\n`,
        );
      }
    }
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    expect(read.value.base_estimates[0]?.scenarios).toEqual(['S1@1.0', 'S2@1.0']);
    expect(read.value.base_estimates[0]?.base_difference_eur).toBe(2);
  });

  it('averages the repetitions of a group', () => {
    run('S1', 'baseline', 1, 2, { transcript: true });
    run('S1', 'baseline', 2, 4, { transcript: true });
    run('S1', 'wingfoil', 1, 6, { transcript: true });
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    expect(read.value.comparisons[0]?.total_ratio).toBe(2);
    expect(read.value.comparisons[0]?.runs).toEqual({ arm: 1, against: 2 });
  });

  it('is the same bytes on every read, and changes no run file (characterization)', () => {
    run('S1', 'baseline', 1, 2, { transcript: true });
    run('S1', 'wingfoil', 1, 4, { transcript: true });
    const score = readFileSync(join(dir, 'runs/S1@1.0/wingfoil/m/r1/score.json'), 'utf8');
    const first = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    const second = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    if (!first.ok) throw new Error('read');
    writeCostComponents(dir, first.value);
    expect(readFileSync(join(dir, COST_COMPONENTS_FILE), 'utf8')).toBe(
      `${JSON.stringify(first.value, undefined, 2)}\n`,
    );
    expect(readFileSync(join(dir, 'runs/S1@1.0/wingfoil/m/r1/score.json'), 'utf8')).toBe(score);
  });

  it('reads each step of a multi-step run as its own session: every step opens with fixed context', () => {
    run('S1', 'baseline', 1, 2, { transcript: true });
    run('S1', 'wingfoil', 1, 4, { transcript: true });
    // A second step on the wingfoil run, with the same transcript: a fresh session.
    const at = 'runs/S1@1.0/wingfoil/m/r1';
    const score = JSON.parse(readFileSync(join(dir, at, 'score.json'), 'utf8'));
    score.cost.steps.push({ ...score.cost.steps[0], n: 2 });
    write(`${at}/score.json`, j(score));
    write(`${at}/steps/02/transcript.jsonl`, transcript());
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    // Each step costs 4 €, its opening input being 1/10 of its weighted tokens (100 of 1000 each message).
    expect(read.value.comparisons[0]?.fixed_context.wingfoil).toBeCloseTo(0.4, 5);
  });

  it('writes per-step cache figures and flags a low-cache step, saying why the rules share is null', () => {
    run('S1', 'baseline', 1, 2);
    run('S1', 'wingfoil', 1, 4);
    const at = 'runs/S1@1.0/wingfoil/m/r1';
    const score = JSON.parse(readFileSync(join(dir, at, 'score.json'), 'utf8'));
    const warm = { input: 10, output: 10, cache_creation: 0, cache_read: 990 };
    const cold = { input: 1000, output: 10, cache_creation: 0, cache_read: 0 };
    score.cost.steps = [1, 2, 3].map((n) => ({
      ...score.cost.steps[0],
      n,
      tokens: n === 3 ? cold : warm,
    }));
    write(`${at}/score.json`, j(score));
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    const entry = read.value.cache.find((c) => c.arm === 'wingfoil');
    expect(entry?.run).toBe('runs/S1@1.0/wingfoil/m/r1');
    expect(entry?.steps.map((s) => [s.n, s.flagged])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
    expect(entry?.steps[0]?.hit_rate).toBeCloseTo(0.99, 5);
    expect(entry?.steps.every((s) => s.rules_share === null)).toBe(true);
    expect(read.value.cache_notes[0]).toContain('rules_share is null');
    // The baseline run's single step is listed too, unflagged.
    expect(read.value.cache.map((c) => c.arm)).toEqual(['baseline', 'wingfoil']);
  });

  it('refuses a run whose score has no cost', () => {
    run('S1', 'baseline', 1, 2);
    write('runs/S1@1.0/baseline/m/r1/score.json', j({}));
    expect(componentsOfExecution(dir, { campaign: 'c', execution: 1 }).ok).toBe(false);
  });

  it('is empty, not an error, for an execution with only a baseline', () => {
    run('S1', 'baseline', 1, 2);
    const read = componentsOfExecution(dir, { campaign: 'c', execution: 1 });
    if (!read.ok) throw new Error('read');
    expect(read.value.comparisons).toEqual([]);
  });
});
