/**
 * A reader of JavaScript and TypeScript source as text (no code runs): its tokens (comments, strings, template
 * literals, regular expressions) and the test calls outside them. The one tokenizer: `scenario validate` (a test's
 * name), scoring and the leak scan (a fact's literals) all read test calls through {@link testCalls} (task-198's
 * review round 3).
 */

/**
 * Where the call whose `(` is at `open` ends: just past its matching `)`, skipping comments, strings, template literals
 * and regular expressions. Undefined when it is never closed, or a token inside it is not (task-197's review round 2):
 * the caller then fails closed, never reading the file's end as the call's.
 */
export function callEnd(text: string, open: number): number | undefined {
  return pairEnd(text, open, '(', ')');
}

/** Just past the `close` matching the `open` character at `at`, tokens inside skipped; undefined when there is none. */
function pairEnd(text: string, at: number, open: string, close: string): number | undefined {
  let depth = 0;
  let index = at;
  while (index < text.length) {
    const skipped = tokenEnd(text, index);
    if (skipped === null) return undefined;
    if (skipped !== undefined) {
      index = skipped;
      continue;
    }
    const char = text[index];
    if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }
  return undefined;
}

/**
 * Just past the token that opens at `at`, when one does: a comment, a string, a template literal or a regular
 * expression. `null` when it opens there and never closes; undefined when none opens there.
 */
function tokenEnd(text: string, at: number): number | null | undefined {
  const char = text[at];
  if (char === '/' && text[at + 1] === '/') {
    const end = text.indexOf('\n', at);
    return end === -1 ? text.length : end;
  }
  if (char === '/' && text[at + 1] === '*') {
    const end = text.indexOf('*/', at + 2);
    return end === -1 ? null : end + 2;
  }
  if (char === "'" || char === '"' || char === '`') return stringEnd(text, at, char);
  if (char === '/' && opensRegex(text, at)) return regexEnd(text, at);
  return undefined;
}

/**
 * Just past the string that opens at `at` with `quote`: escapes skipped, a template's `${…}` read as code. `null` when
 * it never closes, or a quoted string meets the end of its line.
 */
function stringEnd(text: string, at: number, quote: string): number | null {
  let index = at + 1;
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') index += 2;
    else if (char === quote) return index + 1;
    else if (char === '\n' && quote !== '`') return null;
    else if (quote === '`' && char === '$' && text[index + 1] === '{') {
      const end = pairEnd(text, index + 1, '{', '}');
      if (end === undefined) return null;
      index = end;
    } else index += 1;
  }
  return null;
}

/** The words after which a `/` starts a regular expression, not a division. */
const BEFORE_REGEX = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'void',
  'yield',
  'await',
  'delete',
  'throw',
  'new',
]);

/**
 * Whether the `/` at `at` starts a regular expression: when what stands before it, blanks aside, is the text's start, an
 * operator or punctuation that a value follows (`(`, `,`, `=`, `:`, `[`, `!`, `&`, `|`, `?`, `{`, `}`, `;`, an
 * arithmetic or comparison sign), or a word such as `return`. After a name, a number, `)` or `]` it is a division.
 */
function opensRegex(text: string, at: number): boolean {
  let index = at - 1;
  while (index >= 0 && /\s/.test(text[index] ?? '')) index -= 1;
  if (index < 0) return true;
  const before = text[index] ?? '';
  if ('(,=:[!&|?{};+-*%<>~^'.includes(before)) return true;
  if (!/[\w$]/.test(before)) return false;
  const word = /[\w$]+$/.exec(text.slice(0, index + 1))?.[0] ?? '';
  return BEFORE_REGEX.has(word);
}

/** Just past the regular expression that opens at `at`, its flags included: `null` when its line ends first. */
function regexEnd(text: string, at: number): number | null {
  let inClass = false;
  let index = at + 1;
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') index += 2;
    else if (char === '\n') return null;
    else {
      if (char === '[') inClass = true;
      else if (char === ']') inClass = false;
      else if (char === '/' && !inClass) {
        index += 1;
        while (/[a-z]/i.test(text[index] ?? '')) index += 1;
        return index;
      }
      index += 1;
    }
  }
  return null;
}

/** A test call found by {@link testCalls}: where it starts (its `it` or `test`), and the name it declares. */
export interface TestCall {
  readonly index: number;
  readonly name: string;
  /** False when the name is not the whole literal (`'D1: ' + x`, a template's `${…}`): text cannot give the rest. */
  readonly complete: boolean;
}

/**
 * A test's call and its name: `it('…'`, `test("…"`, with any chain of modifiers such as `it.skip(` or `test.concurrent.skip(`. A table
 * (`it.each(rows)('D1: %s')`) is not matched: its names are the runner's expansion of a template, which text cannot
 * give, so a decision named only by one is refused by validate.
 */
const TEST_CALL = /(?:it|test)(?:\.\w+)*\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/y;

/**
 * The test calls of a source text, in order: a call outside every comment, string, template literal and regular
 * expression, and not a method of something (`/re/.test('…')`, `obj.it('…')`). A commented-out test, a quote inside a
 * regular expression or a test call inside a string is not one. A token that never closes is left as it stands, except
 * a block comment, whose rest is a comment, so a malformed file is read as far as it can be.
 */
export function testCalls(text: string): TestCall[] {
  const calls: TestCall[] = [];
  let index = 0;
  while (index < text.length) {
    const skipped = tokenEnd(text, index);
    if (skipped === null) {
      if (text.startsWith('/*', index)) break;
      index += 1;
      continue;
    }
    if (skipped !== undefined) {
      index = skipped;
      continue;
    }
    const char = text.charAt(index);
    if ((char === 'i' || char === 't') && !/[\w$.]/.test(text.charAt(index - 1))) {
      TEST_CALL.lastIndex = index;
      const match = TEST_CALL.exec(text);
      if (match !== null) {
        const raw = match[2] ?? '';
        const dynamic = match[1] === '`' && raw.includes('${');
        const joined = /^\s*\+/.test(text.slice(index + match[0].length));
        calls.push({ index, name: raw.replace(/\\(.)/g, '$1'), complete: !dynamic && !joined });
        index += match[0].length;
        continue;
      }
    }
    index += 1;
  }
  return calls;
}
