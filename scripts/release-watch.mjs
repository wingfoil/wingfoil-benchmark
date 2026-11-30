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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';

import { parse } from 'yaml';

import { runWatch } from '../dist/release-watch/index.js';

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
const written = [];
const start = git(['rev-parse', '--abbrev-ref', 'HEAD']);

/** @type {import('../dist/release-watch/index.js').WatchDeps} */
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
  pins() {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    const wingfoil = /npm:wingfoil@(\S+)/.exec(pkg.devDependencies?.wingfoil ?? '')?.[1] ?? '0.0.0';
    const agent = (file) => String(parse(readFileSync(file, 'utf8'))?.agent?.version ?? '0.0.0');
    return {
      wingfoil,
      'claude-code': agent('campaigns/presets/reference.yaml'),
      codex: agent('campaigns/codex-baseline.yaml'),
    };
  },
  readFile: (path) => readFileSync(path, 'utf8'),
  readState: () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : undefined),
  writeState(state) {
    mkdirSync(dirname(STATE), { recursive: true });
    writeFileSync(STATE, `${JSON.stringify(state, null, 2)}\n`);
  },
  currentBranch: () => git(['rev-parse', '--abbrev-ref', 'HEAD']),
  // Cut from main by name: no command of this script moves main's ref.
  createBranch: (name) => git(['switch', '-c', name, 'main']),
  writeFile(path, content) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    written.push(path);
  },
  commit(message) {
    git(['add', '--', ...written.splice(0)]);
    git(['commit', '-m', message]);
  },
  print: (line) => process.stdout.write(`${line}\n`),
};

try {
  await runWatch(deps);
} catch (error) {
  process.stderr.write(`release-watch: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
} finally {
  if (git(['rev-parse', '--abbrev-ref', 'HEAD']) !== start) git(['switch', start]);
}
