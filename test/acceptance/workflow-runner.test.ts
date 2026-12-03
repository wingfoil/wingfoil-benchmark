// The scenarios of runner.feature (task-185, F2.8, REQ-RUN-22): the arm whose steps an external workflow runner
// launches. The runner in the container is a double; the campaign, its records and the pack are the real ones.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { systemProcess } from '../../src/core/index.js';
import { packTranscripts, readStepLaunches } from '../../src/results/index.js';
import { runCampaign } from '../../src/runner/index.js';
import { RUNNER_COMMIT, runnerCampaign, runnerDoubles, SERVED } from '../support/workflow-runner-fixture.js';

describe('runner.feature, the external workflow runner (task-185, F2.8)', () => {
  it("@F2.8 The external workflow runner serves the scenario's requests, its gates ruled and its launches recorded", async () => {
    // Given a campaign that pins the wingfoil-runner arm's WingFoil and its workflow runner
    const { checked, root } = runnerCampaign();
    // And the runner in the container is a double that stops once for a gate and then serves every request
    const ports = runnerDoubles(SERVED);

    // When a run of S1 in the wingfoil-runner arm is executed
    const summary = await runCampaign(checked, {
      ...ports,
      harnessSources: { wingfoil: '/clones/wingfoil' },
    });
    const run = summary.runs.find((one) => one.arm === 'wingfoil-runner');
    if (run === undefined) throw new Error('the wingfoil-runner arm did not run');

    // Then the scenario's step prompts reach the runner as its requests, in order
    const prompts = checked.scenarios[0]?.steps.map((step) => step.promptPath) ?? [];
    expect(ports.recorded.copies.filter((copy) => copy.includes('/runner-requests/'))).toEqual(
      prompts.map((prompt, i) => `${prompt} -> container-2:/home/node/runner-requests/0${i + 1}.md`),
    );
    // And the gate it stops for is ruled by the arm's gate wrapper and recorded as an approval of that request
    const wrapper = ports.recorded.execs.filter((exec) =>
      exec.command.join(' ').includes('gate-wrapper.mjs'),
    );
    expect(wrapper.map((exec) => exec.container)).toEqual(['container-2']);
    expect(run.steps.map((step) => step.interventions.map((one) => [one.step, one.kind]))).toEqual([
      [[1, 'approval']],
      [],
    ]);
    // And each request is recorded as a step, with its launches, usage, transcript, patch and commits
    expect(run.steps.map((step) => step.n)).toEqual([1, 2]);
    for (const [n, launches] of [
      [1, 2],
      [2, 1],
    ] as const) {
      const read = readStepLaunches(run.outputDir, n);
      expect(read.ok && read.value?.length).toBe(launches);
      for (const file of ['usage.json', 'transcript.jsonl', 'diff.patch', 'commits.json']) {
        expect(readFileSync(join(run.outputDir, 'steps', `0${n}`, file), 'utf8'), file).not.toBe('');
      }
    }
    // And the benchmark starts no agent session of its own in the run: the only ones are the baseline's two steps
    expect(ports.recorded.steps).toHaveLength(2);
    expect(ports.recorded.resumes).toEqual([]);
    // And "run.json" records the workflow runner's commit and digests, and the transcripts pack publishes its files
    const record = JSON.parse(readFileSync(join(run.outputDir, 'run.json'), 'utf8')) as {
      workflow_runner: Record<string, string>;
    };
    expect(record.workflow_runner.commit).toBe(RUNNER_COMMIT);
    expect(record.workflow_runner.tarball_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(record.workflow_runner.installed_sha256).toMatch(/^[0-9a-f]{64}$/);
    const execution = `${checked.campaign.id}/${summary.execution}`;
    writeFileSync(
      join(summary.resultsDir, 'aggregate.json'),
      JSON.stringify({
        campaign: checked.campaign.id,
        execution: summary.execution,
        groups: [
          { runs: summary.runs.map((one) => `${execution}/${relative(summary.resultsDir, one.outputDir)}`) },
        ],
        slices: [],
      }),
    );
    const packed = await packTranscripts(root, execution, { process: systemProcess, secrets: [] });
    if (!packed.ok) throw new Error(JSON.stringify(packed.issues));
    const listed = execFileSync('tar', ['-tzf', join(root, packed.value.harnesses?.archive ?? '')], {
      encoding: 'utf8',
    });
    expect(listed).toContain(`wingfoil-runner/${RUNNER_COMMIT}/installed.tgz\n`);
  });
});
