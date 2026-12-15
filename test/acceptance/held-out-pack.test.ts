import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { tempDir } from '../support/scenario-fixture.js';
import { EXECUTION } from '../support/score-fixture.js';
import { benchSite, siteExecution } from '../support/site-fixture.js';

afterEach(() => vi.unstubAllEnvs());

const HELD = ['steps/01/transcript.jsonl', 'steps/01/diff.patch'] as const;
const RUN = join('results', EXECUTION, 'runs', 'TC@1.0', 'baseline', 'fake-model', 'r1');

/** The site fixture's execution, one of whose runs is held out: its files listed, and kept in a private copy. */
async function withHeldOutRun() {
  const fixture = await siteExecution();
  const runDir = join(fixture.root, RUN);
  for (const path of HELD) {
    mkdirSync(dirname(join(runDir, path)), { recursive: true });
    writeFileSync(join(runDir, path), `held-out content of ${path}\n`);
  }
  // Another run's transcript, which is packed.
  const other = join(fixture.root, 'results', EXECUTION, 'runs', 'TD@1.0', 'wingfoil', 'fake-model', 'r1');
  mkdirSync(join(other, 'steps', '01'), { recursive: true });
  writeFileSync(join(other, 'steps', '01', 'transcript.jsonl'), '{"type":"result","result":"done"}\n');
  const record = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')) as Record<string, unknown>;
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...record, held_out: [...HELD] }));
  const holdout = tempDir('bench-pack-holdout-');
  for (const path of HELD) {
    mkdirSync(dirname(join(holdout, RUN, path)), { recursive: true });
    writeFileSync(join(holdout, RUN, path), `held-out content of ${path}\n`);
  }
  return { ...fixture, holdout };
}

const archive = (root: string) => join(root, 'releases', 'abcdef012345-1', 'transcripts.tar.gz');

async function pack(root: string, holdout: string | undefined) {
  vi.stubEnv('BENCH_HOLDOUT_PATH', holdout ?? '');
  return benchSite(root, 'transcripts', 'pack', EXECUTION);
}

describe("runner.feature, packing a full hold-out run's transcripts (task-201, requirements 1.70)", () => {
  it("@F6.4 @F6.7 the pack holds none of a held-out run's files and prints how many it left out", async () => {
    // Given an execution with a held-out run whose private copy holds its files
    const { root, holdout } = await withHeldOutRun();
    // When its transcripts are packed with the hold-out path
    const packed = await pack(root, holdout);
    // Then the asset holds the other run's transcript only, and the count of the files left out is printed
    expect(packed.code, packed.stderr).toBe(0);
    const listing = execFileSync('tar', ['-tzf', archive(root)], { encoding: 'utf8' });
    expect(listing).toBe('runs/TD@1.0/wingfoil/fake-model/r1/steps/01/transcript.jsonl\n');
    expect(packed.stdout).toContain('2 held-out files left out of the asset');
    expect(packed.stdout).not.toContain('held-out content');
  }, 120_000);

  it('@F6.4 @F6.7 a pack without the hold-out path is refused, and writes no asset', async () => {
    const { root } = await withHeldOutRun();
    const refused = await pack(root, undefined);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('BENCH_HOLDOUT_PATH');
    expect(existsSync(archive(root))).toBe(false);
  }, 120_000);

  it('@F6.4 @F6.7 a pack with a file `held_out` names missing from the private copy is refused, naming it', async () => {
    const { root, holdout } = await withHeldOutRun();
    rmSync(join(holdout, RUN, 'steps', '01', 'diff.patch'));
    const refused = await pack(root, holdout);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain(`${RUN}/steps/01/diff.patch`);
    expect(existsSync(archive(root))).toBe(false);
  }, 120_000);
});
