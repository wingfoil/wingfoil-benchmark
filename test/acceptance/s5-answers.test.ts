import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { fakeAgent, loadFakeScript } from '../../src/agents/index.js';
import type { AgentPort, ResumeRequest } from '../../src/agents/index.js';
import { checkCampaign, runCampaign } from '../../src/runner/index.js';
import { privateRunDir } from '../../src/scenario/index.js';
import { completeCampaignYaml, writeRepo } from '../support/campaign-fixture.js';
import { doubles } from '../support/runner-doubles.js';
import { repoPath } from '../support/paths.js';
import { judgedHX, S5_ANSWERS } from '../support/s5-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';

/**
 * runner.feature, the answers file's scripted rule (task-211, requirements 1.73, REQ-RUN-24), with the scripted fake
 * agent replaying the spike's recorded sessions. The recorded question is "What specifically needs to be cached —
 * database queries, API responses, computed results, or something else?"; the answers file is invented.
 */
const QUESTION_REPLY = 'Cache the database queries only.';
/** What the public record keeps of a reply in a run held out in full (REQ-RES-06 as amended in 1.70). */
const HELD_OUT = 'held out';

interface ReplayedStep {
  readonly events: string;
  readonly resumes?: readonly string[];
}

/** The fake agent of HX, replaying recorded sessions per step; it counts the sessions it was asked for. */
function replaying(steps: Record<string, ReplayedStep>) {
  const dir = tempDir('bench-answers-');
  for (const name of [
    'approval.jsonl',
    'approval-with-question.jsonl',
    'question.jsonl',
    'completed.jsonl',
    'resumed.jsonl',
  ]) {
    copyFileSync(repoPath(join('test/fixtures/sessions', name)), join(dir, name));
  }
  const script = join(dir, 'script.json');
  writeFileSync(
    script,
    JSON.stringify({
      HX: Object.fromEntries(
        Object.entries(steps).map(([n, step]) => [
          n,
          {
            commands: ['true'],
            events: step.events,
            resumes: (step.resumes ?? []).map((events) => ({ events })),
          },
        ]),
      ),
    }),
  );
  const loaded = loadFakeScript(script);
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  const inner = fakeAgent(loaded.value, { dir, usdToEur: 0.9 });
  const resumes: ResumeRequest[] = [];
  let sessions = 0;
  const agent: AgentPort = {
    runStep: (request) => {
      sessions += 1;
      return inner.runStep(request);
    },
    resume: (request) => {
      resumes.push(request);
      return inner.resume(request);
    },
  };
  return { agent, resumes, sessions: () => sessions };
}

interface RunRecord {
  interventions: { step: number; kind: string; question?: string; reply: string; entries?: string[] }[];
}

/** HX judged, with `answers`, run in the baseline arm under approver policy `policy`. */
async function runHX(
  answers: unknown,
  steps: Record<string, ReplayedStep>,
  policy = 'v6',
  read: 'inputs' | 'card' = 'inputs',
  edit?: (card: Record<string, unknown>) => void,
): Promise<{
  record: RunRecord;
  resumes: ResumeRequest[];
  sessions: () => number;
  issues: readonly { path: string; message: string }[];
  outputDir: string;
  root: string;
  holdout: string;
}> {
  const yaml = completeCampaignYaml();
  yaml.harnesses = {};
  yaml.arms = ['baseline'];
  yaml.scenarios = [{ id: 'HX', version: '1.0' }];
  yaml.repetitions = { HX: 1 };
  yaml.agent = { name: 'fake', version: '1.0.0' };
  yaml.models = { default: 'fake-model' };
  yaml.approver_policy = policy;
  const repo = writeRepo(yaml, []);
  const judged = judgedHX({ answers, ...(edit === undefined ? {} : { card: edit }) });
  const dir = join(repo.root, 'scenarios', 'HX', '1.0');
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(judged.root, 'scenarios', 'HX', '1.0', 'scenario.yaml'), join(dir, 'scenario.yaml'));
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(repo.root, 'scenarios', 'leak-scan.yaml'));
  const checked = checkCampaign(repo.file, { holdout: judged.holdout, read });
  const double = replaying(steps);
  if (!checked.ok) {
    return {
      ...double,
      record: { interventions: [] },
      issues: checked.issues,
      outputDir: '',
      root: repo.root,
      holdout: judged.holdout,
    };
  }
  const { docker, git } = doubles();
  const summary = await runCampaign(checked.value, { docker, git, agent: double.agent });
  const outputDir = summary.runs[0]?.outputDir ?? '';
  const record = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as RunRecord;
  return { ...double, record, issues: [], outputDir, root: repo.root, holdout: judged.holdout };
}

const ANSWERS = {
  entries: [
    { id: 'db', match: ['DATABASE QUERIES'], reply: QUESTION_REPLY },
    { id: 'api', match: ['api responses'], reply: 'This reply is the second entry matching.' },
    { id: 'other', match: ['something unrelated'], reply: 'Never sent.' },
  ],
  default: S5_ANSWERS.default,
};
const QUESTION_STEPS = {
  '1': { events: 'question.jsonl', resumes: ['resumed.jsonl'] },
  '2': { events: 'completed.jsonl' },
};

describe("runner.feature, the answers file's scripted rule (task-211, REQ-RUN-24)", () => {
  it("@F6.5 A question matching an entry gets the entry's reply, recorded with the entry's id", async () => {
    const run = await runHX(
      { ...ANSWERS, entries: [ANSWERS.entries[0], ANSWERS.entries[2]] },
      QUESTION_STEPS,
    );
    expect(run.issues).toEqual([]);
    // The one entry matches (case-insensitively); the other does not, and the default is not added
    expect(run.resumes.map((resume) => [resume.step, resume.reply])).toEqual([[1, QUESTION_REPLY]]);
    expect(run.record.interventions).toEqual([
      { step: 1, kind: 'question', question: HELD_OUT, reply: HELD_OUT, entries: ['db'] },
    ]);
    // No second model: the run called the agent's two steps and one resume, nothing else
    expect(run.sessions()).toBe(2);
  });

  it('@F6.5 The question the answers file replied to is recorded, and the private copy keeps it with the reply', async () => {
    const run = await runHX(
      { ...ANSWERS, entries: [ANSWERS.entries[0], ANSWERS.entries[2]] },
      QUESTION_STEPS,
    );
    expect(run.issues).toEqual([]);
    // The public record holds neither the agent's message nor the reply
    expect(JSON.stringify(run.record)).not.toContain('database queries');
    expect(JSON.stringify(run.record)).not.toContain(QUESTION_REPLY);
    // The private copy, where the hold-out keeps the run's held-out files, holds both, unredacted
    const copy = privateRunDir(run.holdout, relative(run.root, run.outputDir));
    const kept = JSON.parse(
      readFileSync(join(copy, 'interventions.private.json'), 'utf8'),
    ) as RunRecord['interventions'];
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ step: 1, kind: 'question', reply: QUESTION_REPLY, entries: ['db'] });
    expect(kept[0]?.question).toContain('database queries');
    // The file is held out: the run's `.gitignore` names it
    expect(readFileSync(join(run.outputDir, '.gitignore'), 'utf8')).toContain('interventions.private.json');
    // An approval request has no question to keep
    const approval = await runHX(ANSWERS, {
      '1': { events: 'approval.jsonl', resumes: ['completed.jsonl'] },
      '2': { events: 'completed.jsonl' },
    });
    expect(approval.record.interventions[0]).not.toHaveProperty('question');
    expect(
      existsSync(
        join(
          privateRunDir(approval.holdout, relative(approval.root, approval.outputDir)),
          'interventions.private.json',
        ),
      ),
    ).toBe(false);
  });

  it('@F6.5 A question matching no entry gets the default reply', async () => {
    const run = await runHX({ ...ANSWERS, entries: [ANSWERS.entries[2]] }, QUESTION_STEPS);
    expect(run.issues).toEqual([]);
    expect(run.resumes.map((resume) => resume.reply)).toEqual([S5_ANSWERS.default]);
    expect(JSON.stringify(run.record)).not.toContain(S5_ANSWERS.default);
    expect(run.record.interventions).toEqual([
      { step: 1, kind: 'question', question: HELD_OUT, reply: HELD_OUT, entries: ['default'] },
    ]);
  });

  it('@F6.5 A message that matches several entries gets their replies in file order, each once', async () => {
    const run = await runHX(
      {
        ...ANSWERS,
        entries: [
          { id: 'second-in-text-first-in-file', match: ['api responses'], reply: 'First in file.' },
          { id: 'db', match: ['database queries', 'DATABASE'], reply: 'Second in file.' },
          { id: 'other', match: ['something unrelated'], reply: 'Never sent.' },
        ],
      },
      QUESTION_STEPS,
    );
    expect(run.resumes.map((resume) => resume.reply)).toEqual(['First in file.\n\nSecond in file.']);
    // One intervention for the one message (M-A3 counts it once), carrying both ids
    expect(run.record.interventions).toEqual([
      {
        step: 1,
        kind: 'question',
        question: HELD_OUT,
        reply: HELD_OUT,
        entries: ['second-in-text-first-in-file', 'db'],
      },
    ]);
  });

  it('@F6.5 A scenario with no answers file runs under v6 as under v5: the policy reply, no entries recorded', async () => {
    const [v6, v5] = [await runHX(false, QUESTION_STEPS, 'v6'), await runHX(false, QUESTION_STEPS, 'v5')];
    expect(v6.issues).toEqual([]);
    expect(v6.resumes.map((resume) => resume.reply)).toEqual(v5.resumes.map((resume) => resume.reply));
    expect(v6.resumes).toHaveLength(1);
    expect(v6.resumes[0]?.reply).not.toContain(S5_ANSWERS.default);
    expect(v6.record.interventions).toHaveLength(1);
    expect(v6.record.interventions[0]).toMatchObject({ step: 1, kind: 'question' });
    expect(v6.record.interventions[0]).not.toHaveProperty('entries');
    expect(v6.record.interventions).toEqual(v5.record.interventions);
  });

  it('@F6.5 A session that is not waiting is not answered, and an approval request keeps the policy reply', async () => {
    const quiet = await runHX(ANSWERS, {
      '1': { events: 'completed.jsonl' },
      '2': { events: 'completed.jsonl' },
    });
    expect(quiet.resumes).toEqual([]);
    expect(quiet.record.interventions).toEqual([]);
    const approval = await runHX(ANSWERS, {
      '1': { events: 'approval.jsonl', resumes: ['completed.jsonl'] },
      '2': { events: 'completed.jsonl' },
    });
    expect(approval.resumes.map((resume) => resume.reply)).toEqual(['Approved. Proceed.']);
    expect(approval.record.interventions).toEqual([{ step: 1, kind: 'approval', reply: HELD_OUT }]);
  });

  it("@F6.5 Under policy v7 a message that asks an approval and puts questions gets the entries' replies and then the approval reply", async () => {
    const steps = {
      '1': { events: 'approval-with-question.jsonl', resumes: ['completed.jsonl'] },
      '2': { events: 'completed.jsonl' },
    };
    const run = await runHX(ANSWERS, steps, 'v7');
    expect(run.issues).toEqual([]);
    // The question "Should the cache hold database queries?" matches the first entry; the rest of the message and
    // the approval request ("May I go ahead?") are not searched; the default is never added
    expect(run.resumes.map((resume) => [resume.step, resume.reply])).toEqual([
      [1, `${QUESTION_REPLY}\n\nApproved. Proceed.`],
    ]);
    // One intervention: an approval, with its entries and question, counted once (REQ-SCO-21, M-A3)
    expect(run.record.interventions).toEqual([
      { step: 1, kind: 'approval', question: HELD_OUT, reply: HELD_OUT, entries: ['db'] },
    ]);
    const copy = privateRunDir(run.holdout, relative(run.root, run.outputDir));
    const kept = JSON.parse(
      readFileSync(join(copy, 'interventions.private.json'), 'utf8'),
    ) as RunRecord['interventions'];
    // The recorded question is the paragraph's text only (REQ-SCO-20)
    expect(kept[0]?.question).toBe('Should the cache hold database queries?');
    // v6 answers the same message with the approval reply alone
    const v6 = await runHX(ANSWERS, steps, 'v6');
    expect(v6.resumes.map((resume) => resume.reply)).toEqual(['Approved. Proceed.']);
    expect(v6.record.interventions).toEqual([{ step: 1, kind: 'approval', reply: HELD_OUT }]);
  });

  it('@F6.5 Under policy v7 an approval request whose questions match no entry gets the approval reply alone', async () => {
    const run = await runHX(
      { ...ANSWERS, entries: [ANSWERS.entries[2]] },
      {
        '1': { events: 'approval-with-question.jsonl', resumes: ['completed.jsonl'] },
        '2': { events: 'completed.jsonl' },
      },
      'v7',
    );
    expect(run.resumes.map((resume) => resume.reply)).toEqual(['Approved. Proceed.']);
    expect(run.record.interventions).toEqual([{ step: 1, kind: 'approval', reply: HELD_OUT }]);
  });

  it("@F6.5 Under policy v7 a step's scripted verdict takes the approval reply's place after the entries' replies, and the delivery gets the verdict's text alone", async () => {
    const verdictText = 'Approved by Dana: yes.';
    const withVerdict = (card: Record<string, unknown>) => {
      card.approver = { name: 'Dana Okafor', email: 'dana@example.org' };
      const steps = card.steps as Record<string, unknown>[];
      steps[0] = { ...steps[0], verdict: { kind: 'approve', text: verdictText } };
    };
    const run = await runHX(
      ANSWERS,
      {
        '1': { events: 'approval-with-question.jsonl', resumes: ['completed.jsonl'] },
        '2': { events: 'completed.jsonl' },
      },
      'v7',
      'inputs',
      withVerdict,
    );
    expect(run.issues).toEqual([]);
    // The resume gets the entries' replies, then the verdict's text: not the policy's "Approved. Proceed."
    expect(run.resumes.map((resume) => [resume.step, resume.reply])).toEqual([
      [1, `${QUESTION_REPLY}\n\n${verdictText}`],
    ]);
    expect(run.record.interventions).toEqual([
      { step: 1, kind: 'approval', question: HELD_OUT, reply: HELD_OUT, entries: ['db'] },
    ]);
    // The verdict's delivery (the ledger) holds the verdict's text alone, none of the entries' replies
    const ledger = JSON.parse(readFileSync(join(run.outputDir, 'steps', '01', 'verdicts.json'), 'utf8')) as {
      deliveries: { reply: string; verdict: string }[];
    };
    expect(ledger.deliveries).toHaveLength(1);
    expect(ledger.deliveries[0]).toMatchObject({ verdict: 'approve', reply: verdictText });
  });

  it("@F6.5 Policy v7 answers a message that is only a question as v6 does, and v6 does not answer an approval's questions", async () => {
    const [v7, v6] = [await runHX(ANSWERS, QUESTION_STEPS, 'v7'), await runHX(ANSWERS, QUESTION_STEPS, 'v6')];
    expect(v7.resumes.map((resume) => resume.reply)).toEqual(v6.resumes.map((resume) => resume.reply));
    expect(v7.record.interventions).toEqual(v6.record.interventions);
    const none = await runHX(
      false,
      {
        '1': { events: 'approval-with-question.jsonl', resumes: ['completed.jsonl'] },
        '2': { events: 'completed.jsonl' },
      },
      'v7',
    );
    expect(none.resumes.map((resume) => resume.reply)).toEqual(['Approved. Proceed.']);
    expect(none.record.interventions).toEqual([{ step: 1, kind: 'approval', reply: HELD_OUT }]);
  });

  it('@F6.5 A scenario with an answers file is refused under an approver policy that does not read it', async () => {
    const run = await runHX(ANSWERS, QUESTION_STEPS, 'v5');
    expect(run.issues).toEqual([
      {
        path: 'scenarios[0]',
        message: 'HX@1.0: declares an answers file, which approver policy v5 does not read; pin v6 or v7',
      },
    ]);
  });

  it('@F6.5 The card-only check (campaign validate, estimate) refuses the same policy as a run does', async () => {
    const run = await runHX(ANSWERS, QUESTION_STEPS, 'v5', 'card');
    expect(run.issues).toEqual([
      {
        path: 'scenarios[0]',
        message: 'HX@1.0: declares an answers file, which approver policy v5 does not read; pin v6 or v7',
      },
    ]);
    expect((await runHX(ANSWERS, QUESTION_STEPS, 'v6', 'card')).issues).toEqual([]);
  });
});
