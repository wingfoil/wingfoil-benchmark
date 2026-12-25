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

import { heldOutPaths, isRunPath, RUN_FILES } from '../core/index.js';
import type { Scenario } from '../core/index.js';
import {
  heldOutFilesOf,
  isCommittedFile,
  privatePath,
  privateRunDir,
  runFilesOf,
} from '../scenario/index.js';

/**
 * The version's held-out record with its paths: these commands write a run's held-out files to the private copy, so they
 * run with the hold-out path (a card-only load has none, and `heldOutPaths` says so).
 */
function heldOutOf(scenario: Scenario): (Scenario['heldOut'] & { root: string; dir: string }) | undefined {
  const heldOut = scenario.heldOut;
  return heldOut === undefined ? undefined : { ...heldOut, ...heldOutPaths(heldOut) };
}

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
 *
 * A seal that fails protects the public side first (task-197's review round 4, SF-H): this attempt's held-out files and
 * every listed name are written to `held_out` and the `.gitignore`, and the files this machine holds are copied, before
 * it throws; nothing is deleted from the copy then. It fails when a listed file is in neither place, and when a record
 * lists an entry that is not a path below the run (N12), which the new list keeps as it was so that the next seal or
 * resume names it again.
 */
export function sealHeldOut(outputDir: string, scenario: Scenario, repoRoot: string): void {
  const heldOut = heldOutOf(scenario);
  if (heldOut === undefined || !existsSync(join(outputDir, RUN_FILES.run))) return;
  const run = relative(repoRoot, outputDir);
  // A directory that is not a run's is refused before anything is changed, here or in the copy.
  privateRunDir(heldOut.root, run);
  redactCommitted(outputDir);
  const local = heldOutFilesOf(outputDir);
  const listed = listedHeldOut(outputDir);
  const elsewhere = listed.paths.filter((path) => !existsSync(join(outputDir, path)));
  // Kept in the list only when the copy holds it: a resume refused one that is nowhere (`refuseUnsynced`), so this
  // fails only when the copy changed during the run, and then it fails closed (task-197's review round 3, SF-E).
  const nowhere = elsewhere.filter((path) => !existsSync(privatePath(heldOut.root, join(run, path))));
  if (nowhere.length > 0 || listed.invalid.length > 0) {
    writeHeldOutList(outputDir, scenario, sortedUnique([...local, ...listed.paths]), listed.keptInvalid);
    copyHeldOut(outputDir, heldOut.root, repoRoot, local);
    const shown = run.split(sep).join('/');
    const problems = [
      ...(nowhere.length === 0
        ? []
        : [`the private copy of ${shown} lost held-out files its records list: ${nowhere.join(', ')}`]),
      ...(listed.invalid.length === 0
        ? []
        : [
            `the records of ${shown} list held-out entries that are not paths below the run: ` +
              listed.invalid.join(', '),
          ]),
    ];
    const remedies = [
      ...(nowhere.length === 0
        ? []
        : [`copy the lost ones to the private copy at ${shown}/ from the machine that ran it`]),
      ...(listed.invalid.length === 0 ? [] : ['correct the entries named in those records']),
    ];
    throw new Error(
      `${problems.join('; ')}. This attempt's held-out files are listed in ${shown}/.gitignore and copied: ` +
        `${remedies.join(', and ')}, then resume the run`,
    );
  }
  const held = sortedUnique([...local, ...elsewhere]);
  for (const dropped of listed.paths.filter((path) => !held.includes(path))) {
    rmSync(privatePath(heldOut.root, join(run, dropped)), { force: true });
  }
  writeHeldOutList(outputDir, scenario, held);
  copyHeldOut(outputDir, heldOut.root, repoRoot, local);
}

/**
 * Carries a resume's move to the private copy (REQ-FMT-06 as amended in 1.26, REQ-RES-06 as amended in 1.70), driven by
 * the record: the held-out files the run's top `run.json` lists (its earlier attempts' names aside) move to
 * `attempts/<attempt>/` in the copy, so that the copy keeps an earlier attempt's files even where this machine never
 * held them. The caller runs it before the run's directory moves its own files; a file already at its place, and only
 * there, is left as it is, so a move that stopped part-way is finished by the next resume. A listed file this machine
 * holds and the copy lacks is written to its place from here. A copy that differs from this checkout's records refuses
 * the move before anything moves ({@link refuseUnsynced}, task-197's review rounds 3 and 4, SF-E and SF-G): nothing
 * here merges, skips or overwrites to make the copy agree with the records.
 */
export function moveHeldOutAttempt(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  attempt: number,
): void {
  const heldOut = heldOutOf(scenario);
  if (heldOut === undefined) return;
  refuseUnsynced(outputDir, scenario, repoRoot, attempt);
  const run = relative(repoRoot, outputDir);
  for (const path of topListed(outputDir)) {
    const to = privatePath(heldOut.root, join(run, RUN_FILES.attempts, String(attempt), path));
    // A move that stopped part-way: `refuseUnsynced` refused a name at both places, so `from` is gone.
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
  const heldOut = heldOutOf(scenario);
  if (heldOut === undefined) return [];
  const run = relative(repoRoot, outputDir);
  // A directory that is not a run's is refused before anything is read in the copy.
  privateRunDir(heldOut.root, run);
  const inCopy = (path: string) => existsSync(privatePath(heldOut.root, join(run, path)));
  const top = new Set(topListed(outputDir));
  return listedHeldOut(outputDir).paths.filter(
    (path) =>
      !existsSync(join(outputDir, path)) &&
      !inCopy(path) &&
      !(top.has(path) && inCopy(join(RUN_FILES.attempts, String(attempt), path))),
  );
}

/**
 * Where the private copy of the run differs from this checkout's records, for a resume about to run attempt `attempt`
 * (task-197's review round 4, SF-G): the names the top `run.json` lists that the copy holds both at the run's top and
 * under `attempts/<attempt>/` (a per-file move never leaves a file at both), and the files the copy holds that no record
 * names (another machine's later attempt, at the top or under an `attempts/<n>` this checkout lacks). A file under
 * `attempts/<attempt>/` that the top `run.json` lists is the part-way move {@link moveHeldOutAttempt} finishes.
 */
function divergedHeldOut(
  outputDir: string,
  holdoutRoot: string,
  run: string,
  attempt: number,
): { twice: string[]; unrecorded: string[] } {
  const copy = privateRunDir(holdoutRoot, run);
  const inCopy = new Set(existsSync(copy) ? filesBelow(copy) : []);
  const recorded = new Set(listedHeldOut(outputDir).paths);
  const top = new Set(topListed(outputDir));
  const moving = `${RUN_FILES.attempts}/${attempt}/`;
  const twice = [...top].filter((path) => inCopy.has(path) && inCopy.has(`${moving}${path}`));
  const unrecorded = [...inCopy].filter(
    (path) => !recorded.has(path) && !(path.startsWith(moving) && top.has(path.slice(moving.length))),
  );
  return { twice: twice.sort(byCodeUnit), unrecorded: unrecorded.sort(byCodeUnit) };
}

/** Every file below `dir`, relative to it, `/`-separated. */
function filesBelow(dir: string, below = ''): string[] {
  return readdirSync(join(dir, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below === '' ? entry.name : `${below}/${entry.name}`;
    return entry.isDirectory() ? filesBelow(dir, path) : [path];
  });
}

/**
 * Refuses a resume of the run whose private copy and records disagree, naming every file and what to do: the
 * fail-closed rule of REQ-CLI-11 as amended in 1.70, applied to the copy a resume extends. It refuses a listed held-out
 * file that is nowhere ({@link unsyncedHeldOut}, review round 3, SF-E), a copy that differs from the records
 * ({@link divergedHeldOut}, round 4, SF-G), and a record's entry that is not a path below the run (round 4, N12). No
 * code reconciles two machines' copies (the approver's ruling after round 4): the maintainer syncs them.
 */
export function refuseUnsynced(
  outputDir: string,
  scenario: Scenario,
  repoRoot: string,
  attempt: number,
): void {
  const heldOut = heldOutOf(scenario);
  if (heldOut === undefined) return;
  const invalid = listedHeldOut(outputDir).invalid;
  const missing = unsyncedHeldOut(outputDir, scenario, repoRoot, attempt);
  const { twice, unrecorded } = divergedHeldOut(
    outputDir,
    heldOut.root,
    relative(repoRoot, outputDir),
    attempt,
  );
  const problems = [
    ...(invalid.length === 0
      ? []
      : [`its records list held-out entries that are not paths below the run: ${invalid.join(', ')}`]),
    ...(missing.length === 0
      ? []
      : [
          'neither this checkout nor the private copy holds the held-out files its records list: ' +
            missing.join(', '),
        ]),
    ...(twice.length === 0
      ? []
      : [
          "the private copy holds these held-out files both at the run's top and under " +
            `${RUN_FILES.attempts}/${attempt}/: ${twice.join(', ')}`,
        ]),
    ...(unrecorded.length === 0
      ? []
      : [`the private copy holds files no record of this checkout names: ${unrecorded.join(', ')}`]),
  ];
  if (problems.length === 0) return;
  const run = relative(repoRoot, outputDir).split(sep).join('/');
  const onlyMissing = missing.length > 0 && problems.length === 1;
  // The remedy is the problem's own: a record's bad entry is corrected there, as the seal says (round 5, nit 1).
  const onlyInvalid = invalid.length > 0 && problems.length === 1;
  throw new Error(
    `${run} cannot be resumed: ${problems.join('; ')}. ` +
      (onlyMissing
        ? `Copy them to the private copy at ${run}/ from the machine that ran it, then resume`
        : onlyInvalid
          ? 'Correct the entries named in those records, then resume'
          : `Make the private copy at ${run}/ and this checkout's results those of the machine that ran the run last ` +
            '(its copy and its committed records), then resume'),
  );
}

/** The held-out files the top `run.json` lists at the run's top, its earlier attempts' names aside. */
function topListed(outputDir: string): string[] {
  return listOf(join(outputDir, RUN_FILES.run)).paths.filter(
    (path) => !path.startsWith(`${RUN_FILES.attempts}/`),
  );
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
  const heldOut = heldOutOf(scenario);
  if (heldOut === undefined) return;
  const added = files.filter((file) => !isCommittedFile(file));
  const top = listOf(join(outputDir, RUN_FILES.run));
  writeHeldOutList(outputDir, scenario, sortedUnique([...top.paths, ...added]), top.invalidEntries);
  copyHeldOut(outputDir, heldOut.root, repoRoot, added);
}

/**
 * Every held-out file the run's records already name, relative to the run's directory: the top `run.json`'s list, and
 * each earlier attempt's, under its `attempts/<k>/` (a name already under `attempts/` is the run's own, since a resume
 * never moves `attempts/`). With them, each entry that is not a path below the run, named with the record that lists
 * it (`invalid`), and the top record's own such entries as they are (`keptInvalid`), for a rewrite to keep.
 */
function listedHeldOut(outputDir: string): {
  paths: string[];
  invalid: string[];
  keptInvalid: unknown[];
} {
  const attempts = join(outputDir, RUN_FILES.attempts);
  const top = listOf(join(outputDir, RUN_FILES.run));
  const earlier = existsSync(attempts)
    ? readdirSync(attempts)
        .filter((name) => /^[1-9]\d*$/.test(name))
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => ({ k, list: listOf(join(attempts, k, RUN_FILES.run)) }))
    : [];
  const paths = earlier.flatMap(({ k, list }) =>
    list.paths.map((path) =>
      path.startsWith(`${RUN_FILES.attempts}/`) ? path : `${RUN_FILES.attempts}/${k}/${path}`,
    ),
  );
  const named = (record: string, entries: readonly unknown[]) =>
    entries.map((entry) => `${JSON.stringify(entry)} (${record})`);
  return {
    paths: sortedUnique([...top.paths, ...paths]),
    invalid: [
      ...named(RUN_FILES.run, top.invalidEntries),
      ...earlier.flatMap(({ k, list }) =>
        named(`${RUN_FILES.attempts}/${k}/${RUN_FILES.run}`, list.invalidEntries),
      ),
    ],
    keptInvalid: top.invalidEntries,
  };
}

/**
 * The `held_out` list of a `run.json`, none when it has none or cannot be read: its paths below the run, and apart its
 * entries that are not (task-197's review round 4, N12: never dropped unsaid).
 */
function listOf(file: string): { paths: string[]; invalidEntries: unknown[] } {
  const none = { paths: [], invalidEntries: [] };
  if (!existsSync(file)) return none;
  let list: unknown;
  try {
    list = (JSON.parse(readFileSync(file, 'utf8')) as { held_out?: unknown }).held_out;
  } catch {
    return none;
  }
  // A list that is not a list is never read as empty unsaid: it is the one invalid entry, named as it was found.
  if (list !== undefined && !Array.isArray(list)) return { paths: [], invalidEntries: [{ held_out: list }] };
  if (!Array.isArray(list)) return none;
  const valid = (entry: unknown): entry is string => typeof entry === 'string' && isRunPath(entry);
  return { paths: list.filter(valid), invalidEntries: list.filter((entry) => !valid(entry)) };
}

/**
 * `run.json`'s held-out fields and the run's `.gitignore`, from the list `held`; `invalid`, the entries of the list
 * that are not paths below the run, stay in `held_out` as they were, out of the `.gitignore`.
 */
function writeHeldOutList(
  outputDir: string,
  scenario: Scenario,
  held: readonly string[],
  invalid: readonly unknown[] = [],
): void {
  const file = join(outputDir, RUN_FILES.run);
  const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const sealed = {
    ...record,
    holdout: 'full',
    ...(scenario.heldOut?.digest === undefined ? {} : { holdout_digest: scenario.heldOut.digest }),
    held_out: [...held, ...invalid],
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
type CommittedRecord = Exclude<
  keyof typeof RUN_FILES,
  'scorePrivate' | 'interventionsPrivate' | 'reviewDir' | 'attempts'
>;

/**
 * What each record on the committed list keeps of its text (REQ-RES-06 as amended in 1.70), by its name: every name
 * of the list has its entry, so that a record added to the list must say what it holds. `run.json`'s error and its
 * interventions' replies (their step and kind kept), and `review/loop.json`'s reason can quote held-out text, and so
 * can a fixer's error and the approver's replies to it
 * (counted by their number, REQ-FMT-06 as amended in 1.58); a usage, a reviewer's usage and a score hold counts, tokens,
 * costs and waits only, and the `.gitignore` names files.
 */
const REDACTIONS: Readonly<Record<CommittedRecord, ((record: JsonRecord) => JsonRecord) | null>> = {
  run: (run) => ({
    ...run,
    ...(run.error === undefined ? {} : { error: HELD_OUT }),
    // The approver's replies to the agent (the approver's ruling after task-197's review round 4).
    ...(Array.isArray(run.interventions)
      ? {
          interventions: run.interventions.map((intervention: unknown) =>
            typeof intervention === 'object' && intervention !== null && 'reply' in intervention
              ? {
                  ...intervention,
                  reply: HELD_OUT,
                  ...('question' in intervention ? { question: HELD_OUT } : {}),
                }
              : intervention,
          ),
        }
      : {}),
  }),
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
    if (name === 'run') keepInterventions(join(outputDir, path));
    if (change !== null) redact(join(outputDir, path), change);
  }
}

/**
 * Writes a `run.json`'s interventions as they were beside it, held out, before they are redacted (the questions and
 * replies of the answers file: the judge reads them from the private copy, REQ-SCO-20). Only a record that still holds
 * a question as the agent asked it writes one, so that sealing a record already redacted keeps the file it wrote.
 */
function keepInterventions(runFile: string): void {
  const record = JSON.parse(readFileSync(runFile, 'utf8')) as JsonRecord;
  const interventions: unknown = record.interventions;
  if (!Array.isArray(interventions)) return;
  const unredacted = interventions.some(
    (item: unknown) =>
      typeof item === 'object' && item !== null && 'question' in item && item.question !== HELD_OUT,
  );
  if (!unredacted) return;
  writeFileSync(
    join(dirname(runFile), RUN_FILES.interventionsPrivate),
    `${JSON.stringify(interventions, undefined, 2)}\n`,
  );
}

function redact(file: string, change: (record: JsonRecord) => JsonRecord): void {
  const record = JSON.parse(readFileSync(file, 'utf8')) as JsonRecord;
  writeFileSync(file, `${JSON.stringify(change(record), undefined, 2)}\n`);
}

function sortedUnique(paths: readonly string[]): string[] {
  return [...new Set(paths)].sort(byCodeUnit);
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
