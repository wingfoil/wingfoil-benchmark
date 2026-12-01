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

function tracked() {
  const out = execFileSync('git', ['ls-files', '-s', '-z', '--', '*.sh'], { encoding: 'utf8' });
  return out
    .split('\0')
    .filter(Boolean)
    .map((row) => {
      const [meta, path] = row.split('\t');
      let head = '';
      try {
        head = readFileSync(path, 'utf8').split('\n', 1)[0];
      } catch {
        // deleted in the work tree: nothing to read, not an offender
      }
      return { mode: meta.split(' ')[0], path, head };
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
