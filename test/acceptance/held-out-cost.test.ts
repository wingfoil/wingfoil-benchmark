import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { executionRuns } from '../../src/results/index.js';
import { aggregatedExecution, bench } from '../support/finding-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';

afterEach(() => vi.unstubAllEnvs());

const WORKSPACE_FILE = 'src/the-held-out-recipe.ts';
const TRANSCRIPT = 'steps/01/transcript.jsonl';

/** An assistant message that calls a tool on a workspace file: what a held-out transcript holds. */
const toolCall = JSON.stringify({
  type: 'assistant',
  message: {
    id: 'm1',
    content: [{ type: 'tool_use', id: 't-m1', name: 'Read', input: { file_path: WORKSPACE_FILE } }],
    usage: {
      input_tokens: 10,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 100,
      output_tokens: 50,
    },
  },
});

/**
 * A scored execution of T3 whose runs are held out (their `run.json` lists the first step's transcript): the transcript
 * is in a private copy only, and a decoy of it in each run's directory.
 */
async function heldOutExecution() {
  const { root, executionDir } = await aggregatedExecution();
  const holdout = tempDir('bench-cost-holdout-');
  mkdirSync(join(holdout, 'scenarios'), { recursive: true });
  const runs = executionRuns(executionDir);
  for (const run of runs) {
    const file = join(run, 'run.json');
    const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      file,
      JSON.stringify({ ...record, agent: { name: 'claude-code', version: '1' }, held_out: [TRANSCRIPT] }),
    );
    mkdirSync(join(run, 'steps', '01'), { recursive: true });
    writeFileSync(join(run, TRANSCRIPT), 'a decoy: not the transcript\n');
    const copy = join(holdout, relative(root, run), TRANSCRIPT);
    mkdirSync(dirname(copy), { recursive: true });
    writeFileSync(copy, `${toolCall}\n`);
  }
  return { root, executionDir, holdout, runs: runs.length };
}

async function costComponents(root: string, holdout: string | undefined) {
  vi.stubEnv('BENCH_HOLDOUT_PATH', holdout ?? '');
  return bench(root, 'cost-components', 'abcdef012345/1');
}

const coverage = (executionDir: string) =>
  (
    JSON.parse(readFileSync(join(executionDir, 'cost-components.json'), 'utf8')) as {
      comparisons: { coverage: { attributed_steps: number } }[];
    }
  ).comparisons[0]?.coverage.attributed_steps;

describe('scoring.feature, the cost by component of a full hold-out run (task-201, requirements 1.70)', () => {
  it("@F6.4 @F6.7 reads a held-out run's transcripts from the private copy, never the run's directory", async () => {
    // Given held-out runs, with the hold-out path
    const { root, executionDir, holdout, runs } = await heldOutExecution();
    // When the cost by component is written
    const written = await costComponents(root, holdout);
    expect(written.code, written.stderr).toBe(0);
    // Then each run's first step is attributed from the private copy's transcript
    expect(coverage(executionDir)).toBe(runs);
  });

  it('@F6.4 @F6.7 leaves a step whose transcript it cannot read unattributed, and exits 0', async () => {
    // Given the same runs, without the hold-out path
    const { root, executionDir } = await heldOutExecution();
    // When the cost by component is written
    const written = await costComponents(root, undefined);
    // Then no step is attributed: the decoys in the run directories are not read
    expect(written.code, written.stderr).toBe(0);
    expect(coverage(executionDir)).toBe(0);
  });

  it('@F6.4 @F6.7 a run marked `holdout: full` reads no transcript of its directory, whatever its list holds', async () => {
    // Given held-out runs whose record is marked `holdout: full` and lists nothing
    const { root, executionDir, runs } = await heldOutExecution();
    for (const run of executionRuns(executionDir)) {
      const file = join(run, 'run.json');
      const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      // (an undefined member is not written: the record then has no `held_out`)
      writeFileSync(file, JSON.stringify({ ...record, holdout: 'full', held_out: undefined }));
    }
    // When the cost by component is written without the hold-out path
    const written = await costComponents(root, undefined);
    // Then no decoy of a run's directory is read
    expect(runs).toBeGreaterThan(0);
    expect(written.code, written.stderr).toBe(0);
    expect(coverage(executionDir)).toBe(0);
  });

  it('@F6.4 @F6.7 a hold-out path that is the repository itself is refused', async () => {
    const { root, executionDir } = await heldOutExecution();
    mkdirSync(join(root, 'scenarios'), { recursive: true });
    const refused = await costComponents(root, root);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('BENCH_HOLDOUT_PATH');
    expect(refused.stderr).toContain('repository');
    expect(existsSync(join(executionDir, 'cost-components.json'))).toBe(false);
  });

  it('@F6.4 @F6.7 stores no workspace path', async () => {
    const { root, executionDir, holdout } = await heldOutExecution();
    await costComponents(root, holdout);
    const text = readFileSync(join(executionDir, 'cost-components.json'), 'utf8');
    expect(text).not.toContain(WORKSPACE_FILE);
    expect(text).not.toContain('the-held-out-recipe');
  });
});
