import { describe, expect, it } from 'vitest';

import { attributeCost, attributeRun, attributeStep, classifyCall } from '../../../src/scoring/index.js';
import type { CostScore, StepCost } from '../../../src/scoring/index.js';

const j = (event: unknown): string => JSON.stringify(event);

/** One Claude Code assistant event: a message id, its usage and its tool calls. */
function assistant(
  id: string,
  usage: { input: number; creation: number; read: number; output: number },
  calls: readonly { id: string; name: string; input: unknown }[],
): string {
  return j({
    type: 'assistant',
    message: {
      id,
      content: calls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.input })),
      usage: {
        input_tokens: usage.input,
        cache_creation_input_tokens: usage.creation,
        cache_read_input_tokens: usage.read,
        output_tokens: usage.output,
      },
    },
  });
}

function result(toolUseId: string, isError: boolean): string {
  return j({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: toolUseId, is_error: isError, content: 'x' }] },
  });
}

describe('classifyCall (dl-033 catalogue, from a tool call alone)', () => {
  it.each([
    ['Read', { file_path: 'src/a.ts' }, 'exploration'],
    ['Grep', { pattern: 'x' }, 'exploration'],
    ['Bash', { command: 'cat README.md' }, 'exploration'],
    ['Bash', { command: 'grep -rn foo src | head' }, 'exploration'],
    ['Edit', { file_path: 'src/a.ts' }, 'the-work'],
    ['Write', { file_path: 'src/a.ts' }, 'the-work'],
    ['Bash', { command: 'npm test' }, 'the-work'],
    ['Edit', { file_path: 'docs/memory/task/task-1.md' }, 'process-recording'],
    ['Bash', { command: 'npx --no-install wingfoil memory add task x' }, 'process-recording'],
    ['Bash', { command: 'git commit -m x' }, 'process-recording'],
    ['Bash', { command: 'wingfoil workflow next plan-1' }, 'gates-and-approvals'],
    ['Bash', { command: 'wingfoil memory approve task-1' }, 'gates-and-approvals'],
    ['AskUserQuestion', {}, 'gates-and-approvals'],
    ['ExitPlanMode', {}, 'gates-and-approvals'],
  ])('%s %j is %s', (name, input, component) => {
    expect(classifyCall(name, input)).toBe(component);
  });
});

const INIT = j({ type: 'system', subtype: 'init', session_id: 's' });

describe('attributeStep, Claude Code stream-json', () => {
  const lines = [
    INIT,
    assistant('m1', { input: 10, creation: 1000, read: 0, output: 100 }, [
      { id: 't1', name: 'Read', input: { file_path: 'src/a.ts' } },
    ]),
    // The same message streamed again, with its final output: counted once, at its largest.
    assistant('m1', { input: 10, creation: 1000, read: 0, output: 100 }, []),
    result('t1', false),
    assistant('m2', { input: 10, creation: 0, read: 1000, output: 100 }, [
      { id: 't2', name: 'Edit', input: { file_path: 'src/a.ts' } },
    ]),
    result('t2', false),
    assistant('m3', { input: 10, creation: 0, read: 1100, output: 100 }, [
      { id: 't3', name: 'Bash', input: { command: 'npm test' } },
    ]),
    result('t3', true),
  ];

  it('prices each call from its message and puts the opening input in the fixed context', () => {
    const a = attributeStep('claude-code', lines, { eur: 10 });
    expect(a.fixed_context_eur).toBeGreaterThan(0);
    const by = (component: string) =>
      (a.calls ?? []).filter((c) => c.component === component).reduce((s, c) => s + c.cost_eur, 0);
    expect(by('exploration')).toBeGreaterThan(0);
    expect(by('the-work')).toBeGreaterThan(0);
    // The failed test run is recovery, not the work.
    expect(by('recovery')).toBeGreaterThan(0);
    const placed = (a.fixed_context_eur ?? 0) + (a.calls ?? []).reduce((s, c) => s + c.cost_eur, 0);
    expect(placed).toBeLessThanOrEqual(10 + 1e-9);
    // The same step's fixed context equals the first message's input share, exactly:
    // units 10 + 1250 = 1260 of (1260+500) + (10+100+500) + (10+110+500) = 1760+610+620 = 2990.
    expect(a.fixed_context_eur).toBeCloseTo((10 * 1260) / 2990, 5);
  });

  it('puts nothing in the fixed context for a transcript that does not open a session', () => {
    const a = attributeStep('claude-code', lines.slice(1), { eur: 10 });
    expect(a.fixed_context_eur).toBeUndefined();
  });

  it('is deterministic and places nothing for a transcript with no usage', () => {
    expect(attributeStep('claude-code', lines, { eur: 10 })).toEqual(
      attributeStep('claude-code', lines, { eur: 10 }),
    );
    expect(attributeStep('claude-code', ['not json', j({ type: 'result' })], { eur: 5 })).toEqual({
      calls: [],
    });
  });
});

describe('attributeStep, Codex exec JSON', () => {
  const lines = [
    j({ type: 'thread.started', thread_id: 't' }),
    j({ type: 'item.completed', item: { type: 'command_execution', command: "bash -lc 'cat README.md'" } }),
    j({
      type: 'item.completed',
      item: { type: 'file_change', changes: [{ path: 'src/index.ts', kind: 'add' }] },
    }),
    j({
      type: 'turn.completed',
      usage: {
        input_tokens: 2000,
        cached_input_tokens: 1000,
        cache_write_input_tokens: 500,
        output_tokens: 100,
      },
    }),
    j({ type: 'item.completed', item: { type: 'command_execution', command: "bash -lc 'npm test'" } }),
    // A running total: this turn's own usage is the difference from the first turn's.
    j({
      type: 'turn.completed',
      usage: {
        input_tokens: 3000,
        cached_input_tokens: 2000,
        cache_write_input_tokens: 500,
        output_tokens: 200,
      },
    }),
  ];

  it('splits a turn over its items and takes a turn from the running total', () => {
    const a = attributeStep('codex', lines, { eur: 8 });
    const components = (a.calls ?? []).map((c) => c.component);
    expect(components).toEqual(['exploration', 'the-work', 'the-work']);
    const opening = 500 + 500 * 1.25 + 1000 * 0.1; // fresh 500, written 500, cached 1000
    const turn1 = opening + 100 * 5;
    const turn2 = 0 + 0 + 1000 * 0.1 + 100 * 5; // delta: nothing fresh, nothing written
    const unit = 8 / (turn1 + turn2);
    // `thread.started` opens the session: the first turn's input is the fixed context.
    expect(a.fixed_context_eur).toBeCloseTo(opening * unit, 5);
    expect(a.calls?.[0]?.cost_eur).toBeCloseTo(((turn1 - opening) / 2) * unit, 5);
    expect(a.calls?.[2]?.cost_eur).toBeCloseTo(turn2 * unit, 5);
  });
});

function cost(steps: readonly StepCost[], setup = false): CostScore {
  const total = steps.reduce((s, x) => s + ('cost_eur' in x ? x.cost_eur : 0), 0);
  const zero = { input: 0, output: 0, cache_creation: 0, cache_read: 0 };
  return {
    usd_to_eur: 1,
    steps,
    run: {
      tokens: zero,
      cost_usd: total,
      cost_eur: total,
      cost_reported: true,
      wall_time_ms: 0,
      turns: 0,
      interventions: 0,
    },
    setup: setup
      ? { tokens: zero, cost_usd: 1, cost_eur: 1, wall_time_ms: 1, turns: 1 }
      : { not_recorded: true },
  };
}

function step(n: number, eur: number): StepCost {
  return {
    n,
    outcome: 'completed',
    tokens: { input: 1, output: 1, cache_creation: 0, cache_read: 0 },
    cost_usd: eur,
    cost_eur: eur,
    cost_reported: true,
    wall_time_ms: 1,
    turns: 1,
    interventions: 0,
  };
}

describe('attributeRun', () => {
  const claude = [
    INIT,
    assistant('m1', { input: 10, creation: 100, read: 0, output: 10 }, [
      { id: 't1', name: 'Read', input: { file_path: 'a' } },
    ]),
  ];

  it('attributes the steps whose transcripts exist and leaves the others unattributed', () => {
    const run = cost([step(1, 4), step(2, 6)]);
    const attribution = attributeRun(run, 'claude-code', (n) => (n === 1 ? claude : undefined));
    const attributed = attributeCost(run, attribution);
    expect(attributed.components['fixed-context']).toBeGreaterThan(0);
    // Step 2's transcript is gone: its whole cost stays unattributed.
    expect(attributed.unattributed_eur).toBeGreaterThanOrEqual(6);
    expect(attributed.over_attributed).toBe(false);
  });

  it('skips a step the run never reached', () => {
    const run = cost([step(1, 4), { n: 2, not_reached: true }]);
    let asked = 0;
    attributeRun(run, 'claude-code', () => {
      asked += 1;
      return claude;
    });
    expect(asked).toBe(1);
  });

  it("every step that opens a session has its first input as fixed context, not only the run's first step", () => {
    const run = cost([step(1, 4), step(2, 4)]);
    const one = attributeRun(run, 'claude-code', (n) => (n === 1 ? claude : undefined));
    const both = attributeRun(run, 'claude-code', () => claude);
    // The runner opens a fresh session for each step: step 2's opening read is fixed context too.
    expect(both.fixed_context_eur).toBeCloseTo((one.fixed_context_eur ?? 0) * 2, 5);
    expect(both.calls?.filter((c) => c.component === 'exploration')).toHaveLength(2);
  });

  it('a step reached after an unreached one still opens its own session', () => {
    const run = cost([{ n: 1, not_reached: true }, step(2, 4)]);
    expect(attributeRun(run, 'claude-code', () => claude).fixed_context_eur).toBeGreaterThan(0);
  });

  it('a later step whose transcript carries no session start gets no fixed context', () => {
    const run = cost([step(1, 4), step(2, 4)]);
    const resumed = claude.slice(1);
    const a = attributeRun(run, 'claude-code', (n) => (n === 1 ? claude : resumed));
    const only = attributeRun(run, 'claude-code', (n) => (n === 1 ? claude : undefined));
    expect(a.fixed_context_eur).toBeCloseTo(only.fixed_context_eur ?? 0, 5);
  });
});
