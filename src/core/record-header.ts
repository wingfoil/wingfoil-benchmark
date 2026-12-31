import { addedLines } from './patch.js';

/**
 * The first line of the baseline-log arm's record (dl-039, task-224): one constant, which the extract writes and the
 * scorer reads. A file whose added lines hold it is a copy of the record (a `cp`, a `git mv`, a paste from its top), and
 * a content check leaves that file's added lines out, as it leaves out a commit message that holds it (REQ-SCO-06). It
 * is a provenance mark, not a filter by content: every other line is the agent's own, also when it repeats a prompt.
 * It is also the mark git's `strip` cleanup drops from a commit message that starts with `#` (REQ-SCO-06's limits).
 */
export const RECORD_FIRST_LINE = '# Record of the earlier sessions';

/** Whether any of the lines, trimmed, is the record's first line. */
export function holdsRecordHeader(lines: readonly string[]): boolean {
  return lines.some((line) => line.trim() === RECORD_FIRST_LINE);
}

/**
 * How many files a patch adds the record's first line to: the copies of the record the scorer leaves out
 * (`copied_files` in `run.json`). Counted by file, from the parser the scorer reads a patch with.
 */
export function copiedFilesIn(patch: string): number {
  return [...addedLines(patch).values()].filter(holdsRecordHeader).length;
}
