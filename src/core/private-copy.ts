import { isAbsolute, relative, resolve, sep } from 'node:path';

/**
 * Where a held-out file of a run lives in the maintainer's private copy (REQ-RES-06 as amended in 1.70). It is in core
 * so that every module that reads or writes the copy asks it (results, scoring, runner), none building the path itself;
 * `scenario/held-out.ts` re-exports it beside the rest of the held-out layout.
 */

/**
 * A run's directory relative to the repository (REQ-FMT-06): `results/<campaign-id>/<n>/runs/<id>@<version>/<arm>/
 * <model>/r<k>`, a dry run's with `dry-runs` for its campaign id. Nothing shorter is a run's, so that a seal, which
 * deletes in the copy, never reaches an execution's or a campaign's (task-197's review round 2, N3).
 */
const RUN_DIR = /^results\/[^/]+\/[1-9]\d*\/runs\/[^/]+@[^/]+\/[^/]+\/[^/]+\/r[1-9]\d*$/;

/** How many segments a run's directory has: `results`, the campaign, `n`, `runs`, the version, arm, model, `r<k>`. */
const RUN_DEPTH = 8;

/** `path` relative to the hold-out, with `/`, or undefined when it is absolute or leaves the hold-out. */
function insideCopy(holdoutRoot: string, path: string): { target: string; inside: string } | undefined {
  const root = resolve(holdoutRoot);
  const target = resolve(root, path);
  const inside = relative(root, target).split(sep).join('/');
  return isAbsolute(path) || inside.startsWith('..') ? undefined : { target, inside };
}

function notARun(path: string): Error {
  return new Error(
    `${path} is not a run's path below results/ (results/<campaign-id>/<n>/runs/<id>@<version>/<arm>/<model>/r<k>), ` +
      'so it has no place in the private copy',
  );
}

/**
 * A run's directory in the maintainer's private copy (REQ-RES-06 as amended in 1.70): the hold-out at the run's path
 * relative to the repository. Refused for any other path.
 */
export function privateRunDir(holdoutRoot: string, repoRelativeRunDir: string): string {
  const resolved = insideCopy(holdoutRoot, repoRelativeRunDir);
  if (resolved === undefined || !RUN_DIR.test(resolved.inside)) throw notARun(repoRelativeRunDir);
  return resolved.target;
}

/**
 * Where a held-out file of a run lives in the maintainer's private copy (REQ-RES-06 as amended in 1.70): the hold-out
 * at the file's path relative to the repository, below a run's directory ({@link privateRunDir}). Refused for any
 * other path, `..` or absolute included, which would write outside the copy or outside a run.
 */
export function privatePath(holdoutRoot: string, repoRelativePath: string): string {
  const resolved = insideCopy(holdoutRoot, repoRelativePath);
  const parts = resolved?.inside.split('/') ?? [];
  if (
    resolved === undefined ||
    parts.length <= RUN_DEPTH ||
    !RUN_DIR.test(parts.slice(0, RUN_DEPTH).join('/'))
  )
    throw notARun(repoRelativePath);
  return resolved.target;
}

/** A path below a run's directory as its records write it: `/`-separated, with no empty, `.` or `..` segment. */
export function isRunPath(path: string): boolean {
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/** What a run's `run.json` says of its held-out files (REQ-RES-06 as amended in 1.70). */
export interface HeldOutMark {
  /** Whether the run is one of a full hold-out version: its `holdout` is `full`, or it has a `held_out` at all. */
  readonly held: boolean;
  /**
   * The paths below the run its `held_out` lists; absent when the run is not held out, or when it is and the list is
   * missing or not an array. Entries that are not paths below the run are left out of it.
   */
  readonly files?: readonly string[];
}

/**
 * Whether a run is held out, from its record's own marker and not from a well-formed list (task-201's review round 1):
 * a run whose `holdout` is `full` or whose `held_out` is present is held out, whatever its list holds, so that a list
 * that cannot be read makes the run refused or its files unread, never public. Every reader asks this one function.
 */
export function heldOutMark(record: unknown): HeldOutMark {
  if (record === null || typeof record !== 'object') return { held: false };
  const { holdout, held_out: list } = record as { holdout?: unknown; held_out?: unknown };
  if (holdout !== 'full' && list === undefined) return { held: false };
  if (!Array.isArray(list)) return { held: true };
  const files = list.filter((entry): entry is string => typeof entry === 'string' && isRunPath(entry));
  return { held: true, files };
}
