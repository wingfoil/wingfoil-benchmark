// task-210 — scripts/judge-input-size.mjs: the size of what a blind judge would read of a stored run (REQ-SCO-20).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
  callsOf,
  costOf,
  judgedFiles,
  judgeInput,
  quantile,
  storedOutput,
} from '../../../scripts/judge-input-size.mjs';
import { isStripped } from '../../../src/runner/review-copy.js';
import { tempDir } from '../../support/scenario-fixture.js';

/** A stored workspace: the seed's, the setup's and one step's commit, as a run leaves them. */
function workspace(trees: readonly (readonly [string, Record<string, string>])[]): string {
  const dir = join(tempDir('judge-input-', onTestFinished), 'workspace');
  mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) => {
    const run = spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args]);
    expect(run.status).toBe(0);
  };
  git('init', '-q');
  for (const [message, files] of trees) {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', message);
  }
  return dir;
}

describe('scripts/judge-input-size.mjs', () => {
  it('reads the documents a step wrote or changed, without what the setup added and the reserved names', () => {
    const dir = workspace([
      ['WingFoil Benchmark seed', { 'README.md': 'seed', 'docs/interview.md': 'the interview' }],
      ['WingFoil Benchmark setup', { 'CLAUDE.md': 'manual', 'process/guide.md': 'guide' }],
      [
        'WingFoil Benchmark step 01',
        {
          'docs/specification.md': 'the specification',
          'README.md': 'changed',
          'CLAUDE.md': 'edited manual',
          'process/guide.md': 'edited guide',
          'src/index.ts': 'code',
        },
      ],
    ]);
    expect(storedOutput(dir, isStripped)).toEqual([
      { path: 'README.md', text: 'changed' },
      { path: 'docs/specification.md', text: 'the specification' },
    ]);
  });

  it('gives nothing for a run that reached no step', () => {
    const dir = workspace([['WingFoil Benchmark seed', { 'README.md': 'seed' }]]);
    expect(storedOutput(dir, isStripped)).toBeUndefined();
  });

  it('strips by the review loop’s own rule', () => {
    expect(
      judgedFiles(['b.md', 'a.md', 'x/CLAUDE.md', 'added.md'], new Set(['added.md']), isStripped),
    ).toEqual(['a.md', 'b.md']);
  });

  it('holds the instructions, the items, the output and the counted questions, each sized', () => {
    const { text, sizes } = judgeInput({
      items: { R1: 'One.', A1: 'Two.' },
      files: [{ path: 'docs/specification.md', text: 'Body.' }],
      questions: [{ question: 'Why?', reply: 'Because.' }],
    });
    expect(text).toContain('R1: One.\nA1: Two.');
    expect(text).toContain('=== docs/specification.md\nBody.');
    expect(text).toContain('Q: Why?\nA: Because.');
    expect(sizes).toMatchObject({ items: 17, output: 31, questions: 19 });
    expect(judgeInput({ items: { R1: 'One.' }, files: [] }).sizes.questions).toBe(0);
  });

  it('counts the calls of a judgment: two judges, their repeats, and the third pass only on a dispute', () => {
    expect(callsOf({})).toBe(2);
    expect(callsOf({ disputed: 3 })).toBe(3);
    expect(callsOf({ repeats: 2, disputed: 1, thirdRepeated: true })).toBe(6);
    expect(callsOf({ thirdRepeated: true })).toBe(2);
  });

  it('prices a judgment from its calls, its input and its output', () => {
    const price = { input: 2, output: 10 };
    const judgment = { calls: 3, characters: 25_000, charactersPerToken: 2.5, outputTokens: 1000, price };
    expect(costOf(judgment)).toBeCloseTo(0.09, 10);
  });

  it('reads a quantile from the values, and none from an empty list', () => {
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
    expect(quantile([3, 1, 2], 1)).toBe(3);
    expect(quantile([], 0.5)).toBeUndefined();
  });
});
