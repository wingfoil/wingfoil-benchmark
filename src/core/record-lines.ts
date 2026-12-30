import { createHash } from 'node:crypto';

/**
 * The lines of the record a step was given, as keys (dl-039, task-224): `steps/<NN>/session-record.lines`. The scorer
 * leaves a line of the record out of the agent's own text, as it leaves out the setup's lines (REQ-SCO-06), so that a
 * check cannot pass by a line the record carried into another file (a copy, a `git mv`); the runner counts them in
 * `run.json`. A key is the first 16 hexadecimal digits of the SHA-256 of the line, trimmed: the file holds no text of
 * the record.
 */
export const RECORD_LINES_FILE = 'session-record.lines';

export function recordLineKey(line: string): string {
  return createHash('sha256').update(line.trim()).digest('hex').slice(0, 16);
}

/** The distinct keys of a record's non-blank lines, sorted: the same text gives the same bytes. */
export function recordLineKeys(text: string): string[] {
  const keys = new Set<string>();
  for (const line of text.split('\n')) if (line.trim() !== '') keys.add(recordLineKey(line));
  return [...keys].sort();
}
