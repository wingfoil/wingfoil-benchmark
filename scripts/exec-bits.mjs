#!/usr/bin/env node
// trunk:task-167 — every tracked *.sh whose first line is a shebang is committed with mode 100755
// (a script without a shebang is a sourced library and is exempt). Class: "an executable script
// committed without the exec bit" (approver ruling N-026).
// Usage: node scripts/exec-bits.mjs   (exit 0 clean, 1 with one line per offender)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** @param {{mode: string, path: string, head: string}[]} entries `head` is the file's first line. */
export function modeProblems(entries) {
  return entries
    .filter((e) => e.path.endsWith('.sh') && e.head.startsWith('#!') && e.mode !== '100755')
    .map(
      (e) =>
        `${e.path}: starts with a shebang but is mode ${e.mode}; run git update-index --chmod=+x ${e.path}`,
    );
}

/**
 * Parses `git ls-files -s -z` output; a row with no tab, no mode or no path is skipped (bug-058, task-208).
 * @param {string} out
 * @returns {{mode: string, path: string, head: string}[]} `head` is empty: the caller reads it.
 */
export function parseLsFiles(out) {
  /** @type {{mode: string, path: string, head: string}[]} */
  const entries = [];
  for (const row of out.split('\0')) {
    const tab = row.indexOf('\t');
    if (tab < 0) continue;
    const mode = row.slice(0, tab).split(' ')[0];
    const path = row.slice(tab + 1);
    if (!mode || !path) continue;
    entries.push({ mode, path, head: '' });
  }
  return entries;
}

function tracked() {
  const out = execFileSync('git', ['ls-files', '-s', '-z', '--', '*.sh'], { encoding: 'utf8' });
  return parseLsFiles(out).map((e) => {
    let head = '';
    try {
      head = readFileSync(e.path, 'utf8').split('\n', 1)[0] ?? '';
    } catch {
      // deleted in the work tree: nothing to read, not an offender
    }
    return { ...e, head };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = modeProblems(tracked());
  if (problems.length === 0) console.log('ok: every tracked shell script with a shebang is mode 100755');
  else {
    for (const p of problems) console.error(`reject: ${p}`);
    process.exit(1);
  }
}
