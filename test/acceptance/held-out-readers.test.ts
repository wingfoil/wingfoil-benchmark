import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { main } from '../../src/cli/index.js';
import { HX, HX_STEP_1, HX_STEP_2, hxHoldout } from '../support/held-out-fixture.js';
import { storedRun } from '../support/score-fixture.js';

/** What a run of HX's agent said at step `n`: a line only a transcript holds. */
const SAID = (n: number) => `the agent's words at step ${n} of the held-out run`;
const transcript = (n: number) =>
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: SAID(n) }] } });

afterEach(() => vi.unstubAllEnvs());

/** A sealed run of HX with transcripts, and the hold-out whose private copy holds its held-out files. */
async function sealedRun() {
  const holdout = hxHoldout();
  const run = await storedRun({
    scenario: HX.id,
    holdout,
    steps: [HX_STEP_1, HX_STEP_2.recorded],
    transcript,
  });
  return { ...run, holdout };
}

async function bench(root: string, holdout: string | undefined, ...argv: string[]) {
  vi.stubEnv('BENCH_HOLDOUT_PATH', holdout ?? '');
  let stdout = '';
  let stderr = '';
  const code = await main(
    argv,
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    undefined,
    root,
  );
  return { code, stdout, stderr };
}

describe("results.feature, a full hold-out run's readers (task-201, requirements 1.70)", () => {
  it('@F6.4 @F6.7 run show reads the held-out files from the private copy', async () => {
    // Given a sealed run of a full hold-out version
    const run = await sealedRun();
    // When it is shown with the hold-out path
    const shown = await bench(run.root, run.holdout, 'run', 'show', run.runDir);
    // Then it prints each step's transcript and diff, read from the private copy
    expect(shown.code, shown.stderr).toBe(0);
    expect(shown.stdout).toContain(SAID(1));
    expect(shown.stdout).toContain(SAID(2));
    expect(shown.stdout).toContain('scaleRecipe');
    expect(shown.stdout).not.toContain('held out');
  });

  it('@F6.4 @F6.7 run show prints `held out` for each held-out file when there is no hold-out path', async () => {
    // Given a sealed run whose files are all in the run's directory
    const run = await sealedRun();
    // When it is shown without the hold-out path
    const shown = await bench(run.root, undefined, 'run', 'show', run.runDir);
    // Then it exits 0 and prints each held-out file as `held out`, and none of their content
    expect(shown.code, shown.stderr).toBe(0);
    expect(shown.stdout.match(/^held out$/gm)?.length).toBeGreaterThanOrEqual(4);
    expect(shown.stdout).not.toContain(SAID(1));
    expect(shown.stdout).not.toContain('scaleRecipe');
  });

  it('@F6.4 @F6.7 a held-out file present only in the run directory is printed as `held out`', async () => {
    // Given a sealed run, one of whose held-out files is gone from the private copy but kept in the run's directory
    const run = await sealedRun();
    rmSync(join(run.holdout, relative(run.root, run.runDir), 'steps', '02', 'transcript.jsonl'));
    // When it is shown with the hold-out path
    const shown = await bench(run.root, run.holdout, 'run', 'show', run.runDir);
    // Then step 2's transcript is `held out` and step 1's is printed
    expect(shown.code, shown.stderr).toBe(0);
    expect(shown.stdout).toContain(SAID(1));
    expect(shown.stdout).not.toContain(SAID(2));
    expect(shown.stdout.match(/^held out$/gm)).toHaveLength(1);
  });

  it('@F6.4 @F6.7 a run marked `holdout: full` is held out whatever its list holds: no file of its directory is read', async () => {
    // Given a sealed run whose `held_out` list is gone from its record, with its files still in the run's directory
    const run = await sealedRun();
    const file = join(run.runDir, 'run.json');
    const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    // (an undefined member is not written: the record then has no `held_out`)
    writeFileSync(file, JSON.stringify({ ...record, holdout: 'full', held_out: undefined }));
    // When it is shown without the hold-out path
    const shown = await bench(run.root, undefined, 'run', 'show', run.runDir);
    // Then its files are held out, and none of the run directory's is printed
    expect(shown.code, shown.stderr).toBe(0);
    expect(shown.stdout).not.toContain(SAID(1));
    expect(shown.stdout).toContain('held out');
  });

  it('@F6.4 @F6.7 a hold-out path that is the repository itself is refused by every reader', async () => {
    // Given a repository that has a scenarios/ directory, given as the hold-out
    const run = await sealedRun();
    mkdirSync(join(run.root, 'scenarios'), { recursive: true });
    // When a run is shown with it, then the refusal names the variable and the repository
    const shown = await bench(run.root, run.root, 'run', 'show', run.runDir);
    expect(shown.code).toBe(1);
    expect(shown.stderr).toContain('BENCH_HOLDOUT_PATH');
    expect(shown.stderr).toContain('repository');
    expect(shown.stdout).not.toContain(SAID(1));
  });

  it('@F6.4 @F6.7 run compare says `held out` when only a transcript could not be read', async () => {
    // Given two sealed runs, one of whose transcripts is gone from the private copy while every patch is there
    const first = await sealedRun();
    const second = await storedRun({
      scenario: HX.id,
      holdout: first.holdout,
      steps: [HX_STEP_1, HX_STEP_2.kept],
      transcript,
      into: { root: first.root, repetition: 2 },
    });
    rmSync(join(first.holdout, relative(first.root, first.runDir), 'steps', '02', 'transcript.jsonl'));
    // When they are compared with the hold-out path
    const compared = await bench(first.root, first.holdout, 'run', 'compare', first.runDir, second.runDir);
    // Then the comparison says that something is held out
    expect(compared.code, compared.stderr).toBe(0);
    expect(compared.stdout).toContain('held out');
  });

  it('@F6.4 @F6.7 run compare runs without the hold-out path and says what it could not read', async () => {
    // Given two sealed runs of one version
    const first = await sealedRun();
    const second = await storedRun({
      scenario: HX.id,
      holdout: first.holdout,
      steps: [HX_STEP_1, HX_STEP_2.kept],
      transcript,
      into: { root: first.root, repetition: 2 },
    });
    // When they are compared with, then without, the hold-out path
    const withPath = await bench(first.root, first.holdout, 'run', 'compare', first.runDir, second.runDir);
    const without = await bench(first.root, undefined, 'run', 'compare', first.runDir, second.runDir);
    // Then both exit 0, and only the second says the held-out files are held out
    expect([withPath.code, without.code]).toEqual([0, 0]);
    expect(withPath.stdout).not.toContain('held out');
    expect(without.stdout).toContain('held out');
  });
});
