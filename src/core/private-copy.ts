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
