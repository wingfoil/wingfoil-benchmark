// task-171 (dl-037 option G): the wingfoil arms' pin moved to WingFoil's latest release, 0.3.2 (0.4 is not released).
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { armDigest } from '../../../src/arms/digest.js';
import { armFromHistory } from '../../../src/arms/history.js';
import { loadArm } from '../../../src/arms/load.js';
import { configuredIssues } from '../../../src/runner/configured-pins.js';
import { loadDryRunProfile } from '../../../src/scenario/dry-run.js';
import { loadScenario } from '../../../src/scenario/load.js';
import { repoPath } from '../../support/paths.js';

const read = (path: string) => readFileSync(repoPath(path), 'utf8');

describe("the wingfoil arm's pin on WingFoil v0.3.2 (task-171, criterion 1)", () => {
  it('names v0.3.2 and the commit its telemetry, capabilities and places were read at', () => {
    const own = read('arms/wingfoil/arm.yaml');
    expect(own).toContain('v0.3.2');
    expect(own).toContain('6de2e13c');
    expect(own).not.toMatch(/WingFoil v0\.3\.1 sends/);
  });

  it('keeps the capabilities, the places and the telemetry of v0.3.1 (nothing the arm declares changed)', () => {
    const spec = parse(read('arms/wingfoil/arm.yaml')) as Record<string, unknown>;
    expect(spec['telemetry_off']).toEqual([]);
    expect(spec['provides']).toEqual({
      'directive-delivery': true,
      'memory-lifecycle': true,
      'workflow-engine': true,
      'mcp-tools': false,
    });
    const places = (key: string) => (spec[key] as { glob: string }[]).map((place) => place.glob);
    expect(places('configuration')).toEqual(['.wingfoil/**']);
    expect(places('state')).toEqual(['docs/memory/**', 'docs/runs/**']);
  });

  it("names 0.3.2 in the setup's comments and the manual's guide, and no longer 0.3.1", () => {
    const manual = read('arms/wingfoil/manual.md').replace(/\s+/g, ' ');
    expect(manual).toContain("WingFoil's guide for AI agents, release 0.3.2");
    expect(manual).not.toContain('release 0.3.1');
    // Steps 1 to 4 moved to the shared prelude (task-173), the comment naming the release with them
    expect(read('arms/wingfoil/prelude.sh')).toContain('v0.3.2');
  });

  it('has the register admit v0.3.2 as assessed from source and the fake agent, dry runs pending', () => {
    const register = parse(read('eligibility/register.yaml')) as {
      entries: {
        tool: string;
        version: string;
        verdict: string;
        criteria: Record<string, { evidence: string }>;
      }[];
    };
    const entry = register.entries.find((e) => e.tool === 'wingfoil' && e.version === 'v0.3.2');
    expect(entry?.verdict).toBe('admitted');
    expect(entry?.criteria['agent-and-model']?.evidence).toMatch(/dry runs pending/);
    expect(entry?.criteria['pinnable']?.evidence).toContain('6de2e13c');
    // The earlier entries stay (v0.3's campaigns pin 0.3.1).
    for (const version of ['v0.2.2', 'v0.3.0', 'v0.3.1'])
      expect(register.entries.some((e) => e.tool === 'wingfoil' && e.version === version)).toBe(true);
  });
});

describe("the bridge to campaign-009's 0.3.1 (task-171, criteria 3 and 4; REQ-FMT-13)", () => {
  const profile = () => {
    const loaded = loadDryRunProfile(repoPath('campaigns/v0-3-reference.dry-run.yaml'));
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    return loaded.value;
  };

  it("changes the wingfoil arm's digest, and the 0.3.1 arm stays readable from history by the digest v0.3 pins", () => {
    const pinned = profile().arm_digests?.['wingfoil'] ?? '';
    expect(armDigest(repoPath(''), 'wingfoil').slice(0, 12)).not.toBe(pinned);
    expect(armFromHistory(repoPath(''), 'wingfoil', pinned)).toBeDefined();
  });

  it('leaves the configured variant unchanged, its digest moving only through its base arm', () => {
    const pinned = profile().arm_digests?.['wingfoil-configured'] ?? '';
    expect(armDigest(repoPath(''), 'wingfoil-configured').slice(0, 12)).not.toBe(pinned);
    expect(armFromHistory(repoPath(''), 'wingfoil-configured', pinned)).toBeDefined();
    expect(read('arms/wingfoil-configured/arm.yaml')).toContain('configured_of: wingfoil');
  });

  it('keeps v0.3 frozen: its profile and campaign still pin 0.3.1', () => {
    expect(profile().harnesses?.['wingfoil']).toEqual({ tool: 'wingfoil', version: 'v0.3.1' });
    expect(read('campaigns/presets/reference.yaml')).toContain('v0.3.1');
  });

  it('says in the bridge note, the configuring profile and the configured arm that the variant is not runnable on 0.3.2', () => {
    const note = read('docs/calibration/wingfoil-0.3.2-bridge.md').replace(/\s+/g, ' ');
    expect(note).toContain('NOT runnable on 0.3.2');
    expect(read('configuring/profile.yaml')).toContain('v0.3.1');
    expect(read('configuring/profile.yaml')).toContain('0.3.2');
    expect(read('arms/wingfoil-configured/arm.yaml')).toContain('NOT runnable on 0.3.2');
  });

  it('writes the bridge in a calibration note', () => {
    expect(existsSync(repoPath('docs/calibration/wingfoil-0.3.2-bridge.md'))).toBe(true);
    const note = read('docs/calibration/wingfoil-0.3.2-bridge.md');
    expect(note).toMatch(/campaign-009/);
    expect(note).toMatch(/0\.3\.1/);
    expect(note).toMatch(/unchanged/);
  });
});

describe('the configured variant on 0.3.2 is what the validator says (task-171, criterion 3; REQ-FMT-01 as amended in 1.50)', () => {
  const ids = ['S1', 'S2', 'S3', 'S8'];
  const issuesFor = (version: string) => {
    const scenarios = ids.map((id) => {
      const loaded = loadScenario(repoPath('scenarios'), id, '1.1');
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
      return loaded.value;
    });
    const arms = ['wingfoil', 'wingfoil-configured'].map((name) => {
      const loaded = loadArm(repoPath('arms'), name);
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
      return loaded.value;
    });
    return configuredIssues(
      { harnesses: { wingfoil: { tool: 'wingfoil', version } } },
      scenarios,
      arms,
      repoPath(''),
    );
  };

  it('refuses wingfoil-configured on a v0.3.2 campaign until re-configured: the pin and the base-arm digest differ', () => {
    const issues = issuesFor('v0.3.2');
    for (const id of ids) {
      expect(issues.some((i) => i.path === 'harnesses.wingfoil' && i.message.includes(`${id}@1.1`))).toBe(
        true,
      );
      expect(
        issues.some((i) => i.path === 'arm_digests.wingfoil-configured' && i.message.includes(`${id}@1.1`)),
      ).toBe(true);
    }
    expect(issues.find((i) => i.path === 'harnesses.wingfoil')?.message).toContain('pins wingfoil v0.3.1');
  });

  it("refuses the working tree's 0.3.2 arm even under the records' own v0.3.1 pin: the records name the 0.3.1 digest", () => {
    const issues = issuesFor('v0.3.1');
    expect(issues.some((i) => i.path === 'harnesses.wingfoil')).toBe(false);
    expect(issues.filter((i) => i.path === 'arm_digests.wingfoil-configured')).toHaveLength(ids.length);
  });
});
