import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import { checkCampaign, runCampaign } from '../../../src/runner/index.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { HX, hxHoldout } from '../../support/held-out-fixture.js';
import { doubles } from '../../support/runner-doubles.js';
import { copyFileSync, mkdirSync } from 'node:fs';
import { repoPath } from '../../support/paths.js';

/** The record's file in the workspace (dl-039): named by the arm's instruction file. */
const RECORD = 'SESSION_LOG.md';
const RULES_DIGEST = 'b9589d201849';

function armYaml(caps: Record<string, number>): string {
  return stringify({
    name: 'baseline-log',
    setup: 'setup.sh',
    manual: 'manual.md',
    session_record: {
      caps: Object.fromEntries(
        Object.entries(caps).map(([version, characters]) => [
          version,
          { characters, rules_sha256: RULES_DIGEST },
        ]),
      ),
    },
  });
}

function logYaml(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...completeCampaignYaml(),
    harnesses: {},
    // Every campaign holds `baseline`: the runs of the log arm are the second of each pair.
    arms: ['baseline', 'baseline-log'],
    scenarios: [{ id: 'S1', version: '1.0' }],
    repetitions: { S1: 1 },
    agent: { name: 'fake', version: '1.0.0' },
    models: { default: 'fake-model' },
    ...overrides,
  };
}

function check(file: string, options = {}) {
  const checked = checkCampaign(file, options);
  if (!checked.ok) throw new Error(checked.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
  return checked.value;
}

/** A campaign of S1@1.0 (two steps) in the arm with `cap` characters. */
function s1(cap = 8410, yaml = logYaml(), steps = 2) {
  const { root, file } = writeRepo(yaml, ['S1@1.0'], steps);
  writeFileSync(join(root, 'arms', 'baseline-log', 'arm.yaml'), armYaml({ 'S1@1.0': cap }));
  return { root, file, checked: check(file) };
}

/** The second run's workspace: the log arm's, after `baseline`'s. */
const logWorkspace = (ports: { recorded: { creates: readonly { workspace: string }[] } }) =>
  ports.recorded.creates[1]?.workspace ?? '';

const assistant = (text: string, command: string) =>
  JSON.stringify({
    type: 'assistant',
    message: {
      content: [
        { type: 'text', text },
        { type: 'tool_use', name: 'Bash', input: { command } },
      ],
    },
  });

describe('the baseline-log arm: the delivery of the record (task-224, criterion 4)', () => {
  it('writes the record before each session: no session before at step 1, step 1 at step 2', async () => {
    const { checked } = s1();
    const seen = new Map<number, string>();
    const ports = doubles({
      transcriptOf: (request) => [assistant(`said at ${request.step}`, `ls step${request.step}`)],
      onStep: (request) => {
        if (ports.recorded.creates.length < 2) return;
        seen.set(request.step, readFileSync(join(logWorkspace(ports), RECORD), 'utf8'));
      },
    });

    await runCampaign(checked, ports);

    expect(seen.get(1)).toMatch(/No session came before this one/);
    const prompt = readFileSync(checked.scenarios[0]?.steps[0]?.promptPath ?? '', 'utf8');
    expect(seen.get(2)).toContain(prompt);
    expect(seen.get(2)).toContain('said at 1');
    expect(seen.get(2)).toContain('Bash ls step1');
    expect(seen.get(2)).not.toContain('said at 2');
  });

  it('commits it after the snapshot and before the next session, and the next step starts after that commit', async () => {
    const { checked } = s1();
    const ports = doubles();

    await runCampaign(checked, ports);

    const calls = ports.recorded.gitCalls;
    const commits = calls.flatMap((call, index) => (call.startsWith('commit ') ? [{ call, index }] : []));
    const labels = commits.map((entry) =>
      entry.call.replace(/^commit \S+ /, '').replace(/ --allow-empty$/, ''),
    );
    // The log arm's run is the second: its first record commit starts it.
    const start = labels.findIndex((label) => /session record before step 0?1$/.test(label));
    const after1 = (pattern: RegExp, from: number) =>
      labels.findIndex((label, index) => index > from && pattern.test(label));
    const step1 = after1(/step 0?1$/, start);
    const record2 = after1(/session record before step 0?2$/, step1);
    const step2 = after1(/step 0?2$/, record2);
    expect(start).toBeGreaterThan(-1);
    expect(step1).toBeGreaterThan(start);
    expect(record2).toBeGreaterThan(step1);
    expect(step2).toBeGreaterThan(record2);
    // Step 2's commits are those after the record's commit: its head is the base `messagesSince` reads.
    const after = calls.slice(commits[record2]?.index ?? 0);
    const head = after.find((call) => call.startsWith('head '));
    expect(head).toBeDefined();
    const messages = after.filter((call) => call.startsWith('messages '));
    expect(messages.length).toBeGreaterThan(0);
  });

  it("is in no step's patch: the file is gone from the workspace when a step's snapshot is taken", async () => {
    const { checked } = s1();
    const present: boolean[] = [];
    const ports = doubles({
      patchOf: (directory) => {
        present.push(existsSync(join(directory, RECORD)));
        return 'patch\n';
      },
    });

    await runCampaign(checked, ports);

    // The setup's patch is read first, then one per step: none sees the record.
    expect(present.length).toBeGreaterThanOrEqual(3);
    expect(present.every((here) => !here)).toBe(true);
  });
});

describe('the baseline-log arm: outside the score and what a run records (criteria 5 and 6)', () => {
  it("says in run.json when the agent edited the record, and the record's size, drops and cap per step", async () => {
    const { checked } = s1(400);
    const ports = doubles({
      transcriptOf: (request) => [assistant(`message ${request.step} ${'m'.repeat(300)}`, 'ls')],
      onStep: (request) => {
        if (request.step === 2 && ports.recorded.creates.length > 1) {
          writeFileSync(join(logWorkspace(ports), RECORD), 'my own notes\n');
        }
      },
    });

    const summary = await runCampaign(checked, ports);

    const run = JSON.parse(readFileSync(join(summary.runs[1]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      steps: { session_record: { characters: number; cap: number; edited: boolean; dropped: object } }[];
    };
    const [first, second] = run.steps;
    expect(first?.session_record).toMatchObject({ cap: 400, edited: false });
    expect(first?.session_record.characters).toBeGreaterThan(0);
    expect(second?.session_record).toMatchObject({ cap: 400, edited: true });
    // 400 characters cannot hold step 1's 300-character message and its tool line beside the prompt.
    expect(second?.session_record.dropped).toEqual({ tool_calls: 1, messages: 1 });
    expect(first?.session_record.dropped).toEqual({ tool_calls: 0, messages: 0 });
    // Never the record's own text.
    expect(JSON.stringify(run)).not.toContain('message 1');
  });

  it('keeps the words of a record out of the snapshot: an edit never reaches the patch', async () => {
    const { checked } = s1();
    const patches: string[] = [];
    const ports = doubles({
      onStep: () => {
        if (ports.recorded.creates.length > 1)
          writeFileSync(join(logWorkspace(ports), RECORD), 'a check word\n');
      },
      patchOf: (directory) => {
        patches.push(existsSync(join(directory, RECORD)) ? 'present' : 'absent');
        return 'p\n';
      },
    });

    await runCampaign(checked, ports);

    expect(new Set(patches)).toEqual(new Set(['absent']));
  });
});

describe('the baseline-log arm: a held-out version (criterion 6)', () => {
  it("holds the record out: in the run's held_out list, never in a committed file", async () => {
    const yaml = logYaml({ scenarios: [{ id: HX.id, version: HX.version }], repetitions: { [HX.id]: 1 } });
    const { root, file } = writeRepo(yaml, []);
    const dir = join(root, 'scenarios', HX.id, HX.version);
    mkdirSync(dir, { recursive: true });
    copyFileSync(repoPath('test/fixtures/scenarios/HX/1.0/scenario.yaml'), join(dir, 'scenario.yaml'));
    copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
    writeFileSync(join(root, 'arms', 'baseline-log', 'arm.yaml'), armYaml({ 'HX@1.0': 8410 }));
    const checked = check(file, { holdout: hxHoldout(), read: 'inputs' });

    const summary = await runCampaign(checked, doubles());

    const outputDir = summary.runs[1]?.outputDir ?? '';
    const run = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(run.held_out).toContain('steps/02/session-record.md');
    expect(run.held_out).toContain('steps/01/session-record.md');
    expect(readFileSync(join(outputDir, '.gitignore'), 'utf8')).toContain('steps/02/session-record.md');
  });
});

describe('the baseline-log arm: its scope (criterion 7)', () => {
  const reasons = (file: string) => {
    const checked = checkCampaign(file);
    return checked.ok ? [] : checked.issues.map((issue) => issue.message);
  };

  it('is refused on a scenario version with one step, naming the reason', () => {
    const { root, file } = writeRepo(logYaml(), ['S1@1.0'], 1);
    writeFileSync(join(root, 'arms', 'baseline-log', 'arm.yaml'), armYaml({ 'S1@1.0': 8410 }));
    expect(reasons(file).join('\n')).toMatch(/baseline-log.*S1@1\.0.*one step/);
  });

  it('is refused on a scenario version with no cap, naming the reason', () => {
    const { root, file } = writeRepo(logYaml(), ['S1@1.0'], 2);
    writeFileSync(join(root, 'arms', 'baseline-log', 'arm.yaml'), armYaml({ 'S2@1.1': 8410 }));
    expect(reasons(file).join('\n')).toMatch(/baseline-log.*S1@1\.0.*no cap/);
  });

  it('is refused with an agent whose transcripts the extract does not read', () => {
    const { root, file } = writeRepo(logYaml({ agent: { name: 'codex', version: '0.1.0' } }), ['S1@1.0']);
    writeFileSync(join(root, 'arms', 'baseline-log', 'arm.yaml'), armYaml({ 'S1@1.0': 8410 }));
    expect(reasons(file).join('\n')).toMatch(/baseline-log.*codex/);
  });
});
