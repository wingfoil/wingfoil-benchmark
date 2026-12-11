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
import { basename, dirname, join, relative } from 'node:path';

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
 * hold: a run resumed on another machine, where the earlier attempts' held-out files are in the private copy only
 * ({@link moveHeldOutAttempt} put them under `attempts/<k>/`), keeps them in the list and in the copy. The only file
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
  const held = [...new Set([...local, ...elsewhere])].sort(byCodeUnit);
  for (const dropped of listed.filter((path) => !held.includes(path))) {
    rmSync(privatePath(heldOut.root, join(relative(repoRoot, outputDir), dropped)), { force: true });
  }
  writeHeldOutList(outputDir, scenario, held);
  copyHeldOut(outputDir, heldOut.root, repoRoot, local);
}

/**
 * Carries a resume's move to the private copy (REQ-FMT-06 as amended in 1.26, REQ-RES-06 as amended in 1.70): what the
 * copy holds at the run's top, `attempts/` aside, moves to `attempts/<attempt>/`, as the run's directory's own files
 * just did. So the copy keeps an earlier attempt's held-out files even where this machine never held them.
 */
export function moveHeldOutAttempt(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  attempt: number,
): void {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined) return;
  const copy = privateRunDir(heldOut.root, relative(repoRoot, outputDir));
  if (!existsSync(copy)) return;
  const left = readdirSync(copy).filter((name) => name !== RUN_FILES.attempts);
  if (left.length === 0) return;
  const target = join(copy, RUN_FILES.attempts, String(attempt));
  mkdirSync(target, { recursive: true });
  for (const name of left) renameSync(join(copy, name), join(target, name));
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
    return Array.isArray(list) ? list.filter((path): path is string => typeof path === 'string') : [];
  } catch {
    return [];
  }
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
