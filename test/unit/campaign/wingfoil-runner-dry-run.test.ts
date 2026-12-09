// task-187 (AC1, REQ-RUN-22, REQ-FMT-01): the dry-run profile that pins the wingfoil-runner arm's two harnesses,
// WingFoil and the external runner, the latter at a commit of this repository holding the runner the arm pins.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';

import { checkDryRun } from '../../../src/runner/index.js';
import { loadDryRunProfile } from '../../../src/scenario/index.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const FILE = 'campaigns/wingfoil-runner.dry-run.yaml';
const REQUEST = { id: 'S1', version: '1.1', arm: 'wingfoil-runner' };

function profile() {
  const loaded = loadDryRunProfile(repoPath(FILE));
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  return loaded.value;
}

const git = (args: string[]): string =>
  execFileSync('git', ['-C', repoPath('.'), ...args], { encoding: 'utf8' });

// The pinned commit is read from the repository's own history: a shallow clone has none to read.
const shallow = git(['rev-parse', '--is-shallow-repository']).trim() === 'true';

describe('the wingfoil-runner dry-run profile (task-187)', () => {
  it('pins the WingFoil of the arm and the external runner, at a full commit', () => {
    expect(profile().harnesses).toEqual({
      wingfoil: { tool: 'wingfoil', version: 'v0.3.2' },
      'wingfoil-runner': {
        tool: 'wingfoil-runner',
        version: '1.2.16',
        commit: 'e4545ea0b7ccc77c824f341026c3cc6bd15c3e00',
      },
    });
  });

  it.skipIf(shallow)("holds, at the pinned commit, the runner's files the arm's setup checks", () => {
    const pin = profile().harnesses['wingfoil-runner'];
    const at = (path: string): string => git(['show', `${pin?.commit ?? ''}:${path}`]);
    const setup = readFileSync(repoPath('arms/wingfoil-runner/setup.sh'), 'utf8');

    expect(at('scripts/runner/VERSION').trim()).toBe(pin?.version);
    expect(setup).toContain(`RUNNER_TAG=runner-${pin?.version ?? ''}\n`);
    const manifest = createHash('sha256').update(at('scripts/runner/MANIFEST.sha256')).digest('hex');
    expect(setup).toContain(`RUNNER_DIGEST=sha256:${manifest}\n`);
  });

  it('pins one real agent and its model, with no review loop (untried on this arm, bug-059)', () => {
    const pins = profile();
    expect(pins.agent).toEqual({
      name: 'claude-code',
      version: '2.1.300',
      effort: { 'claude-sonnet-5-5': 'medium' },
    });
    expect(pins.models).toEqual({ default: 'claude-sonnet-5-5' });
    expect(pins.approver_policy).toBe('v5');
    expect(pins.caps).toEqual({ step_time_s: 1800, step_tokens: 10_000_000, run_cost_eur: 8 });
    expect(pins.currency).toEqual({ usd_to_eur: 0.8917 });
    expect(pins.review_loop).toBeUndefined();
  });

  it('is accepted for a dry run of S1@1.1 in the wingfoil-runner arm', () => {
    const checked = checkDryRun({ ...REQUEST, profile: FILE }, repoPath('.'));

    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    expect(checked.value.arm.workflowRunner).toBe('wingfoil-runner');
    expect(checked.value.model).toBe('claude-sonnet-5-5');
  });

  it("is refused, as a file outside the repository too, without the runner's pin", () => {
    const yaml = parse(readFileSync(repoPath(FILE), 'utf8')) as { harnesses: Record<string, unknown> };
    delete yaml.harnesses['wingfoil-runner'];
    const copy = join(tempDir('bench-profile-'), 'dry-run.yaml');
    writeFileSync(copy, stringify(yaml));

    const checked = checkDryRun({ ...REQUEST, profile: copy }, repoPath('.'));

    expect(checked.ok).toBe(false);
    if (checked.ok) return;
    expect(JSON.stringify(checked.issues)).toContain('wingfoil-runner');
  });
});
