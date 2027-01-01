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
