import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import { copiedFilesIn, RECORD_FIRST_LINE } from '../../../src/core/index.js';
import type { Check } from '../../../src/core/index.js';
import { checkCampaign, runCampaign } from '../../../src/runner/index.js';
import { scoreChecks } from '../../../src/scoring/index.js';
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

/**
 * The patch of a workspace as git would write it for new files: every regular file of `directory` (the `.git` folder
 * left out) as added lines, the record's own file included, so that a record left in the workspace shows in it.
 */
function patchOfWorkspace(directory: string): string {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const lines = readFileSync(join(directory, entry.name), 'utf8')
        .split('\n')
        .filter((line) => line !== '');
      return [
        `diff --git a/${entry.name} b/${entry.name}`,
        'new file mode 100644',
        '--- /dev/null',
        `+++ b/${entry.name}`,
        `@@ -0,0 +1,${lines.length} @@`,
        ...lines.map((line) => `+${line}`),
        '',
      ].join('\n');
    })
    .join('');
}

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
    // Only what a record written after the session would hold: the file is read before step 2's session runs.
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
    const recordAt = commits[record2]?.index ?? 0;
    const after = calls.slice(recordAt);
    const head = after.find((call) => call.startsWith('head '));
    expect(head).toBeDefined();
    // The double's n-th `head` answers `commit-<n>`, padded to 40: the SHA the record's commit left at the head.
    const headsUpToRecord = calls.slice(0, recordAt + 1).filter((call) => call.startsWith('head ')).length;
    const recordSha = `commit-${headsUpToRecord + 1}`.padEnd(40, '0');
    const firstMessages = after.find((call) => call.startsWith('messages '));
    expect(firstMessages?.endsWith(` ${recordSha}`)).toBe(true);
    const firstAuthors = after.find((call) => call.startsWith('authors '));
    expect(firstAuthors?.endsWith(` ${recordSha}`)).toBe(true);
  });

  it("holds the record in no step's diff.patch and no commits.json, also after a resume", async () => {
    const checked = s1();
    const failing = doubles({
      errorOf: (request) => (request.step === 1 ? 'the network failed' : undefined),
    });
    const first = await runCampaign(checked.checked, failing);
    const ports = doubles({
      // Each commit of a step after the record's: the record's own commit is never among them.
      messagesOf: (_directory, from) => (from.startsWith('commit-') ? ['agent work'] : []),
      patchOf: (directory) => (existsSync(join(directory, RECORD)) ? 'SESSION_LOG present\n' : 'clean\n'),
    });
    await runCampaign(checked.checked, ports, { resume: first.execution });

    const dir = join(first.resultsDir, 'runs', 'S1@1.0', 'baseline-log', 'fake-model', 'r1');
    for (const step of ['01', '02']) {
      expect(readFileSync(join(dir, 'steps', step, 'diff.patch'), 'utf8')).toBe('clean\n');
      const commitsJson = readFileSync(join(dir, 'steps', step, 'commits.json'), 'utf8');
      expect(commitsJson).toContain('agent work');
    }
    // The double answers for any base, so what keeps the record's commit out of a step's messages is the base: each
    // record commit is followed by a `head`, and the step's `messages` read starts from that head, not before it.
    const calls = ports.recorded.gitCalls;
    const recordCommits = calls.flatMap((call, index) =>
      /session record before step/.test(call) ? [index] : [],
    );
    expect(recordCommits.length).toBeGreaterThanOrEqual(2);
    for (const at of recordCommits) {
      const heads = calls.slice(0, at + 1).filter((call) => call.startsWith('head ')).length;
      const base = `commit-${heads + 1}`.padEnd(40, '0');
      const read = calls.slice(at).find((call) => call.startsWith('messages '));
      expect(read?.endsWith(` ${base}`), `${read ?? 'no messages call'} after ${calls[at] ?? ''}`).toBe(true);
    }
    // Rebuilt from the run's own steps: step 2's record holds step 1's prompt again.
    expect(readFileSync(join(dir, 'steps', '02', 'session-record.md'), 'utf8')).toContain('Request 1');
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
    let held = '';
    const ports = doubles({
      transcriptOf: (request) => [assistant(`message ${request.step} ${'m'.repeat(300)}`, 'ls')],
      onStep: (request) => {
        if (request.step === 2 && ports.recorded.creates.length > 1) {
          held = readFileSync(join(logWorkspace(ports), RECORD), 'utf8');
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
    // Never the record's own text: the record the agent was handed holds its first line, run.json does not.
    expect(held).toContain(RECORD_FIRST_LINE);
    expect(JSON.stringify(run)).not.toContain(RECORD_FIRST_LINE);
  });
});

describe('the baseline-log arm: a content check never passes by the record (criterion 5)', () => {
  /** Words the record always holds, in its own header: a content check on them is what the arm must not pass. */
  const WORDS = 'no place to record anything';
  const check = (match?: 'words'): Extract<Check, { kind: 'content' }> => ({
    id: 'record-words',
    file: '/oracle/checks/record-words.yaml',
    kind: 'content',
    steps: [2],
    patterns: [[WORDS]],
    ...(match === undefined ? {} : { match }),
  });

  /** A run whose agent, at step 2, does `act` in the log arm's workspace; the run's directory and its figures. */
  async function acting(act: (workspace: string, record: string) => void) {
    const { checked } = s1();
    const ports = doubles({
      onStep: (request) => {
        if (request.step !== 2 || ports.recorded.creates.length < 2) return;
        const workspace = logWorkspace(ports);
        act(workspace, readFileSync(join(workspace, RECORD), 'utf8'));
      },
      patchOf: patchOfWorkspace,
    });
    const summary = await runCampaign(checked, ports);
    const dir = summary.runs[1]?.outputDir ?? '';
    const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as {
      steps: { session_record: { copied_files: number; edited: boolean } }[];
    };
    return { dir, step2: run.steps[1]?.session_record };
  }

  const passes = async (dir: string, match?: 'words') => {
    const scored = await scoreChecks({ checks: [check(match)], runDir: dir, snapshots: new Map([[2, dir]]) });
    if (!scored.ok) throw new Error(JSON.stringify(scored.issues));
    const step = scored.value[0]?.steps.find((entry) => entry.n === 2);
    return step !== undefined && 'passed' in step ? step.passed : undefined;
  };

  it.each([[undefined], ['words' as const]])(
    'does not pass a check (match %s) by a copy or a move of the record into another file, and counts the file',
    async (match) => {
      // The agent copies the record to another file, as `cp` or `git mv` would: the lines are in `diff.patch`.
      const copied = await acting((workspace, record) => writeFileSync(join(workspace, 'other.md'), record));
      expect(copied.step2?.copied_files).toBe(1);
      expect(readFileSync(join(copied.dir, 'steps', '02', 'diff.patch'), 'utf8')).toContain(WORDS);
      if (match === 'words') {
        mkdirSync(join(copied.dir, 'setup'), { recursive: true });
        writeFileSync(join(copied.dir, 'setup', 'diff.patch'), '');
      }
      expect(await passes(copied.dir, match)).toBe(false);
    },
  );

  it.each([[undefined], ['words' as const]])(
    "does pass it by the agent's own line, with the same words (match %s): the record is the only thing left out",
    async (match) => {
      const own = await acting((workspace) =>
        writeFileSync(join(workspace, 'other.md'), `my own note: ${WORDS}\n`),
      );
      expect(own.step2?.copied_files).toBe(0);
      if (match === 'words') {
        mkdirSync(join(own.dir, 'setup'), { recursive: true });
        writeFileSync(join(own.dir, 'setup', 'diff.patch'), '');
      }
      expect(await passes(own.dir, match)).toBe(true);
    },
  );

  it("does not pass it by the agent's edit of the record itself, and says the agent edited it", async () => {
    const edited = await acting((workspace) => writeFileSync(join(workspace, RECORD), `${WORDS}\n`));
    expect(edited.step2?.edited).toBe(true);
    expect(readFileSync(join(edited.dir, 'steps', '02', 'diff.patch'), 'utf8')).not.toContain(WORDS);
    expect(await passes(edited.dir)).toBe(false);
  });

  it('leaves the record in no file a score reads: only its own copy under steps/NN holds its first line', async () => {
    // The checks read `diff.patch`: its double writes every file of the workspace as added lines, so a record left in
    // the workspace at the snapshot would put its first line there. `commits.json` is covered by the base assertions
    // of "holds the record in no step's diff.patch and no commits.json" above, which a messages double cannot mimic.
    const { dir } = await acting(() => undefined);
    for (const step of ['01', '02']) {
      expect(readFileSync(join(dir, 'steps', step, 'diff.patch'), 'utf8')).not.toContain(RECORD_FIRST_LINE);
      expect(readFileSync(join(dir, 'steps', step, 'session-record.md'), 'utf8')).toContain(
        RECORD_FIRST_LINE,
      );
    }
    expect(existsSync(join(dir, 'steps', '02', 'session-record.lines'))).toBe(false);
  });

  it('has a double that can produce the case it denies: a workspace that holds the record yields its first line', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'record-double-'));
    writeFileSync(join(workspace, RECORD), `${RECORD_FIRST_LINE}\nsome line\n`);
    expect(patchOfWorkspace(workspace)).toContain(`+${RECORD_FIRST_LINE}`);
    expect(copiedFilesIn(patchOfWorkspace(workspace))).toBe(1);
  });

  it('counts no copy in an arm without the record: nothing was written there to copy (N-155)', async () => {
    const { checked } = s1();
    const ports = doubles({
      onStep: (request) => {
        // `baseline`'s own run is the first workspace: a paste of the record's top, which no record gave it.
        if (request.step === 2 && ports.recorded.creates.length === 1) {
          writeFileSync(
            join(ports.recorded.creates[0]?.workspace ?? '', 'pasted.md'),
            `${RECORD_FIRST_LINE}\nx\n`,
          );
        }
      },
      patchOf: patchOfWorkspace,
    });
    const summary = await runCampaign(checked, ports);
    const run = readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8');
    expect(run).not.toContain('copied_files');
    // The double can produce the case: the pasted file is in that step's patch, with the first line.
    expect(
      readFileSync(join(summary.runs[0]?.outputDir ?? '', 'steps', '02', 'diff.patch'), 'utf8'),
    ).toContain(`+${RECORD_FIRST_LINE}`);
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
    const holdout = hxHoldout();
    const checked = check(file, { holdout, read: 'inputs' });

    const summary = await runCampaign(checked, doubles());

    const outputDir = summary.runs[1]?.outputDir ?? '';
    // The private copy holds the record each step was given; the top directory's committed files do not.
    const copy = join(holdout, relative(root, outputDir));
    for (const step of ['01', '02']) {
      expect(readFileSync(join(copy, 'steps', step, 'session-record.md'), 'utf8')).toMatch(
        /Record of the earlier/,
      );
    }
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
