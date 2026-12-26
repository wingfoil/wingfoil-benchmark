import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { judgeGateIssues } from '../../src/cli/judge-gate.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import { completeCampaignYaml, writeRepo } from '../support/campaign-fixture.js';
import { repoPath } from '../support/paths.js';
import { judgedHX } from '../support/s5-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import { scoringDocker } from '../support/score-fixture.js';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('validating runs no agent')),
  resume: () => Promise.reject(new Error('validating runs no agent')),
};

/** campaign.feature and scoring.feature, the calibration gate in `campaign validate` (REQ-SCO-22, task-213). */

const JUDGE = {
  version: 'j2',
  panel: [
    { vendor: 'anthropic', model: 'judge-a' },
    { vendor: 'openai', model: 'judge-b' },
  ],
  third: { vendor: 'anthropic', model: 'judge-c' },
} as const;

function scenario(
  over: { items?: boolean; calibration?: 'passed' | 'failed' | 'none'; third?: string } = {},
) {
  const root = tempDir('bench-validate-gate-');
  // The calibration is in the repository's `calibration/<id>/<version>`, under the root the gate is given
  if (over.calibration !== 'none') {
    const where = join(root, 'calibration', 'S5', '1.0', 'j2');
    mkdirSync(where, { recursive: true });
    writeFileSync(
      join(where, 'result.json'),
      JSON.stringify({
        judge_version: 'j2',
        result: over.calibration ?? 'passed',
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
        third: { model: over.third ?? 'judge-c' },
      }),
    );
    writeFileSync(
      join(where, 'sample.yaml'),
      [
        'judge:',
        '  panel:',
        '    - { vendor: anthropic, model: judge-a }',
        '    - { vendor: openai, model: judge-b }',
        `  third: { vendor: anthropic, model: ${over.third ?? 'judge-c'} }`,
        'runs:',
        '  - { execution: abcdef012345/1, run: r1 }',
        'ceiling_eur: 5',
        'currency: { usd_to_eur: 0.9 }',
        'element: task-900-the-calibration',
        '',
      ].join('\n'),
    );
  }
  return {
    id: 'S5',
    version: '1.0',
    root,
    oracle: {
      expected: over.items === false ? [] : [{ id: 'R1', kind: 'requirement' as const }],
      ambiguities: [],
    },
  };
}

function gate(judge: typeof JUDGE | undefined, given: ReturnType<typeof scenario>) {
  return judgeGateIssues(judge, [given], given.root);
}

describe('campaign.feature, the judge version must be calibrated (REQ-SCO-22)', () => {
  it('@F4.6 A campaign with a calibrated judge version validates', () => {
    expect(gate(JUDGE, scenario())).toEqual([]);
  });

  it('@F4.6 A campaign with an uncalibrated judge version is refused, naming the scenario and the version', () => {
    const issues = gate(JUDGE, scenario({ calibration: 'none' }));
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('judge.version');
    expect(issues[0]?.message).toContain('S5@1.0');
    expect(issues[0]?.message).toContain("'j2'");
  });

  it('@F4.6 A campaign whose judge version failed its calibration is refused', () => {
    expect(gate(JUDGE, scenario({ calibration: 'failed' }))).toHaveLength(1);
  });

  it('@F4.6 A same-named judge version with another model is refused', () => {
    const issues = gate(JUDGE, scenario({ third: 'older-third' }));
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('older-third');
  });

  it('@F4.6 A campaign with no judge, or no scenario that has items to judge, needs no calibration', () => {
    expect(gate(undefined, scenario({ calibration: 'none' }))).toEqual([]);
    expect(gate(JUDGE, scenario({ calibration: 'none', items: false }))).toEqual([]);
  });
});

/** `campaign validate` of a campaign that runs a judged scenario held out in full, the calibration put in `where`. */
async function validateHeldOut(
  where: 'repository' | 'holdout' | 'none',
): Promise<{ code: number; err: string }> {
  const yaml = completeCampaignYaml();
  yaml.harnesses = {};
  yaml.arms = ['baseline'];
  yaml.scenarios = [{ id: 'HX', version: '1.0' }];
  yaml.repetitions = { HX: 1 };
  yaml.agent = { name: 'fake', version: '1.0.0' };
  yaml.models = { default: 'fake-model' };
  yaml.approver_policy = 'v6';
  yaml.judge = {
    version: 'j2',
    panel: [
      { vendor: 'anthropic', model: 'judge-a' },
      { vendor: 'openai', model: 'judge-b' },
    ],
    third: { vendor: 'anthropic', model: 'judge-c' },
  };
  const repo = writeRepo(yaml, []);
  const judged = judgedHX();
  const dir = join(repo.root, 'scenarios', 'HX', '1.0');
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(judged.root, 'scenarios', 'HX', '1.0', 'scenario.yaml'), join(dir, 'scenario.yaml'));
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(repo.root, 'scenarios', 'leak-scan.yaml'));
  if (where !== 'none') {
    const calibration = join(
      where === 'repository' ? repo.root : judged.holdout,
      'calibration',
      'HX',
      '1.0',
      'j2',
    );
    mkdirSync(calibration, { recursive: true });
    writeFileSync(
      join(calibration, 'result.json'),
      JSON.stringify({
        judge_version: 'j2',
        result: 'passed',
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
        third: { model: 'judge-c' },
      }),
    );
    writeFileSync(
      join(calibration, 'sample.yaml'),
      'judge:\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\nruns:\n  - { execution: abcdef012345/1, run: r1 }\nceiling_eur: 5\ncurrency: { usd_to_eur: 0.9 }\nelement: task-900-the-calibration\n',
    );
  }
  vi.stubEnv('BENCH_HOLDOUT_PATH', judged.holdout);
  const err: string[] = [];
  const code = await main(
    ['campaign', 'validate', repo.file],
    { stdout: () => undefined, stderr: (text: string) => err.push(text) },
    { docker: scoringDocker().docker, git: gitCli(systemProcess), agent: NO_AGENT },
    repo.root,
  );
  return { code, err: err.join('') };
}

describe('campaign.feature, the gate reads the repository calibration of a held-out version (REQ-SCO-22)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('@F4.6 A held-out judged version calibrated in the repository validates', async () => {
    const result = await validateHeldOut('repository');
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
  });

  it('@F4.6 A calibration found only in the hold-out does not satisfy the gate', async () => {
    const result = await validateHeldOut('holdout');
    expect(result.code).toBe(1);
    expect(result.err).toContain('HX@1.0');
    expect(result.err).toContain("'j2'");
  });

  it('@F4.6 A held-out judged version with no calibration is refused', async () => {
    expect((await validateHeldOut('none')).code).toBe(1);
  });
});
