// trunk:task-226 — the typecheck reads every scripts/*.mjs of this repository, and none of the runner's folders.
import { readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../..');
const configPath = resolve(root, 'tsconfig.json');

function readConfig(): { include: string[]; fileNames: string[] } {
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root);
  return {
    include: read.config.include as string[],
    fileNames: parsed.fileNames.map((f) => relative(root, f).split('\\').join('/')),
  };
}

describe('typecheck perimeter (task-226)', () => {
  it('reads every scripts/*.mjs, taken from the folder and not from a list', () => {
    const own = readdirSync(resolve(root, 'scripts'))
      .filter((n) => n.endsWith('.mjs'))
      .map((n) => `scripts/${n}`)
      .sort();
    expect(own.length).toBeGreaterThan(0);
    const { fileNames } = readConfig();
    expect(own.filter((f) => !fileNames.includes(f))).toEqual([]);
  });

  it('names nothing of the runner: scripts/runner/, scripts/checks/, scripts/lib/ are not included', () => {
    const { include, fileNames } = readConfig();
    expect(include.filter((p) => /scripts\/(runner|checks|lib)/.test(p))).toEqual([]);
    expect(fileNames.filter((f) => /^scripts\/(runner|checks|lib)\//.test(f))).toEqual([]);
  });
});
