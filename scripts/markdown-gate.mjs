#!/usr/bin/env node
// The Markdown rule of scripts/pre-review.sh, as one tested function (task-176): the lines within 120 characters,
// tables, fenced blocks, the front matter and lines holding a link or a URL apart, and a final newline.
// Usage: node scripts/markdown-gate.mjs <name> [line ...] < text
// The numbers are the lines the width rule applies to (the ones a branch added); none given checks nothing but the
// final newline.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MAX_WIDTH = 120;

/**
 * The problems of one Markdown text. `added` limits the width rule to those line numbers (1-based); `undefined`
 * checks every line (a file the watch generates).
 * @param {string} name
 * @param {string} text
 * @param {ReadonlySet<number>} [added]
 * @returns {string[]}
 */
export function markdownProblems(name, text, added) {
  const problems = [];
  let front = false;
  let fence = false;
  text.split('\n').forEach((line, index) => {
    const number = index + 1;
    if (number === 1 && line === '---') {
      front = true;
      return;
    }
    if (front) {
      if (line === '---') front = false;
      return;
    }
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    if (fence || /^\s*\|/.test(line) || line.includes('](') || line.includes('://')) return;
    const length = [...line].length;
    if ((added === undefined || added.has(number)) && length > MAX_WIDTH)
      problems.push(`${name}:${number}: ${length} characters, over ${MAX_WIDTH}`);
  });
  if (text.length > 0 && !text.endsWith('\n')) problems.push(`${name}: no newline at the end`);
  return problems;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name = '', ...numbers] = process.argv.slice(2);
  const problems = markdownProblems(name, readFileSync(0, 'utf8'), new Set(numbers.map(Number)));
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.exit(problems.length > 0 ? 1 : 0);
}
