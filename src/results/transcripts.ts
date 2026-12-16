import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';

import { fail, heldOutMark, ok, privatePath } from '../core/index.js';
import type { Issue, ProcessPort, Result } from '../core/index.js';

import { AGGREGATE_FILE } from './aggregate.js';
import type { AggregateFile } from './aggregate.js';
import { recordedHarnesses } from './harness-records.js';
import type { RecordedHarness } from './harness-records.js';

/**
 * An execution's transcripts as one release asset (REQ-RES-06 as amended in 1.22, task-047): transcripts
 * are git-ignored, so they are published as one archive attached to the GitHub release `<campaign-id>-<n>`,
 * and each run whose transcripts it holds records it in its `run.json`. The archive is made here; attaching
 * it is the maintainer's, by the command this prints.
 */

/** Where release assets are made, git-ignored (`/releases/`). */
export const RELEASES = 'releases';

/** The asset's file name. */
export const TRANSCRIPTS_ASSET = 'transcripts.tar.gz';

const TRANSCRIPT = 'transcript.jsonl';

/** A review round's sessions (REQ-CLI-11 as amended in 1.58, task-160). */
const REVIEWER = 'reviewer.jsonl';
const FIXER = 'fixer.jsonl';

/** Where the configuring sessions' transcripts are kept and, in the asset, packed (REQ-CLI-11 as amended in 1.50). */
const CONFIGURING = 'configuring';

/** More sessions than any configuration records: a count past this is a damaged record, not a list to walk. */
const MAX_CONFIGURING_SESSIONS = 1000;

/** What the pack says of a link, wherever it stands on a transcript's way (REQ-RES-06). */
const NEVER_A_LINK = 'is not a regular file: a transcript is never a link';

/** The shape of an Anthropic key or token: never in a transcript (REQ-NFR-01). */
const ANTHROPIC_SECRET = /sk-ant-[A-Za-z0-9_-]+/;

/** A secret the transcripts must not hold: its value, and how to name it without showing it. */
export interface KnownSecret {
  readonly value: string;
  readonly name: string;
}

/** How many transcripts an asset holds of each kind (REQ-CLI-11 as amended in 1.50 and 1.58, task-160). */
export interface TranscriptKinds {
  readonly steps: number;
  readonly reviewLoops: number;
  readonly configuring: number;
}

/** What a pack made: the archive, its digest, the transcripts it holds, and the runs that had none. */
export interface TranscriptPack {
  readonly release: string;
  readonly archive: string;
  readonly sha256: string;
  readonly transcripts: number;
  readonly kinds: TranscriptKinds;
  readonly runsWithout: readonly string[];
  /** The runs the asset holds other transcripts of, whose steps' this machine no longer holds, sorted. */
  readonly runsWithoutSteps: readonly string[];
  /** The review and configuring transcripts the records name and this machine no longer holds, sorted. */
  readonly missing: readonly string[];
  /** The held-out files of full hold-out runs the asset leaves out (REQ-CLI-11 as amended in 1.70). */
  readonly heldOut: number;
  /** The harness artifacts the runs installed (REQ-CLI-11 as amended); absent when no run installed one. */
  readonly harnesses?: HarnessPack;
}

/** The second asset: the cached artifacts packed, and those the cache no longer holds, by directory. */
export interface HarnessPack {
  readonly archive?: string;
  readonly sha256?: string;
  readonly artifacts: number;
  readonly missing: readonly string[];
}

/** The release asset of the harness artifacts an execution used (REQ-CLI-11 as amended, REQ-FMT-12). */
export const HARNESSES_ASSET = 'harnesses.tar.gz';

/** Where the runner caches every harness artifact, from the repository root (REQ-FMT-12). */
const HARNESS_CACHE = join('.cache', 'harnesses');

/** GNU tar's flags for an archive whose bytes depend on its files' content and paths only (REQ-NFR-05). */
const REPRODUCIBLE = [
  '--sort=name',
  '--mtime=@0',
  '--owner=0',
  '--group=0',
  '--numeric-owner',
  '--mode=u=rw,go=r',
  '--format=gnu',
  '--use-compress-program=gzip -n',
];

/**
 * Pack the transcripts of the aggregated execution `results/<execution>` in `root` into
 * `releases/<campaign-id>-<n>/transcripts.tar.gz`, after checking none holds a `secrets` value or the shape
 * of an Anthropic key; then record the asset in each run whose transcripts it holds.
 */
export async function packTranscripts(
  root: string,
  execution: string,
  options: PackOptions,
): Promise<Result<TranscriptPack>> {
  try {
    return await packExecution(root, execution, options);
  } catch (error) {
    // A file the system will not let the pack read, for one: refused by name, like every other record.
    return fail([{ path: `results/${execution}`, message: `cannot be packed: ${(error as Error).message}` }]);
  }
}

/** What a pack takes: the process port, the secrets to look for, and the hold-out path when there is one. */
export interface PackOptions {
  readonly process: ProcessPort;
  readonly secrets: readonly KnownSecret[];
  /** The hold-out path: a full hold-out run's private copy is checked there (REQ-CLI-11 as amended in 1.70). */
  readonly holdout?: string;
}

/**
 * What a run's `run.json` says of its held-out files: whether it is held out, from its own marker (`heldOutMark`) and
 * not from a list that happens to be well formed; the paths below the run its list names; and what is wrong with the
 * record when it is held out and its list cannot be trusted (task-201's review round 1: such a run is refused, never
 * packed as a public one).
 */
function heldOutOf(
  file: string,
  label: string,
): {
  readonly held: boolean;
  readonly listed: readonly string[];
  readonly problems: readonly Issue[];
} {
  let record: unknown;
  try {
    record = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // The record is read again before anything is written, and the pack is refused there, naming it: nothing is packed.
    return { held: false, listed: [], problems: [] };
  }
  const mark = heldOutMark(record);
  if (!mark.held) return { held: false, listed: [], problems: [] };
  const at = label;
  const raw = (record as { held_out?: unknown }).held_out;
  if (mark.files === undefined) {
    return {
      held: true,
      listed: [],
      problems: [
        { path: at, message: 'is held out and its held_out is not a list: its held-out files are unknown' },
      ],
    };
  }
  const bad = (Array.isArray(raw) ? raw : []).filter((entry) => !mark.files?.includes(entry as string));
  return {
    held: true,
    listed: mark.files,
    problems: bad.map((entry) => ({
      path: at,
      message: `held_out names ${JSON.stringify(entry)}, which is not a path below the run`,
    })),
  };
}

/**
 * What a full hold-out run's pack leaves out and checks (REQ-CLI-11 as amended in 1.70): the files its `held_out` names,
 * and an issue for each the private copy does not hold, or one for the run when there is no hold-out path.
 */
function heldOutCheck(
  where: string,
  run: string,
  listed: readonly string[],
  holdout: string | undefined,
): { readonly issues: readonly Issue[] } {
  if (holdout === undefined) {
    return {
      issues: [
        {
          path: `${where}/${run}`,
          message:
            'is held out in full: packing it checks its private copy, which needs the hold-out path (BENCH_HOLDOUT_PATH)',
        },
      ],
    };
  }
  const issues = listed.flatMap((entry): Issue[] => {
    const path = `${where}/${run}/${entry}`;
    try {
      return existsSync(privatePath(holdout, path))
        ? []
        : [{ path, message: 'is missing from the private copy' }];
    } catch (error) {
      return [{ path, message: (error as Error).message }];
    }
  });
  return { issues };
}

/** The pack itself: what it collects, then `packCopies` on copies of it. */
async function packExecution(
  root: string,
  execution: string,
  options: PackOptions,
): Promise<Result<TranscriptPack>> {
  const executionDir = join(root, 'results', execution);
  const where = `results/${execution}`;
  const aggregateFile = join(executionDir, AGGREGATE_FILE);
  if (!existsSync(aggregateFile)) {
    return fail([{ path: where, message: `has no ${AGGREGATE_FILE}: score it first (bench score)` }]);
  }
  let aggregate: AggregateFile;
  try {
    aggregate = JSON.parse(readFileSync(aggregateFile, 'utf8')) as AggregateFile;
  } catch (error) {
    return fail([
      { path: `${where}/${AGGREGATE_FILE}`, message: `cannot be read: ${(error as Error).message}` },
    ]);
  }
  const runs = [...aggregate.groups, ...aggregate.slices].flatMap((group) => group.runs);
  /** A run's directory, relative to the execution: its aggregate name less `<campaign-id>/<n>/`. */
  const relativeRun = (run: string) => run.split('/').slice(2).join('/');

  // Each transcript's path in the asset and the file it is copied from: a configuring session's is outside the execution.
  const sources = new Map<string, string>();
  const kinds = { steps: 0, reviewLoops: 0, configuring: 0 };
  const missing = new Set<string>();
  const unreadable: Issue[] = [];
  const withTranscripts: string[] = [];
  const runsWithout: string[] = [];
  const runsWithoutSteps: string[] = [];
  let leftOut = 0;
  for (const run of runs) {
    // Before anything is listed: a link that leads nowhere would otherwise read as a transcript that is gone.
    const layout = runLayoutIssues(executionDir, relativeRun(run));
    if (layout.length > 0) {
      unreadable.push(...layout);
      continue;
    }
    // A full hold-out run's held-out files are left out, and its private copy checked (REQ-CLI-11 as amended in 1.70).
    const record = heldOutOf(
      join(executionDir, relativeRun(run), 'run.json'),
      `${where}/${relativeRun(run)}/run.json`,
    );
    const heldOut = record.held
      ? heldOutCheck(where, relativeRun(run), record.listed, options.holdout)
      : undefined;
    if (heldOut !== undefined) {
      unreadable.push(...record.problems, ...heldOut.issues);
      leftOut += record.listed.length;
    }
    // Task-201's review round 2 (SF A): a held run's directory gives the pack nothing but its closed committed list, so
    // none of its transcripts is collected, whatever its `held_out` lists: a list that is empty, or omits a transcript,
    // cannot make one public.
    const keep = heldOut === undefined;
    // The run's earlier attempts first (REQ-CLI-11 as amended in 1.26, task-080), in their order, then its own.
    const attemptsDir = join(executionDir, relativeRun(run), 'attempts');
    const attempts = (existsSync(attemptsDir) ? readdirSync(attemptsDir) : [])
      .filter((name) => /^[1-9]\d*$/.test(name))
      .sort((a, b) => Number(a) - Number(b))
      .map((name) => `${relativeRun(run)}/attempts/${name}`);
    const dirs = [...attempts, relativeRun(run)];
    const own = dirs
      .flatMap((dir) => {
        const steps = join(executionDir, dir, 'steps');
        return (existsSync(steps) ? readdirSync(steps).sort() : []).map(
          (step) => `${dir}/steps/${step}/${TRANSCRIPT}`,
        );
      })
      .filter((path) => keep && present(join(executionDir, path)));
    kinds.steps += own.length;
    for (const path of own) sources.set(path, join(executionDir, path));
    let held = own.length > 0;
    for (const dir of dirs) {
      const review = reviewTranscripts(executionDir, dir);
      if (!review.ok) {
        unreadable.push(...review.issues);
        continue;
      }
      const reviewed = keep ? review.value.present : [];
      kinds.reviewLoops += reviewed.length;
      for (const path of reviewed) sources.set(path, join(executionDir, path));
      if (keep) for (const path of review.value.absent) missing.add(`${where}/${path}`);
      held ||= reviewed.length > 0;
    }
    const configuration = configurationRead(executionDir, relativeRun(run));
    if (!configuration.ok) unreadable.push(...configuration.issues);
    else if (configuration.value !== undefined) {
      const { of, records } = configuration.value;
      const scenario = relativeRun(run).split('/')[1] ?? '';
      for (let n = 1; n <= records; n += 1) {
        const session = `${CONFIGURING}/${scenario}/${of}/${n}/${TRANSCRIPT}`;
        const source = join(root, 'results', session);
        const link = firstLink(join(root, 'results'), session);
        if (link !== undefined) unreadable.push({ path: link, message: NEVER_A_LINK });
        else if (present(source)) {
          sources.set(session, source);
          held = true;
        } else missing.add(`results/${session}`);
      }
    }
    if (held) withTranscripts.push(run);
    else if (heldOut === undefined) runsWithout.push(run);
    const ownSteps = own.filter((path) => path.startsWith(`${relativeRun(run)}/steps/`));
    if (held && ownSteps.length === 0) runsWithoutSteps.push(`${where}/${relativeRun(run)}`);
  }
  if (unreadable.length > 0) return fail(unreadable);
  const paths = [...sources.keys()];
  kinds.configuring = paths.filter((path) => path.startsWith(`${CONFIGURING}/`)).length;
  if (paths.length === 0) return fail([{ path: where, message: 'has no transcript on disk to pack' }]);
  // A link would pack what it points to (task-047's third review): only regular files are transcripts.
  const irregular = paths.filter(
    (path) => !regularFile(path.startsWith(`${CONFIGURING}/`) ? join(root, 'results') : executionDir, path),
  );
  if (irregular.length > 0) {
    return fail(
      irregular.map((path) => ({ path, message: 'is not a regular file: a transcript is never a link' })),
    );
  }

  // The transcripts are copied aside first: what is checked for secrets is what is packed (task-047's
  // second review), whatever changes on disk meanwhile.
  const copies = mkdtempSync(join(tmpdir(), 'bench-transcripts-'));
  try {
    for (const path of paths) {
      mkdirSync(dirname(join(copies, path)), { recursive: true });
      copyFileSync(sources.get(path) ?? '', join(copies, path));
    }
    const found = {
      paths,
      runs,
      withTranscripts,
      runsWithout,
      runsWithoutSteps: runsWithoutSteps.sort(),
      kinds,
      missing: [...missing].sort(),
      heldOut: leftOut,
    };
    return await packCopies(root, executionDir, copies, aggregate, found, options);
  } finally {
    rmSync(copies, { recursive: true, force: true });
  }
}

/** The pack of the transcripts copied into `copies`: the checks, the archive and the records. */
async function packCopies(
  root: string,
  executionDir: string,
  copies: string,
  aggregate: AggregateFile,
  found: {
    readonly paths: readonly string[];
    readonly runs: readonly string[];
    readonly withTranscripts: readonly string[];
    readonly runsWithout: readonly string[];
    readonly runsWithoutSteps: readonly string[];
    readonly kinds: TranscriptKinds;
    readonly missing: readonly string[];
    readonly heldOut: number;
  },
  options: PackOptions,
): Promise<Result<TranscriptPack>> {
  const { paths, runs, withTranscripts, runsWithout, runsWithoutSteps, kinds, missing, heldOut } = found;
  const relativeRun = (run: string) => run.split('/').slice(2).join('/');
  const issues: Issue[] = [];
  for (const path of paths) {
    readFileSync(join(copies, path), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        if (ANTHROPIC_SECRET.test(line)) {
          issues.push({
            path: `${path}:${index + 1}`,
            message: 'holds what looks like an Anthropic key or token',
          });
        }
        for (const secret of options.secrets) {
          if (secret.value !== '' && line.includes(secret.value)) {
            issues.push({ path: `${path}:${index + 1}`, message: `holds ${secret.name}` });
          }
        }
      });
  }
  if (issues.length > 0) return fail(issues);

  const release = `${aggregate.campaign}-${aggregate.execution}`;
  // Every run record is read before anything is written: a pack either completes or changes nothing.
  const records = new Map<string, Record<string, unknown>>();
  const originals = new Map<string, string>();
  for (const run of runs) {
    const file = join(executionDir, relativeRun(run), 'run.json');
    try {
      const text = readFileSync(file, 'utf8');
      originals.set(run, text);
      const record: unknown = JSON.parse(text);
      if (record === null || typeof record !== 'object' || Array.isArray(record))
        throw new Error('not an object');
      records.set(run, record as Record<string, unknown>);
    } catch (error) {
      issues.push({
        path: `${relativeRun(run)}/run.json`,
        message: `cannot be read: ${(error as Error).message}`,
      });
    }
  }
  if (issues.length > 0) return fail(issues);

  const relativeArchive = `${RELEASES}/${release}/${TRANSCRIPTS_ASSET}`;
  const harnessesArchive = join(root, RELEASES, release, HARNESSES_ASSET);
  const harnessesPartial = `${harnessesArchive}.partial`;
  const archive = join(root, relativeArchive);
  const createdReleases = !existsSync(join(root, RELEASES));
  const createdRelease = !existsSync(join(root, RELEASES, release));
  /** What a failed pack takes back: the directories it created, and nothing else. */
  const undo = () => {
    rmSync(partial, { force: true });
    rmSync(harnessesPartial, { force: true });
    if (createdReleases) rmSync(join(root, RELEASES), { recursive: true, force: true });
    else if (createdRelease) rmSync(join(root, RELEASES, release), { recursive: true, force: true });
  };
  mkdirSync(join(root, RELEASES, release), { recursive: true });
  // Written under another name, and renamed into place last, once its records are written: a failed tar
  // leaves no archive behind, and the archive in place always matches its records.
  const partial = `${archive}.partial`;
  const tar = await options.process.run('tar', [
    ...REPRODUCIBLE,
    '-cf',
    partial,
    '-C',
    copies,
    ...[...paths].sort(),
  ]);
  if (tar.code !== 0) {
    undo();
    return fail([{ path: relativeArchive, message: `tar failed: ${tar.stderr.trim()}` }]);
  }
  const sha256 = createHash('sha256').update(readFileSync(partial)).digest('hex');
  // The harness artifacts, checked against what the runs installed and packed aside, before any record is written: a
  // pack either completes or changes nothing, the second asset included.
  let harnesses: Result<HarnessPack | undefined>;
  try {
    harnesses = await packHarnesses(root, [...records.values()], harnessesPartial, options.process);
  } catch (error) {
    harnesses = fail([{ path: HARNESS_CACHE, message: `cannot be read: ${(error as Error).message}` }]);
  }
  if (!harnesses.ok) {
    undo();
    return harnesses;
  }

  // The records, then the archive. Each record is written beside itself and renamed into place, so it is
  // never left cut short; one that cannot be written puts back those already written and removes the
  // partial archive, so a failed pack changes nothing (task-047's third and fourth reviews).
  const written: string[] = [];
  for (const [run, record] of records) {
    const holds = withTranscripts.includes(run);
    const stale = (record.transcripts as { release?: unknown } | undefined)?.release === release;
    if (!holds && !stale) continue;
    if (holds) record.transcripts = { release, asset: TRANSCRIPTS_ASSET, sha256 };
    // A run whose transcripts are gone no longer points at this release's asset.
    else delete record.transcripts;
    const file = join(executionDir, relativeRun(run), 'run.json');
    const replaced = replaceFile(file, `${JSON.stringify(record, undefined, 2)}\n`);
    if (!replaced.ok) {
      // A record that cannot be put back is named: it would point at an archive that is gone.
      const unrestored = written.filter(
        (done) =>
          !replaceFile(join(executionDir, relativeRun(done), 'run.json'), originals.get(done) ?? '').ok,
      );
      undo();
      return fail([
        ...unrestored.map((done) => ({
          path: `${relativeRun(done)}/run.json`,
          message: 'cannot be put back: it records an archive this failed pack removed',
        })),
        {
          path: `${relativeRun(run)}/run.json`,
          message: `cannot be written: ${replaced.issues[0]?.message ?? ''}`,
        },
      ]);
    }
    written.push(run);
  }
  renameSync(partial, archive);
  // The second asset, or none: an earlier pack's is not left beside an execution that now packs none.
  if (harnesses.value?.archive !== undefined) renameSync(harnessesPartial, harnessesArchive);
  else rmSync(harnessesArchive, { force: true });
  return ok({
    release,
    archive: relativeArchive,
    sha256,
    transcripts: paths.length,
    kinds,
    runsWithout,
    runsWithoutSteps,
    missing,
    heldOut,
    ...(harnesses.value === undefined ? {} : { harnesses: harnesses.value }),
  });
}

/**
 * The review-loop transcripts under `dir`, a run or an earlier attempt, relative to the execution (REQ-CLI-11 as amended
 * in 1.58, task-160): every session on disk, and those `review/loop.json` records that are not there, one reviewer per
 * round and one fixer per round it marks as fixed. A fixer that fixed nothing still ran, so its session is packed too.
 */
function reviewTranscripts(
  executionDir: string,
  dir: string,
): Result<{ readonly present: readonly string[]; readonly absent: readonly string[] }> {
  const review = join(executionDir, dir, 'review');
  if (!present(review)) return ok({ present: [], absent: [] });
  if (!lstatSync(review).isDirectory())
    return fail([{ path: `${dir}/review`, message: 'is not a directory' }]);
  const expected = new Set<string>();
  const loopFile = join(review, 'loop.json');
  if (existsSync(loopFile)) {
    try {
      const { rounds } = JSON.parse(readFileSync(loopFile, 'utf8')) as { rounds?: unknown };
      if (!Array.isArray(rounds)) throw new Error('its rounds are not a list');
      for (const round of rounds as { n?: unknown; fixed?: unknown }[]) {
        if (!Number.isSafeInteger(round.n) || (round.n as number) < 1)
          throw new Error('a round has no number');
        expected.add(`${dir}/review/${String(round.n)}/${REVIEWER}`);
        if (round.fixed === true) expected.add(`${dir}/review/${String(round.n)}/${FIXER}`);
      }
    } catch (error) {
      return fail([
        { path: `${dir}/review/loop.json`, message: `cannot be read: ${(error as Error).message}` },
      ]);
    }
  }
  const onDisk = readdirSync(review)
    .filter((name) => /^[1-9]\d*$/.test(name))
    .flatMap((n) => [REVIEWER, FIXER].map((name) => `${dir}/review/${n}/${name}`))
    .filter((path) => present(join(executionDir, path)));
  return ok({
    present: onDisk.sort(),
    absent: [...expected].filter((path) => !onDisk.includes(path)).sort(),
  });
}

/**
 * The configuration a run read, from its `run.json` (REQ-CLI-11 as amended in 1.50, task-160): the harness and how many
 * sessions wrote it; undefined for a run that read none. A record that cannot be read at all is refused with the other
 * records', before anything is written; one naming no harness or sessions is refused here, since it names a path.
 */
function configurationRead(
  executionDir: string,
  run: string,
): Result<{ readonly of: string; readonly records: number } | undefined> {
  let configured: { of?: unknown; records?: unknown } | null | undefined;
  try {
    configured = (
      JSON.parse(readFileSync(join(executionDir, run, 'run.json'), 'utf8')) as {
        configured?: typeof configured;
      }
    ).configured;
  } catch {
    return ok(undefined);
  }
  if (configured === undefined) return ok(undefined);
  const { of, records } = configured ?? {};
  if (
    typeof of !== 'string' ||
    !/^[a-z0-9][a-z0-9-]*$/.test(of) ||
    !Number.isInteger(records) ||
    (records as number) < 1 ||
    (records as number) > MAX_CONFIGURING_SESSIONS
  ) {
    return fail([
      { path: `${run}/run.json`, message: 'its configured record names no harness and sessions' },
    ]);
  }
  return ok({ of, records: records as number });
}

/**
 * The harness artifacts the runs recorded, packed from the cache into `partial` as `<tool>/<commit>/<file>` (or
 * `<tool>/<version>/<file>` for a registry tool, cached by its version, task-071),
 * reproducibly, their licences inside unchanged, so that a reader can install the bytes the runs installed
 * (REQ-FMT-12). Each cached file is checked against the digest the runs recorded: a cache tampered with, or rebuilt to
 * other bytes, since the runs is refused, naming the file, rather than published; so are runs that recorded one
 * harness with different digests, or without them, since nothing then says which bytes they installed. An artifact the cache no longer
 * holds is named, and the others are packed; none at all packs no asset.
 */
async function packHarnesses(
  root: string,
  records: readonly Record<string, unknown>[],
  partial: string,
  process: ProcessPort,
): Promise<Result<HarnessPack | undefined>> {
  // Every run's record of each harness: the digests it installed, which must be one pair per tool and commit.
  const recordedBy = new Map<string, Set<string>>();
  // A registry tool (task-071) is cached by its version, its commit being its tarball's digest: where to look too.
  const versionDir = new Map<string, string>();
  for (const harness of records.flatMap(recordedHarnesses)) {
    if (typeof harness.tool !== 'string' || typeof harness.commit !== 'string') continue;
    const dir = `${harness.tool}/${harness.commit}`;
    const pair = `${String(harness.installed_sha256)} ${String(harness.tarball_sha256)}`;
    recordedBy.set(dir, (recordedBy.get(dir) ?? new Set()).add(pair));
    if (typeof harness.version === 'string') versionDir.set(dir, `${harness.tool}/${harness.version}`);
  }
  const used = new Map<string, RecordedHarness>();
  const disagreeing: Issue[] = [];
  for (const [dir, pairs] of recordedBy) {
    const [installed = '', tarball = ''] = [...pairs][0]?.split(' ') ?? [];
    if (pairs.size > 1) {
      disagreeing.push({
        path: `${HARNESS_CACHE}/${dir}/`,
        message: 'is recorded by the runs with different digests',
      });
    } else if (!/^[0-9a-f]{64}$/.test(installed) || !/^[0-9a-f]{64}$/.test(tarball)) {
      disagreeing.push({
        path: `${HARNESS_CACHE}/${dir}/`,
        message: 'is recorded by a run without its digests',
      });
    } else used.set(dir, { installed_sha256: installed, tarball_sha256: tarball });
  }
  if (disagreeing.length > 0) return fail(disagreeing);
  if (used.size === 0) return ok(undefined);
  const cacheRoot = join(root, HARNESS_CACHE);
  const files: string[] = [];
  const missing: string[] = [];
  const issues: Issue[] = [];
  for (const [recordedDir, recorded] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const dir = cachedAt(cacheRoot, recordedDir, versionDir.get(recordedDir));
    const full = join(cacheRoot, dir);
    let tarball: unknown;
    try {
      tarball = (JSON.parse(readFileSync(join(full, 'harness.json'), 'utf8')) as { tarball?: unknown })
        .tarball;
    } catch {
      tarball = undefined;
    }
    const own = [
      'harness.json',
      'installed.tgz',
      ...(typeof tarball === 'string' ? [basename(tarball)] : []),
    ];
    if (typeof tarball !== 'string' || !own.every((name) => existsSync(join(full, name)))) {
      missing.push(`${HARNESS_CACHE}/${dir}/`);
      continue;
    }
    const checks: [string, unknown][] = [
      ['installed.tgz', recorded.installed_sha256],
      [basename(tarball), recorded.tarball_sha256],
    ];
    for (const [name, digest] of checks) {
      if (sha256Of(join(full, name)) !== digest) {
        issues.push({
          path: `${HARNESS_CACHE}/${dir}/${name}`,
          message: 'is not what the runs installed: its digest differs from the one they recorded',
        });
      }
    }
    files.push(...own.map((name) => `${dir}/${name}`));
  }
  if (issues.length > 0) return fail(issues);
  if (files.length === 0) return ok({ artifacts: 0, missing });
  const tar = await process.run('tar', [...REPRODUCIBLE, '-cf', partial, '-C', cacheRoot, ...files.sort()]);
  const archive = relative(root, partial.slice(0, -'.partial'.length));
  if (tar.code !== 0) return fail([{ path: archive, message: `tar failed: ${tar.stderr.trim()}` }]);
  return ok({ archive, sha256: sha256Of(partial), artifacts: used.size - missing.length, missing });
}

/**
 * Where the cache holds the artifact a run recorded as `<tool>/<commit>`: there, or, for a registry tool cached by its
 * version (task-071), `<tool>/<version>` when its record names the same commit. Otherwise the recorded place, which is
 * then reported missing.
 */
function cachedAt(cacheRoot: string, recordedDir: string, byVersion: string | undefined): string {
  if (existsSync(join(cacheRoot, recordedDir)) || byVersion === undefined) return recordedDir;
  try {
    const record = JSON.parse(readFileSync(join(cacheRoot, byVersion, 'harness.json'), 'utf8')) as {
      commit?: unknown;
    };
    return record.commit === recordedDir.slice(recordedDir.indexOf('/') + 1) ? byVersion : recordedDir;
  } catch {
    return recordedDir;
  }
}

function sha256Of(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** The first link on the way from `base` to `path`, as a path under `base`; undefined when none stands on it. */
function firstLink(base: string, path: string): string | undefined {
  const parts = path.split('/');
  for (let index = 1; index <= parts.length; index += 1) {
    const at = parts.slice(0, index).join('/');
    if (!present(join(base, at))) return undefined;
    if (lstatSync(join(base, at)).isSymbolicLink()) return at;
  }
  return undefined;
}

/** Every link under `dir` of `base`, its own folders walked without following any. */
function linksUnder(base: string, dir: string): string[] {
  return readdirSync(join(base, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isSymbolicLink()) return [path];
    return entry.isDirectory() ? linksUnder(base, path) : [];
  });
}

/**
 * What stands in the way of reading a run or an earlier attempt: a link on its way or under its `steps`, `attempts` and
 * `review`, a link that leads nowhere included, and any of the three that is not a folder.
 */
function runLayoutIssues(executionDir: string, run: string): Issue[] {
  const linked = firstLink(executionDir, run);
  if (linked !== undefined) return [{ path: linked, message: NEVER_A_LINK }];
  return ['steps', 'attempts', 'review'].flatMap((name): Issue[] => {
    const path = `${run}/${name}`;
    if (!present(join(executionDir, path))) return [];
    const entry = lstatSync(join(executionDir, path));
    if (entry.isSymbolicLink()) return [{ path, message: NEVER_A_LINK }];
    if (!entry.isDirectory()) return [{ path, message: 'is not a directory' }];
    const links = linksUnder(executionDir, path).map((link) => ({ path: link, message: NEVER_A_LINK }));
    if (links.length > 0 || name !== 'attempts') return links;
    return readdirSync(join(executionDir, path))
      .filter((attempt) => /^[1-9]\d*$/.test(attempt))
      .flatMap((attempt) => runLayoutIssues(executionDir, `${path}/${attempt}`));
  });
}

/** Whether `path` under `base` is a regular file reached through no link, from `base` down (REQ-RES-06). */
function regularFile(base: string, path: string): boolean {
  const parts = path.split('/');
  let at = base;
  return parts.every((part, index) => {
    at = join(at, part);
    const entry = lstatSync(at);
    return !entry.isSymbolicLink() && (index < parts.length - 1 || entry.isFile());
  });
}

/** Whether `path` is there, a link that leads nowhere included (`existsSync` follows links). */
function present(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** Replace `file` by `text` through a file beside it, renamed into place: whole, or not at all. */
function replaceFile(file: string, text: string): Result<true> {
  const next = `${file}.next`;
  try {
    writeFileSync(next, text);
    renameSync(next, file);
    return ok(true);
  } catch (error) {
    try {
      rmSync(next, { recursive: true, force: true });
    } catch {
      // Nothing more can be done for a file beside the record: the failure is reported below.
    }
    return fail([{ path: file, message: (error as Error).message }]);
  }
}
