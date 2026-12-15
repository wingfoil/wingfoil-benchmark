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
  mkdirSync(join(holdout, 'scenarios'), { recursive: true });
  for (const path of HELD) {
    mkdirSync(dirname(join(holdout, RUN, path)), { recursive: true });
    writeFileSync(join(holdout, RUN, path), `held-out content of ${path}\n`);
  }
  return { ...fixture, holdout };
}

/** Rewrite the held-out run's `run.json` as `change` says. */
function rewriteRecord(root: string, change: (record: Record<string, unknown>) => Record<string, unknown>) {
  const file = join(root, RUN, 'run.json');
  writeFileSync(
    file,
    JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)),
  );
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

  it('@F6.4 @F6.7 a run marked held out whose list cannot be read is refused, never packed as public', async () => {
    // Given a run marked `holdout: full` whose `held_out` is not a list, with its transcript on disk
    const { root, holdout } = await withHeldOutRun();
    rewriteRecord(root, (record) => ({ ...record, holdout: 'full', held_out: 'steps' }));
    // When its transcripts are packed
    const refused = await pack(root, holdout);
    // Then the pack is refused naming the list, and no asset holds its transcript
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('held_out');
    expect(existsSync(archive(root))).toBe(false);
  }, 120_000);

  it('@F6.4 @F6.7 a run marked held out with no `held_out` at all is refused', async () => {
    const { root, holdout } = await withHeldOutRun();
    // (an undefined member is not written: the record then has no `held_out`)
    rewriteRecord(root, (record) => ({ ...record, holdout: 'full', held_out: undefined }));
    const refused = await pack(root, holdout);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('held_out');
    expect(existsSync(archive(root))).toBe(false);
  }, 120_000);

  it.each([
    ['an empty list', [] as string[]],
    ['a list that omits the step transcript', ['steps/01/diff.patch']],
  ])(
    "@F6.4 @F6.7 a held run whose `held_out` is %s still packs none of its directory's transcripts",
    async (_name, held) => {
      // Given a run marked `holdout: full` whose list does not name its transcript, which is on disk
      const { root, holdout } = await withHeldOutRun();
      rewriteRecord(root, (record) => ({ ...record, holdout: 'full', held_out: held }));
      // When packed, the asset holds the other run's transcript only: a held run's directory gives the pack nothing
      const packed = await pack(root, holdout);
      expect(packed.code, packed.stderr).toBe(0);
      const listing = execFileSync('tar', ['-tzf', archive(root)], { encoding: 'utf8' });
      expect(listing).toBe('runs/TD@1.0/wingfoil/fake-model/r1/steps/01/transcript.jsonl\n');
    },
    120_000,
  );

  it('@F6.4 @F6.7 a `held_out` entry that leaves the run is refused, and checks no sibling run file', async () => {
    // Given an entry that names the other run's transcript through `..`, which the private copy holds
    const { root, holdout } = await withHeldOutRun();
    const sibling = '../../../../TD@1.0/wingfoil/fake-model/r1/steps/01/transcript.jsonl';
    const other = join(holdout, 'results', EXECUTION, 'runs', 'TD@1.0', 'wingfoil', 'fake-model', 'r1');
    mkdirSync(join(other, 'steps', '01'), { recursive: true });
    writeFileSync(join(other, 'steps', '01', 'transcript.jsonl'), 'x\n');
    rewriteRecord(root, (record) => ({ ...record, held_out: [...HELD, sibling] }));
    // When packed, the entry is refused by name
    const refused = await pack(root, holdout);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain(sibling);
    expect(existsSync(archive(root))).toBe(false);
  }, 120_000);

  it('@F6.4 @F6.7 a hold-out path that is the repository itself is refused, and writes no asset', async () => {
    const { root } = await withHeldOutRun();
    mkdirSync(join(root, 'scenarios'), { recursive: true });
    const refused = await pack(root, root);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('BENCH_HOLDOUT_PATH');
    expect(refused.stderr).toContain('repository');
    expect(existsSync(archive(root))).toBe(false);
  }, 120_000);
});
