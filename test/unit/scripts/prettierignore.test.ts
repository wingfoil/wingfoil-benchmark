// trunk:task-169: `.prettierignore` hides the top-level results/ folder (the runs' output) and nothing else named
// results: an unanchored `results/` also hid src/results/ and test/unit/results/ from `prettier --check`.
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getFileInfo } from 'prettier';

const root = resolve(__dirname, '../../..');
const ignorePath = resolve(root, '.prettierignore');

async function ignored(relative: string): Promise<boolean> {
  const info = await getFileInfo(resolve(root, relative), { ignorePath, resolveConfig: false });
  return info.ignored;
}

describe('.prettierignore results/ is anchored', () => {
  it('ignores the top-level results folder', async () => {
    expect(await ignored('results/dry-runs/1/summary.json')).toBe(true);
  });

  it('does not ignore the source and test folders named results', async () => {
    expect(await ignored('src/results/aggregate.ts')).toBe(false);
    expect(await ignored('test/unit/results/aggregate.test.ts')).toBe(false);
  });
});
