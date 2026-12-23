#!/usr/bin/env node
// Pre-review check of the documents' Version and Date (doc-versioning, task-176): a document whose Version the branch
// bumped must end above the version <base> holds now (a branch behind <base> by commits that touch no such document
// passes: only a real collision of numbers is refused), and a Date must not be after today. Reads git only.
// Usage: node scripts/doc-versions.mjs <base> [--today YYYY-MM-DD]
import { execFileSync } from 'node:child_process';

const VERSION = /\*\*Version:\*\*\s*v?(\d+(?:\.\d+)*)/;
const DATE = /\*\*Date:\*\*\s*(\d{4}-\d{2}-\d{2})/;

/**
 * -1, 0 or 1: the dotted numbers compared segment by segment.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareVersions(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * The problems of one document. `head`, `fork` (at the merge base) and `base` are its texts, `undefined` when the
 * file does not exist there.
 * @param {{ path: string, head?: string, fork?: string, base?: string, today: string }} doc
 * @returns {string[]}
 */
export function documentProblems({ path, head, fork, base, today }) {
  /** @type {string[]} */
  const problems = [];
  if (head === undefined) return problems;
  const date = DATE.exec(head)?.[1];
  if (date !== undefined && date > today) problems.push(`${path}: Date ${date} is after today (${today})`);
  const version = VERSION.exec(head)?.[1];
  const forkVersion = fork === undefined ? undefined : VERSION.exec(fork)?.[1];
  const baseVersion = base === undefined ? undefined : VERSION.exec(base)?.[1];
  const bumped = version !== undefined && version !== forkVersion;
  if (bumped && baseVersion !== undefined && compareVersions(version, baseVersion) <= 0)
    problems.push(`${path}: Version ${version} is not above the ${baseVersion} the base holds`);
  if (bumped) problems.push(...tracesProblems(path, head, version));
  return problems;
}

/**
 * A document whose **Traces to:** header lists the sources of its versions (it links a task, a decision or a plan)
 * must name, in that header, each source of its newest version's amendment entry ("Amendment <version>", then its
 * "Source:" links up to the next entry). A document with no such header or no such entry is not checked.
 * @param {string} path
 * @param {string} text
 * @param {string} version
 * @returns {string[]}
 */
function tracesProblems(path, text, version) {
  const header = /^\*\*Traces to:\*\*.*$/m.exec(text)?.[0];
  if (header === undefined || !/\]\([^)]*\b(?:task|dl|plan)-\d+/.test(header)) return [];
  const at = text.search(new RegExp(`Amendment ${version.replace(/\./g, '\\.')}\\b`));
  if (at === -1) return [];
  const rest = text.slice(at);
  const next = rest.slice(1).search(/\n(?:### |\d+\. \*\*Amendment )/);
  const entry = next === -1 ? rest : rest.slice(0, next + 1);
  const sources = [...entry.matchAll(/\[((?:task|dl|plan)-\d+)\]\(/g)].map((m) => m[1]);
  return [...new Set(sources)]
    .filter((id) => !header.includes(`[${id}]`))
    .map((id) => `${path}: the Traces to header does not name ${id}, the source of Version ${version}`);
}

function main() {
  const base = process.argv[2];
  if (!base) {
    console.error('usage: node scripts/doc-versions.mjs <base> [--today YYYY-MM-DD]');
    process.exit(2);
  }
  const at = process.argv.indexOf('--today');
  const today = (at === -1 ? undefined : process.argv[at + 1]) ?? new Date().toISOString().slice(0, 10);
  /** @param {string[]} args */
  const git = (...args) =>
    execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  /**
   * @param {string} ref
   * @param {string} path
   */
  const show = (ref, path) => {
    try {
      return git('show', `${ref}:${path}`);
    } catch {
      return undefined;
    }
  };
  // A branch behind <base> is fine: <base>'s own commits (the runner's memory commits) touch no document of the
  // branch. A real collision shows as a bumped Version that <base>'s text of the same file already holds or passes.
  const fork = git('merge-base', base, 'HEAD').trim();
  const changed = git(
    '-c',
    'core.quotePath=false',
    'diff',
    '--name-only',
    '--diff-filter=d',
    `${base}...HEAD`,
  )
    .split('\n')
    .filter((p) => p.endsWith('.md'));
  const problems = changed.flatMap((path) =>
    documentProblems({
      path,
      head: show('HEAD', path),
      fork: show(fork, path),
      base: show(base, path),
      today,
    }),
  );
  if (problems.length > 0) {
    for (const p of problems) console.error(`doc-versions: ${p}`);
    process.exit(1);
  }
  console.log(
    `doc-versions: ${changed.length} changed document(s), versions above ${base}'s, no date after ${today}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
