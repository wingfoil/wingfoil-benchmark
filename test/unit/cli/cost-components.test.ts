import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { executionRuns } from '../../../src/results/index.js';
import { componentsOfExecution, writeCostComponents } from '../../../src/scoring/index.js';
import { aggregatedExecution, bench } from '../../support/finding-fixture.js';
import { EXECUTION } from '../../support/score-fixture.js';

/** Every committed file under the execution that the decomposition must leave as it is. */
function recorded(executionDir: string): Map<string, string> {
  const files = new Map<string, string>();
  files.set('aggregate.json', readFileSync(join(executionDir, 'aggregate.json'), 'utf8'));
  for (const run of executionRuns(executionDir)) {
    for (const name of ['run.json', 'score.json']) {
      files.set(`${run}/${name}`, readFileSync(join(run, name), 'utf8'));
    }
  }
  return files;
}

describe('bench cost-components (REQ-SCO-13 as amended in 1.62, dl-033, task-175)', () => {
  it('writes the cost by component beside the aggregate, and changes no figure of a scored execution', async () => {
    const { root, executionDir } = await aggregatedExecution();
    const before = recorded(executionDir);

    const first = await bench(root, 'cost-components', EXECUTION);
    expect(first.code).toBe(0);
    expect(first.stderr).toBe('');
    expect(first.stdout).toMatch(
      /^cost components: results\/abcdef012345\/1\/cost-components\.json \(1 comparison, 0 of \d+ steps attributed from transcripts\)\n$/,
    );

    const file = JSON.parse(readFileSync(join(executionDir, 'cost-components.json'), 'utf8')) as {
      comparisons: {
        arm: string;
        against: string;
        total_ratio: number | null;
        unattributed_difference_eur: number;
      }[];
    };
    expect(file.comparisons).toHaveLength(1);
    expect(file.comparisons[0]).toMatchObject({ arm: 'wingfoil', against: 'baseline' });

    // Characterization: no transcript on this machine, so no figure of the scored runs moves.
    expect(recorded(executionDir)).toEqual(before);
    expect(readdirSync(executionDir).sort()).toContain('cost-components.json');

    // The same bytes on a second run.
    const bytes = readFileSync(join(executionDir, 'cost-components.json'), 'utf8');
    expect((await bench(root, 'cost-components', EXECUTION)).code).toBe(0);
    expect(readFileSync(join(executionDir, 'cost-components.json'), 'utf8')).toBe(bytes);
  });

  it('is a usage error without an execution, with a path, or with more than one', async () => {
    const { root, executionDir } = await aggregatedExecution();
    for (const args of [[], ['results/abcdef012345/1'], [EXECUTION, EXECUTION], ['dry-runs/1']]) {
      expect((await bench(root, 'cost-components', ...args)).code, args.join(' ')).toBe(2);
    }
    expect(existsSync(join(executionDir, 'cost-components.json'))).toBe(false);
  });

  it('re-reads a committed v0.3 execution: every step unattributed, no recorded figure changed (criterion 2)', () => {
    const committed = join(process.cwd(), 'results', '1f70fcaf2ec2', '1');
    const kept = new Set(['run.json', 'score.json', 'aggregate.json']);
    const copy = mkdtempSync(join(tmpdir(), 'bench-committed-'));
    try {
      // The committed bytes of what the command reads: the aggregate and each run's record and score. Transcripts are
      // git-ignored, so a clone has none.
      cpSync(committed, copy, {
        recursive: true,
        filter: (source) => statSync(source).isDirectory() || kept.has(basename(source)),
      });
      const before = recorded(copy);
      expect(before.size).toBeGreaterThan(10);
      expect(before.get('aggregate.json')).toBe(recorded(committed).get('aggregate.json'));

      const read = componentsOfExecution(copy, { campaign: '1f70fcaf2ec2', execution: 1 });
      expect(read.ok, JSON.stringify(read)).toBe(true);
      if (!read.ok) return;
      expect(read.value.comparisons.length).toBeGreaterThan(0);
      for (const entry of read.value.comparisons) {
        // No transcript here: nothing placed, the cost stays unattributed rather than spread.
        expect(entry.coverage.attributed_steps).toBe(0);
        expect(entry.coverage.steps).toBeGreaterThan(0);
      }
      expect(read.value.cache.length).toBeGreaterThan(0);

      writeCostComponents(copy, read.value);
      expect(recorded(copy)).toEqual(before);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it('refuses an execution that does not exist, writing nothing', async () => {
    const { root } = await aggregatedExecution();
    const missing = await bench(root, 'cost-components', 'abcdef012345/9');
    expect(missing).toMatchObject({ code: 1, stdout: '' });
    expect(missing.stderr).toContain('results/abcdef012345/9: does not exist');
    expect(existsSync(join(root, 'results', 'abcdef012345', '9'))).toBe(false);
  });
});
