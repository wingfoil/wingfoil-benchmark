import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const SCRIPT = repoPath('scripts/full-suites.sh');

/**
 * A main checkout with two worktrees, `task/x` and `other`, and a stub `npm` that records each call (its directory and
 * arguments) and fails `test` on `task/x`: what the script runs, without running a suite.
 */
function fixture() {
  const root = tempDir('bench-full-suites-');
  const main = join(root, 'main');
  mkdirSync(main);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  git(main, 'init', '-q', '-b', 'main');
  // A package with the runner's test script (task-177), as every branch after it has.
  writeFileSync(join(main, 'package.json'), JSON.stringify({ scripts: { 'test:runner': 'true' } }));
  git(main, 'add', 'package.json');
  git(main, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'seed');
  git(main, 'worktree', 'add', '-q', '-b', 'task/x', join(root, 'task-x'));
  git(main, 'worktree', 'add', '-q', '-b', 'other', join(root, 'other'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const calls = join(root, 'calls.txt');
  const clones = join(root, 'clones.txt');
  writeFileSync(
    join(bin, 'npm'),
    [
      '#!/usr/bin/env bash',
      `echo "$(basename "$PWD") $*" >> '${calls}'`,
      // The WingFoil clone each suite is given (task-179): the variable's value, or <unset>.
      `echo "\${BENCH_WINGFOIL_REPO-<unset>}" >> '${clones}'`,
      '[ "$(basename "$PWD")" = task-x ] && [ "$1" = test ] && exit 1',
      'exit 0',
    ].join('\n'),
  );
  chmodSync(join(bin, 'npm'), 0o755);
  const out = join(root, 'out');
  // The suite this test runs in may itself have the clone's variable: the fixture starts without it.
  const inherited = { ...process.env };
  delete inherited.BENCH_WINGFOIL_REPO;
  const env: NodeJS.ProcessEnv = {
    ...inherited,
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    WFB_MAIN: main,
    WFB_OUT: out,
  };
  return { root, main, out, calls, clones, env };
}

const day = (out: string) =>
  join(out, readdirSync(out).find((name) => /^\d{4}-\d{2}-\d{2}$/.test(name)) ?? '');

describe('scripts/full-suites.sh (dl-016, task-075)', () => {
  it('runs the seven stages on main and on every task/* worktree, one at a time, and summarizes their codes', () => {
    const { out, calls, env } = fixture();
    const run = spawnSync('bash', [SCRIPT], { env, encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);

    expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual([
      'main run lint',
      'main run typecheck',
      'main test -- --maxWorkers=2',
      'main run build',
      'main run test:bin -- --maxWorkers=2',
      'main run test:docker',
      'main run test:runner',
      'task-x run lint',
      'task-x run typecheck',
      'task-x test -- --maxWorkers=2',
      'task-x run build',
      'task-x run test:bin -- --maxWorkers=2',
      'task-x run test:docker',
      'task-x run test:runner',
    ]);
    const logs = day(out);
    // One log per branch and commit: a later run of the same day never overwrites the log an approval names.
    const names = readdirSync(logs).sort();
    expect(names.filter((name) => name.startsWith('main-'))).toHaveLength(1);
    expect(names.filter((name) => name.startsWith('task_x-'))).toHaveLength(1);
    expect(names.some((name) => name.startsWith('other'))).toBe(false);
    const summary = readFileSync(join(logs, 'summary.txt'), 'utf8');
    expect(summary).toMatch(
      /^main [0-9a-f]+: LINT 0 TYPECHECK 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0 \(log main-[0-9a-f]+-\d{6}\.txt\)$/m,
    );
    expect(summary).toMatch(
      new RegExp(
        String.raw`^task\/x [0-9a-f]+: LINT 0 TYPECHECK 0 TEST 1 BUILD 0 BIN 0 DOCKER 0 RUNNER 0 ` +
          String.raw`\(log task_x-[0-9a-f]+-\d{6}\.txt\)$`,
        'm',
      ),
    );
  });

  it('marks the runner stage "-" on a branch whose package has no test:runner, and runs nothing for it', () => {
    const { root, out, calls, env } = fixture();
    const worktree = join(root, 'task-x');
    writeFileSync(join(worktree, 'package.json'), JSON.stringify({ scripts: {} }));
    execFileSync('git', [
      '-C',
      worktree,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      'commit',
      '-qam',
      'older',
    ]);
    expect(spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(readFileSync(calls, 'utf8')).not.toMatch(/test:runner/);
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toMatch(
      /^task\/x [0-9a-f]+: .* DOCKER 0 RUNNER - \(log/m,
    );
  });

  it('names the commit it started on, and says when the worktree had changes not committed', () => {
    const { root, out, env } = fixture();
    writeFileSync(join(root, 'task-x', 'edited.txt'), 'not committed\n');
    expect(spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' }).status).toBe(0);
    const head = execFileSync('git', ['-C', join(root, 'task-x'), 'rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toMatch(
      new RegExp(`^task/x ${head} DIRTY: LINT 0 TYPECHECK 0 TEST 1`, 'm'),
    );
  });

  /** A `git` whose `status` and `rev-parse` fail at the given calls, every other command being the real one's (bug-033). */
  function failingGit(root: string, failing: { status?: readonly number[]; revParse?: readonly number[] }) {
    const real = execFileSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    const counted = (command: string, calls: readonly number[] = []) => [
      `if [ "$1" = ${command} ]; then`,
      `  n=$(( $(cat '${join(root, command)}' 2>/dev/null || echo 0) + 1 )); echo "$n" > '${join(root, command)}'`,
      `  case " ${calls.join(' ')} " in *" $n "*) exit 128 ;; esac`,
      'fi',
    ];
    writeFileSync(
      join(root, 'bin', 'git'),
      [
        '#!/usr/bin/env bash',
        ...counted('status', failing.status),
        ...counted('rev-parse', failing.revParse),
        `exec '${real}' "$@"`,
      ].join('\n'),
    );
    chmodSync(join(root, 'bin', 'git'), 0o755);
  }

  it.each([
    ['status before the suites', { status: [1] }],
    ['status after the suites', { status: [2] }],
    ['rev-parse before the suites', { revParse: [1] }],
    ['rev-parse after the suites', { revParse: [2] }],
    ['every call', { status: [1, 2], revParse: [1, 2] }],
  ])('says GIT-ERROR once when git fails at %s, and does not read as clean (bug-033)', (_, failing) => {
    const { root, out, env } = fixture();
    failingGit(root, failing);
    expect(spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toMatch(
      /^task\/x ([0-9a-f]+|unknown) GIT-ERROR: LINT 0/m,
    );
  });

  it('says CHANGED when the worktree changes during the suites (bug-033)', () => {
    const { root, out, env } = fixture();
    writeFileSync(
      join(root, 'bin', 'npm'),
      '#!/usr/bin/env bash\n[ "$1" = run ] && echo edited > edited.txt\nexit 0\n',
    );
    expect(spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toMatch(
      /^task\/x [0-9a-f]+ CHANGED: LINT 0/m,
    );
  });

  it('says which branches it could not run, and a name that matches no worktree', () => {
    const { root, out, env } = fixture();
    expect(spawnSync('bash', [SCRIPT, 'task/x', 'task/typo'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toContain(
      'NOT FOUND task/typo: no worktree has it',
    );
    // A worktree whose directory is gone cannot be entered: it is named, not silently passed over.
    rmSync(join(root, 'task-x'), { recursive: true, force: true });
    expect(spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toMatch(/^SKIPPED task\/x: cannot enter /m);
  });

  it('runs only the branches named as arguments', () => {
    const { calls, env } = fixture();
    expect(spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(
      readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .every((line) => line.startsWith('task-x ')),
    ).toBe(true);
  });

  it('runs nothing while another run holds the lock, and says so as an environment exit (task-204, dl-047)', () => {
    const { out, calls, env } = fixture();
    mkdirSync(out, { recursive: true });
    const held = spawnSync('flock', [join(out, '.lock'), 'bash', SCRIPT], { env, encoding: 'utf8' });
    // 75 with an `environment:` line: the runner's live check halts the line instead of reading a red (1.2.28, retried first since 1.2.29).
    expect(held.status, held.stderr).toBe(75);
    expect(held.stdout).toMatch(/^environment: another full-suites run holds the lock/m);
    expect(existsSync(calls)).toBe(false);
    expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toContain(
      'another full-suites run is in progress',
    );
  });

  describe('the WingFoil clone it gives the suites (task-179)', () => {
    const given = (clones: string) => [...new Set(readFileSync(clones, 'utf8').trim().split('\n'))];

    it('passes BENCH_WINGFOIL_REPO through when it is set', () => {
      const { root, clones, env } = fixture();
      const clone = join(root, 'a-clone');
      mkdirSync(clone);
      const run = spawnSync('bash', [SCRIPT, 'task/x'], {
        env: { ...env, BENCH_WINGFOIL_REPO: clone },
        encoding: 'utf8',
      });
      expect(run.status, run.stderr).toBe(0);
      expect(given(clones)).toEqual([clone]);
    });

    it("reads it from the main checkout's config/siblings.local.yaml when the variable is not set", () => {
      const { root, main, clones, env } = fixture();
      const clone = join(root, 'a-clone');
      mkdirSync(clone);
      mkdirSync(join(main, 'config'));
      writeFileSync(join(main, 'config', 'siblings.local.yaml'), `holdout: /elsewhere\nwingfoil: ${clone}\n`);
      const run = spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' });
      expect(run.status, run.stderr).toBe(0);
      expect(given(clones)).toEqual([clone]);
    });

    it.each([
      ['a double-quoted value', (clone: string) => `"${clone}"`],
      ['a single-quoted value', (clone: string) => `'${clone}'`],
      ['a trailing comment', (clone: string) => `${clone}  # this machine's clone`],
      ['a quoted value holding #', (clone: string) => `"${clone}"`, ' #1'],
    ])('reads %s as the YAML reader of the tests does', (_, value, suffix = '') => {
      const { root, main, clones, env } = fixture();
      const clone = join(root, `a-clone${suffix}`);
      mkdirSync(clone);
      mkdirSync(join(main, 'config'));
      writeFileSync(join(main, 'config', 'siblings.local.yaml'), `wingfoil: ${value(clone)}\n`);
      const run = spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' });
      expect(run.status, run.stderr).toBe(0);
      expect(given(clones)).toEqual([clone]);
    });

    it.each([['~'], ['""'], ['# only a comment']])('treats wingfoil: %s as not set', (value) => {
      const { main, out, clones, env } = fixture();
      mkdirSync(join(main, 'config'));
      writeFileSync(join(main, 'config', 'siblings.local.yaml'), `wingfoil: ${value}\n`);
      const run = spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' });
      expect(run.status, run.stderr).toBe(0);
      expect(given(clones)).toEqual(['<unset>']);
      expect(readFileSync(join(day(out), 'summary.txt'), 'utf8')).toMatch(/BENCH_WINGFOIL_REPO not set/);
    });

    it('guesses no folder when neither names it, and says so in one line naming the variable', () => {
      const { root, out, clones, env } = fixture();
      // The folder the script guessed before task-179, present: it must not be picked up.
      mkdirSync(join(root, 'WingFoil' + '2'));
      const run = spawnSync('bash', [SCRIPT, 'task/x'], { env, encoding: 'utf8' });
      expect(run.status, run.stderr).toBe(0);
      expect(given(clones)).toEqual(['<unset>']);
      const said = `${run.stdout}${readFileSync(join(day(out), 'summary.txt'), 'utf8')}`;
      expect(said).toMatch(/BENCH_WINGFOIL_REPO.*siblings\.local\.yaml/);
    });
  });
});
