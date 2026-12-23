import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { RUN_FILES } from '../core/index.js';
import type { Scenario } from '../core/index.js';

/**
 * The held-out mechanism's one answer to "where does this held-out file live" (requirements 1.70, task-197): the
 * layout of a full hold-out version in the hold-out (REQ-ARC-03, REQ-FMT-04 as amended in 1.70), its digests, and
 * which files of a run are committed and which are held out (REQ-RES-06 as amended in 1.70). Every writer and reader
 * asks this module; no other builds those paths.
 */

/** A hold-out checkout mirrors this repository's `scenarios/<id>/<version>/` (REQ-ARC-03). */
export const HOLDOUT_SCENARIOS_DIR = 'scenarios';

/**
 * Where a full hold-out version's content lies under `<hold-out>/scenarios/<id>/<version>/`, at the paths a public
 * version would hold it: the seed, one prompt per step, and the oracle (a directory per suite id, a file per check id,
 * the rubric of a v2 content check).
 */
export const HELD_OUT_LAYOUT = {
  seed: 'seed',
  prompts: 'prompts',
  oracle: 'oracle',
  /** The answers file the neutral approver reads (REQ-RUN-24, task-211): read by a run, so it is of the inputs. */
  answers: 'answers',
} as const;

/** The oracle items' text, relative to the held-out version directory: `oracle/items.yaml` (REQ-FMT-15, task-211). */
export function heldOutItemsFile(): string {
  return `${HELD_OUT_LAYOUT.oracle}/items.yaml`;
}

/** The answers file a card names, relative to the held-out version directory: `answers/<file>` (REQ-RUN-24). */
export function heldOutAnswersFile(file: string): string {
  return `${HELD_OUT_LAYOUT.answers}/${file}`;
}

/** `<hold-out>/scenarios/<id>/<version>/`. */
export function heldOutVersionDir(holdoutRoot: string, id: string, version: string): string {
  return resolve(holdoutRoot, HOLDOUT_SCENARIOS_DIR, id, version);
}

/** The prompt of step `n`, relative to the held-out version directory: `prompts/<NN>.md` (REQ-RUN-05's numbering). */
export function heldOutPromptFile(n: number): string {
  return `${HELD_OUT_LAYOUT.prompts}/${String(n).padStart(2, '0')}.md`;
}

/** A suite's directory, relative to the held-out version directory: `oracle/<suite id>`. */
export function heldOutSuiteDir(id: string): string {
  return `${HELD_OUT_LAYOUT.oracle}/${id}`;
}

/** A check's file, relative to the held-out version directory: `oracle/checks/<check id>.yaml`. */
export function heldOutCheckFile(id: string): string {
  return `${HELD_OUT_LAYOUT.oracle}/checks/${id}.yaml`;
}

/**
 * The shipped suite's entry, relative to the held-out version directory: `oracle/shipped.yaml`, a file
 * `dir: <path below the seed>` (task-202). A card says only that a shipped suite exists; the directory is a seed path.
 */
export function heldOutShippedFile(): string {
  return `${HELD_OUT_LAYOUT.oracle}/shipped.yaml`;
}

/**
 * The two digests of a held-out version (REQ-FMT-04 as amended in 1.70 (a)), each as `holdoutHash` takes an addition's:
 * the SHA-256 of one `<sha256 of the bytes>  <path>` line per file, paths relative to the version directory in
 * code-unit order. `inputs` is over `seed/`, `prompts/` and `answers/`, `oracle` over `oracle/`. A directory missing digests as
 * empty.
 */
export function heldOutDigests(versionDir: string): { inputs: string; oracle: string } {
  return { inputs: inputsDigest(versionDir), oracle: oracleDigest(versionDir) };
}

/** The `inputs` digest alone: what a run reads, so that it never opens the oracle (REQ-CLI-10 as amended in 1.70). */
export function inputsDigest(versionDir: string): string {
  return digestOf(versionDir, [HELD_OUT_LAYOUT.seed, HELD_OUT_LAYOUT.prompts, HELD_OUT_LAYOUT.answers]);
}

/** The `oracle` digest alone: what scoring reads (REQ-CLI-06 as amended in 1.70). */
export function oracleDigest(versionDir: string): string {
  return digestOf(versionDir, [HELD_OUT_LAYOUT.oracle]);
}

function digestOf(versionDir: string, tops: readonly string[]): string {
  const lines = tops
    .flatMap((top) => filesBelow(versionDir, top))
    .sort(byCodeUnit)
    .map((file) => `${sha256(readFileSync(join(versionDir, file)))}  ${file}\n`);
  return `sha256:${sha256(lines.join(''))}`;
}

/** Every file below `dir/prefix`, as a path relative to `dir`, not following links; none when it does not exist. */
function filesBelow(dir: string, prefix: string): string[] {
  const path = join(dir, prefix);
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return filesBelow(dir, relative);
    return entry.isFile() ? [relative] : [];
  });
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sha256(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/** Whether a loaded scenario version is held out in full (REQ-FMT-04 as amended in 1.70). */
export function isFullHoldout(scenario: Pick<Scenario, 'holdout'>): boolean {
  return scenario.holdout === 'full';
}

/**
 * Where a run's directory and its held-out files lie in the maintainer's private copy: defined in core, so that results
 * and scoring ask the same function (REQ-ARC-02), and re-exported here with the rest of the held-out layout.
 */
export { privatePath, privateRunDir } from '../core/index.js';

/** A record's name as a regular expression's literal. */
const literal = (name: string): string => name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** An earlier attempt's prefix, `attempts/<k>/`, optional. */
const ATTEMPT = `(${literal(RUN_FILES.attempts)}\\/[1-9]\\d*\\/)?`;

/**
 * The files of a run's directory that are committed (REQ-RES-06 as amended in 1.70, a closed list), relative to the
 * run's directory, derived from the names the writers use ({@link RUN_FILES}): `run.json`, `score.json`, each usage
 * file (a step's `usage.json`, a review round's `reviewer-usage.json` and `fixer-usage.json`), `review/loop.json`,
 * the same of an earlier attempt under `attempts/<k>/`, and the `.gitignore` the run writes, which names files and
 * holds nothing else.
 */
const COMMITTED = [
  `${ATTEMPT}${literal(RUN_FILES.run)}`,
  `${ATTEMPT}${literal(RUN_FILES.score)}`,
  `${ATTEMPT}(.+\\/)?${literal(RUN_FILES.usage)}`,
  `${ATTEMPT}${literal(RUN_FILES.reviewDir)}\\/${literal(RUN_FILES.loop)}`,
  `${ATTEMPT}${literal(RUN_FILES.reviewDir)}\\/[1-9]\\d*\\/${literal(RUN_FILES.reviewerUsage)}`,
  `${ATTEMPT}${literal(RUN_FILES.reviewDir)}\\/[1-9]\\d*\\/${literal(RUN_FILES.fixerUsage)}`,
  literal(RUN_FILES.gitignore),
].map((pattern) => new RegExp(`^${pattern}$`));

/** Whether a file of a run's directory, by its path relative to it, is on REQ-RES-06's committed list. */
export function isCommittedFile(runRelativePath: string): boolean {
  const path = runRelativePath.split('\\').join('/');
  return COMMITTED.some((pattern) => pattern.test(path));
}

/** The held-out files of a run's directory: every file not on the committed list, relative to it, sorted. */
export function heldOutFilesOf(runDir: string): string[] {
  return runFilesOf(runDir).filter((file) => !isCommittedFile(file));
}

/** Every file of a run's directory, relative to it with `/`, sorted; links are not followed. */
export function runFilesOf(runDir: string): string[] {
  return filesBelowRoot(runDir).sort(byCodeUnit);
}

function filesBelowRoot(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesBelow(dir, entry.name) : entry.isFile() ? [entry.name] : [],
  );
}
