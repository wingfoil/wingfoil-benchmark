// task-185 (AC2 to AC4): the wingfoil-runner arm's setup and the external runner in the run's image, offline once built,
// with task-172's scripted fake as `claude`. No model is called and nothing is spent. WingFoil comes from the registry at
// the arm's version, so that no clone is needed; the runner's harness is built from this repository, at the last commit
// whose scripts/runner/ is the version the arm pins (task-189: the repository's own runner moved past it).
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { loadArm } from '../../src/arms/index.js';
import { approverPolicy, dockerCli, gitCli, systemProcess } from '../../src/core/index.js';
import type { ApproverPolicy } from '../../src/core/index.js';
import { readStepLaunches } from '../../src/results/index.js';
import { prepareHarnesses } from '../../src/runner/harness.js';
import { hostUser } from '../../src/runner/identity.js';
import { buildRunImage, executeSetup, openContainer } from '../../src/runner/run.js';
import { executeWorkflow } from '../../src/runner/workflow-run.js';
import { loadScenario, prepareWorkspace } from '../../src/scenario/index.js';
import { repoPath } from '../support/paths.js';
import { tempDir } from '../support/scenario-fixture.js';

const IMAGE = `bench-runner-dry-run:${process.pid}`;
// Not the runner's own `bench-` prefix: the docker test files run side by side, and run.test.ts checks that a scoring
// leaves no container of that prefix behind.
const NAME = `wfb-test-runner-dry-run-${process.pid}`;

const docker = dockerCli(systemProcess);
const git = gitCli(systemProcess);
const options = {
  docker,
  git,
  agent: undefined as never,
  containerEnv: { FAKE_CLAUDE_SCRIPT: '/home/node/fake-script.json' },
};

/** The runner version the arm pins (arms/wingfoil-runner/setup.sh RUNNER_TAG). */
const ARM_RUNNER = 'runner-1.2.16';

/**
 * The newest commit of this repository whose scripts/runner/VERSION is `version`: HEAD while the repository's own
 * runner is the arm's (at 1.2.16 it is: task-192 brought the repository's runner to the arm's version, so HEAD and
 * e4545ea0 hold the same runner files), else the parent of the commit that moved it on.
 */
function lastCommitAtRunner(version: string): string {
  const run = (args: string[]): string =>
    execFileSync('git', ['-C', repoPath('.'), ...args], { encoding: 'utf8' }).trim();
  const at = (commit: string): string => {
    try {
      return run(['show', `${commit}:scripts/runner/VERSION`]);
    } catch {
      return '';
    }
  };
  if (at('HEAD') === version) return run(['rev-parse', 'HEAD']);
  for (const commit of run(['log', '--format=%H', '--', 'scripts/runner/VERSION']).split('\n')) {
    if (at(commit) !== version && at(`${commit}^`) === version) return run(['rev-parse', `${commit}^`]);
  }
  throw new Error(`no commit of this repository has scripts/runner/VERSION ${version}`);
}

/** WingFoil 0.3.2 from the registry in the layout the base arm's prelude unpacks. */
async function wingfoilArtefact(): Promise<string> {
  const build = tempDir('bench-runner-wingfoil-');
  const script = [
    'set -euo pipefail',
    'export HOME=/build/home; mkdir -p /build/home /build/install',
    'cd /build && npm pack --silent wingfoil@0.3.2',
    'tar -xzf wingfoil-0.3.2.tgz -C install && mv install/package install/wingfoil',
    'cd install/wingfoil && npm install --omit=dev --ignore-scripts --no-audit --no-fund',
    'echo registry-0.3.2 > .wingfoil-commit',
    'tar -czf /build/installed.tgz -C /build/install wingfoil',
  ].join('\n');
  const built = await docker.runOnce({
    image: IMAGE,
    user: hostUser(),
    mount: { source: build, target: '/build' },
    command: ['bash', '-c', script],
  });
  if (built.code !== 0) throw new Error(built.stderr);
  return join(build, 'installed.tgz');
}

describe('the wingfoil-runner arm in a real container (task-185)', () => {
  let container = '';

  afterAll(() => {
    if (container !== '') execFileSync('docker', ['rm', '--force', container], { stdio: 'ignore' });
    execFileSync('docker', ['image', 'rm', '--force', IMAGE], { stdio: 'ignore' });
  });

  it("sets up the arm, and its runner serves the scenario's requests to idle", async () => {
    const root = tempDir('bench-runner-docker-');
    await buildRunImage(IMAGE, { name: 'fake', version: '1.0.0' }, options);
    const arm = loadArm(repoPath('arms'), 'wingfoil-runner');
    if (!arm.ok) throw new Error(JSON.stringify(arm.issues));
    const scenario = loadScenario(repoPath('scenarios'), 'S1', '1.1');
    if (!scenario.ok) throw new Error(JSON.stringify(scenario.issues));
    const setupPin = readFileSync(repoPath('arms', 'wingfoil-runner', 'setup.sh'), 'utf8');
    expect(setupPin, 'the arm still pins the runner this test builds').toContain(`RUNNER_TAG=${ARM_RUNNER}`);
    const head = lastCommitAtRunner(ARM_RUNNER.slice('runner-'.length));
    const harnesses = await prepareHarnesses(
      {
        id: IMAGE,
        repoRoot: root,
        arms: [{ ...arm.value, requires: undefined } as never],
        harnesses: { 'wingfoil-runner': { tool: 'wingfoil-runner', version: '1.2.16', commit: head } },
      },
      { docker, git, harnessSources: { 'wingfoil-runner': repoPath('.') } },
    );
    const wingfoil = await wingfoilArtefact();

    const workspace = join(root, 'workspace');
    await prepareWorkspace(workspace, scenario.value, git);
    chmodSync(root, 0o755);
    const outputDir = join(root, 'output');
    mkdirSync(outputDir);
    container = await openContainer(
      { image: IMAGE, name: NAME, workspace, arm: arm.value, agentName: 'fake', mcp: true },
      options,
      (made) => {
        container = made;
      },
    );
    const setup = await executeSetup(
      arm.value,
      {
        container,
        workspace,
        outputDir,
        seedTree: await git.tree(workspace, 'HEAD'),
        harness: wingfoil,
        runnerHarness: harnesses.get('wingfoil-runner')?.installed as string,
        scenarioDir: scenario.value.armDirs['wingfoil'],
        manualFile: 'CLAUDE.md',
        agent: { name: 'Benchmark Approver', email: 'approver@benchmark.localhost' },
      },
      options,
    );
    const log = readFileSync(join(outputDir, 'setup', 'log.txt'), 'utf8');
    expect({ code: setup.code, log }).toEqual({
      code: undefined,
      log: expect.stringContaining('setup done'),
    });

    // The scripted fake as `claude`.
    for (const [file, name] of [
      [repoPath('spikes/task-172/stage2/fake-claude.mjs'), 'fake-claude.mjs'],
      [repoPath('spikes/task-172/stage2/subagent-session.json'), 'subagent-session.json'],
      [repoPath('test/fixtures/fake-script-workflow-runner.json'), 'fake-script.json'],
    ] as const) {
      await docker.copyTo(container, file, `/home/node/${name}`);
    }
    const shim = join(root, 'claude');
    writeFileSync(shim, '#!/bin/sh\nexec node /home/node/fake-claude.mjs "$@"\n', { mode: 0o755 });
    await docker.copyTo(container, shim, '/home/node/.local/bin/claude');

    const ran = await executeWorkflow(
      {
        container,
        workspace,
        outputDir,
        scenario: scenario.value,
        model: 'fake-model',
        pins: {
          agent: { name: 'fake', version: '1.0.0' },
          caps: { step_time_s: 600, step_tokens: 10_000_000, run_cost_eur: 5 },
          currency: { usd_to_eur: 1 },
        },
        policy: approverPolicy('v5') as ApproverPolicy,
        previousTree: setup.tree as string,
        previousCommit: setup.commit as string,
      },
      options,
    );

    expect({ outcome: ran.outcome, error: ran.error }).toEqual({ outcome: 'completed', error: undefined });
    expect(ran.steps.map((step) => step.n)).toEqual(scenario.value.steps.map((step) => step.n));
    for (const step of ran.steps) {
      const launches = readStepLaunches(outputDir, step.n);
      if (!launches.ok) throw new Error(JSON.stringify(launches.issues));
      // Each request: its instance's launches, the gates ruled as approvals, and its own change.
      expect(launches.value?.map((launch) => launch.step)).toEqual(
        expect.arrayContaining(['sw-life-cycle.inception', 'kanban-delivery.build']),
      );
      expect(step.interventions.length).toBeGreaterThan(0);
      expect(step.usage.inputTokens).toBeGreaterThan(0);
      expect(Object.keys(step.models ?? {})).toContain('claude-haiku-5-5');
      const patch = readFileSync(
        join(outputDir, 'steps', String(step.n).padStart(2, '0'), 'diff.patch'),
        'utf8',
      );
      expect(patch).toContain('src/index.ts');
    }
  });
});
