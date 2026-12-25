import { mkdirSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';

import type { AgentPort } from '../../src/agents/index.js';
import { loadCampaign } from '../../src/campaign/index.js';
import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import { addHeldOut } from '../../src/runner/index.js';
import type { JudgeClient, JudgeRequest } from '../../src/scoring/judge.js';

import { completeCampaignYaml, writeCampaignElement, writeRepo } from './campaign-fixture.js';
import { HX, HX_STEP_2 } from './held-out-fixture.js';
import { repoPath } from './paths.js';
import { judgedHX } from './s5-fixture.js';
import { scoringDocker, storedRun } from './score-fixture.js';
import type { Files } from './score-fixture.js';

/**
 * A stored run of the judged HX in a repository with a campaign, its element, a judge pin and a calibration, and a
 * hold-out: what `bench judge` reads (task-213), with only the judges' clients injected. Shared by the readers' tests
 * and the requirement rows' (REQ-CLI-10).
 */

const { docker } = scoringDocker();

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('judging runs no agent')),
  resume: () => Promise.reject(new Error('judging runs no agent')),
};

export function recording(model: string): JudgeClient & { requests: JudgeRequest[] } {
  const requests: JudgeRequest[] = [];
  return {
    model,
    requests,
    call: (request) => {
      requests.push(request);
      return Promise.resolve({
        answers: request.items.map((item) => ({
          id: item.id,
          verdict: item.kind === 'requirement' ? ('covered' as const) : ('flagged' as const),
          reason: 'yes',
        })),
        usage: { input_tokens: 10, output_tokens: 1, cost_eur: 0.5 },
      });
    },
  };
}

export const ANSWER = 'out/answer.md';
export const ANSWER_TEXT = 'The scaled recipe keeps every ingredient, in whole grams.\n';
export const QUESTION = 'Should servings be allowed to be zero? Please say.';
export const PIN =
  'judge:\n  version: j1\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\n';

export interface JudgeFixtureOptions {
  /** What the run's steps write; the judged file by default. */
  readonly steps?: readonly Files[];
  readonly setup?: Files;
  /** The status of the campaign element: `approved` by default. */
  readonly status?: string;
  readonly pin?: boolean;
  readonly ceilingEur?: number;
  readonly calibrated?: boolean;
}

export async function judgeFixture(options: JudgeFixtureOptions = {}) {
  const yaml = completeCampaignYaml();
  yaml.budget = { warn_eur: 1, ceiling_eur: options.ceilingEur ?? 100 };
  const repo = writeRepo(yaml, []);
  writeCampaignElement(repo.root, options.status ?? 'approved');
  const loaded = loadCampaign(repo.file);
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  const execution = `${loaded.value.id}/1`;
  const judged = judgedHX();
  cpSync(join(judged.root, 'scenarios', HX.id), join(repo.root, 'scenarios', HX.id), { recursive: true });
  // The names a judge's input is scanned for (REQ-SCO-20): the repository's own declarations
  cpSync(repoPath('scenarios/leak-scan.yaml'), join(repo.root, 'scenarios', 'leak-scan.yaml'));
  const run = await storedRun({
    scenario: HX.id,
    holdout: judged.holdout,
    ...(options.setup === undefined ? {} : { setup: options.setup }),
    steps: options.steps ?? [{ [ANSWER]: ANSWER_TEXT }, HX_STEP_2.recorded],
    into: { root: repo.root, execution },
  });
  const campaignFile = join(run.executionDir, 'campaign.yaml');
  writeFileSync(campaignFile, `${readFileSync(repo.file, 'utf8')}${options.pin === false ? '' : PIN}`);
  // The question the answers file replied to, in the run's held-out files and its private copy (REQ-RUN-24, 1.80)
  writeFileSync(
    join(run.runDir, 'interventions.private.json'),
    JSON.stringify([
      { step: 1, kind: 'question', question: QUESTION, reply: 'Never zero.', entries: ['zero'] },
    ]),
  );
  addHeldOut(run.runDir, run.scenario, repo.root, ['interventions.private.json']);
  if (options.calibrated !== false) {
    const where = join(repo.root, 'calibration', HX.id, '1.0', 'j1');
    mkdirSync(where, { recursive: true });
    writeFileSync(
      join(where, 'result.json'),
      JSON.stringify({
        judge_version: 'j1',
        result: 'passed',
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
        third: { model: 'judge-c' },
      }),
    );
    writeFileSync(
      join(where, 'sample.yaml'),
      `judge:\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\nruns:\n  - { execution: ${execution}, run: baseline/fake-model/r1 }\nceiling_eur: 5\nelement: task-900-the-calibration\n`,
    );
  }
  const clients = {
    panel: [recording('judge-a'), recording('judge-b')] as const,
    third: recording('judge-c'),
  };
  const out: string[] = [];
  const err: string[] = [];
  const io = { stdout: (text: string) => out.push(text), stderr: (text: string) => err.push(text) };
  const calls = () =>
    [...clients.panel, clients.third].reduce((sum, client) => sum + client.requests.length, 0);
  /** The ports of the real command, only the clients injected. */
  const ports = {
    docker,
    git: gitCli(systemProcess),
    agent: NO_AGENT,
    judge: { clients: () => clients, sampleClients: () => clients },
  };
  const judge = (...argv: string[]) => main(['judge', ...argv], io, ports, repo.root);
  return { repo, run, execution, judged, clients, out, err, calls, judge, io, ports };
}
