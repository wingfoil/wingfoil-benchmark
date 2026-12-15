import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { Scenario } from '../../../src/core/index.js';
import { addHeldOut, HELD_OUT, moveHeldOutAttempt, sealHeldOut } from '../../../src/runner/index.js';
import { privatePath } from '../../../src/scenario/index.js';
import { HX_DIGEST } from '../../support/held-out-fixture.js';
import { tempDir } from '../../support/scenario-fixture.js';

const RUN = 'results/abc/1/runs/HX@1.0/baseline/m/r1';

function write(root: string, files: Readonly<Record<string, string>>): void {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
}

/** A full hold-out scenario as the seal reads it: its hold-out's root and its card's digests. */
function scenarioWith(holdoutRoot: string): Scenario {
  return {
    heldOut: {
      root: holdoutRoot,
      dir: join(holdoutRoot, 'scenarios/HX/1.0'),
      read: 'inputs',
      digest: HX_DIGEST,
    },
  } as unknown as Scenario;
}

describe('sealing a full hold-out run (REQ-RES-06 as amended in 1.70, task-197)', () => {
  it("carries a resume's move to the private copy: what the top record lists goes to attempts/<k>/", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    // The private copy as the second attempt's seal left it, one earlier attempt already under attempts/1/.
    write(join(holdout, RUN), {
      'steps/02/transcript.jsonl': 'second attempt\n',
      'launches.json': '[]\n',
      'attempts/1/launches.json': '[1]\n',
    });
    // The run's directory on a machine that holds none of them: its committed records only.
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['attempts/1/launches.json', 'launches.json', 'steps/02/transcript.jsonl'] })}\n`,
    });

    moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 2);

    expect(existsSync(join(holdout, RUN, 'steps'))).toBe(false);
    expect(existsSync(join(holdout, RUN, 'launches.json'))).toBe(false);
    expect(readFileSync(join(holdout, RUN, 'attempts/2/steps/02/transcript.jsonl'), 'utf8')).toBe(
      'second attempt\n',
    );
    expect(readFileSync(join(holdout, RUN, 'attempts/2/launches.json'), 'utf8')).toBe('[]\n');
    expect(readFileSync(join(holdout, RUN, 'attempts/1/launches.json'), 'utf8')).toBe('[1]\n');
  });

  it('refuses the move, rather than skip it, when the copy holds a file no record of this checkout names (round 4, SF-G)', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n', 'stray.txt': 'not this run\n' });
    write(join(repo, RUN), { 'run.json': `${JSON.stringify({ held_out: ['launches.json'] })}\n` });

    expect(() => moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1)).toThrow(
      `${RUN} cannot be resumed: the private copy holds files no record of this checkout names: stray.txt.`,
    );
    expect(readFileSync(join(holdout, RUN, 'launches.json'), 'utf8')).toBe('[]\n');
    expect(existsSync(join(holdout, RUN, 'attempts'))).toBe(false);
  });

  it("refuses the move when a listed name is both at the copy's top and under attempts/<k>/: the copy is ahead (round 4, SF-G)", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    // Machine A sealed attempt 2 and synced the copy, not its results: attempt 1's file under attempts/1/, attempt 2's
    // at the top. This checkout is still at attempt 1 and resumes it as attempt 1.
    write(join(holdout, RUN), { 'launches.json': '[2]\n', 'attempts/1/launches.json': '[1]\n' });
    write(join(repo, RUN), { 'run.json': `${JSON.stringify({ held_out: ['launches.json'] })}\n` });

    expect(() => moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1)).toThrow(
      `${RUN} cannot be resumed: the private copy holds these held-out files both at the run's top and under ` +
        `attempts/1/: launches.json.`,
    );
    expect(readFileSync(join(holdout, RUN, 'launches.json'), 'utf8')).toBe('[2]\n');
    expect(readFileSync(join(holdout, RUN, 'attempts/1/launches.json'), 'utf8')).toBe('[1]\n');
  });

  it("refuses the move when the copy holds an attempts/<n> this checkout's records lack (round 4, SF-G)", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    // Attempt 1's and attempt 2's files under attempts/, the top empty: names disjoint from this checkout's list.
    write(join(holdout, RUN), {
      'attempts/1/launches.json': '[1]\n',
      'attempts/2/notes.md': 'second\n',
    });
    write(join(repo, RUN), { 'run.json': `${JSON.stringify({ held_out: ['launches.json'] })}\n` });

    expect(() => moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1)).toThrow(
      `${RUN} cannot be resumed: the private copy holds files no record of this checkout names: attempts/2/notes.md.`,
    );
    expect(existsSync(join(holdout, RUN, 'attempts/2/notes.md'))).toBe(true);
  });

  it('refuses the move, naming it, when a record lists an entry that is not a path below the run (round 4, N12)', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n' });
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['../escape.json', 'launches.json'] })}\n`,
    });

    expect(() => moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1)).toThrow(
      `${RUN} cannot be resumed: its records list held-out entries that are not paths below the run: ` +
        `"../escape.json" (run.json).`,
    );
    expect(existsSync(join(holdout, RUN, 'attempts'))).toBe(false);
  });

  it("gives the seal's remedy, not a copy to make, when the only problem is an entry that is not a path (task-197 round 5, nit 1)", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n' });
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['../escape.json', 'launches.json'] })}\n`,
    });

    let message = '';
    try {
      moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('Correct the entries named in those records');
    expect(message).not.toContain('Make the private copy');
  });

  it('names a `held_out` that is not a list, never reads it as empty unsaid (task-197 round 5, nit 2)', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n' });
    write(join(repo, RUN), { 'run.json': `${JSON.stringify({ held_out: 'launches.json' })}\n` });

    expect(() => moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1)).toThrow(
      `${RUN} cannot be resumed: its records list held-out entries that are not paths below the run: ` +
        '{"held_out":"launches.json"} (run.json)',
    );
  });

  it('refuses the move, naming the files to synchronise, when a listed file is neither here nor in the copy', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n' });
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['launches.json', 'steps/01/transcript.jsonl'] })}\n`,
    });

    expect(() => moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1)).toThrow(
      `${RUN} cannot be resumed: neither this checkout nor the private copy holds the held-out files its records ` +
        `list: steps/01/transcript.jsonl. Copy them to the private copy at ${RUN}/ from the machine that ran it, ` +
        'then resume',
    );
    // Nothing moved: the copy is as it was.
    expect(readFileSync(join(holdout, RUN, 'launches.json'), 'utf8')).toBe('[]\n');
    expect(existsSync(join(holdout, RUN, 'attempts'))).toBe(false);
  });

  it('finishes a move that stopped part-way, and writes from here a listed file the copy lacks', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    // launches.json already moved by a move that stopped; the transcript still at the top; the notes in no copy.
    write(join(holdout, RUN), {
      'attempts/1/launches.json': '[]\n',
      'steps/01/transcript.jsonl': 'first attempt\n',
    });
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['launches.json', 'notes.md', 'steps/01/transcript.jsonl'] })}\n`,
      'notes.md': 'held here\n',
    });

    moveHeldOutAttempt(join(repo, RUN), scenarioWith(holdout), repo, 1);

    expect(readFileSync(join(holdout, RUN, 'attempts/1/launches.json'), 'utf8')).toBe('[]\n');
    expect(readFileSync(join(holdout, RUN, 'attempts/1/steps/01/transcript.jsonl'), 'utf8')).toBe(
      'first attempt\n',
    );
    expect(readFileSync(join(holdout, RUN, 'attempts/1/notes.md'), 'utf8')).toBe('held here\n');
    expect(existsSync(join(holdout, RUN, 'steps'))).toBe(false);
  });

  it('fails the seal, rather than list it, when an earlier held-out file is neither here nor in the copy', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(repo, RUN), {
      'run.json': '{}\n',
      'attempts/1/run.json': `${JSON.stringify({ held_out: ['steps/02/transcript.jsonl'] })}\n`,
    });

    expect(() => sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo)).toThrow(
      `the private copy of ${RUN} lost held-out files its records list: attempts/1/steps/02/transcript.jsonl`,
    );
  });

  it("protects the public side before the seal fails: the attempt's held-out files are listed, ignored and copied (round 4, SF-H)", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(repo, RUN), {
      'run.json': '{}\n',
      'attempts/1/run.json': `${JSON.stringify({ held_out: ['steps/02/transcript.jsonl'] })}\n`,
      'steps/01/transcript.jsonl': 'this attempt\n',
      'diff.patch': 'the diff\n',
    });

    expect(() => sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo)).toThrow(
      /lost held-out files its records list: attempts\/1\/steps\/02\/transcript\.jsonl\. This attempt's held-out files are listed in .*\.gitignore and copied: copy the lost ones to the private copy at .* from the machine that ran it/,
    );
    const ignored = readFileSync(join(repo, RUN, '.gitignore'), 'utf8').split('\n');
    expect(ignored).toContain('/steps/01/transcript.jsonl');
    expect(ignored).toContain('/diff.patch');
    expect(ignored).toContain('/attempts/1/steps/02/transcript.jsonl');
    const record = JSON.parse(readFileSync(join(repo, RUN, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toEqual(
      expect.arrayContaining([
        'diff.patch',
        'steps/01/transcript.jsonl',
        'attempts/1/steps/02/transcript.jsonl',
      ]),
    );
    expect(readFileSync(join(holdout, RUN, 'steps/01/transcript.jsonl'), 'utf8')).toBe('this attempt\n');
    expect(readFileSync(join(holdout, RUN, 'diff.patch'), 'utf8')).toBe('the diff\n');
  });

  it('fails the seal, after protecting the public side, when a record lists an entry that is not a path below the run (round 4, N12)', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['../escape.json', 7] })}\n`,
      'launches.json': '[]\n',
    });

    expect(() => sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo)).toThrow(
      `the records of ${RUN} list held-out entries that are not paths below the run: "../escape.json" (run.json), ` +
        '7 (run.json)',
    );
    expect(readFileSync(join(repo, RUN, '.gitignore'), 'utf8')).toBe('/launches.json\n');
    expect(existsSync(join(holdout, RUN, 'launches.json'))).toBe(true);
  });

  it("holds out run.json's interventions' replies, as the approver ruled after round 4", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({
        outcome: 'completed',
        interventions: [{ step: 2, kind: 'question', reply: 'use the party table' }],
      })}\n`,
      'attempts/1/run.json': `${JSON.stringify({
        interventions: [{ step: 1, kind: 'question', reply: 'the rounding rule' }],
      })}\n`,
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    const read = (path: string) =>
      JSON.parse(readFileSync(join(repo, RUN, path), 'utf8')) as { interventions: unknown[] };
    expect(read('run.json').interventions).toEqual([{ step: 2, kind: 'question', reply: HELD_OUT }]);
    expect(read('attempts/1/run.json').interventions).toEqual([
      { step: 1, kind: 'question', reply: HELD_OUT },
    ]);
  });

  it("keeps in the copy and the list an earlier attempt's held-out files this machine does not hold", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    // The copy after the resume's move: the first attempt's files under attempts/1/.
    write(join(holdout, RUN), { 'attempts/1/steps/02/transcript.jsonl': 'first attempt\n' });
    // The resumed run on another machine: the first attempt's committed record only, the second at the top.
    write(join(repo, RUN), {
      'run.json': '{}\n',
      'attempts/1/run.json': `${JSON.stringify({ held_out: ['steps/02/transcript.jsonl'] })}\n`,
      'steps/01/transcript.jsonl': 'second attempt\n',
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    expect(readFileSync(join(holdout, RUN, 'attempts/1/steps/02/transcript.jsonl'), 'utf8')).toBe(
      'first attempt\n',
    );
    expect(readFileSync(join(holdout, RUN, 'steps/01/transcript.jsonl'), 'utf8')).toBe('second attempt\n');
    const record = JSON.parse(readFileSync(join(repo, RUN, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toEqual(['attempts/1/steps/02/transcript.jsonl', 'steps/01/transcript.jsonl']);
  });

  it('deletes from the copy only a name an earlier list held that the new one drops and this machine holds', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'steps/01/usage.json': '{}\n', 'launches.json': '[]\n' });
    // An earlier seal held out a usage file (now committed) and launches.json (absent here, so kept).
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ held_out: ['launches.json', 'steps/01/usage.json'] })}\n`,
      'steps/01/usage.json': '{}\n',
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    expect(existsSync(join(holdout, RUN, 'steps/01/usage.json'))).toBe(false);
    expect(existsSync(join(holdout, RUN, 'launches.json'))).toBe(true);
    const record = JSON.parse(readFileSync(join(repo, RUN, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toEqual(['launches.json']);
  });

  it("redacts every committed record's text, at the top and in an earlier attempt never sealed", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    const fixer = { usage: { turns: 1 }, interventions: ['the party table'], error: 'the party table' };
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ outcome: 'failed', error: 'quoting the party table' })}\n`,
      'review/loop.json': `${JSON.stringify({ outcome: 'failed', reason: 'the party table' })}\n`,
      'attempts/1/run.json': `${JSON.stringify({ outcome: 'interrupted', error: 'the party table' })}\n`,
      'attempts/1/review/loop.json': `${JSON.stringify({ outcome: 'failed', reason: 'the party table' })}\n`,
      'attempts/1/review/1/fixer-usage.json': `${JSON.stringify(fixer)}\n`,
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    const read = (path: string) =>
      JSON.parse(readFileSync(join(repo, RUN, path), 'utf8')) as Record<string, unknown>;
    expect(read('run.json').error).toBe(HELD_OUT);
    expect(read('review/loop.json').reason).toBe(HELD_OUT);
    expect(read('attempts/1/run.json').error).toBe(HELD_OUT);
    expect(read('attempts/1/review/loop.json').reason).toBe(HELD_OUT);
    expect(read('attempts/1/review/1/fixer-usage.json')).toMatchObject({
      interventions: [HELD_OUT],
      error: HELD_OUT,
    });
  });

  it("never seals a directory that is not a run's: the copy of a campaign or an execution is left as it is", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, 'results/abc/1'), { 'other/run/launches.json': '[]\n' });
    write(join(repo, 'results/abc/1'), { 'run.json': '{}\n', 'launches.json': '[]\n' });

    expect(() => sealHeldOut(join(repo, 'results/abc/1'), scenarioWith(holdout), repo)).toThrow(
      /is not a run's path below results\//,
    );
    expect(() => moveHeldOutAttempt(join(repo, 'results/abc'), scenarioWith(holdout), repo, 1)).toThrow(
      /is not a run's path below results\//,
    );
    expect(existsSync(join(holdout, 'results/abc/1/other/run/launches.json'))).toBe(true);
    for (const path of [
      'results/abc',
      'results/abc/1',
      'results/abc/1/runs/HX@1.0',
      'results/x/launches.json',
    ])
      expect(() => privatePath(holdout, path)).toThrow(/is not a run's path below results\//);
    expect(privatePath(holdout, `${RUN}/attempts/1/launches.json`)).toBe(
      join(holdout, RUN, 'attempts/1/launches.json'),
    );
  });

  it("keeps a fixer's usage committed with its error and the approver's replies held out", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(repo, RUN), {
      'run.json': '{}\n',
      'review/1/fixer-usage.json': JSON.stringify({
        usage: { turns: 2 },
        interventions: ['use the party table', 'go on'],
        outcome: 'failed',
        error: 'the rule on rounding stopped it',
      }),
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    expect(JSON.parse(readFileSync(join(repo, RUN, 'review/1/fixer-usage.json'), 'utf8'))).toEqual({
      usage: { turns: 2 },
      interventions: [HELD_OUT, HELD_OUT],
      outcome: 'failed',
      error: HELD_OUT,
    });
    expect(readFileSync(join(repo, RUN, '.gitignore'), 'utf8')).toBe('');
  });

  it('adds a later file to the held-out list and the copy without shrinking either', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n' });
    // Scored on a machine where the run's own held-out files are absent: only run.json and the new file are there.
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ holdout: 'full', held_out: ['launches.json'] })}\n`,
      'score.private.json': '{}\n',
    });

    addHeldOut(join(repo, RUN), scenarioWith(holdout), repo, ['score.private.json']);

    const record = JSON.parse(readFileSync(join(repo, RUN, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toEqual(['launches.json', 'score.private.json']);
    expect(readFileSync(join(repo, RUN, '.gitignore'), 'utf8')).toBe('/launches.json\n/score.private.json\n');
    expect(existsSync(join(holdout, RUN, 'launches.json'))).toBe(true);
    expect(existsSync(join(holdout, RUN, 'score.private.json'))).toBe(true);
  });
});
