---
id: task-226-fix-bug-073-the-typecheck-reads-this-repository-s-own-scripts
type: task
title: "Fix bug-073: the typecheck reads this repository's own scripts"
status: in-progress
release: v0.4
wave: W24
features: []
acceptance: []
requirements: [REQ-NFR-04]
fixes: [bug-073-the-typecheck-covers-5-of-the-34-files-in-scripts-so-a-type-error-in-the-others-is-seen-by-no-gate]
tags: ["bug","ci","review-practice","v0.4"]
---

## Context

[bug-073](../bug/bug-073-the-typecheck-covers-5-of-the-34-files-in-scripts-so-a-type-error-in-the-others-is-seen-by-no-gate.md):
`npm run typecheck` reads a script only when a test imports it, so a type error in most scripts is seen by no gate.

**The perimeter, corrected.** The bug proposes to start with `scripts/checks/`. That folder and `scripts/lib/` are not
this repository's: like `scripts/runner/`, they are the external workflow runner's common files, copied unchanged and
held by its manifest (docs/pack-deviations.md), and `eslint.config.js` leaves them out for that reason. Their types are
the runner's to settle. This repository's own scripts are the 20 files `scripts/*.mjs`.

**Measured on main (426e79ea, 2026-12-31)** with a copy of `tsconfig.json` that adds `scripts/*.mjs`: 499 errors in 13
of the 20 files, and none in a file of the runner, since no script of ours imports one.

| Errors | File in `scripts/` |
|---|---|
| 1 | `configuring-reading.mjs` |
| 2 | `check-external-links.mjs` |
| 3 | `wingfoil-sync.mjs` |
| 5 | `approver-corpus.mjs` |
| 9 | `review-loop-figures.mjs` |
| 12 | `release-watch.mjs` |
| 30 | `budget-reading.mjs` |
| 30 | `dry-run-reading.mjs` |
| 54 | `ledger-lines.mjs` |
| 56 | `rescore.mjs` |
| 58 | `step-a-reading.mjs` |
| 103 | `token-breakdown.mjs` |
| 136 | `hypotheses-reading.mjs` |

It touches no scenario, arm or score, and waits for nothing of W24's specification (task-225).

**Done** means: a type error in any `scripts/*.mjs` turns `npm run typecheck` red, and no script prints or writes
anything different from before.

## Acceptance criteria

1. **Red-first.** A test in `test/unit/scripts/` asks TypeScript for the files the project's configuration reads and
   finds every `scripts/*.mjs` among them, read from the folder and not from a list. It fails before `tsconfig.json`
   changes. It also finds that `include` names nothing of `scripts/runner/`, `scripts/checks/` or `scripts/lib/`.
2. **Red-first.** `npm run typecheck` is red once `tsconfig.json` includes `scripts/*.mjs`, and green at the end, **also
   when `dist/` does not exist**: the CI runs it before the build.
3. **Characterization.** No script changes what it does. For each file changed, the notes say how it was seen: its
   tests, or its output on the committed results before and after, compared byte for byte. A script that would write,
   spend or call the network is not run: its diff is read, and the notes say so.
4. **Characterization.** No error is silenced: no `@ts-nocheck`, `@ts-ignore` or `@ts-expect-error`, no `any` written
   in a JSDoc type, no compiler option loosened. A cast is allowed where a value comes from `JSON.parse`, to the shape
   the script reads.
5. **Characterization.** An error that shows a real defect is not corrected in passing: it goes in the notes, with the
   input that shows it, for an element of its own. A guard that can be reached fails with a message that names the
   value; it never replaces a missing figure with a default.
6. **Characterization.** `scripts/runner/`, `scripts/checks/` and `scripts/lib/` are unchanged.
7. **Checks.** `npm run -s lint`, `npm run -s typecheck` and `scripts/pre-review.sh main` at the head, after the last
   edit; the CI green; an independent review (dl-020). No real-agent run.

## Out of scope

The runner's files; the shell scripts; any change to what a script measures or prints; bug-069 and bug-060.

## Design

- **`tsconfig.json`**: `include` gains `scripts/*.mjs`, a pattern that takes the files of that folder and not its
  subfolders. Nothing else changes in it.
- **The types** are JSDoc, as in the five scripts already read. Where a shape is one of `src/`, its type is imported
  from there (`import('../src/…').Name`), never written again.
- **Imports from `dist/`** (`release-watch.mjs`, `review-loop-figures.mjs`, `step-a-reading.mjs`): at type-checking time
  `dist/` may be absent, so the types come from `src/` and the module is still loaded from `dist/` when the script runs.
  One way: `await import()` of a URL built from `import.meta.url`, typed as `typeof import('../src/…')`. The script's
  usage and its failure without a build stay as they are.
- **Order, one commit per group:** the red test and `tsconfig.json`; the seven small files (62 errors with
  `budget-reading.mjs`); then `dry-run-reading`, `ledger-lines`, `rescore`, `step-a-reading`; then `token-breakdown`
  and `hypotheses-reading`. Before the first edit, save the outputs that criterion 3 compares, in a temporary folder
  outside the repository.
- **If the step's time ends first:** commit what is done, and write in the notes which files are left and their errors.
  The task is not complete until criterion 2 holds for all 20.

## Execution notes

**Build (developer).** Commits on the branch, in order: the red test `test/unit/scripts/typecheck-scripts.test.ts`
(failed with the 20 scripts missing from the files TypeScript reads, before `tsconfig.json` changed); `tsconfig.json`
`include` gains `scripts/*.mjs` with the seven small files; `dry-run-reading` and `ledger-lines`; `token-breakdown` and
`hypotheses-reading`; `rescore` and `step-a-reading`; a prettier pass on `rescore`.

- Criterion 2: `npm run -s typecheck` prints no error with `dist/` absent (it did not exist in the worktree).
- Criterion 1: the test passes after the change (the second test finds no `scripts/runner|checks|lib` in `include`).
- Checks run at the head: `npm run -s lint` clean, `npm test` 236 files passed, 3591 tests passed, 10 skipped.
  `scripts/pre-review.sh main` could not be run by this headless step (it needs an approval): **to run by the reviewer**.
- Criterion 6: `git diff main` touches nothing in `scripts/runner/`, `scripts/checks/`, `scripts/lib/`.
- Criterion 4: no `@ts-*` directive; the only `any` in a JSDoc type are two in `tokens-per-character.mjs`, one of the
  five files already read before this task and not edited by it.

**Criterion 3, how each file was seen.** The sandbox refused saving outputs outside the repository and running
`node scripts/…` directly, so **no byte-for-byte comparison of outputs was made**; this is a gap the reviewer should weigh.
What was done instead: the script's own tests before and after (`budget-reading`, `check-external-links`,
`configuring-reading`, `wingfoil-sync`, `dry-run-reading`, `ledger-lines`, `token-breakdown`, `hypotheses-reading`,
`rescore`, `step-a-reading`), and the diff read. `approver-corpus`, `release-watch` (spawns `git` and `npm`) and
`review-loop-figures` have no test: their diff was read and they were not run.

**Behaviour that is not identical (criterion 5, guards that name the value):**

- `configuring-reading`: an empty `[]` record file threw a `TypeError`; it throws `<path> holds no record`.
- `rescore`: `interfaceV2` and `v1Words` throw with the run name where a `TypeError` came before (run undefined,
  final `not_reached`, no snapshot for the final step, a check that is not a content check).
- `token-breakdown`, `hypotheses-reading`, `step-a-reading`: new guards throw a message naming the value where the
  output had `NaN` or `undefined` (a category or count outside the known set); they fire only on malformed input.
- `release-watch`, `review-loop-figures`, `step-a-reading` load `dist/` through `await import(new URL(…, import.meta.url).href)`
  typed from `src/`; without a build they fail at load as before, but `review-loop-figures` is now a module with a
  top-level `await`.

**Weakness seen, not corrected:** in `ledger-lines`, `costCell(…, record.cost_eur)` in the configuring branch throws on
`.toFixed` for a record with no `cost_eur`. It is for an element of its own if wanted.

**Before the review (2027-01-01, the approver's session).** Two gaps of the build step, closed on the branch at e8bbc97a:

- **Criterion 2.** At 296c67d4 `npm run typecheck` was red (two errors in `rescore.mjs`): the prettier pass had moved a
  cast past the member access. e8bbc97a reads the messages through a small function that holds the cast.
  `bash scripts/pre-review.sh main` is green at e8bbc97a.
- **Criterion 3, byte for byte.** The scripts at the merge base (65545f76) and on the branch were run in a temporary
  copy, on the same full results, and their outputs are identical: `approver-corpus`, `budget-reading` (`budget`,
  `loops`), `configuring-reading`, `dry-run-reading`, `hypotheses-reading`, `ledger-lines` (`configuring`, `dry-runs`,
  `campaign`), `rescore` (again after e8bbc97a), `review-loop-figures`, `step-a-reading` and `token-breakdown` (the last
  two also with `--markdown`).

**After the park (2027-01-01).** The review's three should-fix classes, solved for the whole class:

- **A shape of `src/` written again:** `configuring-reading` and `ledger-lines` import `ConfiguredRecord`;
  `budget-reading` imports `StepUsage` and types `Spec` as `Required<Pick<CampaignFile, …>>`; `hypotheses-reading`
  types `Score` as a `Pick` of `ScoreFile`; `review-loop-figures` takes `mV2` from `RunReviewMetrics`. In
  `configuring-reading` the usage defaults are gone (the schema requires `usage`), so the typed record is read as it is.
- **A cast on a value not from `JSON.parse`:** the argv loops of `budget-reading`, `dry-run-reading` and
  `ledger-lines` use the throwing guard of `hypotheses-reading` (one form); `wingfoil-sync` destructures the match and
  throws naming the git grep line. The YAML casts stay, as accepted.
- **A default in place of a missing figure:** `step-a-reading` increments a count only when the verb has one, no `?? 0`.
  `hypotheses-reading` throws naming the score file where a completed run has no final snapshot, hold-out final, M-F1 or
  final M-Q1 (none of the committed completed runs lacks them; the three `not_reached` scores are of runs that did not
  complete and are skipped before).
- Correction of the notes above: `review-loop-figures` does have a test (`test/bin/review-loop-figures.test.ts`); it
  was run with the other touched scripts' tests (19 files, 154 tests green), `npm run -s typecheck` (no `dist/`) and
  `npm run -s lint` green after the fix. The outputs' byte-for-byte comparison was not redone after this commit: the
  changes are types, guards that fire on malformed input, and the removed usage defaults of a schema-required field.
- A re-review of this fix's diff only, by an independent agent, is still to be done.

- **Not run, diff read:** `release-watch` and `check-external-links` call the network, `wingfoil-sync` reads another
  repository. Their changes are types, the load of `dist/` and a named constant.

**Re-review of the fix's diff only (2027-01-01, a fresh reviewer session, read-only on the code).** Of deb46765, against
the park's three should-fix classes and its nits: accepted, no finding of any severity.

- Class 1 (a shape of `src/` written again): the five cases import `ConfiguredRecord`, `StepUsage`, `CampaignFile`,
  `ScoreFile` and `RunReviewMetrics`. Other cases searched in `scripts/*.mjs`: none. `dry-run-reading`'s `RunRecord`
  reads the raw `run.json`, which no type of `src/` describes (`StoredRun` is a camelCase view of it), so it is not a case.
- Class 2 (a cast not on `JSON.parse`): the argv loops of `budget-reading`, `dry-run-reading` and `ledger-lines` share
  one throwing form. `wingfoil-sync` destructures its match. No `@type {string}` cast is left in `scripts/*.mjs`.
- Class 3 (a default for a missing figure): `step-a-reading` counts only a known verb. The `?? 0` left in
  `dry-run-reading`, `saturation` and `wingfoil-sync` start a tally of keys not yet seen, so they stand in for no figure,
  and they come from main.
- The removed usage defaults of `configuring-reading` do not change its output. `usage` is required by
  `configuredRecordSchema`, the runner writes `NO_USAGE` at zero for a session that ended early, and each of the 12
  committed record files holds one record with its `usage`. The new `hypotheses-reading` guards fire on no committed
  completed run: the three scores with a `not_reached` final belong to runs that are `failed` or `cap reached` (dry runs
  2, 13 and 18), and no score has `m_f1: null`.
- Checks at deb46765, with `dist/` absent: `npm run -s typecheck` and `npm run -s lint` clean; the seven unit test files
  of the touched scripts (31 tests) green with 2 workers. The process exit code was 1 only because a targeted run misses
  the global coverage threshold. The full suites are green (the runner's check). `nice`/`ionice` were refused by the
  sandbox, so the checks ran at normal priority. No `wingfoil` command was run in this review.
