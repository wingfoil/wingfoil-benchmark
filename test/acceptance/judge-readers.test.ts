import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import { loadCampaign } from '../../src/campaign/index.js';
import { judgeReaders, readJudgedFile } from '../../src/cli/judge-readers.js';
import { stoppedPath } from '../../src/cli/judge-shared.js';
import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import type { AgentPort } from '../../src/agents/index.js';
import { addHeldOut } from '../../src/runner/index.js';
import { privateRunDir } from '../../src/scenario/index.js';
import { writeJudgment } from '../../src/scoring/judge.js';
import type { JudgeClient, JudgeRequest } from '../../src/scoring/judge.js';
import { completeCampaignYaml, writeCampaignElement, writeRepo } from '../support/campaign-fixture.js';
import { HX, HX_STEP_2 } from '../support/held-out-fixture.js';
import { judgedHX } from '../support/s5-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import { scoringDocker, storedRun } from '../support/score-fixture.js';
import type { Files } from '../support/score-fixture.js';

/**
 * scenarios.feature and scoring.feature, the default readers of `bench judge` and `bench judge sample` (REQ-CLI-15,
 * REQ-SCO-20, task-213, the approver's ruling on N-145 and N-146): the real command on a stored run of the judged HX and
 * a hold-out, with only the judges' clients injected. The judged file is rebuilt from the stored patches.
 */

const { docker } = scoringDocker();

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('judging runs no agent')),
  resume: () => Promise.reject(new Error('judging runs no agent')),
};

function recording(model: string): JudgeClient & { requests: JudgeRequest[] } {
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

const ANSWER = 'out/answer.md';
const ANSWER_TEXT = 'The scaled recipe keeps every ingredient, in whole grams.\n';
const QUESTION = 'Should servings be allowed to be zero? Please say.';
const PIN =
  'judge:\n  version: j1\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\n';

interface Options {
  /** What the run's steps write; the judged file by default. */
  readonly steps?: readonly Files[];
  readonly setup?: Files;
  /** The status of the campaign element: `approved` by default. */
  readonly status?: string;
  readonly pin?: boolean;
  readonly ceilingEur?: number;
  readonly calibrated?: boolean;
}

async function fixture(options: Options = {}) {
  const yaml = completeCampaignYaml();
  yaml.budget = { warn_eur: 1, ceiling_eur: options.ceilingEur ?? 100 };
  const repo = writeRepo(yaml, []);
  writeCampaignElement(repo.root, options.status ?? 'approved');
  const loaded = loadCampaign(repo.file);
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  const execution = `${loaded.value.id}/1`;
  const judged = judgedHX();
  cpSync(join(judged.root, 'scenarios', HX.id), join(repo.root, 'scenarios', HX.id), { recursive: true });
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
  const judge = (...argv: string[]) =>
    main(
      ['judge', ...argv],
      io,
      {
        docker,
        git: gitCli(systemProcess),
        agent: NO_AGENT,
        judge: { clients: () => clients, sampleClients: () => clients },
      },
      repo.root,
    );
  return { repo, run, execution, judged, clients, out, err, calls, judge, io };
}

describe('scenarios.feature, bench judge reads a stored execution (REQ-CLI-15, REQ-SCO-20)', () => {
  it("@F4.6 bench judge reads the judged file from the stored patches and the question from the run's held-out record", async () => {
    const f = await fixture();
    const code = await f.judge(f.execution, '--holdout', f.judged.holdout, '--dry');
    expect(f.err.join('')).toBe('');
    expect(code).toBe(0);
    expect(f.calls()).toBe(0);
    expect(f.out.join('')).toContain('judged file read');
    expect(f.out.join('')).toMatch(/4 items, 4 with an input of [1-9]\d* characters/);
    expect(readdirSync(f.run.runDir).filter((name) => name.startsWith('judgment'))).toEqual([]);
  });

  it('@F4.6 A judged file the agent did not write is absent, one the setup added is stripped, and a symbolic link is absent', async () => {
    const absent = await fixture({ steps: [HX_STEP_2.recorded, {}] });
    await absent.judge(absent.execution, '--holdout', absent.judged.holdout, '--dry');
    expect(absent.out.join('')).toContain('judged file absent');
    const stripped = await fixture({ setup: { [ANSWER]: 'added by the setup\n' } });
    await stripped.judge(stripped.execution, '--holdout', stripped.judged.holdout, '--dry');
    expect(stripped.out.join('')).toContain('judged file stripped');
  });

  it('@F4.6 A judgment of a held-out run is held out as the private score is', async () => {
    const f = await fixture();
    const code = await f.judge(f.execution, '--holdout', f.judged.holdout, '--allow-spending');
    expect(f.err.join('')).toBe('');
    expect(code).toBe(0);
    const sent = JSON.stringify(f.clients.panel[0].requests);
    expect(sent).toContain('keeps every ingredient');
    expect(sent).toContain(QUESTION);
    expect(sent).not.toContain('baseline');
    expect(existsSync(join(f.run.runDir, 'judgment.json'))).toBe(true);
    // Held out as the score's private file is: listed in the run, its .gitignore and the private copy
    expect(readFileSync(join(f.run.runDir, '.gitignore'), 'utf8')).toContain('judgment.json');
    const copy = privateRunDir(f.judged.holdout, relative(f.repo.root, f.run.runDir));
    expect(existsSync(join(copy, 'judgment.json'))).toBe(true);
  });

  it('@F4.6 An element with no consent and a campaign with no judge pin are refused before any call', async () => {
    const unconsented = await fixture({ status: 'pending' });
    expect(
      await unconsented.judge(
        unconsented.execution,
        '--holdout',
        unconsented.judged.holdout,
        '--allow-spending',
      ),
    ).toBe(1);
    expect(unconsented.err.join('')).toContain('consent');
    expect(unconsented.calls()).toBe(0);
    const unpinned = await fixture({ pin: false });
    expect(
      await unpinned.judge(unpinned.execution, '--holdout', unpinned.judged.holdout, '--allow-spending'),
    ).toBe(1);
    expect(unpinned.err.join('')).toContain('judge');
    expect(unpinned.calls()).toBe(0);
  });

  it("@F4.6 The ceiling is what is left after the campaign's spending and its stored judgments", async () => {
    const control = await fixture({ ceilingEur: 100 });
    expect(
      await control.judge(control.execution, '--holdout', control.judged.holdout, '--allow-spending'),
    ).toBe(0);
    const spent = await fixture({ ceilingEur: 100 });
    const stopped = { usage: [{ judge: 'judge-a', pass: 1, attempt: 1, usage: { cost_eur: 100 } }] };
    // A run held out in full keeps it in its private copy, which is what is read
    const copy = privateRunDir(spent.judged.holdout, relative(spent.repo.root, spent.run.runDir));
    mkdirSync(copy, { recursive: true });
    writeFileSync(join(copy, 'judgment.stopped'), JSON.stringify(stopped));
    expect(await spent.judge(spent.execution, '--holdout', spent.judged.holdout, '--allow-spending')).toBe(1);
    expect(spent.err.join('')).toContain('ceiling');
    expect(spent.calls()).toBe(0);
  });
});

describe('scenarios.feature, a run held out in full is judged from its private copy (REQ-RES-06, REQ-SCO-20)', () => {
  it('@F4.6 A run whose judgment is only in its private copy is not judged again, and its cost stays against the ceiling', async () => {
    const f = await fixture({ ceilingEur: 100 });
    const holdout = f.judged.holdout;
    expect(await f.judge(f.execution, '--holdout', holdout, '--allow-spending')).toBe(0);
    const calls = f.calls();
    const copy = privateRunDir(holdout, relative(f.repo.root, f.run.runDir));
    expect(existsSync(join(copy, 'judgment.json'))).toBe(true);
    const left = async () => {
      const planned = await judgeReaders(f.repo.root, gitCli(systemProcess)).plan(f.execution, holdout);
      if (!planned.ok) throw new Error(JSON.stringify(planned.issues));
      return planned.value.ceilingEur;
    };
    const before = await left();
    expect(before).toBeLessThan(100);
    // A fresh clone: the run's directory holds none of its held-out files
    rmSync(join(f.run.runDir, 'judgment.json'));
    expect(await left()).toBe(before);
    expect(await f.judge(f.execution, '--holdout', holdout, '--allow-spending')).toBe(0);
    expect(f.calls()).toBe(calls);
    expect(readdirSync(f.run.runDir).filter((name) => name.startsWith('judgment'))).toEqual([]);
  });

  it('@F4.6 The next judgment and stopped numbers are free in the run and in its private copy', () => {
    const run = tempDir('bench-number-run-');
    const copy = tempDir('bench-number-copy-');
    writeFileSync(join(copy, 'judgment.json'), '{}');
    writeFileSync(join(copy, 'judgment.stopped'), '{}');
    writeFileSync(join(run, 'judgment-2.json'), '{}');
    expect(writeJudgment(run, {} as never, [copy])).toBe('judgment-3.json');
    expect(stoppedPath(run, 'judgment', [copy])).toBe(join(run, 'judgment-2.stopped'));
    // Without the copy given, a number is free in the run's directory only
    expect(writeJudgment(tempDir('bench-number-alone-'), {} as never)).toBe('judgment.json');
  });
});

describe('scenarios.feature, bench judge sample reads its sample (REQ-CLI-15, REQ-SCO-22)', () => {
  async function sampled(over: { ratings?: 'recorded' | 'changed'; task?: string } = {}) {
    const f = await fixture({ calibrated: false });
    const where = join(f.repo.root, 'calibration', HX.id, '1.0', 'j2');
    mkdirSync(where, { recursive: true });
    writeFileSync(
      join(where, 'sample.yaml'),
      `judge:\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\nruns:\n  - { execution: ${f.execution}, run: baseline/fake-model/r1 }\nceiling_eur: 5\nelement: task-900-the-calibration\n`,
    );
    const held = join(f.judged.holdout, 'calibration', HX.id, '1.0', 'j2');
    mkdirSync(held, { recursive: true });
    const ratings = '{"ratings":[]}';
    writeFileSync(join(held, 'ratings.json'), ratings);
    const digest = createHash('sha256')
      .update(over.ratings === 'changed' ? 'other' : ratings)
      .digest('hex');
    writeFileSync(join(where, 'ratings.sha256'), `${digest}\n`);
    const directory = join(f.repo.root, 'docs', 'memory', 'task');
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'task-900-the-calibration.md'),
      `---\nid: task-900-the-calibration\ntype: task\nstatus: ${over.task ?? 'backlog'}\n---\n`,
    );
    return { ...f, held };
  }

  it("@F4.6 bench judge sample reads sample.yaml, the ratings' digest and the stored runs, and writes only to the hold-out", async () => {
    const f = await sampled();
    const code = await f.judge(
      'sample',
      `${HX.id}@1.0`,
      'j2',
      '--holdout',
      f.judged.holdout,
      '--allow-spending',
    );
    expect(f.err.join('')).toBe('');
    expect(code).toBe(0);
    const files = readdirSync(join(f.held, 'judgments'));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[0-9a-f]{12}~1~baseline~fake-model~r1\.json$/);
    expect(readdirSync(f.run.runDir).filter((name) => name.startsWith('judgment'))).toEqual([]);
    expect(JSON.stringify(f.clients.panel[0].requests)).toContain('keeps every ingredient');
  });

  it('@F4.6 Two runs whose paths differ where a - and a / swap have two keys, and each is judged', async () => {
    const f = await sampled();
    const steps = [{ [ANSWER]: ANSWER_TEXT }, HX_STEP_2.recorded];
    const into = { root: f.repo.root, execution: f.execution };
    await storedRun({
      scenario: HX.id,
      holdout: f.judged.holdout,
      steps,
      into: { ...into, arm: 'spec-kit', model: 'm' },
    });
    await storedRun({
      scenario: HX.id,
      holdout: f.judged.holdout,
      steps,
      into: { ...into, arm: 'spec', model: 'kit-m' },
    });
    const where = join(f.repo.root, 'calibration', HX.id, '1.0', 'j2');
    writeFileSync(
      join(where, 'sample.yaml'),
      `judge:\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\nruns:\n  - { execution: ${f.execution}, run: spec-kit/m/r1 }\n  - { execution: ${f.execution}, run: spec/kit-m/r1 }\nceiling_eur: 5\nelement: task-900-the-calibration\n`,
    );
    const code = await f.judge('sample', `${HX.id}@1.0`, 'j2', '--holdout', f.judged.holdout, '--allow-spending');
    expect(f.err.join('')).toBe('');
    expect(code).toBe(0);
    const files = readdirSync(join(f.held, 'judgments'));
    expect(files).toHaveLength(2);
    expect(files.some((name) => name.endsWith('~spec-kit~m~r1.json'))).toBe(true);
    expect(files.some((name) => name.endsWith('~spec~kit-m~r1.json'))).toBe(true);
  });

  it('@F4.6 A sample that lists a run twice is refused before any call', async () => {
    const f = await sampled();
    const where = join(f.repo.root, 'calibration', HX.id, '1.0', 'j2');
    writeFileSync(
      join(where, 'sample.yaml'),
      `judge:\n  panel:\n    - { vendor: anthropic, model: judge-a }\n    - { vendor: openai, model: judge-b }\n  third: { vendor: anthropic, model: judge-c }\nruns:\n  - { execution: ${f.execution}, run: baseline/fake-model/r1 }\n  - { execution: ${f.execution}, run: baseline/fake-model/r1 }\nceiling_eur: 5\nelement: task-900-the-calibration\n`,
    );
    const code = await f.judge('sample', `${HX.id}@1.0`, 'j2', '--holdout', f.judged.holdout, '--allow-spending');
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('twice');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample whose ratings changed, or whose element has no consent, is refused before any call', async () => {
    const changed = await sampled({ ratings: 'changed' });
    expect(
      await changed.judge(
        'sample',
        `${HX.id}@1.0`,
        'j2',
        '--holdout',
        changed.judged.holdout,
        '--allow-spending',
      ),
    ).toBe(1);
    expect(changed.err.join('')).toContain('ratings');
    expect(changed.calls()).toBe(0);
    const pending = await sampled({ task: 'pending' });
    expect(
      await pending.judge(
        'sample',
        `${HX.id}@1.0`,
        'j2',
        '--holdout',
        pending.judged.holdout,
        '--allow-spending',
      ),
    ).toBe(1);
    expect(pending.err.join('')).toContain('consent');
    expect(pending.calls()).toBe(0);
  });
});

describe("scoring.feature, the judged file of a rebuilt tree (REQ-SCO-20, the approver's ruling on N-146)", () => {
  it('@F4.6 A regular file reads, even empty; a symbolic link, as the file or on its path, reads as absent', () => {
    const dir = tempDir('bench-judged-file-');
    mkdirSync(join(dir, 'out'), { recursive: true });
    writeFileSync(join(dir, 'out', 'answer.md'), '');
    expect(readJudgedFile(dir, ANSWER, new Set())).toEqual({ state: 'read', content: '' });
    expect(readJudgedFile(dir, 'out/missing.md', new Set())).toEqual({ state: 'absent' });
    const outside = tempDir('bench-outside-');
    writeFileSync(join(outside, 'secret.md'), 'outside the workspace');
    symlinkSync(join(outside, 'secret.md'), join(dir, 'link.md'));
    expect(readJudgedFile(dir, 'link.md', new Set())).toEqual({ state: 'absent' });
    symlinkSync(outside, join(dir, 'folder'));
    expect(readJudgedFile(dir, 'folder/secret.md', new Set())).toEqual({ state: 'absent' });
    // A path the setup added, and a directory where the file should be
    expect(readJudgedFile(dir, ANSWER, new Set([ANSWER]))).toEqual({ state: 'stripped' });
    expect(readJudgedFile(dir, 'out', new Set())).toEqual({ state: 'absent' });
  });
});

export { stringify };
