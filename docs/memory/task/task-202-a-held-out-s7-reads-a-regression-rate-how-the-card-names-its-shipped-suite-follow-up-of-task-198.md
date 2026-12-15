---
id: task-202-a-held-out-s7-reads-a-regression-rate-how-the-card-names-its-shipped-suite-follow-up-of-task-198
type: task
title: "A held-out S7 reads a regression rate: how the card names its shipped suite (follow-up of task-198)"
status: in-progress
release: v0.4
wave: W22
features: [F6.7]
acceptance: [scoring.feature, scenarios.feature]
requirements: [REQ-FMT-04, REQ-SCO-17]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

Found in review round 1 of
[task-198](task-198-s7-s-metrics-the-regression-rate-per-step-m-d1-and-m-d2-req-sco-17-req-sco-19.md). A card
(`cardSchema.oracle`) declares `defects` and `non_defects` by id but no `shipped`: the shipped suite's directory is a
seed path, which a public card must not hold (requirements 1.70 (a)). So a `holdout: full` version of S7 reads M-D1,
M-D2 and M-D3 but **no regression rate** (`score.json` has no `regression`). That contradicts
[task-200](task-200-s7-legacy-refactoring-1.0-its-page-its-public-card-and-its-held-out-seed-and-tests-f6.7.md)'s AC2
(the card holds `shipped`) and AC4 (zero regressions, hidden and shipped), and task-198's Done line for a held-out S7.

**Done** means: a full hold-out version's run, scored, stores the regression rate per step and the two flags, and the
public score names no seed path.

## Acceptance criteria

1. **The card says that a shipped suite exists, and the hold-out says where.** Either `shipped` on the card as a
   flag (no path), with its directory a layout entry of the hold-out's seed, or the shipped suite held as a held-out
   file set. The choice is made in Design. Red-first (`scenarios.feature`: a card with a path is refused; one without
   loads).
2. **The regression rate of a full hold-out version** is scored from the seed's copy of the shipped suite and stored
   as for a public version; `shipped_changed` stays a count. Red-first (`scoring.feature`, on the HX fixture).
3. **task-200's AC2 and AC4** are amended to name this task's choice. Characterization (a document).

## Design

**Classification of the acceptance criteria.** AC1: red-first (`scenarios.feature`). AC2: red-first (`scoring.feature`,
on the HX fixture). AC3: characterization (a document: task-200's AC2 and AC4 amended, no code).

**Choice for AC1: the flag on the card, the directory in the hold-out's oracle.** The two routes were weighed against
`HELD_OUT_LAYOUT` (task-197) and the leak scan (REQ-FMT-08). A shipped suite is tests the agent can read in the seed, so
its files are not a leak; its path is a seed path, which a public card must not hold (requirements 1.70 (a)).

- The card's `oracle` gains `shipped: true` (a boolean, no path). It says only that a shipped suite exists, so a reader
  of the public tree knows the regression rate is scored. A card with `shipped: { dir: … }` is refused (the schema is
  strict); one with `shipped: true` or none loads. A public version keeps `shipped: { dir }` as task-198 made it.
- The directory is one entry of the hold-out's layout: `oracle/shipped.yaml`, a file `dir: <path below the seed>`
  (`HELD_OUT_LAYOUT.oracle`, with a `heldOutShippedFile()` builder in `src/scenario/held-out.ts`, the one module that
  builds held-out paths). It lies under `oracle/`, so the `oracle` digest covers it and a run, which reads `inputs`
  only, never opens it (REQ-CLI-10). The route "shipped suite held as a held-out file set" is dropped: the scorer
  already takes the shipped suite from the seed's own copy in the snapshot (`hidden-tests.ts`), so a second copy would
  have to be kept equal to the seed's.
- `loadHeldOut` (read `all`) reads `oracle/shipped.yaml` when the card says `shipped: true`, runs the checks
  `shippedIssues` makes on the seed (a directory below the seed's root, test files only, at least one test), and sets
  `oracle.shipped` as for a public version; a card with the flag and no file, or a file with no flag, is refused naming
  the version. Under `read: 'card'` or `'inputs'` nothing of it is opened. `everyStepIssues` is called with the flag
  (as `load.ts` does for a public card) so that a shipped suite binds every step.
- Scoring then needs no change: `score` reads `oracle.shipped` and stores `regression` (rate per step, the two flags,
  `shipped_changed` as a count) as for a public version, and the public score names no seed path (the score holds
  counts and ids). The test checks this on the HX fixture.

**Files.** `src/core/scenario.ts` (card schema), `src/scenario/held-out.ts`, `src/scenario/load.ts`, the HX fixture
under `test/`, `scenarios.feature` and `scoring.feature` steps, task-200's AC2 and AC4.

## Execution notes

- **AC1 (red-first).** The red commit adds `test/acceptance/s7-shipped-holdout.test.ts` (5 of 6 tests failed on the old
  code; the sixth, a card with `shipped: { dir }`, was already refused by the strict schema). The code then adds
  `shipped: true` to the card's oracle (`src/core/scenario.ts`), `heldOutShippedFile()` (`src/scenario/held-out.ts`),
  and `heldOutShippedDir` in `src/scenario/load.ts`: read on `read: 'all'` only; a flag with no `oracle/shipped.yaml`,
  or a file with no flag, is refused naming the version; the directory goes through `shippedIssues` as a public one's.
  `everyStepIssues` gets the flag.
- **AC2.** On the HX fixture (a shipped test added to the fixture hold-out's seed in the test), `score.json` holds
  `regression` with `zero_regression_shipped` and `shipped_changed: 0` and names no `seed/`, `tests/` or `oracle/`
  path. Scoring code needed no change.
- **AC3.** task-200's AC2, AC3 and AC4 name `shipped: true` and `oracle/shipped.yaml`.
- **Checks.** `nice -n 19 npm run test -- test/acceptance/s7-shipped-holdout.test.ts test/unit/scenario
  test/acceptance/s7-holdout.test.ts test/acceptance/scenarios.test.ts --maxWorkers=2`: 24 files, 417 passed, 10
  skipped. `npm run -s typecheck` reports errors only in `scripts/exec-bits.mjs` and one more under `scripts/`, none in
  `src/` or `test/`; not touched here.

## Review

**Round 1** (reviewer, a fresh read-only session; branch at `b8ecfc48`). Checked against the Design, REQ-FMT-04 and
REQ-SCO-17 (requirements 1.70) and the AC:

- `npm run -s lint`: clean. `npm run -s typecheck`: 4 errors, all in `scripts/exec-bits.mjs`, which the branch does not
  touch. `nice -n 19 npm run test -- test/acceptance/s7-shipped-holdout.test.ts test/unit/scenario
  test/acceptance/s7-holdout.test.ts test/acceptance/scenarios.test.ts test/acceptance/scoring.test.ts --maxWorkers=2`:
  25 files, 447 passed, 10 skipped. The runner's full suites: passed.
- AC1: the card takes `shipped: true` only (`z.literal(true)`, strict object), so a path is refused; the directory
  comes from `oracle/shipped.yaml` through `heldOutShippedFile()` and is read only under `read: 'all'`. A flag with no
  file and a file with no flag are both refused, and the message names `<id>@<version>`. The directory goes through
  `shippedIssues` by way of `assemble` → `itemIssues`, the same path a public version takes. The file lies under
  `oracle/`, so the `oracle` digest covers it (`oracleDigest`), and the leak scan reads only suites (`oracleFiles`).
  The only reader of `oracle.shipped` is `score.ts`.
- AC2: `score.json` holds `regression`, `zero_regression_shipped` and `shipped_changed: 0`, and names no `seed/`,
  `tests/` or `oracle/` path. AC3: task-200's AC2–AC4 name `shipped: true` and `oracle/shipped.yaml` (trunk
  `1889160c`).
- Traceability: `features: [F6.7]` tagged on every new test; the describe titles name `scenarios.feature` and
  `scoring.feature`; the requirement text "`shipped` (S7)" still holds for a flag. The builder ran no `wingfoil`
  command of its own, so no declared-vs-observed note is due.

Findings (nits only, so the review closes; neither is fixed in code, so no diff needs a check):

- **nit (test coverage):** no test feeds a hold-out `oracle/shipped.yaml` a bad directory (missing, the seed root, or
  one holding non-test files). The check code is shared with public versions, and their tests cover it. Kept as is.
- **nit (message):** for a held-out version, an issue from `shippedIssues` names `oracle.shipped.dir`, a card path,
  where the hold-out author edits `oracle/shipped.yaml`. The message itself names the directory, so the author can
  still find the cause. Kept as is.
