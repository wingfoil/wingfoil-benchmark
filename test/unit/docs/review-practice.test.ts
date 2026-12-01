// task-167 — the review practice is written where the delivery workflow and the review directive are read.
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';

const read = (...parts: string[]) => readFileSync(repoPath(...parts), 'utf8').replace(/\s+/g, ' ');
const directive = read('.wingfoil', 'directives', 'custom', 'code-review.md');
const step = read('.wingfoil', 'workflows', 'custom', 'work-item.yaml');

const RULES: [string, RegExp][] = [
  ['temporary directory of its own', /temporary directory of its own/],
  ['reflog checked after every round', /reflog[^.]*after (every|each) round/],
  ['figures from a script, command quoted', /figures[^.]*script[^.]*command[^.]*quoted/i],
  ['final review reads the final diff', /final review[^.]*final diff/],
  ['full suites before in-review', /full suites[^.]*before (every move to )?in-review/],
];

describe('the review practice (task-167)', () => {
  for (const [name, pattern] of RULES) {
    it(`states, in the directive and the review step: ${name}`, () => {
      expect(directive, 'code-review directive').toMatch(pattern);
      expect(step, 'work-item review step').toMatch(pattern);
    });
  }

  it('names the guard script in both, which exists', () => {
    expect(existsSync(repoPath('scripts', 'review-guard.sh'))).toBe(true);
    expect(directive).toContain('scripts/review-guard.sh');
    expect(step).toContain('scripts/review-guard.sh');
  });

  it('keeps the reviewers brief in a repository file that both name, with no second copy', () => {
    expect(existsSync(repoPath('review', 'round-brief.md'))).toBe(true);
    expect(directive).toContain('review/round-brief.md');
    expect(step).toContain('review/round-brief.md');
    expect(directive).not.toContain('You are an independent, read-only reviewer');
  });

  it('no longer leaves the practice as a promise of task-167', () => {
    expect(step).not.toContain('task-167 weighs');
    expect(step).not.toContain('which task-167 writes down');
  });
});
