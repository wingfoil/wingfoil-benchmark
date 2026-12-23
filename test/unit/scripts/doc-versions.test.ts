// task-176 — scripts/doc-versions.mjs: a bumped Version above the base's, no Date after today.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { compareVersions, documentProblems } from '../../../scripts/doc-versions.mjs';

const doc = (version: string, date: string) => `# T\n\n**Version:** ${version}\n**Date:** ${date}\n`;
const check = (head: string, fork: string | undefined, base: string | undefined) =>
  documentProblems({ path: 'd.md', head, fork, base, today: '2026-11-30' });

describe('doc-versions (task-176)', () => {
  it('compares dotted versions numerically', () => {
    expect(compareVersions('1.10', '1.9')).toBe(1);
    expect(compareVersions('1.62', '1.62')).toBe(0);
    expect(compareVersions('1.2', '1.2.1')).toBe(-1);
  });

  it('refuses a bumped version that main already holds (the merge would collide)', () => {
    const problems = check(doc('1.62', '2026-11-30'), doc('1.61', '2026-11-29'), doc('1.62', '2026-11-30'));
    expect(problems).toEqual(['d.md: Version 1.62 is not above the 1.62 the base holds']);
  });

  it('accepts a bump above the base, and a document the branch did not bump', () => {
    expect(check(doc('1.63', '2026-11-30'), doc('1.61', '2026-11-29'), doc('1.62', '2026-11-30'))).toEqual(
      [],
    );
    expect(check(doc('1.61', '2026-11-29'), doc('1.61', '2026-11-29'), doc('1.62', '2026-11-30'))).toEqual(
      [],
    );
  });

  describe('the Traces to header names the source of the newest version (task-215)', () => {
    const withTraces = (traces: string) =>
      `# T\n\n**Version:** 1.20\n**Date:** 2026-11-30\n**Traces to:** ${traces}\n\n---\n\n` +
      `1. **Amendment 1.19.** Source: [task-214](t/task-214.md).\n\n` +
      `2. **Amendment 1.20.** Text. Source:\n   [task-215](t/task-215.md) (requirements 1.76).\n\n3. **Amendment 1.21.** [task-999](x.md)\n`;
    const bump = (head: string) =>
      documentProblems({
        path: 'd.md',
        head,
        fork: doc('1.19', '2026-11-29'),
        base: undefined,
        today: '2026-11-30',
      });

    it('refuses a header that lacks the newest entry source', () => {
      expect(bump(withTraces('[task-214](t/task-214.md) (1.19)'))).toEqual([
        'd.md: the Traces to header does not name task-215, the source of Version 1.20',
      ]);
    });

    it('accepts a header that names it, and a header that lists no sources', () => {
      expect(bump(withTraces('[task-214](t/task-214.md), [task-215](t/task-215.md)'))).toEqual([]);
      expect(bump(withTraces('[06_features.md](06_features.md)'))).toEqual([]);
    });
  });

  it('refuses a date after today and accepts today', () => {
    expect(check(doc('1.1', '2026-12-01'), undefined, undefined)).toEqual([
      'd.md: Date 2026-12-01 is after today (2026-11-30)',
    ]);
    expect(check(doc('1.1', '2026-11-30'), undefined, undefined)).toEqual([]);
  });
});

describe('doc-versions main() on a branch behind its base (task-176)', () => {
  const script = resolve(process.cwd(), 'scripts/doc-versions.mjs');
  const run = (cwd: string, ...args: string[]) =>
    spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  const sh = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'ignore' });

  /** A repository on branch `work`, one commit past `main`'s init, `main` ahead by `mainCommit`. */
  function scenario(mainCommit: (dir: string) => void): string {
    const dir = mkdtempSync(join(tmpdir(), 'doc-versions-'));
    sh(dir, 'init', '-q', '-b', 'main');
    writeFileSync(join(dir, 'd.md'), doc('1.1', '2026-11-01'));
    sh(dir, 'add', '.');
    sh(dir, 'commit', '-q', '-m', 'init');
    sh(dir, 'switch', '-q', '-c', 'work');
    writeFileSync(join(dir, 'd.md'), doc('1.2', '2026-11-02'));
    sh(dir, 'commit', '-q', '-am', 'bump');
    sh(dir, 'switch', '-q', 'main');
    mainCommit(dir);
    sh(dir, 'add', '.');
    sh(dir, 'commit', '-q', '-m', 'on main');
    sh(dir, 'switch', '-q', 'work');
    return dir;
  }

  it('passes when main is ahead only by a commit that touches no document of the branch', () => {
    const dir = scenario((d) => writeFileSync(join(d, 'other.txt'), 'memory'));
    try {
      const out = run(dir, 'main', '--today', '2026-11-30');
      expect(out.status, out.stderr).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses when main bumped the same document to a version the branch does not pass', () => {
    const dir = scenario((d) => writeFileSync(join(d, 'd.md'), doc('1.2', '2026-11-03')));
    try {
      const out = run(dir, 'main', '--today', '2026-11-30');
      expect(out.status).toBe(1);
      expect(out.stderr).toContain('not above the 1.2 the base holds');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
