import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

import { RUN_FILES } from '../core/index.js';
import type { Scenario } from '../core/index.js';
import { heldOutFilesOf, isCommittedFile, privatePath, runFilesOf } from '../scenario/index.js';

/** What a committed field that would quote held-out text holds instead (REQ-RES-06 as amended in 1.70). */
export const HELD_OUT = 'held out';

/**
 * The held-out rule on a run's directory (REQ-RES-06 and REQ-FMT-06 as amended in 1.70), applied by the command that
 * wrote the run (`campaign run`, `scenario dry-run`) once the run has ended, its review loop included, so that the
 * private copy is never left to a later step: `run.json` records `holdout: full`, the card's digests and `held_out`
 * (every file of the directory but the closed list), and its `error` holds `held out`; the committed review records
 * keep their counts, their text held out; a `.gitignore` names each held-out file; and the run's private copy, at the
 * run's path relative to the repository, is made to mirror the run: emptied, then given each held-out file. So a file
 * an earlier attempt left at the run's top, moved under `attempts/<k>/` by a resume, is not left in the copy as if it
 * were the current attempt's. A public version's run is left as it is.
 */
export function sealHeldOut(outputDir: string, scenario: Scenario, repoRoot: string): void {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined || !existsSync(join(outputDir, RUN_FILES.run))) return;
  redactReview(outputDir);
  const held = heldOutFilesOf(outputDir);
  writeHeldOutList(outputDir, scenario, held);
  const copy = privatePath(heldOut.root, relative(repoRoot, outputDir));
  rmSync(copy, { recursive: true, force: true });
  copyHeldOut(outputDir, heldOut.root, repoRoot, held);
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
  const file = join(outputDir, RUN_FILES.run);
  const record = JSON.parse(readFileSync(file, 'utf8')) as { held_out?: readonly string[] };
  const held = [...new Set([...(record.held_out ?? []), ...added])].sort(byCodeUnit);
  writeHeldOutList(outputDir, scenario, held);
  copyHeldOut(outputDir, heldOut.root, repoRoot, added);
}

/** `run.json`'s held-out fields and the run's `.gitignore`, from the list `held`. */
function writeHeldOutList(outputDir: string, scenario: Scenario, held: readonly string[]): void {
  const file = join(outputDir, RUN_FILES.run);
  const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const sealed = {
    ...record,
    ...(record.error === undefined ? {} : { error: HELD_OUT }),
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

/**
 * The committed review records keep their counts only: `review/loop.json`'s reason, and each round's
 * `fixer-usage.json`'s error and the approver's replies (counted by their number, REQ-FMT-06 as amended in 1.58), are
 * held out, since each can quote held-out text. A `reviewer-usage.json` holds tokens, costs and waits only.
 */
function redactReview(outputDir: string): void {
  const review = join(outputDir, RUN_FILES.reviewDir);
  redact(join(review, RUN_FILES.loop), (loop) =>
    loop.reason === undefined ? loop : { ...loop, reason: HELD_OUT },
  );
  const fixerUsage = runFilesOf(outputDir).filter((path) => basename(path) === RUN_FILES.fixerUsage);
  for (const path of fixerUsage) {
    redact(join(outputDir, path), (usage) => ({
      ...usage,
      ...(Array.isArray(usage.interventions)
        ? { interventions: usage.interventions.map(() => HELD_OUT) }
        : {}),
      ...(usage.error === undefined ? {} : { error: HELD_OUT }),
    }));
  }
}

function redact(file: string, change: (record: Record<string, unknown>) => Record<string, unknown>): void {
  if (!existsSync(file)) return;
  const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(file, `${JSON.stringify(change(record), undefined, 2)}\n`);
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
