import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const SCRIPT = repoPath('scripts/review-guard.sh');

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    encoding: 'utf8',
  });

/** A main checkout with one commit and a branch `side`. */
function fixture() {
  const main = tempDir('bench-review-guard-');
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'commit', '-q', '--allow-empty', '-m', 'seed');
  git(main, 'branch', 'side');
  return main;
}

const guard = (mode: string, main: string) =>
  spawnSync('bash', [SCRIPT, mode, main], { cwd: main, encoding: 'utf8' });

describe('review-guard.sh', () => {
  it('reports unchanged when nothing moved since start', () => {
    const main = fixture();
    expect(guard('start', main).status).toBe(0);
    const result = guard('check', main);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('review-guard: unchanged');
  });

  it('reports HEAD, reflog and branch moved after a commit', () => {
    const main = fixture();
    guard('start', main);
    git(main, 'commit', '-q', '--allow-empty', '-m', 'second');
    const result = guard('check', main);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('HEAD moved');
    expect(result.stdout).toContain('reflog moved');
    expect(result.stdout).toContain('branch main moved');
  });

  it('reports a reset as a move, and branches added or removed', () => {
    const main = fixture();
    git(main, 'commit', '-q', '--allow-empty', '-m', 'second');
    guard('start', main);
    git(main, 'reset', '-q', '--hard', 'HEAD~1');
    git(main, 'branch', 'extra');
    git(main, 'branch', '-D', 'side');
    const result = guard('check', main);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('HEAD moved');
    expect(result.stdout).toContain('branch extra added');
    expect(result.stdout).toContain('branch side removed');
  });

  it('reports a checkout and back as a reflog move only', () => {
    const main = fixture();
    guard('start', main);
    git(main, 'checkout', '-q', 'side');
    git(main, 'checkout', '-q', 'main');
    const result = guard('check', main);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('reflog moved');
    expect(result.stdout).not.toContain('HEAD moved');
  });

  it('exits 2 with no record, and with no repository', () => {
    const main = fixture();
    expect(guard('check', main).status).toBe(2);
    const none = tempDir('bench-review-guard-none-');
    expect(guard('start', none).status).toBe(2);
  });

  it('writes its record under the git directory, never in the work tree', () => {
    const main = fixture();
    guard('start', main);
    expect(git(main, 'status', '--porcelain')).toBe('');
  });

  it('defaults to the first worktree of the repository it runs in', () => {
    const main = fixture();
    const other = join(tempDir('bench-review-guard-wt-'), 'wt');
    git(main, 'worktree', 'add', '-q', '-b', 'task/y', other);
    const started = spawnSync('bash', [SCRIPT, 'start'], { cwd: other, encoding: 'utf8' });
    expect(started.status).toBe(0);
    git(main, 'commit', '-q', '--allow-empty', '-m', 'moved');
    const result = spawnSync('bash', [SCRIPT, 'check'], { cwd: other, encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('HEAD moved');
  });
});
