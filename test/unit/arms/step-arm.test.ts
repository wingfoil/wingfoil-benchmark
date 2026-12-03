// task-173 review F2: a step-of arm reuses its base arm's files, resolved by the loader and not copied (as
// `configured_of` does for a configured arm), and its digest covers them.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { armDigest, armDigestOf, loadArm, reusedArmIn } from '../../../src/arms/index.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

function armsRepo(): string {
  const root = tempDir('bench-step-arms-');
  for (const arm of ['wingfoil', 'wingfoil-runner', 'speckit', 'wingfoil-configured'])
    cpSync(repoPath(`arms/${arm}`), join(root, 'arms', arm), { recursive: true });
  return root;
}

const stepArm = (root: string, yaml: string) => {
  rmSync(join(root, 'arms', 'wingfoil-runner', 'arm.yaml'));
  writeFileSync(join(root, 'arms', 'wingfoil-runner', 'arm.yaml'), yaml);
};

const issuesOf = (root: string) => {
  const loaded = loadArm(join(root, 'arms'), 'wingfoil-runner');
  return loaded.ok ? [] : loaded.issues;
};

describe('a step-of arm (task-173, review F2)', () => {
  it("loads with its own setup and manual and its base arm's mcp, verdict hook, tool and places", () => {
    const root = armsRepo();
    const loaded = loadArm(join(root, 'arms'), 'wingfoil-runner');
    const base = loadArm(join(root, 'arms'), 'wingfoil');
    if (!loaded.ok || !base.ok) throw new Error('not loaded');
    expect(loaded.value.stepOf).toBe('wingfoil');
    expect(loaded.value.stepOfDir).toBe(base.value.dir);
    expect(loaded.value.dir).toBe(join(root, 'arms', 'wingfoil-runner'));
    expect(loaded.value.setupPath).toBe(join(root, 'arms', 'wingfoil-runner', 'setup.sh'));
    expect(loaded.value.manualPath).toBe(join(root, 'arms', 'wingfoil-runner', 'manual.md'));
    expect(loaded.value.mcpPath).toBe(base.value.mcpPath);
    // Run from the arm's directory in the container, where the base arm's is copied under its name
    expect(loaded.value.verdictHook).toBe('wingfoil/verdict.sh');
    expect(loaded.value.requires).toBe('wingfoil');
    expect(loaded.value.provides).toEqual(base.value.provides);
    expect(loaded.value.telemetryOff).toEqual(base.value.telemetryOff);
    expect(loaded.value.configuration).toEqual(base.value.configuration);
  });

  it('declares only its name, step_of, setup and manual: every other field is its base’s', () => {
    const root = armsRepo();
    stepArm(
      root,
      'name: wingfoil-runner\nstep_of: wingfoil\nsetup: setup.sh\nmanual: manual.md\nverdict_hook: verdict.sh\nmcp: mcp.json\n',
    );
    expect(issuesOf(root).map((issue) => issue.path)).toEqual(['mcp', 'verdict_hook']);
  });

  it('refuses a base that is missing, itself, a configured arm, a step-of arm, or no harness arm', () => {
    const root = armsRepo();
    const head = 'name: wingfoil-runner\nsetup: setup.sh\nmanual: manual.md\nstep_of: ';
    stepArm(root, `${head}nowhere\n`);
    expect(issuesOf(root)).toEqual([{ path: 'step_of', message: "'nowhere' is not an arm under arms/" }]);
    stepArm(root, `${head}wingfoil-runner\n`);
    expect(issuesOf(root)).toEqual([
      { path: 'step_of', message: "'wingfoil-runner' is not an arm under arms/" },
    ]);
    stepArm(root, `${head}wingfoil-configured\n`);
    expect(issuesOf(root)).toEqual([
      { path: 'step_of', message: "'wingfoil-configured' is a configured arm: name its harness arm" },
    ]);
    mkdirSync(join(root, 'arms', 'baseline'), { recursive: true });
    writeFileSync(
      join(root, 'arms', 'baseline', 'arm.yaml'),
      'name: baseline\nsetup: setup.sh\nmanual: manual.md\n',
    );
    writeFileSync(join(root, 'arms', 'baseline', 'setup.sh'), '');
    writeFileSync(join(root, 'arms', 'baseline', 'manual.md'), '');
    stepArm(root, `${head}baseline\n`);
    expect(issuesOf(root)).toEqual([
      { path: 'step_of', message: "'baseline' is not a harness arm: it requires no tool" },
    ]);
  });

  it("covers its base arm's files in its digest, as a configured arm's", () => {
    const root = armsRepo();
    const before = armDigest(root, 'wingfoil-runner');
    writeFileSync(join(root, 'arms', 'wingfoil', 'verdict.sh'), '# changed\n');
    expect(armDigest(root, 'wingfoil-runner')).not.toBe(before);
    expect(armDigestOf(new Map([['arms/wingfoil-runner/x', 'x']]))).not.toBe(before);
  });

  it('names its base in reusedArmIn, as configuredOfIn names a configured arm’s', () => {
    expect(reusedArmIn('name: a\nstep_of: wingfoil\n')).toBe('wingfoil');
    expect(reusedArmIn('name: a-configured\nconfigured_of: a\n')).toBe('a');
    expect(reusedArmIn('name: a\n')).toBeUndefined();
  });
});
