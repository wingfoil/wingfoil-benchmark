// task-185 review 1, F2 (REQ-RUN-22, REQ-FMT-06): the campaign's run of an arm that runs a workflow runner, from
// runCampaign: the harness it is given, how each end of the runner's loop is recorded, and what the review loop reads.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { approverPolicy } from '../../../src/core/approver.js';
import { runCampaign } from '../../../src/runner/index.js';
import { findingsMessage, reviewerDouble, reviewLoopYaml } from '../../support/review-fixture.js';
import {
  decision,
  RUNNER_COMMIT,
  runnerCampaign,
  runnerDoubles,
  SERVED,
  waiting,
} from '../../support/workflow-runner-fixture.js';
import type { Round } from '../../support/workflow-runner-fixture.js';

/** The campaign run in the baseline arm, then in the wingfoil-runner arm, whose run is returned. */
async function runArm(
  rounds: readonly Round[],
  options: {
    onCall?: (n: number) => void;
    loop?: Record<string, unknown>;
    signal?: AbortSignal;
    wrapper?: 'arm';
  } = {},
) {
  const { checked, root } = runnerCampaign(options.loop === undefined ? {} : { loop: options.loop });
  const ports = runnerDoubles(rounds, {
    ...(options.onCall === undefined ? {} : { onCall: options.onCall }),
    ...(options.wrapper === undefined ? {} : { wrapper: options.wrapper }),
  });
  const reviewer = reviewerDouble(() => findingsMessage());
  const summary = await runCampaign(checked, {
    ...ports,
    harnessSources: { wingfoil: '/clones/wingfoil' },
    reviewer: { agent: reviewer },
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  });
  const run = summary.runs.find((one) => one.arm === 'wingfoil-runner');
  if (run === undefined) throw new Error('the wingfoil-runner arm did not run');
  const read = (file: string) => JSON.parse(readFileSync(join(run.outputDir, file), 'utf8')) as unknown;
  return { run, summary, ports, root, reviewer, read };
}

/** One request served in part, then a call that ends as `last` says. */
const afterOneCall = (last: Round): readonly Round[] => [
  { code: 0, launches: 1, waiting: waiting(false, 1) },
  last,
];

describe('the campaign’s run of an arm that runs a workflow runner (task-185, review 1 F2)', () => {
  it('copies the runner’s harness of the execution into that arm’s container only', async () => {
    const { ports, root } = await runArm(SERVED);

    expect(ports.recorded.copies.filter((copy) => copy.endsWith(':/home/node/runner-harness.tgz'))).toEqual([
      `${join(root, '.cache', 'harnesses', 'wingfoil-runner', RUNNER_COMMIT, 'installed.tgz')}` +
        ' -> container-2:/home/node/runner-harness.tgz',
    ]);
  });

  it('records a completed run: the runner’s steps, its pin, and no failure', async () => {
    const { run, read } = await runArm(SERVED);

    expect([run.outcome, run.failedStep, run.error]).toEqual(['completed', undefined, undefined]);
    const record = read('run.json') as Record<string, unknown> & { steps: unknown[] };
    expect(record).toMatchObject({
      outcome: 'completed',
      harness: { tool: 'wingfoil' },
      workflow_runner: { tool: 'wingfoil-runner', version: '1.2.11', commit: RUNNER_COMMIT },
    });
    expect(record.steps).toMatchObject([
      { n: 1, session: 's-1', outcome: 'completed', interventions: 1 },
      { n: 2, session: 's-3', outcome: 'completed', interventions: 0 },
    ]);
  });

  it('answers a decision with the question reply of the campaign’s pinned policy (task-191)', async () => {
    const rounds = [
      { code: 12, launches: 2, waiting: waiting(false, 1, [decision('N-002')]) },
      { code: 0, launches: 3, waiting: waiting(true, null) },
    ];

    const { run, ports, read } = await runArm(rounds, { wrapper: 'arm' });

    expect(run.outcome).toBe('completed');
    const record = read('run.json') as { approver_policy: string };
    const reply = approverPolicy(record.approver_policy)?.replies.question;
    expect(run.steps[0]?.interventions).toEqual([{ step: 1, kind: 'question', reply }]);
    const wrapper = ports.recorded.execs.find((exec) => exec.command.join(' ').includes('gate-wrapper.mjs'));
    expect(wrapper?.command).toContain(reply);
  });

  it('records a failed run at the request the runner stopped in, its steps kept', async () => {
    const { run, read } = await runArm(afterOneCall({ code: 11, launches: 3, waiting: waiting(false, 2) }));

    expect([run.outcome, run.failedStep]).toEqual(['failed', 2]);
    expect(run.error).toBe('S1 failed at request 2: run.mjs halted the line (exit 11)');
    const record = read('run.json') as { error: string; steps: unknown[]; workflow_runner: unknown };
    expect(record.error).toBe(run.error);
    expect(record.steps).toMatchObject([
      { n: 1, outcome: 'completed' },
      { n: 2, outcome: 'failed' },
    ]);
    expect(record.workflow_runner).toMatchObject({ commit: RUNNER_COMMIT });
  });

  it('records an interrupted run, not a failed one, with what was launched before the interrupt', async () => {
    const controller = new AbortController();
    const { run, summary, ports, read } = await runArm(
      afterOneCall({ code: 0, launches: 2, waiting: waiting(false, 1) }),
      { signal: controller.signal, onCall: (n) => (n === 2 ? controller.abort() : undefined) },
    );

    expect([run.outcome, run.failedStep]).toEqual(['interrupted', undefined]);
    expect(summary.outcome).toBe('interrupted');
    expect((read('run.json') as { steps: unknown[] }).steps).toMatchObject([
      { n: 1, outcome: 'interrupted', cost_reported: false },
    ]);
    expect(ports.recorded.removes).toContain('container-2');
  });

  it('gives the review loop the last request’s tree, and records no loop for a run that did not complete', async () => {
    const completed = await runArm(SERVED, { loop: reviewLoopYaml() });

    // The baseline run's loop first, then this one's: its copy is the tree its last step recorded.
    const exported = completed.ports.recorded.gitCalls.filter((call) =>
      call.startsWith(`export ${completed.run.workspace} `),
    );
    expect(completed.run.steps.at(-1)?.tree).toBe('tree of HEAD');
    expect(exported.at(-1)).toContain(`export ${completed.run.workspace} tree of HEAD `);
    expect(completed.read('review/loop.json')).toMatchObject({ outcome: 'clean' });

    const stopped = await runArm([{ code: 11, launches: 1, waiting: waiting(false, 1) }], {
      loop: reviewLoopYaml(),
    });
    expect(stopped.run.outcome).toBe('failed');
    expect(stopped.read('review/loop.json')).toMatchObject({ outcome: 'no loop' });
  });
});
