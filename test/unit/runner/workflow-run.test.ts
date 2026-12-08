// task-185 (AC2, AC3; REQ-RUN-17, REQ-FMT-06): an arm whose steps an external workflow runner launches. The container is a
// double that answers as the runner does: an exit code, waiting.json, the launch records.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { approverPolicy, replyFor } from '../../../src/core/approver.js';
import type { ApproverPolicy } from '../../../src/core/approver.js';
import type { ProcessResult, Scenario } from '../../../src/core/index.js';
import { readStepLaunches, writeStepLaunches } from '../../../src/results/index.js';
import { executeWorkflow } from '../../../src/runner/workflow-run.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';
import {
  decision,
  gate,
  GATE,
  OPEN,
  runnerDoubles,
  SERVED,
  waiting,
} from '../../support/workflow-runner-fixture.js';
import type { Round } from '../../support/workflow-runner-fixture.js';

const V5 = approverPolicy('v5') as ApproverPolicy;

function setting(
  rounds: readonly Round[],
  extra: { wrapper?: ProcessResult | 'arm'; cap?: number; policy?: ApproverPolicy } = {},
) {
  const out = tempDir('bench-workflow-');
  const prompts = join(out, 'prompts');
  mkdirSync(prompts);
  for (const n of [1, 2]) writeFileSync(join(prompts, `${n}.md`), `request ${n}\n`);
  const p = runnerDoubles(rounds, extra);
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
    policy: extra.policy ?? V5,
    previousTree: 'tree-setup',
    previousCommit: 'commit-setup',
  };
  const run = () => executeWorkflow(context, p);
  const read = (file: string) => readFileSync(join(context.outputDir, 'steps', file), 'utf8');
  const commands = () => p.recorded.execs.map((exec) => exec.command.join(' '));
  return { p, run, read, commands, context, prompts };
}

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

describe('the decisions of a run, answered as step A’s questions are (task-191, bug-063)', () => {
  const asks = (item: unknown, request = 1): Round => ({
    code: 12,
    launches: request === 1 ? 2 : 3,
    waiting: waiting(false, request, [item]),
  });
  const served: Round = { code: 0, launches: 3, waiting: waiting(true, null) };
  const given = (ran: { steps: readonly { interventions: readonly { kind: string }[] }[] }) =>
    ran.steps.map((step) => step.interventions.map((one) => one.kind));

  it('records each decision the wrapper ruled as a question with its reply, beside the approvals', async () => {
    const s = setting([asks(gate('N-001')), asks(decision('N-002')), served], { wrapper: 'arm' });

    const ran = await s.run();

    expect(ran.outcome).toBe('completed');
    expect(ran.steps[0]?.interventions).toEqual([
      {
        step: 1,
        kind: 'approval',
        reply: "Approved by the Benchmark's fixed approver (container run): a gate waits",
      },
      { step: 1, kind: 'question', reply: V5.replies.question },
    ]);
  });

  it('answers with the question reply of the pinned policy, the one step A sends', async () => {
    const stepA = replyFor(V5, 'question', undefined, 0);
    const other = 'Another "fixed" reply.';
    const changed = { ...V5, replies: { ...V5.replies, question: other } };

    for (const [policy, reply] of [
      [V5, stepA],
      [changed, other],
    ] as const) {
      const ran = await setting([asks(decision('N-001')), served], { wrapper: 'arm', policy }).run();
      expect(ran.steps[0]?.interventions).toEqual([{ step: 1, kind: 'question', reply }]);
    }
    expect(readFileSync(repoPath('arms/wingfoil-runner/gate-wrapper.mjs'), 'utf8')).not.toContain(stepA);
  });

  it('leaves the decision past the policy’s cap to the caller, so questions cannot loop', async () => {
    const s = setting([asks(decision('N-001'))], { wrapper: 'arm' });

    const ran = await s.run();

    expect(ran.outcome).toBe('failed');
    expect(ran.error).toContain('ended with exit 3');
    expect(ran.error).toContain('left to the caller: N-001 (decision)');
    expect(given(ran)).toEqual([['question', 'question', 'question']]);
    const calls = s.commands().filter((command) => command.includes('run.mjs'));
    expect(calls).toHaveLength(V5.maxInterventions + 1);
  });

  it('counts a request’s approvals against the cap too, and still rules a gate past it', async () => {
    const policy = { ...V5, maxInterventions: 2 };
    const rounds = [asks(gate('N-001')), asks(gate('N-002')), asks(gate('N-003')), asks(decision('N-004'))];

    const ran = await setting(rounds, { wrapper: 'arm', policy }).run();

    expect(ran.error).toContain('left to the caller: N-004 (decision)');
    expect(given(ran)).toEqual([['approval', 'approval', 'approval']]);
  });

  it('counts the cap per request', async () => {
    const policy = { ...V5, maxInterventions: 1 };
    const rounds = [asks(decision('N-001')), asks(decision('N-002', 2), 2), served];

    const ran = await setting(rounds, { wrapper: 'arm', policy }).run();

    expect(ran.outcome).toBe('completed');
    expect(given(ran)).toEqual([['question'], ['question']]);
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
