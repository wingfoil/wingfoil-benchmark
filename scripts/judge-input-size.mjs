#!/usr/bin/env node
// S5's spike (task-210, experiment design 1.17 §4.8): the size of what a blind judge would read of a stored run, and
// what one judgment would cost. No model is called, no network is used and nothing is written: the runs are read from
// their stored workspaces, the items from a file the caller names (held out: only counts are printed, never a text).
// The judge itself is the judge's task (REQ-SCO-20); this builds the same parts to size them, and nothing reuses it.
//
//   npm run build && node scripts/judge-input-size.mjs --items <items.yaml> [--answers <answers.yaml>] \
//     --runs <folder> [--only <path prefix>] [--json]
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';

/** What every judge is told before the input: a draft, sized here and written for real by the judge's task. */
export const DRAFT_INSTRUCTIONS = `You are checking a written specification against a list of statements.
For every statement answer whether the documents below meet it, by the evidence the statement names, and give a reason
of at most one sentence. Judge each statement by itself. Do not judge the style, and do not give an overall score.
Answer for a requirement "covered" or "not covered"; for an ambiguity, "flagged" or "not flagged".
Answer with a JSON array of {"id", "verdict", "reason"}, one element per statement, and nothing else.`;

/**
 * The input of one judge: the instructions, the items by id, the files read and the questions a counted ambiguity lets
 * it read, each with its reply. `sizes` holds the characters of each part. Experiment design §4.8 then
 * gave a judge every file the run wrote or changed, and the spike measured the `.md` ones; since requirements 1.75 a
 * judge reads the card's `judged_file` only, which `--only docs/specification.md` gives.
 *
 * @param {{ items: Record<string, string>, files: readonly { path: string, text: string }[],
 *   questions?: readonly { question: string, reply: string }[] }} input
 */
export function judgeInput({ items, files, questions = [] }) {
  const parts = {
    instructions: DRAFT_INSTRUCTIONS,
    items: Object.entries(items)
      .map(([id, text]) => `${id}: ${text}`)
      .join('\n'),
    output: files.map(({ path, text }) => `=== ${path}\n${text}`).join('\n'),
    questions: questions.map(({ question, reply }) => `Q: ${question}\nA: ${reply}`).join('\n'),
  };
  const text = Object.values(parts)
    .filter((part) => part !== '')
    .join('\n\n');
  const sizes = {
    instructions: parts.instructions.length,
    items: parts.items.length,
    output: parts.output.length,
    questions: parts.questions.length,
  };
  return { text, sizes };
}

/** The files of a run a judge reads: those written or changed after the setup, without what `isStripped` names.
 *
 * @param {readonly string[]} changed
 * @param {ReadonlySet<string>} added
 * @param {(path: string, added: ReadonlySet<string>) => boolean} isStripped
 */
export function judgedFiles(changed, added, isStripped) {
  return changed.filter((path) => !isStripped(path, added)).sort();
}

/**
 * The calls of one judgment: one per judge, one more for each judge whose call is repeated, and the third pass (once,
 * or twice when it is repeated) only when an item is disputed.
 *
 * @param {{ repeats?: number, disputed?: number, thirdRepeated?: boolean }} judgment
 */
export function callsOf({ repeats = 0, disputed = 0, thirdRepeated = false }) {
  return 2 + repeats + (disputed > 0 ? 1 + (thirdRepeated ? 1 : 0) : 0);
}

/**
 * What `calls` equal calls cost, in US dollars: an upper bound of a judgment, since a third pass reads fewer items.
 *
 * @param {{ calls: number, characters: number, charactersPerToken: number, outputTokens: number,
 *   price: { input: number, output: number } }} judgment the prices per million tokens
 */
export function costOf({ calls, characters, charactersPerToken, outputTokens, price }) {
  return (calls * ((characters / charactersPerToken) * price.input + outputTokens * price.output)) / 1e6;
}

/** The value of `list` at `share` (0 to 1) of its sorted order: the lower of two neighbours, no interpolation.
 *
 * @param {readonly number[]} list
 * @param {number} share
 */
export function quantile(list, share) {
  if (list.length === 0) return undefined;
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * share)];
}

/** @param {string} cwd @param {...string} args */
const git = (cwd, ...args) => {
  const run = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args[0]} failed in a stored workspace: ${run.stderr.trim()}`);
  return run.stdout;
};

/** Every stored workspace below `dir`: a folder `workspace` that holds a repository.
 *
 * @param {string} dir
 * @returns {string[]}
 */
function workspacesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || entry.name === 'node_modules') return [];
    const path = join(dir, entry.name);
    if (entry.name === 'workspace') return readdirSync(path).includes('.git') ? [path] : [];
    return workspacesUnder(path);
  });
}

/** The commits `… seed`, `… setup` and the last step's of a stored run, or nothing when the run has no step.
 *
 * @param {string} workspace
 */
function commitsOf(workspace) {
  const log = git(workspace, 'log', '--reverse', '--format=%H %s').trim().split('\n');
  const at = (/** @type {string} */ end) => log.find((line) => line.endsWith(end))?.split(' ')[0];
  const last = log
    .filter((line) => / step \d+$/.test(line))
    .at(-1)
    ?.split(' ')[0];
  const [seed, setup] = [at(' seed'), at(' setup')];
  return seed === undefined || setup === undefined || last === undefined ? undefined : { seed, setup, last };
}

/** The output of a stored run as a judge would read it, documents only (`.md`): a specification is a document.
 *
 * @param {string} workspace
 * @param {(path: string, added: ReadonlySet<string>) => boolean} isStripped
 */
export function storedOutput(workspace, isStripped) {
  const commits = commitsOf(workspace);
  if (commits === undefined) return undefined;
  const names = (/** @type {string[]} */ ...args) =>
    git(workspace, 'diff', '--name-only', '-z', ...args)
      .split('\0')
      .filter(Boolean);
  const added = new Set(names('--diff-filter=A', '--no-renames', commits.seed, commits.setup));
  const changed = names('--diff-filter=AM', '--no-renames', commits.setup, commits.last);
  return judgedFiles(changed, added, isStripped)
    .filter((path) => path.endsWith('.md'))
    .map((path) => ({ path, text: git(workspace, 'show', `${commits.last}:${path}`) }));
}

/** @param {readonly string[]} argv */
async function main(argv) {
  const arg = (/** @type {string} */ name) =>
    argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined;
  const [itemsFile, runs] = [arg('--items'), arg('--runs')];
  if (itemsFile === undefined || runs === undefined) {
    process.stderr.write(
      'usage: node scripts/judge-input-size.mjs --items <items.yaml> [--answers <answers.yaml>] --runs <folder> [--only <path prefix>] [--json]\n',
    );
    return 2;
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { isStripped } = await import(join(root, 'dist', 'runner', 'review-copy.js'));
  const items = parse(readFileSync(itemsFile, 'utf8'));
  const answersFile = arg('--answers');
  const answers = answersFile === undefined ? undefined : parse(readFileSync(answersFile, 'utf8'));
  // The most a run can add: every entry asked once. The question's own words are not known: its phrase stands for it.
  const questions = (answers?.entries ?? []).map(
    (/** @type {{ match: string[], reply: string }} */ entry) => ({
      question: entry.match[0],
      reply: entry.reply,
    }),
  );
  const only = arg('--only') ?? '';
  const rows = workspacesUnder(runs).flatMap((workspace) => {
    const files = storedOutput(workspace, isStripped)?.filter(({ path }) => path.startsWith(only));
    if (files === undefined || files.length === 0) return [];
    const { text, sizes } = judgeInput({ items, files, questions });
    return [{ run: relative(runs, dirname(workspace)), files: files.length, chars: text.length, ...sizes }];
  });
  if (argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return 0;
  }
  const fixed = judgeInput({ items, files: [], questions }).sizes;
  process.stdout.write(
    `items ${Object.keys(items).length}: ${fixed.items} characters; instructions ${fixed.instructions}; ` +
      `questions and replies ${fixed.questions}\nruns with a document written or changed: ${rows.length}\n`,
  );
  const spread = (/** @type {string} */ name, /** @type {number[]} */ values) => {
    const at = [0.1, 0.5, 0.9, 1].map((share) => quantile(values, share) ?? '-');
    process.stdout.write(`${name}, characters: p10 ${at[0]}, median ${at[1]}, p90 ${at[2]}, max ${at[3]}\n`);
  };
  spread(
    'output',
    rows.map((row) => row.output),
  );
  spread(
    'whole input',
    rows.map((row) => row.chars),
  );
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
