// task-185 AC4: the dry run of the wingfoil-runner arm's setup and of the external runner in the run's image, offline
// once built, with task-172's scripted fake as `claude`. No model is called and nothing is spent. WingFoil comes from
// the registry at the arm's version, so that no clone is needed; the runner's harness is built from this repository.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { loadArm } from '../../src/arms/index.js';
import { dockerCli, gitCli, systemProcess } from '../../src/core/index.js';
import { prepareHarnesses } from '../../src/runner/harness.js';
import { hostUser } from '../../src/runner/identity.js';
import { buildRunImage, executeSetup, openContainer } from '../../src/runner/run.js';
import { loadScenario, prepareWorkspace } from '../../src/scenario/index.js';
import { repoPath } from '../support/paths.js';
import { tempDir } from '../support/scenario-fixture.js';

const IMAGE = `bench-runner-dry-run:${process.pid}`;
const NAME = `bench-runner-dry-run-${process.pid}`;

const docker = dockerCli(systemProcess);
const git = gitCli(systemProcess);
const options = { docker, git, agent: undefined as never };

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

describe('the wingfoil-runner arm in a real container (task-185 AC4)', () => {
  let container = '';

  afterAll(() => {
    if (container !== '') execFileSync('docker', ['rm', '--force', container], { stdio: 'ignore' });
    execFileSync('docker', ['image', 'rm', '--force', IMAGE], { stdio: 'ignore' });
  });

  it('sets up the arm, and its runner starts the first request', async () => {
    const root = tempDir('bench-runner-docker-');
    await buildRunImage(IMAGE, { name: 'fake', version: '1.0.0' }, options);
    const arm = loadArm(repoPath('arms'), 'wingfoil-runner');
    if (!arm.ok) throw new Error(JSON.stringify(arm.issues));
    const scenario = loadScenario(repoPath('scenarios'), 'S1', '1.1');
    if (!scenario.ok) throw new Error(JSON.stringify(scenario.issues));
    const head = execFileSync('git', ['-C', repoPath('.'), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const harnesses = await prepareHarnesses(
      {
        id: IMAGE,
        repoRoot: root,
        arms: [{ ...arm.value, requires: undefined } as never],
        harnesses: { 'wingfoil-runner': { tool: 'wingfoil-runner', version: '1.2.11', commit: head } },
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
    expect({ code: setup.code, log }).toEqual({ code: undefined, log: expect.stringContaining('setup done') });

    // The scripted fake as `claude`, and the requests: S1's step prompts, in order.
    for (const [file, name] of [
      ['fake-claude.mjs', 'fake-claude.mjs'],
      ['fake-script.json', 'fake-script.json'],
      ['subagent-session.json', 'subagent-session.json'],
    ]) {
      await docker.copyTo(container, repoPath(`spikes/task-172/stage2/${file}`), `/home/node/${name}`);
    }
    const shim = join(root, 'claude');
    writeFileSync(shim, '#!/bin/sh\nexec node /home/node/fake-claude.mjs "$@"\n', { mode: 0o755 });
    await docker.copyTo(container, shim, '/home/node/.local/bin/claude');
    const requests = join(root, 'requests');
    mkdirSync(requests);
    for (const step of scenario.value.steps) {
      writeFileSync(join(requests, `${String(step.n).padStart(2, '0')}.md`), readFileSync(step.promptPath));
    }
    await docker.copyTo(container, requests, '/home/node/requests');

    const sh = (command: string) =>
      docker.exec(container, [
        'sh',
        '-c',
        `export WINGFOIL_RUNNER_CONTAINER=1 WINGFOIL_RUNNER_STATE=/home/node/runner-state ` +
          `FAKE_CLAUDE_SCRIPT=/home/node/fake-script.json; mkdir -p /home/node/runner-state /home/node/records; ${command}`,
      ]);
    const run = 'cd /home/node/runner-home && node scripts/runner/run.mjs --container --line trunk --record-dir /home/node/records';
    for (const command of [
      `${run} --doctor`,
      `${run} --requests /home/node/requests --until-idle`,
      `cat /home/node/records/waiting.json`,
      `${run} --requests /home/node/requests --until-idle`,
      `cat /home/node/records/waiting.json`,
      'ls /home/node/records; cd /workspace && git log --format="%h %an: %s" | head -n 30; wingfoil workflow next | head -n 40',
    ]) {
      const result = await sh(command);
      process.stdout.write(`\n=== ${command}\nexit ${result.code}\n${result.stdout}\n${result.stderr}\n`);
      // Red: the runner starts from the home the arm's setup made, and serves the first request.
      if (command.endsWith('--until-idle')) expect(result.stderr).not.toContain('Error');
    }
  });
});
