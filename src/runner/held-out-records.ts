import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';

import { RUN_FILES } from '../core/index.js';
import type { Scenario } from '../core/index.js';
import {
  heldOutFilesOf,
  isCommittedFile,
  privatePath,
  privateRunDir,
  runFilesOf,
} from '../scenario/index.js';

/** What a committed field that would quote held-out text holds instead (REQ-RES-06 as amended in 1.70). */
export const HELD_OUT = 'held out';

/**
 * The held-out rule on a run's directory (REQ-RES-06 and REQ-FMT-06 as amended in 1.70), applied by the command that
 * wrote the run (`campaign run`, `scenario dry-run`) once the run has ended, its review loop included, so that the
 * private copy is never left to a later step:
 *
 * - every committed record's text is held out ({@link redactCommitted}), an earlier attempt's included;
 * - `run.json` records `holdout: full`, the card's digests and `held_out`, and a `.gitignore` names each held-out file;
 * - each held-out file this machine holds is written to the run's private copy, at the run's path relative to the
 *   repository.
 *
 * `held_out` is every held-out file of the directory, and every file an earlier list named that this machine does not
 * hold and the copy holds: a run resumed on another machine, where the earlier attempts' held-out files are in the
 * private copy only ({@link moveHeldOutAttempt} put them under `attempts/<k>/`), keeps them in the list and in the
 * copy, and a listed file that is in neither fails the seal (a resume refused it before it ran). The only file
 * deleted from the copy is one an earlier list named that the new one drops and that this machine holds, as committed:
 * the copy is never rebuilt from a run directory that may be incomplete (task-197's review round 2, SF-A).
 */
export function sealHeldOut(outputDir: string, scenario: Scenario, repoRoot: string): void {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined || !existsSync(join(outputDir, RUN_FILES.run))) return;
  // A directory that is not a run's is refused before anything is changed, here or in the copy.
  privateRunDir(heldOut.root, relative(repoRoot, outputDir));
  redactCommitted(outputDir);
  const local = heldOutFilesOf(outputDir);
  const listed = listedHeldOut(outputDir);
  const elsewhere = listed.filter((path) => !existsSync(join(outputDir, path)));
  // Kept in the list only when the copy holds it: a resume refused one that is nowhere (`refuseUnsynced`), so this
  // fails only when the copy changed during the run, and then it fails closed (task-197's review round 3, SF-E).
  const nowhere = elsewhere.filter(
    (path) => !existsSync(privatePath(heldOut.root, join(relative(repoRoot, outputDir), path))),
  );
  if (nowhere.length > 0)
    throw new Error(
      `the private copy of ${relative(repoRoot, outputDir).split(sep).join('/')} lost held-out files its records ` +
        `list: ${nowhere.join(', ')}`,
    );
  const held = [...new Set([...local, ...elsewhere])].sort(byCodeUnit);
  for (const dropped of listed.filter((path) => !held.includes(path))) {
    rmSync(privatePath(heldOut.root, join(relative(repoRoot, outputDir), dropped)), { force: true });
  }
  writeHeldOutList(outputDir, scenario, held);
  copyHeldOut(outputDir, heldOut.root, repoRoot, local);
}

/**
 * Carries a resume's move to the private copy (REQ-FMT-06 as amended in 1.26, REQ-RES-06 as amended in 1.70), driven by
 * the record: the held-out files the run's top `run.json` lists (its earlier attempts' names aside) move to
 * `attempts/<attempt>/` in the copy, so that the copy keeps an earlier attempt's files even where this machine never
 * held them. The caller runs it before the run's directory moves its own files; a file already at its place is left
 * there, so a move that stopped part-way is finished by the next resume. A listed file this machine holds and the copy
 * lacks is written to its place from here. A listed file that neither holds refuses the move before anything moves
 * ({@link refuseUnsynced}, task-197's review round 3, SF-E).
 */
export function moveHeldOutAttempt(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  attempt: number,
): void {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined) return;
  refuseUnsynced(outputDir, scenario, repoRoot, attempt);
  const run = relative(repoRoot, outputDir);
  for (const path of topListed(outputDir)) {
    const to = privatePath(heldOut.root, join(run, RUN_FILES.attempts, String(attempt), path));
    if (existsSync(to)) continue;
    const from = privatePath(heldOut.root, join(run, path));
    mkdirSync(dirname(to), { recursive: true });
    if (existsSync(from)) {
      renameSync(from, to);
      removeEmptied(dirname(from), privateRunDir(heldOut.root, run));
    } else copyFileSync(join(outputDir, path), to);
  }
}

/** Removes `dir` and each parent it leaves empty, up to `top` (kept): the directories a move left behind. */
function removeEmptied(dir: string, top: string): void {
  for (let current = dir; current !== top && current.startsWith(top); current = dirname(current)) {
    if (readdirSync(current).length > 0) return;
    rmSync(current, { recursive: true });
  }
}

/**
 * The held-out files the run's records list (REQ-RES-06 as amended in 1.70) that neither this machine nor the private
 * copy holds, relative to the run's directory: a resume would keep them in `held_out` while no copy holds them. A file
 * the top `run.json` lists counts as in the copy also at `attempts/<attempt>/`, where a resume's move that stopped
 * part-way put it. None for a version that is not held out in full.
 */
export function unsyncedHeldOut(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  attempt: number,
): string[] {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined) return [];
  const run = relative(repoRoot, outputDir);
  // A directory that is not a run's is refused before anything is read in the copy.
  privateRunDir(heldOut.root, run);
  const inCopy = (path: string) => existsSync(privatePath(heldOut.root, join(run, path)));
  const top = new Set(topListed(outputDir));
  return listedHeldOut(outputDir).filter(
    (path) =>
      !existsSync(join(outputDir, path)) &&
      !inCopy(path) &&
      !(top.has(path) && inCopy(join(RUN_FILES.attempts, String(attempt), path))),
  );
}

/**
 * Refuses a resume of the run whose records list a held-out file that is nowhere ({@link unsyncedHeldOut}), naming
 * every one and what to do: the fail-closed rule of REQ-CLI-11 as amended in 1.70, applied to the copy a resume extends.
 */
export function refuseUnsynced(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  attempt: number,
): void {
  const missing = unsyncedHeldOut(outputDir, scenario, repoRoot, attempt);
  if (missing.length === 0) return;
  const run = relative(repoRoot, outputDir).split(sep).join('/');
  throw new Error(
    `${run} cannot be resumed: neither this checkout nor the private copy holds the held-out files its records ` +
      `list: ${missing.join(', ')}. Copy them to the private copy at ${run}/ from the machine that ran it, then resume`,
  );
}

/** The held-out files the top `run.json` lists at the run's top, its earlier attempts' names aside. */
function topListed(outputDir: string): string[] {
  return listOf(join(outputDir, RUN_FILES.run)).filter((path) => !path.startsWith(`${RUN_FILES.attempts}/`));
}

/**
 * Adds files a later command wrote to a sealed run's held-out files (REQ-RES-06 as amended in 1.70: `bench score`'s
 * `score.private.json`): listed in `held_out` and the `.gitignore`, and written to the private copy. What the run held
 * out before is kept as `run.json` lists it, so a command run where the run's own held-out files are absent (another
 * machine) never shrinks the list or the copy.
 */
export function addHeldOut(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  files: readonly string[],
): void {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined) return;
  const added = files.filter((file) => !isCommittedFile(file));
  const held = [...new Set([...listOf(join(outputDir, RUN_FILES.run)), ...added])].sort(byCodeUnit);
  writeHeldOutList(outputDir, scenario, held);
  copyHeldOut(outputDir, heldOut.root, repoRoot, added);
}

/**
 * Every held-out file the run's records already name, relative to the run's directory: the top `run.json`'s list, and
 * each earlier attempt's, under its `attempts/<k>/` (a name already under `attempts/` is the run's own, since a resume
 * never moves `attempts/`).
 */
function listedHeldOut(outputDir: string): string[] {
  const attempts = join(outputDir, RUN_FILES.attempts);
  const earlier = existsSync(attempts)
    ? readdirSync(attempts)
        .filter((name) => /^[1-9]\d*$/.test(name))
        .flatMap((k) =>
          listOf(join(attempts, k, RUN_FILES.run)).map((path) =>
            path.startsWith(`${RUN_FILES.attempts}/`) ? path : `${RUN_FILES.attempts}/${k}/${path}`,
          ),
        )
    : [];
  return [...new Set([...listOf(join(outputDir, RUN_FILES.run)), ...earlier])].sort(byCodeUnit);
}

/** The `held_out` list of a `run.json`, none when it has none or cannot be read. */
function listOf(file: string): string[] {
  if (!existsSync(file)) return [];
  try {
    const list = (JSON.parse(readFileSync(file, 'utf8')) as { held_out?: unknown }).held_out;
    return Array.isArray(list)
      ? list.filter((path): path is string => typeof path === 'string' && isRunPath(path))
      : [];
  } catch {
    return [];
  }
}

/** A path below a run's directory as its records write it: `/`-separated, with no empty, `.` or `..` segment. */
function isRunPath(path: string): boolean {
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/** `run.json`'s held-out fields and the run's `.gitignore`, from the list `held`. */
function writeHeldOutList(outputDir: string, scenario: Scenario, held: readonly string[]): void {
  const file = join(outputDir, RUN_FILES.run);
  const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const sealed = {
    ...record,
    holdout: 'full',
    ...(scenario.heldOut?.digest === undefined ? {} : { holdout_digest: scenario.heldOut.digest }),
    held_out: held,
  };
  writeFileSync(file, `${JSON.stringify(sealed, undefined, 2)}\n`);
  writeFileSync(join(outputDir, RUN_FILES.gitignore), held.map((path) => `/${path}\n`).join(''));
}

function copyHeldOut(
  outputDir: string,
  holdoutRoot: string,
  repoRoot: string,
  files: readonly string[],
): void {
  const run = relative(repoRoot, outputDir);
  for (const path of files) {
    const target = privatePath(holdoutRoot, join(run, path));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(outputDir, path), target);
  }
}

type JsonRecord = Record<string, unknown>;

/**
 * The names of {@link RUN_FILES} that are records of the committed list: every one but the held-out score and the two
 * directories. A name added to `RUN_FILES` is one of them until it is excluded here, so it cannot be committed unread.
 */
type CommittedRecord = Exclude<keyof typeof RUN_FILES, 'scorePrivate' | 'reviewDir' | 'attempts'>;

/**
 * What each record on the committed list keeps of its text (REQ-RES-06 as amended in 1.70), by its name: every name
 * of the list has its entry, so that a record added to the list must say what it holds. `run.json`'s error and
 * `review/loop.json`'s reason can quote held-out text, and so can a fixer's error and the approver's replies to it
 * (counted by their number, REQ-FMT-06 as amended in 1.58); a usage, a reviewer's usage and a score hold counts, tokens,
 * costs and waits only, and the `.gitignore` names files.
 */
const REDACTIONS: Readonly<Record<CommittedRecord, ((record: JsonRecord) => JsonRecord) | null>> = {
  run: (run) => (run.error === undefined ? run : { ...run, error: HELD_OUT }),
  score: null,
  usage: null,
  loop: (loop) => (loop.reason === undefined ? loop : { ...loop, reason: HELD_OUT }),
  reviewerUsage: null,
  fixerUsage: (usage) => ({
    ...usage,
    ...(Array.isArray(usage.interventions) ? { interventions: usage.interventions.map(() => HELD_OUT) } : {}),
    ...(usage.error === undefined ? {} : { error: HELD_OUT }),
  }),
  gitignore: null,
};

/** Each committed record of the run, at its top and in every earlier attempt, with its text held out. */
function redactCommitted(outputDir: string): void {
  for (const path of runFilesOf(outputDir).filter(isCommittedFile)) {
    const name = (Object.keys(REDACTIONS) as CommittedRecord[]).find(
      (key) => RUN_FILES[key] === basename(path),
    );
    const change = name === undefined ? null : REDACTIONS[name];
    if (change !== null) redact(join(outputDir, path), change);
  }
}

function redact(file: string, change: (record: JsonRecord) => JsonRecord): void {
  const record = JSON.parse(readFileSync(file, 'utf8')) as JsonRecord;
  writeFileSync(file, `${JSON.stringify(change(record), undefined, 2)}\n`);
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
