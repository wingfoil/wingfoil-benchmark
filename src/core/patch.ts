/**
 * The lines a patch adds, by the file they are added to, in the patch's order. A binary file and a deleted one add no
 * text. The one parser of a patch's added lines: the scorer reads its content checks by it and the runner counts the
 * copies of the baseline-log record by it (dl-039), so that both see the same files.
 */
export function addedLines(patch: string): Map<string, string[]> {
  const added = new Map<string, string[]>();
  let file: string | undefined;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) {
      file = undefined;
      inHunk = false;
    } else if (!inHunk && line.startsWith('+++ ')) {
      const target = line.slice(4);
      file = target === '/dev/null' ? undefined : unquoted(target).replace(/^b\//, '');
    } else if (!inHunk && (line.startsWith('GIT binary patch') || line.startsWith('Binary files '))) {
      file = undefined;
    } else if (line.startsWith('@@')) {
      inHunk = true;
    } else if (inHunk && file !== undefined && line.startsWith('+')) {
      const lines = added.get(file) ?? [];
      lines.push(line.slice(1));
      added.set(file, lines);
    }
  }
  return added;
}

/** A path as git writes it: quoted, with C escapes, when it holds unusual characters. */
function unquoted(path: string): string {
  if (!path.startsWith('"') || !path.endsWith('"')) return path;
  const bytes: number[] = [];
  const body = path.slice(1, -1);
  const simple: Record<string, number> = { n: 10, t: 9, '"': 34, '\\': 92, a: 7, b: 8, f: 12, r: 13, v: 11 };
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index] as string;
    if (char !== '\\') {
      bytes.push(...Buffer.from(char, 'utf8'));
      continue;
    }
    const next = body[index + 1] ?? '';
    if (/[0-7]/.test(next)) {
      bytes.push(parseInt(body.slice(index + 1, index + 4), 8));
      index += 3;
    } else {
      bytes.push(simple[next] ?? next.charCodeAt(0));
      index += 1;
    }
  }
  return Buffer.from(bytes).toString('utf8');
}
