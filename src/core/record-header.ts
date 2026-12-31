/**
 * The first line of the baseline-log arm's record (dl-039, task-224): one constant, which the extract writes and the
 * scorer reads. A file whose added lines hold it is a copy of the record (a `cp`, a `git mv`, a paste from its top), and
 * a content check leaves that file's added lines out, as it leaves out a commit message that holds it (REQ-SCO-06). It
 * is a provenance mark, not a filter by content: every other line is the agent's own, also when it repeats a prompt.
 */
export const RECORD_FIRST_LINE = '# Record of the earlier sessions';

/** Whether any of the lines, trimmed, is the record's first line. */
export function holdsRecordHeader(lines: readonly string[]): boolean {
  return lines.some((line) => line.trim() === RECORD_FIRST_LINE);
}

/**
 * How many files a patch adds the record's first line to: the copies of the record the scorer leaves out
 * (`session_record.copied_files` in `run.json`). Counted by file, as the scorer reads one.
 */
export function copiedFilesIn(patch: string): number {
  let copies = 0;
  let found = false;
  let inHunk = false;
  const close = () => {
    if (found) copies += 1;
    found = false;
    inHunk = false;
  };
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) close();
    else if (line.startsWith('@@')) inHunk = true;
    else if (inHunk && line.startsWith('+') && line.slice(1).trim() === RECORD_FIRST_LINE) found = true;
  }
  close();
  return copies;
}
