import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import { leakScanSchema, parseWith, readYamlFile, testsDecision } from '../core/index.js';
import type { Issue, LeakScanDeclarations, Result, Scenario } from '../core/index.js';

import type { HoldoutAdditions } from './holdout.js';

/**
 * The leak scan (REQ-FMT-08, task-017 Design): what a run's agent sees — the step prompts and the seed —
 * must not name a harness nor hold the oracle's content or the arm configuration's rules. A finding names
 * where it is (the step, the seed file) and where the content comes from (the oracle or arm file), and
 * never the content itself: for the hold-out that is required, and one rule then covers every source.
 */

/** Names in the seed that a run's setup reserves: Claude Code reads the first two, WingFoil the third. */
export const RESERVED_ANYWHERE: readonly string[] = ['CLAUDE.md', 'AGENTS.md', '.claude', '.wingfoil'];
/** Names reserved at the seed's root only: the runner writes the first, the agent would read the second. */
export const RESERVED_AT_ROOT: readonly string[] = ['PROJECT_RULES.md', '.mcp.json'];

/** Read the declarations file; a missing or malformed one is an issue, never a silent default. */
export function loadLeakScanDeclarations(file: string): Result<LeakScanDeclarations> {
  const read = readYamlFile(file);
  if (!read.ok) return read;
  return parseWith(leakScanSchema, read.value, basename(file));
}

/**
 * The quoted strings of an oracle file of at least `minLength` characters, each once, in order: its
 * expected values and its test names. Module specifiers (`from '…'`, `import('…')`, `require('…')`)
 * are not oracle content, nor are strings of whitespace and punctuation only; a template literal with
 * `${}` is not a fixed value. Numbers are not literals in v0.1 (a known limit of the scan).
 */
export function oracleLiterals(text: string, minLength: number): string[] {
  const found: string[] = [];
  const literal = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
  for (const match of text.matchAll(literal)) {
    const [, quote, body = ''] = match;
    const before = text.slice(0, match.index).trimEnd();
    if (/(\bfrom|\bimport\s*\(|\brequire\s*\()$/.test(before)) continue;
    if (quote === '`' && body.includes('${')) continue;
    const value = body.replace(/\\(.)/g, '$1');
    if (value.length < minLength || !/[\p{L}\p{N}]/u.test(value)) continue;
    if (!found.includes(value)) found.push(value);
  }
  return found;
}

/**
 * The prose lines of an arm configuration's Markdown document (K3, dl-005), after its frontmatter, of
 * at least `minLength` characters, with heading marks and list bullets removed.
 */
export function armLines(text: string, minLength: number): string[] {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
  return body
    .split('\n')
    .map((line) => line.replace(/^\s*(#{1,6}\s+|[-*+]\s+|\d+\.\s+)/, '').trim())
    .filter((line) => line.length >= minLength);
}

/** Every mention of a declared harness in `text`, case-insensitively on word boundaries, as written. */
export function harnessMentions(text: string, names: readonly string[]): string[] {
  return names.flatMap((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped}(?![\\p{L}\\p{N}_-])`, 'giu'))].map(
      (match) => match[0],
    );
  });
}

/**
 * A literal that is one prose word, lower case or capitalised (a test group's name such as `duplicate`), which a
 * configuration may use as prose (REQ-FMT-08 as amended in 1.55); a camelCase name or an upper-case code is not one.
 */
const PROSE_WORD = /^\p{Lu}?\p{Ll}+$/u;

/**
 * A source of content the agent must not see: a label for messages, and what to look for. `statedAt`, for a fact's
 * literals (REQ-FMT-08 as amended in 1.70): the one step whose prompt may hold them.
 */
interface Source {
  readonly label: string;
  readonly needles: readonly string[];
  readonly verb: 'holds a literal of' | 'repeats a line of';
  readonly statedAt?: number;
}

/** A test's call and its name: `it('…'`, `test("…"`, with any modifier such as `it.skip(`. */
const TEST_CALL = /\b(?:it|test)(?:\.\w+)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;

/**
 * The literals of a full hold-out's fact decisions in one oracle file (REQ-FMT-08 as amended in 1.70 (a)): a fact's
 * hidden tests are named as M-F1 reads them ({@link testsDecision}), and the literals inside such a test's call, from
 * `it(` to its own closing parenthesis, are the fact's, its name excepted. Everything outside a fact's calls (a
 * `describe` title, a module constant, another test) is the file's other content. Each fact's literals, by fact id; a
 * literal that also stands outside stays the file's other content as well.
 */
export function factLiterals(
  text: string,
  facts: readonly string[],
  minLength: number,
): {
  readonly facts: ReadonlyMap<string, readonly string[]>;
  readonly others: readonly string[];
  /** The fact's test whose call could not be read to its end, when one could not: the file's rest is `others`. */
  readonly unclosed?: { readonly fact: string; readonly name: string };
} {
  const byFact = new Map<string, string[]>();
  const others = new Set<string>();
  const outside: string[] = [];
  let unclosed: { fact: string; name: string } | undefined;
  let from = 0;
  for (const match of text.matchAll(TEST_CALL)) {
    if (match.index < from) continue;
    const name = (match[2] ?? '').replace(/\\(.)/g, '$1');
    const fact = facts.find((id) => testsDecision(name, id));
    if (fact === undefined) continue;
    const end = callEnd(text, text.indexOf('(', match.index));
    // Fails closed (task-197's review round 2): a call this reader cannot close gives its fact nothing, and the rest of
    // the file, that call included, stays the file's other content, scanned against every prompt; the caller says so.
    if (end === undefined) {
      unclosed = { fact, name };
      break;
    }
    outside.push(text.slice(from, match.index));
    others.add(name);
    const own = byFact.get(fact) ?? [];
    for (const literal of oracleLiterals(text.slice(match.index, end), minLength)) {
      if (literal !== name && !own.includes(literal)) own.push(literal);
    }
    byFact.set(fact, own);
    from = end;
  }
  outside.push(text.slice(from));
  for (const literal of oracleLiterals(outside.join('\n'), minLength)) others.add(literal);
  return {
    facts: byFact,
    others: [...others].filter((literal) => literal.length >= minLength),
    ...(unclosed === undefined ? {} : { unclosed }),
  };
}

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

/**
 * An oracle file's sources: the file's literals, or for a full hold-out version its facts' apart (1.70). A fact's test
 * whose call cannot be read to its end is an issue of its own, naming the file and the test (task-197's review round
 * 3, N8) that fails the validation, with its remedy (round 4, N13); its literals are also scanned as the file's other
 * content, so that a leak they cause is still found, naming the file only.
 */
function oracleSources(scenario: Scenario, file: string, min: number, issues: Issue[]): Source[] {
  const label = relative(scenario.dir, file);
  const text = readFileSync(file, 'utf8');
  if (scenario.heldOut === undefined) {
    return [{ label, needles: oracleLiterals(text, min), verb: 'holds a literal of' }];
  }
  const facts = scenario.oracle.decisions.filter((decision) => decision.kind === 'fact');
  const split = factLiterals(
    text,
    facts.map((decision) => decision.id),
    min,
  );
  if (split.unclosed !== undefined) {
    issues.push({
      path: label,
      message:
        `the test '${split.unclosed.name}' of the fact ${split.unclosed.fact} cannot be read to the end of its call, ` +
        'and the scenario fails validation until it can: balance the parentheses of the call outside its strings and ' +
        'regular expressions',
    });
  }
  return [
    { label, needles: split.others, verb: 'holds a literal of' as const },
    ...facts.flatMap((decision): Source[] => {
      const needles = split.facts.get(decision.id) ?? [];
      return needles.length === 0
        ? []
        : [
            {
              label: `${label} (the fact ${decision.id}, stated at step ${decision.statedAt ?? 0})`,
              needles,
              verb: 'holds a literal of' as const,
              ...(decision.statedAt === undefined ? {} : { statedAt: decision.statedAt }),
            },
          ];
    }),
  ];
}

/**
 * Scan `scenario` (REQ-FMT-08): its prompts, by step, then its seed, then its configurations (REQ-FMT-08 as amended
 * in 1.50). `holdout` is the scenario's additions (task-016), read here into memory and named only by file.
 */
export function scanScenario(
  scenario: Scenario,
  declarations: LeakScanDeclarations,
  holdout?: HoldoutAdditions,
): Issue[] {
  const min = declarations.oracle_literal_min_length;
  const issues: Issue[] = [];
  const oracle: Source[] = [
    ...oracleFiles(scenario).flatMap((file) => oracleSources(scenario, file, min, issues)),
    ...(holdout === undefined
      ? []
      : holdout.files.map((file) => ({
          label: `the hold-out file ${file}`,
          needles: oracleLiterals(readFileSync(join(holdout.dir, file), 'utf8'), min),
          verb: 'holds a literal of' as const,
        }))),
  ];
  const lines = (dirs: Readonly<Record<string, string>>): Source[] =>
    Object.entries(dirs)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([, dir]) =>
        filesUnder(dir)
          .filter((file) => file.endsWith('.md'))
          .map((file) => ({
            label: relative(scenario.dir, file),
            needles: armLines(readFileSync(file, 'utf8'), min),
            verb: 'repeats a line of' as const,
          })),
      );
  const armSources = lines(scenario.armDirs);
  // A configuration's lines are searched for in the prompts only: it is written from the seed (REQ-FMT-08 as amended
  // in 1.50), so repeating a README line is expected.
  const configurations = Object.fromEntries(
    Object.entries(scenario.configurations).map(([name, configuration]) => [name, configuration.dir]),
  );
  const sources = [...oracle, ...armSources];
  const promptSources = [...sources, ...lines(configurations)];
  const leaks = (text: string, from: readonly Source[] = sources) =>
    from.filter((source) => source.needles.some((needle) => text.includes(needle)));

  scenario.steps.forEach((step, index) => {
    const path = `steps[${index}].prompt_file`;
    const text = readFileSync(step.promptPath, 'utf8');
    for (const mention of harnessMentions(text, declarations.harness_names)) {
      issues.push({ path, message: `names the harness '${mention}'` });
    }
    // A fact's literal stands in its stating step's prompt by design (REQ-FMT-08 as amended in 1.70 (a)).
    const scanned = promptSources.filter((source) => source.statedAt !== step.n);
    for (const source of leaks(text, scanned)) {
      issues.push({ path, message: `${source.verb} ${source.label}` });
    }
  });
  // A full hold-out version's card is public: it holds no literal of the hold-out (REQ-FMT-08 as amended in 1.70 (c)).
  if (scenario.heldOut !== undefined) {
    for (const source of leaks(readFileSync(scenario.heldOut.cardFile, 'utf8'), oracle)) {
      issues.push({ path: 'scenario.yaml', message: `${source.verb} ${source.label}` });
    }
  }
  for (const reserved of reservedIn(scenario.seedDir)) {
    issues.push({ path: 'seed', message: `holds ${reserved}, which a run's setup reserves` });
  }
  for (const file of filesUnder(scenario.seedDir)) {
    const text = readFileSync(file, 'utf8');
    for (const source of leaks(text)) {
      issues.push({
        path: 'seed',
        message: `${relative(scenario.seedDir, file)} ${source.verb} ${source.label}`,
      });
    }
  }
  // Every file of a configuration is searched for the oracle's literals, as the seed is (REQ-FMT-08, 1.50), but for
  // a literal of one prose word: an agent writing from the seed uses such a word as prose (1.55, bug-047).
  const configurationOracle = oracle.map((source) => ({
    ...source,
    needles: source.needles.filter((needle) => !PROSE_WORD.test(needle)),
  }));
  for (const [name, dir] of Object.entries(configurations).sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const file of filesUnder(dir)) {
      for (const source of leaks(readFileSync(file, 'utf8'), configurationOracle)) {
        issues.push({
          path: `arms.${name}`,
          message: `${relative(dir, file)} ${source.verb} ${source.label}`,
        });
      }
    }
  }
  return issues;
}

/**
 * The findings of {@link scanScenario} that concern configured arm `configured` alone (REQ-CLI-14 as amended in 1.57,
 * bug-049): its files holding an oracle or hold-out literal, and the step prompts repeating one of its lines. What
 * `bench scenario configure` reports on the configuration it has just written; the version's other findings are
 * `bench scenario validate`'s.
 */
export function scanConfiguration(
  scenario: Scenario,
  declarations: LeakScanDeclarations,
  configured: string,
  holdout?: HoldoutAdditions,
): Issue[] {
  const dir = scenario.configurations[configured]?.dir;
  if (dir === undefined) return [];
  const label = `${relative(scenario.dir, dir)}/`;
  return scanScenario(scenario, declarations, holdout).filter(
    (issue) =>
      issue.path === `arms.${configured}` ||
      (issue.path.startsWith('steps[') && issue.message.startsWith(`repeats a line of ${label}`)),
  );
}

/**
 * The public oracle's files: every suite's, in declaration order (dl-001). Not its checks (task-035):
 * their patterns are the words the prompts themselves use, and the loader refuses a check that a
 * step's prompt satisfies, which is the leak that matters for them (REQ-SCO-06 as amended in 1.12).
 */
export function oracleFiles(scenario: Scenario): string[] {
  // A full hold-out version read for its card or its inputs alone has no oracle to open (REQ-CLI-10 as amended in 1.70).
  if (scenario.heldOut !== undefined && scenario.heldOut.read !== 'all') return [];
  return scenario.oracle.suites.flatMap((suite) => filesUnder(suite.dir));
}

/** The reserved names in a seed, as paths relative to it, in a stable order; a reserved directory is not entered. */
function reservedIn(seed: string): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const atRoot = directory === seed;
      if (RESERVED_ANYWHERE.includes(name) || (atRoot && RESERVED_AT_ROOT.includes(name))) {
        found.push(relative(seed, path));
      } else if (statSync(path).isDirectory()) {
        walk(path);
      }
    }
  };
  walk(seed);
  return found;
}

/** Every file below `directory` (one the loader found), sorted, not following links. */
export function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? filesUnder(path) : entry.isFile() ? [path] : [];
    });
}
