import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

import { missingEffort } from '../../../src/core/index.js';
import type { CampaignFile } from '../../../src/core/index.js';
import { campaignKeys, checkCampaign, estimateCampaign } from '../../../src/runner/index.js';
import { repoPath } from '../../support/paths.js';

/**
 * v0.2's campaign files (task-091), as dl-007 and dl-017 shape them (experiment design 1.3 §6): the reference
 * campaign and the bridge, a campaign of its own sharing every pin but the arms.
 */
function checked(name: string): CampaignFile {
  const result = checkCampaign(repoPath(`campaigns/${name}.yaml`));
  if (!result.ok) throw new Error(`${name}: ${JSON.stringify(result.issues)}`);
  return result.value.campaign.spec;
}

const SCENARIOS = ['S1', 'S2', 'S3', 'S8'].map((id) => ({ id, version: '1.0' }));
const REPETITIONS = { S1: 3, S2: 1, S3: 1, S8: 1 };
const V0_1_ARMS = ['baseline', 'baseline-docs', 'wingfoil'];

describe('the v0.2 campaign files (task-091)', () => {
  it('validates both, the eligibility register and every arm digest included', () => {
    expect(() => checked('v0-2-reference')).not.toThrow();
    expect(() => checked('v0-2-bridge')).not.toThrow();
  });

  it('gives the reference campaign seven arms, three harnesses, Sonnet 5.5 and the Opus and Haiku slices', () => {
    const reference = checked('v0-2-reference');
    expect(reference.scenarios).toEqual(SCENARIOS);
    expect(reference.repetitions).toEqual(REPETITIONS);
    expect(reference.arms).toEqual([...V0_1_ARMS, 'speckit', 'speckit-docs', 'openspec', 'openspec-docs']);
    expect(reference.harnesses).toEqual({
      // dl-017: the reference campaign on WingFoil v0.3.0, admitted by task-095.
      wingfoil: { tool: 'wingfoil', version: 'v0.3.0' },
      speckit: { tool: 'speckit', version: 'v1.1.0' },
      openspec: { tool: 'openspec', version: '1.14.0' },
    });
    expect(reference.models).toEqual({
      default: 'claude-sonnet-5-5',
      slices: [
        { model: 'claude-opus-5-5', scenarios: ['S1'], arms: V0_1_ARMS, repetitions: 1 },
        {
          // dl-018: the weak-model rung on Haiku 5.5 (task-096).
          model: 'claude-haiku-5-5',
          scenarios: ['S1', 'S3'],
          arms: ['baseline', 'wingfoil'],
          repetitions: 1,
        },
      ],
    });
    expect(Object.keys(reference.arm_digests ?? {}).sort()).toEqual([...reference.arms].sort());
  });

  it("gives the bridge v0.1's arms on WingFoil v0.2.2, with no slice", () => {
    const bridge = checked('v0-2-bridge');
    expect(bridge.scenarios).toEqual(SCENARIOS);
    expect(bridge.repetitions).toEqual(REPETITIONS);
    expect(bridge.arms).toEqual(V0_1_ARMS);
    expect(bridge.harnesses).toEqual({ wingfoil: { tool: 'wingfoil', version: 'v0.2.2' } });
    expect(bridge.models).toEqual({ default: 'claude-sonnet-5-5' });
  });

  it("shares every pin but the arms with the reference campaign (dl-017's point 3)", () => {
    const reference = checked('v0-2-reference');
    const bridge = checked('v0-2-bridge');
    for (const field of [
      'scenarios',
      'repetitions',
      'agent',
      'approver_policy',
      'caps',
      'currency',
      'fail_fast',
    ] as const) {
      expect(bridge[field], field).toEqual(reference[field]);
    }
    expect(bridge.models.default).toBe(reference.models.default);
    expect(bridge.arms.every((arm) => reference.arms.includes(arm))).toBe(true);
    // Every arm the same but wingfoil, which the bridge keeps at v0.2.2's (task-095).
    for (const arm of bridge.arms.filter((name) => name !== 'wingfoil')) {
      expect(bridge.arm_digests?.[arm], arm).toBe(reference.arm_digests?.[arm]);
    }
    expect(bridge.arm_digests?.wingfoil).not.toBe(reference.arm_digests?.wingfoil);
  });

  // It reads the repository's own history: a shallow clone has none to read (task-095 review round 1, nit 6).
  const shallow = (() => {
    try {
      return (
        execFileSync('git', ['-C', repoPath('.'), 'rev-parse', '--is-shallow-repository'], {
          encoding: 'utf8',
        }).trim() === 'true'
      );
    } catch {
      return true;
    }
  })();

  it.skipIf(shallow)(
    "reads the bridge's and the reference's wingfoil arms from history, v0.2.2's and v0.3.0's, since the tree holds step A's (task-114)",
    () => {
      const arms = (name: string) => {
        const result = checkCampaign(repoPath(`campaigns/${name}.yaml`));
        if (!result.ok) throw new Error(JSON.stringify(result.issues));
        return result.value.arms;
      };
      const bridgeArm = arms('v0-2-bridge').find((arm) => arm.name === 'wingfoil');
      const referenceArm = arms('v0-2-reference').find((arm) => arm.name === 'wingfoil');
      expect(bridgeArm?.from?.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(readFileSync(bridgeArm?.manualPath ?? '', 'utf8')).toContain('0.2.2');
      expect(referenceArm?.from?.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(readFileSync(referenceArm?.manualPath ?? '', 'utf8')).toContain('release 0.3.0');
      expect(readFileSync(repoPath('arms/wingfoil/manual.md'), 'utf8').replace(/\s+/g, ' ')).toContain(
        'release 0.3.2',
      );
    },
  );

  it('admits WingFoil v0.3.0 to the eligibility register, and no version it has not assessed, v0.3.3 for one (REQ-FMT-11)', () => {
    const register = parse(readFileSync(repoPath('eligibility/register.yaml'), 'utf8')) as {
      entries: {
        tool: string;
        version: string;
        verdict: string;
        criteria: Record<string, { result: string }>;
      }[];
    };
    const entry = register.entries.find((e) => e.tool === 'wingfoil' && e.version === 'v0.3.0');
    expect(entry?.verdict).toBe('admitted');
    expect(Object.values(entry?.criteria ?? {}).map((c) => c.result)).toEqual([
      'pass',
      'pass',
      'pass',
      'pass',
      'pass',
    ]);
    expect(register.entries.some((e) => e.tool === 'wingfoil' && e.version === 'v0.3.3')).toBe(false);
  });

  it('pins an effort for every model the reference campaign runs, so run does not refuse it for that', () => {
    const reference = checked('v0-2-reference');
    const models = [reference.models.default, ...(reference.models.slices ?? []).map((s) => s.model)];
    expect(missingEffort(reference.agent, models)).toEqual([]);
    expect(reference.agent.name).toBe('claude-code');
  });
});

/** A dry-run profile as committed (REQ-CLI-05). */
function profile(path: string): Record<string, unknown> {
  return parse(readFileSync(repoPath(path), 'utf8')) as Record<string, unknown>;
}

describe('the v0.2 campaign files after calibration (task-096)', () => {
  it('leave no placeholder in either file', () => {
    for (const name of ['v0-2-reference', 'v0-2-bridge'])
      expect(readFileSync(repoPath(`campaigns/${name}.yaml`), 'utf8'), name).not.toMatch(/placeholder/i);
  });

  it("carry calibration's values, as the approver approved them (docs/calibration/v0.2.md §8)", () => {
    const reference = checked('v0-2-reference');
    const bridge = checked('v0-2-bridge');
    for (const campaign of [reference, bridge]) {
      expect(campaign.agent).toEqual({
        name: 'claude-code',
        version: '2.1.300',
        effort: { 'claude-sonnet-5-5': 'medium', 'claude-opus-5-5': 'medium', 'claude-haiku-5-5': 'medium' },
      });
      expect(campaign.caps).toEqual({ step_time_s: 1800, step_tokens: 10000000, run_cost_eur: 5 });
      expect(campaign.fail_fast).toEqual({ same_error: 3 });
      expect(campaign.currency).toEqual({ usd_to_eur: 0.8917 });
    }
    expect(reference.budget).toEqual({ warn_eur: 40, ceiling_eur: 50 });
    expect(bridge.budget).toEqual({ warn_eur: 12, ceiling_eur: 15 });
  });

  it('price every key of each from the stored dry runs', () => {
    for (const name of ['v0-2-reference', 'v0-2-bridge']) {
      const result = checkCampaign(repoPath(`campaigns/${name}.yaml`));
      if (!result.ok) throw new Error(name);
      const estimate = estimateCampaign(result.value);
      expect(estimate.ok ? [] : estimate.issues, name).toEqual([]);
      if (estimate.ok) expect(estimate.value.lines).toHaveLength(campaignKeys(result.value).length);
    }
  });

  it("give the dry-run profiles the campaigns' pins: agent, effort, harnesses, caps, rate and the bridge's arm", () => {
    for (const [file, name] of [
      ['scenarios/dry-run.yaml', 'v0-2-reference'],
      ['campaigns/v0-2-bridge.dry-run.yaml', 'v0-2-bridge'],
    ] as const) {
      const pins = profile(file);
      const campaign = checked(name);
      expect(pins.agent, file).toEqual(campaign.agent);
      expect(pins.harnesses, file).toEqual(campaign.harnesses);
      expect(pins.caps, file).toEqual(campaign.caps);
      expect(pins.currency, file).toEqual(campaign.currency);
      expect((pins.models as { default: string }).default, file).toBe(campaign.models.default);
    }
    expect(profile('campaigns/v0-2-bridge.dry-run.yaml').arm_digests).toEqual({
      wingfoil: checked('v0-2-bridge').arm_digests?.wingfoil,
    });
  });
});
