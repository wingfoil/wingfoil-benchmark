import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  heldOutDigests,
  heldOutFilesOf,
  heldOutVersionDir,
  isCommittedFile,
  privatePath,
} from '../../../src/scenario/held-out.js';
import { HX, HX_DIGEST } from '../../support/held-out-fixture.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

describe('where a held-out file lives (REQ-RES-06 as amended in 1.70, task-197)', () => {
  it("digests the fixture hold-out's inputs and oracle as its card holds them", () => {
    const dir = heldOutVersionDir(repoPath('test/fixtures/holdout'), HX.id, HX.version);
    expect(heldOutDigests(dir)).toEqual(HX_DIGEST);
  });

  it("puts a run's held-out file in the private copy at the run's path relative to the repository", () => {
    expect(privatePath('/h', 'results/abc/1/runs/HX@1.0/baseline/m/r1/launches.json')).toBe(
      '/h/results/abc/1/runs/HX@1.0/baseline/m/r1/launches.json',
    );
    expect(privatePath('/h', 'results/dry-runs/3/runs/HX@1.0/baseline/m/r1/setup/log.txt')).toBe(
      '/h/results/dry-runs/3/runs/HX@1.0/baseline/m/r1/setup/log.txt',
    );
  });

  it("commits a closed list of a run's files, an earlier attempt's included, and holds out every other", () => {
    const committed = [
      'run.json',
      'score.json',
      'usage.json',
      'steps/01/usage.json',
      'review/loop.json',
      'attempts/1/run.json',
      'attempts/1/score.json',
      'attempts/1/steps/02/usage.json',
      'attempts/2/review/loop.json',
      '.gitignore',
    ];
    const heldOut = [
      'launches.json',
      'verdicts.json',
      'commits.json',
      'setup/log.txt',
      'setup/diff.patch',
      'steps/01/diff.patch',
      'steps/01/transcript.jsonl',
      'review/rounds/1/findings.json',
      'review/rounds/1/fix.patch',
      'score.private.json',
      'attempts/1/steps/01/transcript.jsonl',
      'attempts/1/launches.json',
      'notes.txt',
    ];
    expect(committed.filter((file) => !isCommittedFile(file))).toEqual([]);
    expect(heldOut.filter((file) => isCommittedFile(file))).toEqual([]);
  });

  it("lists a run directory's held-out files, sorted", () => {
    const run = tempDir('bench-held-out-run-');
    for (const file of ['run.json', 'steps/01/usage.json', 'steps/01/transcript.jsonl', 'launches.json']) {
      mkdirSync(dirname(join(run, file)), { recursive: true });
      writeFileSync(join(run, file), '{}\n');
    }
    expect(heldOutFilesOf(run)).toEqual(['launches.json', 'steps/01/transcript.jsonl']);
  });
});
