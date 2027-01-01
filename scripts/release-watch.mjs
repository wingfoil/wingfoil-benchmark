#!/usr/bin/env node
// The release watch (task-176, dl-034): at most daily, reads the registry for `wingfoil`, `@anthropic-ai/claude-code`
// and `@openai/codex`, and for each newer stable release cuts a branch `release-watch/<tool>-<version>` from main with
// the managing CLI's move, a record file and the drafted pins, campaign and dry-run profile (src/release-watch/).
// It never writes on main, never starts an agent, spends nothing and refuses an agent credential in its environment.
// Run from the repository root after `npm run build`, by the scheduled job in scripts/release-watch/ (installed
// disabled: the approver enables it) or by hand:
//
//   node scripts/release-watch.mjs [--wingfoil <clone>]   the clone defaults to config/siblings.local.yaml's `wingfoil`
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { parse } from 'yaml';

// Loaded from the build, typed from the sources: `dist/` may be absent when the types are checked.
/** @type {typeof import('../src/release-watch/index.js')} */
const { runWatch } = await import(new URL('../dist/release-watch/index.js', import.meta.url).href);

const root = process.cwd();
const STATE = '.release-watch/state.json';

/** @param {string[]} args @param {string} [cwd] */
const git = (args, cwd = root) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 }).trim();

/** The main checkout of this repository, a worktree's included. */
function mainCheckout() {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return dirname(common);
}

function wingfoilClone() {
  const flag = process.argv.indexOf('--wingfoil');
  if (flag >= 0) return resolve(process.argv[flag + 1] ?? '');
  const file = resolve(mainCheckout(), 'config/siblings.local.yaml');
  if (!existsSync(file)) return undefined;
  const path = parse(readFileSync(file, 'utf8'))?.wingfoil;
  if (typeof path !== 'string') return undefined;
  return path.startsWith('~/') ? resolve(homedir(), path.slice(2)) : resolve(mainCheckout(), path);
}

/** @param {string} pkg */
function registry(pkg) {
  const out = execFileSync('npm', ['view', pkg, 'versions', '--json'], { encoding: 'utf8' });
  const parsed = JSON.parse(out);
  return Array.isArray(parsed) ? parsed : [parsed];
}

const clone = wingfoilClone();

/** @type {import('../src/release-watch/index.js').WatchDeps} */
const deps = {
  now: () => new Date(),
  env: process.env,
  registry,
  changelog(tool, from, to) {
    if (tool !== 'wingfoil' || clone === undefined)
      return `no clone log for ${tool}: the registry's versions between ${from} and ${to} are the only record; read the vendor's release notes.`;
    try {
      return git(['log', '--oneline', `${from}..${to}`], clone) || `(no commits between ${from} and ${to})`;
    } catch {
      return `the clone has no tag range ${from}..${to}: fetch its tags and re-run.`;
    }
  },
  // Every input is main's, whatever the checkout holds: the branch is cut from main.
  readMain: (path) => execFileSync('git', ['show', `main:${path}`], { cwd: root, encoding: 'utf8' }),
  branchExists(name) {
    try {
      git(['rev-parse', '--verify', '--quiet', `refs/heads/${name}`]);
      return true;
    } catch {
      return false;
    }
  },
  readState: () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : undefined),
  writeState(state) {
    mkdirSync(dirname(STATE), { recursive: true });
    writeFileSync(STATE, `${JSON.stringify(state, null, 2)}\n`);
  },
  // The branch is cut from main in a temporary worktree: this checkout's HEAD, index and files never change, whatever
  // the runner or another session commits in it meanwhile. No ref of main moves.
  commitOnNewBranch(branch, files, message) {
    const dir = mkdtempSync(join(tmpdir(), 'release-watch-'));
    const tree = join(dir, 'tree');
    let ok = false;
    try {
      git(['worktree', 'add', '-q', tree, '-b', branch, 'main']);
      for (const [path, content] of files) {
        const target = join(tree, path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, content);
      }
      git(['add', '--', ...files.keys()], tree);
      git(['commit', '-q', '-m', message], tree);
      ok = true;
    } finally {
      rmSync(dir, { recursive: true, force: true });
      git(['worktree', 'prune']);
      // a failure leaves no half-prepared branch: the next run prepares it whole
      if (!ok && deps.branchExists(branch)) git(['branch', '-D', branch]);
    }
  },
  print: (line) => process.stdout.write(`${line}\n`),
};

try {
  await runWatch(deps);
} catch (error) {
  process.stderr.write(`release-watch: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
