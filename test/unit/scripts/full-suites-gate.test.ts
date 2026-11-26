import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const SCRIPT = repoPath('scripts/full-suites-gate.sh');
const GREEN = 'LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0 ';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    encoding: 'utf8',
  }).trim();

/** A repository on branch `task/x` with one commit, and an output folder holding one summary with `line(sha)`. */
function fixture(line: (sha: string) => string) {
  const repo = tempDir('bench-gate-repo-');
  git(repo, 'init', '-q', '-b', 'task/x');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'seed');
  const out = tempDir('bench-gate-out-');
  mkdirSync(join(out, '2026-11-26'));
  const sha = git(repo, 'rev-parse', '--short', 'HEAD');
  writeFileSync(join(out, '2026-11-26', 'summary.txt'), `${line(sha)}\n2026-11-26T10:00:00+01:00 done\n`);
  return { repo, out };
}

const gate = (repo: string, out: string) =>
  spawnSync('bash', [SCRIPT], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, WFB_OUT: out, WFB_MAIN: repo },
  });

describe('full-suites-gate.sh', () => {
  it('passes on a line for HEAD with a clean tree and every stage 0', () => {
    const { repo, out } = fixture((sha) => `task/x ${sha}: ${GREEN}(log x.txt)`);
    const result = gate(repo, out);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('full-suites-gate: green for task/x');
  });

  it('accepts a RUNNER stage of - (a branch from before task-177)', () => {
    const { repo, out } = fixture(
      (sha) => `task/x ${sha}: LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER - (log x.txt)`,
    );
    expect(gate(repo, out).status).toBe(0);
  });

  it('refuses a stage that is not 0', () => {
    const { repo, out } = fixture(
      (sha) => `task/x ${sha}: LINT 0 TEST 1 BUILD 0 BIN 0 DOCKER 0 RUNNER 0 (log x.txt)`,
    );
    const result = gate(repo, out);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('run scripts/full-suites.sh task/x');
  });

  it('refuses a missing stage', () => {
    const { repo, out } = fixture((sha) => `task/x ${sha}: LINT 0 TEST 0 BUILD 0 (log x.txt)`);
    expect(gate(repo, out).status).toBe(1);
  });

  it('refuses DIRTY, CHANGED and GIT-ERROR lines', () => {
    for (const mark of [' DIRTY', ' CHANGED', ' GIT-ERROR']) {
      const { repo, out } = fixture((sha) => `task/x ${sha}${mark}: ${GREEN}(log x.txt)`);
      expect(gate(repo, out).status, mark).toBe(1);
    }
  });

  it('refuses when the tree has an uncommitted edit after the green run', () => {
    const { repo, out } = fixture((sha) => `task/x ${sha}: ${GREEN}(log x.txt)`);
    writeFileSync(join(repo, 'edit.txt'), 'x');
    const result = gate(repo, out);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('uncommitted changes');
  });

  it('refuses a single missing stage, RUNNER included, and takes the branch as an argument', () => {
    const { repo, out } = fixture((sha) => `task/x ${sha}: LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 (log x.txt)`);
    expect(gate(repo, out).status).toBe(1);
    const green = fixture((sha) => `task/y ${sha}: ${GREEN}(log x.txt)`);
    const named = spawnSync('bash', [SCRIPT, 'task/y'], {
      cwd: green.repo,
      encoding: 'utf8',
      env: { ...process.env, WFB_OUT: green.out, WFB_MAIN: green.repo },
    });
    expect(named.status).toBe(0);
  });

  it('refuses when HEAD moved after the suites ran', () => {
    const { repo, out } = fixture((sha) => `task/x ${sha}: ${GREEN}(log x.txt)`);
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'later');
    expect(gate(repo, out).status).toBe(1);
  });

  it("refuses another branch's line and an absent summary", () => {
    const { repo, out } = fixture((sha) => `task/y ${sha}: ${GREEN}(log x.txt)`);
    expect(gate(repo, out).status).toBe(1);
    expect(gate(repo, tempDir('bench-gate-empty-')).status).toBe(1);
  });
});
