import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

import { fail, ok } from '../core/index.js';
import type { Issue, Result, Suite } from '../core/index.js';

import { HOLDOUT_SCENARIOS_DIR as SCENARIOS_DIR, heldOutVersionDir } from './held-out.js';

/** A scenario version's hold-out additions: where they are, and their file names — never their content. */
export interface HoldoutAdditions {
  readonly dir: string;
  /** Relative to {@link dir}, in the default sort order: by UTF-16 code unit, whatever the locale. */
  readonly files: readonly string[];
}

/**
 * A configured hold-out path (REQ-CLI-10): it must exist, be a directory, and hold `scenarios/`, the
 * layout it mirrors. The issue's path is the hold-out path itself — naming a path prints no content —
 * and the caller says where it came from.
 */
export function checkHoldoutRoot(path: string, repoRoot?: string): Result<string> {
  const problem = !existsSync(path)
    ? 'does not exist'
    : !statSync(path).isDirectory()
      ? 'is not a directory'
      : !existsSync(join(path, SCENARIOS_DIR)) || !statSync(join(path, SCENARIOS_DIR)).isDirectory()
        ? `has no ${SCENARIOS_DIR}/ directory`
        : repoRoot !== undefined && holdsRepository(path, repoRoot)
          ? 'is, or holds, the repository itself'
          : undefined;
  return problem === undefined ? ok(path) : fail([{ path, message: problem }]);
}

/**
 * Whether `holdout` is the repository at `repoRoot` or a directory above it (task-201's review round 1): the repository
 * has a `scenarios/` of its own and a `results/`, so taken for the hold-out it makes the private copy the run's own
 * directory, and a held-out file is then read from, and checked in, the very place it is held out of.
 */
function holdsRepository(holdout: string, repoRoot: string): boolean {
  const inside = relative(realpathSync(holdout), realpathSync(repoRoot));
  return inside === '' || (!inside.startsWith('..') && !isAbsolute(inside));
}

/**
 * The additions of scenario `id@version` in the hold-out at `holdoutRoot` (REQ-ARC-03): the files of
 * `<holdoutRoot>/scenarios/<id>/<version>/`, at any depth, by name only. No file is opened here: the
 * content is read only by what needs it (the leak scan, scoring) and is never printed. A version the
 * hold-out does not mention has none. A symbolic link is refused, as in a seed.
 */
export function loadHoldoutAdditions(
  holdoutRoot: string,
  id: string,
  version: string,
): Result<HoldoutAdditions> {
  const dir = heldOutVersionDir(holdoutRoot, id, version);
  if (!existsSync(dir)) return ok({ dir, files: [] });
  const files: string[] = [];
  const issues: Issue[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const stats = lstatSync(path);
      if (stats.isSymbolicLink())
        issues.push({ path: 'holdout', message: `'${relative(dir, path)}' is a symbolic link` });
      else if (stats.isDirectory()) walk(path);
      else files.push(relative(dir, path));
    }
  };
  walk(dir);
  return issues.length > 0 ? fail(issues) : ok({ dir, files: files.sort() });
}

/**
 * The additions that sit under no declared suite (dl-001, REQ-ARC-03): a hold-out file of a scenario
 * version belongs to the suite whose id is its first path segment, and is scored after that suite's
 * steps. One issue per stray file, naming it and the suite ids it could be under — never its content.
 */
export function holdoutSuiteIssues(suites: readonly Suite[], additions: HoldoutAdditions): Issue[] {
  const ids = new Set(suites.map((suite) => suite.id));
  const known = ids.size === 0 ? 'none' : [...ids].sort().join(', ');
  return additions.files
    .filter((file) => {
      const [first, ...rest] = file.split('/');
      return rest.length === 0 || !ids.has(first as string);
    })
    .map((file) => ({ path: 'holdout', message: `'${file}' is under no declared suite (${known})` }));
}
