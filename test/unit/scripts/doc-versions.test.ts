// task-176 — scripts/doc-versions.mjs: a bumped Version above the base's, no Date after today.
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

  it('refuses a date after today and accepts today', () => {
    expect(check(doc('1.1', '2026-12-01'), undefined, undefined)).toEqual([
      'd.md: Date 2026-12-01 is after today (2026-11-30)',
    ]);
    expect(check(doc('1.1', '2026-11-30'), undefined, undefined)).toEqual([]);
  });
});
