import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { answersFileSchema, fail, ok, parseWith, readYamlFile } from '../core/index.js';
import type { Answers, CardFile, Issue, JudgedItem, Result, ScenarioFile } from '../core/index.js';

import { heldOutAnswersFile, heldOutItemsFile } from './held-out.js';
import { RESERVED_ANYWHERE, RESERVED_AT_ROOT } from './leak-scan.js';

/**
 * S5's oracle items and answers file (REQ-FMT-15, REQ-RUN-24, task-211): what the loader checks of them and reads from
 * the hold-out. The card holds ids and kinds; `oracle/items.yaml` holds the text (read by validation and scoring, never
 * by a run), and `answers/<file>` the approver's replies (read by a run).
 */

/** The fields a scenario that is not held out in full may not declare (REQ-FMT-15), each named. */
export function publicJudgedIssues(spec: ScenarioFile): Issue[] {
  const message = 'is declared by a scenario that is not held out in full (holdout: full)';
  return [
    ...(spec.answers === undefined ? [] : [{ path: 'answers', message }]),
    ...(spec.oracle.expected === undefined ? [] : [{ path: 'oracle.expected', message }]),
    ...(spec.oracle.ambiguities === undefined ? [] : [{ path: 'oracle.ambiguities', message }]),
    ...(spec.oracle.judged_file === undefined ? [] : [{ path: 'oracle.judged_file', message }]),
  ];
}

/** The card's own checks of its items: a list declared and empty, an id repeated across the two lists. */
export function cardJudgedIssues(card: CardFile): Issue[] {
  const issues: Issue[] = [];
  const lists = [
    ['expected', card.oracle.expected],
    ['ambiguities', card.oracle.ambiguities],
  ] as const;
  for (const [field, list] of lists) {
    if (list !== undefined && list.length === 0) {
      issues.push({ path: `oracle.${field}`, message: 'is declared and empty: list at least one item' });
    }
  }
  if ((card.oracle.expected === undefined) !== (card.oracle.ambiguities === undefined)) {
    const missing = card.oracle.expected === undefined ? 'expected' : 'ambiguities';
    issues.push({
      path: `oracle.${missing}`,
      message: 'is not declared: the card declares one list of items and not the other (list both)',
    });
  }
  issues.push(...judgedFileIssues(card));
  const declared = lists.flatMap(([field, list]) =>
    (list ?? []).map((item, index) => ({ id: item.id, at: `oracle.${field}[${index}]` })),
  );
  declared.forEach(({ id, at }, index) => {
    const earlier = declared.findIndex((other) => other.id === id);
    if (earlier < index) {
      issues.push({ path: at, message: `repeats the id '${id}' of ${declared[earlier]?.at ?? ''}` });
    }
  });
  return issues;
}

/**
 * A judged card's `judged_file` (REQ-FMT-15 as amended in 1.75): declared when the card has items, and with no reserved
 * name in it (REQ-FMT-08: anywhere in the path for the names reserved anywhere, at the root for the others). An
 * absolute path or one that leaves the workspace is the schema's refusal.
 */
function judgedFileIssues(card: CardFile): Issue[] {
  const judged = card.oracle.expected !== undefined || card.oracle.ambiguities !== undefined;
  const file = card.oracle.judged_file;
  if (file === undefined) {
    return judged
      ? [
          {
            path: 'oracle.judged_file',
            message: 'is not declared: a judged card names the one file the scenario asks for',
          },
        ]
      : [];
  }
  const segments = file.split(/[\\/]/).filter((segment) => segment !== '' && segment !== '.');
  const refused = (message: string): Issue[] => [{ path: 'oracle.judged_file', message }];
  if (segments.length === 0) return refused('must name a file of the workspace, not the workspace itself');
  if (/[\\/]$/.test(file)) return refused('must name a file, not a folder: it does not end in a separator');
  if (segments.includes('.git')) {
    return refused("is inside '.git', which is the repository's own and never the agent's answer");
  }
  const reserved =
    segments.find((segment) => RESERVED_ANYWHERE.includes(segment)) ??
    (RESERVED_AT_ROOT.includes(segments[0] ?? '') ? segments[0] : undefined);
  return reserved === undefined
    ? []
    : [
        {
          path: 'oracle.judged_file',
          message: `has the reserved name '${reserved}', which a run's setup reserves`,
        },
      ];
}

/** The card's items as the loaded scenario holds them, with the text of those `texts` has. */
export function judgedItemsOf(
  card: CardFile,
  texts: ReadonlyMap<string, string> | undefined,
): { expected: JudgedItem[]; ambiguities: JudgedItem[]; judgedFile?: string } {
  const text = (id: string) => {
    const found = texts?.get(id);
    return found === undefined ? {} : { text: found };
  };
  return {
    ...(card.oracle.judged_file === undefined ? {} : { judgedFile: card.oracle.judged_file }),
    expected: (card.oracle.expected ?? []).map((item) => ({
      id: item.id,
      kind: item.kind,
      ...text(item.id),
    })),
    ambiguities: (card.oracle.ambiguities ?? []).map((item) => ({
      id: item.id,
      kind: item.kind,
      questionCounts: item.question_counts,
      ...text(item.id),
    })),
  };
}

/**
 * The items' text of the hold-out's `oracle/items.yaml`, by id: every declared item needs a non-empty one. Nothing is
 * read when the card declares no item.
 */
export function loadItemTexts(card: CardFile, versionDir: string): Result<ReadonlyMap<string, string>> {
  const declared = [
    ...(card.oracle.expected ?? []).map((item, index) => ({ id: item.id, at: `oracle.expected[${index}]` })),
    ...(card.oracle.ambiguities ?? []).map((item, index) => ({
      id: item.id,
      at: `oracle.ambiguities[${index}]`,
    })),
  ];
  if (declared.length === 0) return ok(new Map());
  const file = heldOutItemsFile();
  const path = resolve(versionDir, file);
  if (!existsSync(path) || !statSync(path).isFile()) {
    return fail([{ path: 'oracle', message: `the hold-out has no ${file}, which holds the items' text` }]);
  }
  const read = readYamlFile(path);
  if (!read.ok) return fail([{ path: file, message: read.issues.map((issue) => issue.message).join('; ') }]);
  const value = read.value;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail([{ path: file, message: 'must map each item id to its text' }]);
  }
  const texts = new Map<string, string>();
  for (const [id, text] of Object.entries(value)) {
    if (typeof text === 'string' && text.trim() !== '') texts.set(id, text);
  }
  const issues = declared
    .filter(({ id }) => !texts.has(id))
    .map(({ id, at }) => ({ path: at, message: `has no text for '${id}' in the hold-out's ${file}` }));
  return issues.length > 0 ? fail(issues) : ok(texts);
}

/**
 * The answers file a card names (REQ-RUN-24): read from `answers/<file>` of the hold-out and checked — a `default`, each
 * entry with a phrase to match, none empty, and an id of its own. Nothing when the card names none.
 */
export function loadAnswers(card: CardFile, versionDir: string): Result<Answers | undefined> {
  if (card.answers === undefined) return ok(undefined);
  const name = card.answers.file;
  const relative = heldOutAnswersFile(name);
  const path = resolve(versionDir, relative);
  if (!existsSync(path) || !statSync(path).isFile()) {
    return fail([{ path: 'answers', message: `the hold-out has no ${relative}` }]);
  }
  const read = readYamlFile(path);
  if (!read.ok)
    return fail([{ path: 'answers', message: read.issues.map((issue) => issue.message).join('; ') }]);
  const parsed = parseWith(answersFileSchema, read.value, relative);
  if (!parsed.ok) {
    return fail(parsed.issues.map((issue) => ({ path: `answers.${issue.path}`, message: issue.message })));
  }
  const { entries, default: fallback } = parsed.value;
  const issues: Issue[] = [];
  if (fallback === undefined || fallback.trim() === '') {
    issues.push({ path: 'answers', message: 'the answers file has no default reply' });
  }
  entries.forEach((entry, index) => {
    const at = `answers.entries[${index}]`;
    const trimmedId = entry.id.trim();
    if (trimmedId === '' || trimmedId === 'default') {
      issues.push({
        path: `${at}.id`,
        message: `has the id '${entry.id}': an id is not empty and is not 'default', which names the default reply`,
      });
    }
    if (entry.reply.trim() === '') {
      issues.push({ path: `${at}.reply`, message: `entry '${entry.id}' has an empty reply` });
    }
    if (entry.match.length === 0) {
      issues.push({ path: `${at}.match`, message: `entry '${entry.id}' has no phrase to match` });
    }
    entry.match.forEach((phrase, phraseIndex) => {
      if (phrase.trim() === '') {
        issues.push({
          path: `${at}.match[${phraseIndex}]`,
          message: `entry '${entry.id}' has an empty phrase`,
        });
      }
    });
    const earlier = entries.findIndex((other) => other.id.trim() === trimmedId);
    if (earlier < index) {
      issues.push({ path: at, message: `repeats the id '${entry.id}' of answers.entries[${earlier}]` });
    }
  });
  if (issues.length > 0) return fail(issues);
  return ok({ file: name, entries, default: fallback as string });
}
