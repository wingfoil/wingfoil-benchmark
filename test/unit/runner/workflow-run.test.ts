// task-185 (AC2, AC3; REQ-RUN-17, REQ-FMT-06): an arm whose steps an external workflow runner launches. The container is a
// double that answers as the runner does: an exit code, waiting.json, the launch records.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ProcessResult, Scenario } from '../../../src/core/index.js';
import { readStepLaunches, writeStepLaunches } from '../../../src/results/index.js';
import { executeWorkflow } from '../../../src/runner/workflow-run.js';
import { doubles } from '../../support/runner-doubles.js';
import { tempDir } from '../../support/scenario-fixture.js';

const OPEN = ['sw-life-cycle-1-plan', 'sw-life-cycle-1-2-plan'] as const;

/** A launch record as the runner writes it (lib.launchRecord). */
function launch(request: number, step: string, session: string, tokens: number, started: number) {
  const instance = OPEN[request - 1] as string;
  return {
    record: {
      id: `${instance}/${step}/1`,
      role: 'developer',
      session,
      notes: `line=trunk started=2026-12-03T10:00:0${started}.000Z`,
    },
    instance,
    step: `kanban-delivery.${step}`,
    request: { index: request, count: 2, set: 'set' },
    exit_status: 0,
    result: 'completed',
    stdout: JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: false,
      num_turns: 1,
      duration_ms: 10,
      total_cost_usd: 0.5,
      session_id: session,
      result: 'RESULT: completed',
      usage: { input_tokens: tokens, output_tokens: 1 },
      modelUsage: {
        'claude-sonnet-5-5': { inputTokens: tokens, outputTokens: 1, costUSD: 0.4 },
        'claude-haiku-5-5': { inputTokens: 2, outputTokens: 0, costUSD: 0.1 },
      },
    }),
    stderr: '',
  };
}

const LAUNCHES = [
  launch(1, 'plan', 's-1', 10, 1),
  launch(1, 'build', 's-2', 20, 2),
  launch(2, 'plan', 's-3', 30, 3),
];

const waiting = (done: boolean, current: number | null, items: unknown[] = []) => ({
  items,
  requests: {
    count: 2,
    started: current ?? 2,
    current: current === null ? null : { index: current, instance: OPEN[current - 1] },
    done,
  },
});

const GATE = { id: 'N-001', kind: 'gate', verified: true, element: `trunk:${OPEN[0]}` };

/** Each call of run.mjs: its exit code, the launches it leaves, and what it says waits. */
interface Round {
  readonly code: number;
  readonly launches: number;
  readonly waiting: ReturnType<typeof waiting>;
}

function setting(rounds: readonly Round[], extra: { wrapper?: ProcessResult; cap?: number } = {}) {
  const out = tempDir('bench-workflow-');
  const prompts = join(out, 'prompts');
  mkdirSync(prompts);
  for (const n of [1, 2]) writeFileSync(join(prompts, `${n}.md`), `request ${n}\n`);
  let round = -1;
  const ran = () => rounds[Math.min(round, rounds.length - 1)] as Round;
  const ok = (stdout: string): ProcessResult => ({ code: 0, stdout, stderr: '' });
  const p = doubles({
    execResultOf: (command) => {
      const text = command.join(' ');
      if (text.includes('scripts/runner/run.mjs')) {
        round += 1;
        return { code: ran().code, stdout: '', stderr: '' };
      }
      if (text.includes('gate-wrapper.mjs')) {
        return (
          extra.wrapper ??
          ok('wrapper: ruling N-001: "node" "gate.mjs" "N-001" "--reason" "Approved by the fixed approver"\n')
        );
      }
      if (command[0] === 'cat') return ok(JSON.stringify(ran().waiting));
      if (command[0] === 'node') return ok(JSON.stringify(LAUNCHES.slice(0, ran().launches)));
      if (command[0] === 'sh') return ok(`{"type":"user","session":"${command.at(-1) ?? ''}"}\n`);
      return ok('');
    },
    // The commits since the setup: the second request's instance is opened by the third.
    messagesOf: () => [
      `wf(plan): add ${OPEN[0]}`,
      'feat: one',
      `wf(plan): add ${OPEN[1]}`,
      'feat: two',
      'step 02',
    ],
    commitsOf: () =>
      ['c1', 'c2', 'c3', 'c4', 'c5'].map((sha) => ({ sha, authorEmail: 'a@x', committerEmail: 'a@x' })),
    patchOf: (_directory, from, to) => `${from}..${to}\n`,
    treeOf: (_directory, ref) => `tree of ${ref}`,
  });
  const context = {
    container: 'container-1',
    workspace: join(out, 'workspace'),
    outputDir: join(out, 'output'),
    scenario: {
      id: 'S1',
      steps: [1, 2].map((n) => ({ n, promptPath: join(prompts, `${n}.md`) })),
    } as unknown as Scenario,
    model: 'fake-model',
    pins: {
      agent: { name: 'fake' as 'fake' | 'claude-code', version: '1.0.0' },
      caps: { step_time_s: 600, step_tokens: 1_000_000, run_cost_eur: extra.cap ?? 100 },
      currency: { usd_to_eur: 1 },
    },
    previousTree: 'tree-setup',
    previousCommit: 'commit-setup',
  };
  const run = () => executeWorkflow(context, p);
  const read = (file: string) => readFileSync(join(context.outputDir, 'steps', file), 'utf8');
  const commands = () => p.recorded.execs.map((exec) => exec.command.join(' '));
  return { p, run, read, commands, context, prompts };
}

// With --until-idle the runner ends a call with exit 0 even when every request is served: it never says 10 then
// (task-185's container run), so served requests with nothing waiting are its idle.
const SERVED: readonly Round[] = [
  { code: 12, launches: 2, waiting: waiting(false, 1, [GATE]) },
  { code: 0, launches: 3, waiting: waiting(true, null) },
];

describe('the run of an arm whose steps a workflow runner launches (task-185 AC2)', () => {
  it('writes the scenario’s prompts, in order, as the requests, and runs run.mjs until its idle', async () => {
    const s = setting(SERVED);

    const ran = await s.run();

    expect(s.p.recorded.copies).toEqual(
      [1, 2].map((n) => `${join(s.prompts, `${n}.md`)} -> container-1:/home/node/runner-requests/0${n}.md`),
    );
    const calls = s.commands().filter((command) => command.includes('run.mjs'));
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call).toContain('WINGFOIL_RUNNER_CONTAINER=1');
      expect(call).toContain('--container --line trunk --record-dir /home/node/runner-records');
      expect(call).toContain('--requests /home/node/runner-requests --until-idle');
    }
    expect(ran.outcome).toBe('completed');
    // No agent session of the Benchmark's own: the runner chooses each step and writes its prompt (dl-021 A).
    expect(s.p.recorded.steps).toEqual([]);
  });

  it('answers exit 12 with the gate wrapper and records each ruled gate as an approval', async () => {
    const s = setting(SERVED);

    const ran = await s.run();

    expect(s.commands().filter((command) => command.includes('gate-wrapper.mjs'))).toHaveLength(1);
    expect(ran.steps.map((step) => step.interventions)).toEqual([
      [{ step: 1, kind: 'approval', reply: 'Approved by the fixed approver' }],
      [],
    ]);
  });

  it.each([
    [{ code: 11, launches: 1, waiting: waiting(false, 1) }, 'run.mjs halted the line (exit 11)'],
    [{ code: 2, launches: 1, waiting: waiting(false, 1) }, 'run.mjs ended with exit 2'],
    [{ code: 10, launches: 1, waiting: waiting(false, 1) }, 'is idle with request 1 of 2 unserved'],
  ])('stops at exit $code, named, keeping what was launched', async (round, error) => {
    const s = setting([round]);

    const ran = await s.run();

    expect(ran.outcome).toBe('failed');
    expect(ran.error).toContain(error);
    expect(ran.steps.map((step) => [step.n, step.outcome])).toEqual([[1, 'failed']]);
  });

  it('goes on while calls that exit 0 bring something, and stops after two that bring nothing', async () => {
    const quiet = { code: 0, launches: 2, waiting: waiting(false, 1) };
    // One quiet call may only close a notice; a second one in a row is the runner standing still.
    const s = setting([{ code: 0, launches: 1, waiting: waiting(false, 1) }, quiet, quiet, quiet]);

    const ran = await s.run();

    expect(ran.error).toContain('is idle with request 1 of 2 unserved');
    expect(s.commands().filter((command) => command.includes('run.mjs'))).toHaveLength(4);
  });

  it('stops when the wrapper leaves an item to its caller', async () => {
    const s = setting([{ code: 12, launches: 1, waiting: waiting(false, 1, [GATE]) }], {
      wrapper: { code: 3, stdout: '', stderr: 'wrapper: left to the caller: N-002 (block): no' },
    });

    const ran = await s.run();

    expect(ran.outcome).toBe('failed');
    expect(ran.error).toContain('left to the caller: N-002');
    expect(s.commands().filter((command) => command.includes('run.mjs'))).toHaveLength(1);
  });

  it('stops at the time cap and at the run’s cost cap', async () => {
    const timed = await setting([{ code: 124, launches: 1, waiting: waiting(false, 1) }]).run();
    expect([timed.outcome, timed.steps[0]?.outcome]).toEqual(['cap reached', 'time cap reached']);

    const spent = setting([{ code: 0, launches: 2, waiting: waiting(false, 1) }], { cap: 0.75 });
    const capped = await spent.run();
    expect([capped.outcome, capped.steps[0]?.outcome]).toEqual(['cap reached', 'cap reached']);
    expect(spent.commands().filter((command) => command.includes('run.mjs'))).toHaveLength(1);
  });

  it('refuses a model its adapter would not launch', async () => {
    const s = setting(SERVED);
    const context = {
      ...s.context,
      model: 'claude-opus-5',
      pins: { ...s.context.pins, agent: { name: 'claude-code' as const, version: '2.1.322' } },
    };

    await expect(executeWorkflow(context, s.p)).rejects.toThrow(
      "the workflow runner's adapter launches claude-sonnet-5-5 with claude-code, not claude-opus-5",
    );
    expect(s.p.recorded.execs).toEqual([]);
  });
});

describe('the records of a launch the Benchmark did not make (task-185 AC3)', () => {
  it('writes each request as a step: usage over its sessions, subagents’ models, transcript, patch, commits', async () => {
    const s = setting(SERVED);

    const ran = await s.run();

    expect(ran.steps.map((step) => [step.n, step.sessionId, step.outcome])).toEqual([
      [1, 's-1', 'completed'],
      [2, 's-3', 'completed'],
    ]);
    // Two sessions, every model of each: 10 + 20 on the main model, 2 + 2 on the subagent's.
    expect(JSON.parse(s.read('01/usage.json'))).toMatchObject({ inputTokens: 34, costUsd: 1, turns: 2 });
    expect(ran.steps[0]?.models).toMatchObject({
      'claude-sonnet-5-5': { inputTokens: 30 },
      'claude-haiku-5-5': { inputTokens: 4 },
    });
    // The session's own file in the container, then the launch's result.
    const transcript = s.read('01/transcript.jsonl').split('\n').filter(Boolean);
    expect(transcript).toHaveLength(4);
    expect(transcript[0]).toBe('{"type":"user","session":"s-1"}');
    // Cut at the commit that opens the next request's instance.
    expect(s.read('01/diff.patch')).toBe('tree-setup..tree of c3^\n');
    expect(s.read('02/diff.patch')).toBe('tree of c3^..tree of HEAD\n');
    expect(JSON.parse(s.read('01/commits.json'))).toMatchObject({
      messages: [`wf(plan): add ${OPEN[0]}`, 'feat: one'],
      commits: [{ sha: 'c1' }, { sha: 'c2' }],
    });
    expect(JSON.parse(s.read('02/commits.json'))).toMatchObject({
      commits: [{ sha: 'c3' }, { sha: 'c4' }, { sha: 'c5' }],
    });
  });

  it('lists the launches of each request, readable by their reader', async () => {
    const s = setting(SERVED);

    await s.run();

    const read = readStepLaunches(s.context.outputDir, 1);
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    expect(read.value?.map((entry) => [entry.request, entry.step, entry.role, entry.session])).toEqual([
      [1, 'kanban-delivery.plan', 'developer', 's-1'],
      [1, 'kanban-delivery.build', 'developer', 's-2'],
    ]);
    expect(read.value?.[0]).toMatchObject({
      instance: OPEN[0],
      exit_status: 0,
      result: 'completed',
      usage: { costUsd: 0.5 },
      models: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
    });
  });

  it('reads no launches where none were written, and names a record it cannot read', () => {
    const dir = tempDir('bench-launches-');
    expect(readStepLaunches(dir, 1)).toEqual({ ok: true, value: undefined });
    writeStepLaunches(join(dir, 'steps', '01'), []);
    expect(readStepLaunches(dir, 1)).toEqual({ ok: true, value: [] });
    writeFileSync(join(dir, 'steps', '01', 'launches.json'), '{"launches":[{}]}');
    expect(readStepLaunches(dir, 1).ok).toBe(false);
  });
});
