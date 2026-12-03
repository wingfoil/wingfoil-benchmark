// task-173 review F4: a step-of arm reads its base arm's `harnesses` entry and scenario configuration, in every place
// that keys by arm, not only in the loader. The step arm's name differs from its base's, so that each place is seen to
// key by the base and not by the name.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';

import { loadArm } from '../../../src/arms/index.js';
import { baseArmOf, eligibilityIssues, harnessCoverage, registryPinIssues } from '../../../src/core/index.js';
import type { Arm, DockerPort, GitPort, Scenario } from '../../../src/core/index.js';
import { harnessKey } from '../../../src/results/index.js';
import { checkCampaign } from '../../../src/runner/campaign.js';
import { checkConfigure } from '../../../src/runner/configure.js';
import { prepareProjectRules } from '../../../src/runner/project-rules.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { configureRepo } from '../../support/configure-fixture.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const pin = { tool: 'wingfoil', version: 'v0.3.2' };

/** The repository's wingfoil and wingfoil-runner arms, loaded. */
function stepArm(): Arm {
  const loaded = loadArm(repoPath('arms'), 'wingfoil-runner');
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  return loaded.value;
}

const copyArm = (root: string, arm: string) =>
  cpSync(repoPath(`arms/${arm}`), join(root, 'arms', arm), { recursive: true });

describe('the arm whose harness entry and scenario configuration a step-of arm reads (task-173 review F4)', () => {
  it('is its base arm', () => {
    expect(baseArmOf(stepArm())).toBe('wingfoil');
  });

  it('is the entry harness coverage requires, and the only one: an own entry is refused', () => {
    // A step-of arm with no workflow runner of its own (task-185 gives the repository's one, with its entry).
    const arms = [{ name: 'wingfoil-runner', requires: 'wingfoil', stepOf: 'wingfoil' }];
    expect(harnessCoverage({ harnesses: { wingfoil: pin } }, arms)).toEqual([]);
    expect(harnessCoverage({ harnesses: {} }, arms)).toEqual([
      {
        path: 'harnesses.wingfoil',
        message: "is required: the arm wingfoil-runner requires the harness 'wingfoil'",
      },
    ]);
    expect(harnessCoverage({ harnesses: { wingfoil: pin, 'wingfoil-runner': pin } }, arms)).toEqual([
      {
        path: 'harnesses.wingfoil-runner',
        message: "must not be set: a step-of arm shares its base arm's entry, harnesses.wingfoil",
      },
    ]);
  });

  it('is the entry the registry-pin and eligibility checks read', () => {
    const arms = [{ name: 'openspec-step', requires: 'openspec', stepOf: 'openspec' }];
    const harnesses = { openspec: { tool: 'openspec', version: 'latest' } };
    expect(registryPinIssues(harnesses, arms).map((issue) => issue.path)).toEqual([
      'harnesses.openspec.version',
    ]);
    expect(eligibilityIssues(harnesses, arms, undefined)).toHaveLength(1);
  });

  it('is the entry a dry run of it, and its expected cost, are keyed on', () => {
    expect(harnessKey({ wingfoil: pin }, [stepArm()], 'wingfoil-runner')).toEqual({
      harness: { tool: 'wingfoil', pin: { version: 'v0.3.2' } },
    });
  });

  it('lets a campaign run it without its base arm, on harnesses.<base> (validate)', () => {
    const { root, file } = writeRepo(
      {
        ...completeCampaignYaml(),
        harnesses: {
          wingfoil: { tool: 'wingfoil', version: '3df305e' },
          // The workflow runner the arm declares, pinned under its own name (task-185).
          'wingfoil-runner': { tool: 'wingfoil-runner', version: '1.2.11', commit: 'a'.repeat(40) },
        },
        arms: ['baseline', 'wingfoil-runner'],
        scenarios: [{ id: 'S1', version: '1.0' }],
        repetitions: { S1: 1 },
        models: { default: 'claude-sonnet-5' },
      },
      ['S1@1.0'],
    );
    for (const arm of ['wingfoil', 'wingfoil-runner']) {
      // The fixture's stand-in of an unknown arm is replaced by the repository's.
      cpSync(repoPath(`arms/${arm}`), join(root, 'arms', arm), { recursive: true, force: true });
    }
    const checked = checkCampaign(file);
    expect(checked.ok ? [] : checked.issues).toEqual([]);
  });

  it('is not run on a scenario with a separate approver, which its wrapper cannot speak as (task-185)', () => {
    const { root, file } = writeRepo(
      {
        ...completeCampaignYaml(),
        harnesses: {
          wingfoil: { tool: 'wingfoil', version: '3df305e' },
          'wingfoil-runner': { tool: 'wingfoil-runner', version: '1.2.11', commit: 'a'.repeat(40) },
        },
        arms: ['baseline', 'wingfoil-runner'],
        scenarios: [{ id: 'S1', version: '1.0' }],
        repetitions: { S1: 1 },
        models: { default: 'claude-sonnet-5' },
      },
      ['S1@1.0'],
    );
    for (const arm of ['wingfoil', 'wingfoil-runner']) {
      cpSync(repoPath(`arms/${arm}`), join(root, 'arms', arm), { recursive: true, force: true });
    }
    const spec = join(root, 'scenarios', 'S1', '1.0', 'scenario.yaml');
    writeFileSync(
      spec,
      stringify({
        ...(parse(readFileSync(spec, 'utf8')) as Record<string, unknown>),
        approver: { name: 'Dana Okafor', email: 'dana@example.org' },
      }),
    );

    const checked = checkCampaign(file);

    expect(checked.ok ? [] : checked.issues).toEqual([
      {
        path: 'arms',
        message:
          'includes wingfoil-runner, whose steps a workflow runner launches, and S1@1.0, which has a separate ' +
          "approver: the runner's gates are ruled by the Benchmark's fixed approver alone",
      },
    ]);
  });

  it('is refused as the base of a configured arm, and for a configuring session', () => {
    const root = tempDir('bench-step-keys-');
    for (const arm of ['wingfoil', 'wingfoil-runner']) copyArm(root, arm);
    mkdirSync(join(root, 'arms', 'wingfoil-runner-configured'));
    writeFileSync(
      join(root, 'arms', 'wingfoil-runner-configured', 'arm.yaml'),
      'name: wingfoil-runner-configured\nconfigured_of: wingfoil-runner\n',
    );
    const configured = loadArm(join(root, 'arms'), 'wingfoil-runner-configured');
    expect(configured.ok ? [] : configured.issues).toEqual([
      { path: 'configured_of', message: "'wingfoil-runner' is a step-of arm: name its harness arm" },
    ]);

    const repo = configureRepo(['S1@1.1'], ['wingfoil']);
    copyArm(repo, 'wingfoil-runner');
    const checked = checkConfigure(
      { id: 'S1', version: '1.1', arm: 'wingfoil-runner', replace: false },
      repo,
    );
    expect(checked.ok ? [] : checked.issues).toEqual([
      {
        path: '--arm',
        message: 'wingfoil-runner is a step-of arm: configure its harness arm, wingfoil',
      },
    ]);
  });

  it("is named by the step arm's name, <base>-<step>, which readers of names key on", () => {
    const root = tempDir('bench-step-names-');
    copyArm(root, 'wingfoil');
    const dir = join(root, 'arms', 'runner');
    mkdirSync(dir);
    writeFileSync(join(dir, 'arm.yaml'), 'name: runner\nstep_of: wingfoil\nsetup: setup.sh\nmanual: m.md\n');
    writeFileSync(join(dir, 'setup.sh'), '');
    writeFileSync(join(dir, 'm.md'), '');
    const loaded = loadArm(join(root, 'arms'), 'runner');
    expect(loaded.ok ? [] : loaded.issues).toEqual([
      {
        path: 'step_of',
        message: "'wingfoil' is not the base its name says: runner must start with wingfoil-",
      },
    ]);
  });

  it("gives a docs control's snapshot of it the base arm's directory beside its own", async () => {
    const results = tempDir('bench-step-snapshot-');
    const seen: boolean[] = [];
    const docker = {
      runOnce: (request: { mount: { source: string } }) => {
        seen.push(existsSync(join(request.mount.source, 'arm', 'wingfoil', 'prelude.sh')));
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    } as unknown as DockerPort;
    const done = () => Promise.resolve();
    const git = { init: done, configureIdentity: done, commitAll: done } as unknown as GitPort;
    const installed = join(results, 'harness.tgz');
    writeFileSync(installed, '');
    const source = stepArm();
    const control: Arm = {
      name: 'baseline-docs',
      dir: results,
      setup: 'setup.sh',
      setupPath: join(results, 'setup.sh'),
      manualPath: join(results, 'manual.md'),
      provides: {},
      docsOf: source.name,
    };
    await prepareProjectRules(
      {
        id: 'abcdef012345',
        arms: [source, control],
        scenarios: [{ id: 'S1', version: '1.0', armDirs: {}, configurations: {} } as unknown as Scenario],
      },
      new Map([['wingfoil', { installed } as never]]),
      results,
      { docker, git },
    );
    expect(seen).toEqual([true]);
  });
});
