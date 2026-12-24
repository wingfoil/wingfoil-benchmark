import { describe, expect, it } from 'vitest';

import { loadCampaign } from '../../src/campaign/index.js';
import { completeCampaignYaml, writeRepo } from '../support/campaign-fixture.js';

type Yaml = Record<string, unknown>;

const JUDGE = {
  version: 'j1',
  panel: [
    { vendor: 'anthropic', model: 'judge-claude-1' },
    { vendor: 'openai', model: 'judge-gpt-1' },
  ],
  third: { vendor: 'anthropic', model: 'judge-third-1' },
};

function withJudge(judge: unknown): Yaml {
  return { ...completeCampaignYaml(), judge };
}

function issues(yaml: Yaml): string[] {
  const result = loadCampaign(writeRepo(yaml).file);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.issues.map((issue) => `${issue.path}: ${issue.message}`);
}

/** campaign.feature, the campaign's judge pin (REQ-FMT-15, task-213). */
describe('campaign.feature, the campaign judge pin (REQ-FMT-15)', () => {
  it('@F4.6 A judge pin of two vendors and a third model is accepted and is part of the identity', () => {
    const result = loadCampaign(writeRepo(withJudge(JUDGE)).file);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.spec.judge?.version).toBe('j1');
    const without = loadCampaign(writeRepo().file);
    expect(without.ok && result.ok && without.value.id).not.toBe(result.ok && result.value.id);
  });

  it('@F4.6 A campaign with no judge runs and its judged figures are not judged', () => {
    const result = loadCampaign(writeRepo().file);
    expect(result.ok && result.value.spec.judge).toBeUndefined();
  });

  it('@F4.6 A panel that is not one Anthropic and one OpenAI model is refused', () => {
    const panel = [
      { vendor: 'anthropic', model: 'judge-claude-1' },
      { vendor: 'anthropic', model: 'judge-claude-2' },
    ];
    expect(issues(withJudge({ ...JUDGE, panel }))).toEqual([
      'judge.panel: must hold one anthropic model and one openai model',
    ]);
    expect(issues(withJudge({ ...JUDGE, panel: [JUDGE.panel[0]] })).length).toBeGreaterThan(0);
    const other = [JUDGE.panel[0], { vendor: 'google', model: 'judge-other-1' }];
    expect(issues(withJudge({ ...JUDGE, panel: other })).length).toBeGreaterThan(0);
  });

  it('@F4.6 A third model equal to a panel model is refused', () => {
    expect(issues(withJudge({ ...JUDGE, third: { vendor: 'openai', model: 'judge-gpt-1' } }))).toEqual([
      "judge.third.model: is 'judge-gpt-1', the model of judge.panel[1]: the three judges differ",
    ]);
  });

  it('@F4.6 A judge equal to the model of a run is refused, naming both ids', () => {
    const fixture = completeCampaignYaml() as { models: { default: string } };
    const model = fixture.models.default;
    const panel = [{ vendor: 'anthropic', model }, JUDGE.panel[1]];
    expect(issues(withJudge({ ...JUDGE, panel }))).toEqual([
      `judge.panel[0].model: is '${model}', the model of a run of this campaign (models.default '${model}')`,
    ]);
  });

  it('@F4.6 A judge version that is empty is refused', () => {
    expect(issues(withJudge({ ...JUDGE, version: '' })).length).toBeGreaterThan(0);
  });
});
