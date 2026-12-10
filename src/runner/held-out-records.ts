import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import type { Scenario } from '../core/index.js';
import { heldOutFilesOf, privatePath } from '../scenario/index.js';

/** What a committed field that would quote held-out text holds instead (REQ-RES-06 as amended in 1.70). */
export const HELD_OUT = 'held out';

/**
 * The held-out rule on a run's directory (REQ-RES-06 and REQ-FMT-06 as amended in 1.70), applied by the command that
 * wrote the run (`campaign run`, `scenario dry-run`) once the run has ended, its review loop included, so that the
 * private copy is never left to a later step: `run.json` records `holdout: full`, the card's digests and `held_out`
 * (every file of the directory but the closed list), and its `error` holds `held out`; `review/loop.json` keeps its
 * outcome and rounds, its reason held out; a `.gitignore` names each held-out file; and each held-out file is copied to
 * the hold-out's private copy at the run's path relative to the repository. A public version's run is left as it is.
 */
export function sealHeldOut(outputDir: string, scenario: Scenario, repoRoot: string): void {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined || !existsSync(join(outputDir, 'run.json'))) return;
  redactLoop(join(outputDir, 'review', 'loop.json'));
  const held = heldOutFilesOf(outputDir);
  const file = join(outputDir, 'run.json');
  const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const sealed = {
    ...record,
    ...(record.error === undefined ? {} : { error: HELD_OUT }),
    holdout: 'full',
    ...(heldOut.digest === undefined ? {} : { holdout_digest: heldOut.digest }),
    held_out: held,
  };
  writeFileSync(file, `${JSON.stringify(sealed, undefined, 2)}\n`);
  writeFileSync(join(outputDir, '.gitignore'), held.map((path) => `/${path}\n`).join(''));
  const run = relative(repoRoot, outputDir);
  for (const path of held) {
    const target = privatePath(heldOut.root, join(run, path));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(outputDir, path), target);
  }
}

/** A review loop's committed record keeps its outcome and rounds only: its reason is held out. */
function redactLoop(file: string): void {
  if (!existsSync(file)) return;
  const loop = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  if (loop.reason === undefined) return;
  writeFileSync(file, `${JSON.stringify({ ...loop, reason: HELD_OUT }, undefined, 2)}\n`);
}
