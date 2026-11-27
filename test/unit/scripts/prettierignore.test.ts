// trunk:task-169: `.prettierignore` hides the top-level output folders (docs/, dist/, coverage/, runs/, results/,
// spikes/) and nothing else of the same name: an unanchored `results/` or `docs/` also hid src/results/,
// test/unit/results/ and test/unit/docs/ from `prettier --check`.
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getFileInfo } from 'prettier';

const root = resolve(__dirname, '../../..');
const ignorePath = resolve(root, '.prettierignore');

async function ignored(relative: string): Promise<boolean> {
  const info = await getFileInfo(resolve(root, relative), { ignorePath, resolveConfig: false });
  return info.ignored;
}

const anchored = ['docs', 'dist', 'coverage', 'runs', 'results', 'spikes'];

describe.each(anchored)('.prettierignore %s/ is anchored', (dir) => {
  it(`ignores the top-level ${dir} folder`, async () => {
    expect(await ignored(`${dir}/sub/file.ts`)).toBe(true);
  });

  it(`does not ignore a nested folder named ${dir}`, async () => {
    expect(await ignored(`src/${dir}/file.ts`)).toBe(false);
    expect(await ignored(`test/unit/${dir}/file.test.ts`)).toBe(false);
  });
});

it('every top-level directory pattern of .prettierignore is covered above', async () => {
  const { readFileSync } = await import('node:fs');
  const patterns = readFileSync(ignorePath, 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('/') && l.endsWith('/'))
    .map((l) => l.slice(1, -1));
  expect(patterns.sort()).toEqual([...anchored].sort());
  const unanchored = readFileSync(ignorePath, 'utf8')
    .split('\n')
    .filter((l) => /^[A-Za-z0-9_-]+\/$/.test(l));
  expect(unanchored).toEqual([]);
});
