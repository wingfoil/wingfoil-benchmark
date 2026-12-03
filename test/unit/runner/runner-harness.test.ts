// task-185 (AC1, REQ-FMT-12, REQ-FMT-13): the harness archive of the external workflow runner, built from a pinned
// commit, and copied into the container before the arm's setup.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadArm } from '../../../src/arms/load.js';
import { harnessCoverage } from '../../../src/core/index.js';
import type { RunOnceRequest } from '../../../src/core/index.js';
import { prepareHarnesses } from '../../../src/runner/harness.js';
import { executeSetup } from '../../../src/runner/run.js';
import { doubles } from '../../support/runner-doubles.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const SHA = 'a'.repeat(40);
const PIN = { tool: 'wingfoil-runner', version: '1.2.11', commit: SHA };
const WINGFOIL = { tool: 'wingfoil', version: '0.3.2' };

function arm(name: string) {
  const loaded = loadArm(repoPath('arms'), name);
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  return loaded.value;
}

function build(request: RunOnceRequest): void {
  mkdirSync(join(request.mount.source, 'out'), { recursive: true });
  const runner = request.command.join(' ').includes('MANIFEST.sha256');
  writeFileSync(join(request.mount.source, 'out', runner ? 'wingfoil-runner.tgz' : 'wingfoil.tgz'), 'p');
  writeFileSync(join(request.mount.source, 'out', 'installed.tgz'), 'installed');
}

describe('the runner harness of a step-of arm (task-185 AC1)', () => {
  it('is declared by the arm, whose WingFoil pin stays the base arm’s', () => {
    expect(arm('wingfoil-runner').workflowRunner).toBe('wingfoil-runner');
    expect(arm('wingfoil-runner').requires).toBe('wingfoil');
    expect(arm('wingfoil').workflowRunner).toBeUndefined();
  });

  it('is pinned under harnesses.wingfoil-runner, required and of that tool', () => {
    const arms = [arm('wingfoil-runner')];
    expect(harnessCoverage({ harnesses: { wingfoil: WINGFOIL, 'wingfoil-runner': PIN } }, arms)).toEqual([]);
    expect(harnessCoverage({ harnesses: { wingfoil: WINGFOIL } }, arms)).toEqual([
      {
        path: 'harnesses.wingfoil-runner',
        message: "is required: the arm wingfoil-runner runs the workflow runner 'wingfoil-runner'",
      },
    ]);
    expect(harnessCoverage({ harnesses: { wingfoil: WINGFOIL, 'wingfoil-runner': WINGFOIL } }, arms)).toEqual(
      [
        {
          path: 'harnesses.wingfoil-runner.tool',
          message: "is 'wingfoil', but the arm wingfoil-runner runs the workflow runner 'wingfoil-runner'",
        },
      ],
    );
  });

  it('is built from the pinned commit of the Benchmark’s own repository, with the manifest’s files', async () => {
    const root = tempDir('bench-runner-harness-');
    const p = doubles({ onRunOnce: build });

    const artefacts = await prepareHarnesses(
      {
        id: 'img',
        repoRoot: root,
        arms: [arm('wingfoil-runner')],
        harnesses: { wingfoil: WINGFOIL, 'wingfoil-runner': PIN },
      },
      { ...p, harnessSources: { wingfoil: '/clones/wingfoil' } },
    );

    expect(p.recorded.gitCalls).toContain(`archive ${root} ${SHA}`);
    const script = p.recorded.runOnce.at(-1)?.command.join('\n') ?? '';
    expect(script).toContain('scripts/runner/MANIFEST.sha256');
    expect(script).toContain('.wingfoil/agents/custom');
    expect(script).toContain('manifest.mjs" --digest');
    expect(script).toContain('js-yaml@');
    expect(artefacts.get('wingfoil-runner')).toMatchObject({
      tool: 'wingfoil-runner',
      version: '1.2.11',
      commit: SHA,
      installed: join(root, '.cache', 'harnesses', 'wingfoil-runner', SHA, 'installed.tgz'),
    });
  });

  it('reaches the container as ~/runner-harness.tgz before the setup, beside the WingFoil under test', async () => {
    const out = tempDir('bench-runner-setup-');
    const workspace = join(out, 'workspace');
    mkdirSync(workspace);
    const copiesAtSetup: string[] = [];
    const p = doubles({
      execResultOf: (command) => {
        if (command[0] === 'bash') copiesAtSetup.push(...p.recorded.copies);
        return undefined;
      },
    });
    const context = {
      container: 'container-1',
      workspace,
      outputDir: join(out, 'output'),
      seedTree: 'seed',
      harness: '/cache/wingfoil.tgz',
      manualFile: 'CLAUDE.md',
      agent: { name: 'A', email: 'a@benchmark.localhost' },
    };

    await executeSetup(
      arm('wingfoil-runner'),
      { ...context, runnerHarness: '/cache/runner.tgz' },
      {
        ...p,
      },
    );

    expect(copiesAtSetup).toContain('/cache/runner.tgz -> container-1:/home/node/runner-harness.tgz');
    expect(copiesAtSetup).toContain('/cache/wingfoil.tgz -> container-1:/home/node/harness.tgz');
  });
});
