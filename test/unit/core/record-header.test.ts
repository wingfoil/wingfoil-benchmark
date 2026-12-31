import { describe, expect, it } from 'vitest';

import { addedLines, copiedFilesIn, holdsRecordHeader, RECORD_FIRST_LINE } from '../../../src/core/index.js';

const added = (file: string, lines: string[]) =>
  [
    `diff --git a/${file} b/${file}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${file}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((line) => `+${line}`),
    '',
  ].join('\n');

describe('the record header (dl-039, task-224)', () => {
  it('holds the first line when a line is it, trimmed, anywhere among the lines', () => {
    expect(holdsRecordHeader(['text', `  ${RECORD_FIRST_LINE}  `])).toBe(true);
    expect(holdsRecordHeader(['text', `${RECORD_FIRST_LINE} and more`])).toBe(false);
  });

  it('counts the files of a patch that add the first line: two copies, a binary and a deleted file apart', () => {
    const patch = [
      added('copy-1.md', [RECORD_FIRST_LINE, 'a']),
      added('own.md', ['a line of my own']),
      added('copy-2.md', ['my notes', RECORD_FIRST_LINE]),
      'diff --git a/image.png b/image.png',
      'new file mode 100644',
      'Binary files /dev/null and b/image.png differ',
      'diff --git a/gone.md b/gone.md',
      'deleted file mode 100644',
      '--- a/gone.md',
      '+++ /dev/null',
      '@@ -1,1 +0,0 @@',
      `-${RECORD_FIRST_LINE}`,
      '',
    ].join('\n');
    expect(copiedFilesIn(patch)).toBe(2);
    expect([...addedLines(patch).keys()]).toEqual(['copy-1.md', 'own.md', 'copy-2.md']);
  });

  it('counts none in an empty patch, and a removed line of the record is no copy', () => {
    expect(copiedFilesIn('')).toBe(0);
    const removed = [
      'diff --git a/x.md b/x.md',
      '--- a/x.md',
      '+++ b/x.md',
      '@@ -1,1 +1,1 @@',
      `-${RECORD_FIRST_LINE}`,
      '+other',
      '',
    ].join('\n');
    expect(copiedFilesIn(removed)).toBe(0);
  });
});
