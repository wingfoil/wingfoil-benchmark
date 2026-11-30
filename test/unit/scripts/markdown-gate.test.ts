// task-176 — scripts/markdown-gate.mjs: the Markdown width and final-newline rule pre-review.sh applies.
import { describe, expect, it } from 'vitest';

import { markdownProblems } from '../../../scripts/markdown-gate.mjs';

const long = 'w'.repeat(121);

describe('markdown-gate (task-176)', () => {
  it('refuses a prose line over 120 characters and names it', () => {
    expect(markdownProblems('a.md', `ok\n${long}\n`)).toEqual([`a.md:2: 121 characters, over 120`]);
  });

  it('leaves fences, tables, the front matter and lines holding a link or a URL apart', () => {
    const text = [
      '---',
      long,
      '---',
      '```',
      long,
      '```',
      `| ${long} |`,
      `[a](${long})`,
      `https://x/${long}`,
      '',
    ].join('\n');
    expect(markdownProblems('a.md', text)).toEqual([]);
  });

  it('checks only the added lines when given them', () => {
    expect(markdownProblems('a.md', `${long}\n${long}\n`, new Set([2]))).toEqual([
      'a.md:2: 121 characters, over 120',
    ]);
  });

  it('refuses a missing final newline', () => {
    expect(markdownProblems('a.md', 'x')).toEqual(['a.md: no newline at the end']);
  });
});
