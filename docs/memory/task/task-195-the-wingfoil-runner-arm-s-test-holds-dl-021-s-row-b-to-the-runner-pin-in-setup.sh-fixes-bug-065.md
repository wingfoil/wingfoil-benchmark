---
id: task-195-the-wingfoil-runner-arm-s-test-holds-dl-021-s-row-b-to-the-runner-pin-in-setup.sh-fixes-bug-065
type: task
title: "The wingfoil-runner arm's test holds dl-021's row B to the runner pin in setup.sh (fixes bug-065)"
status: in-progress
release: v0.4
wave: W21
features: [F2.8]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-22]
fixes: [bug-065-dl-021-s-row-b-on-the-runner-still-names-runner-1.2.11-after-the-arm-moved-to-runner-1.2.16]
tags: ["wingfoil-runner-arm","runner","v0.4"]
---

## Context

bug-065: dl-021's row "B on the runner" copied the wingfoil-runner arm's runner pin, and went stale when task-193
moved the pin to runner-1.2.16. The approver's amend of dl-021 (`6205c866`, 2026-12-09) corrected the row; it now
names where the pin lives (`arms/wingfoil-runner/setup.sh`, `arm.yaml`) and its current value. The bug's class remains:
the next pin move leaves the row stale again unless a test notices. This task adds that test, so bug-065 can close
through a done task (the traceability test needs a `fixed_by` task).

A follow-up of W21, after its last task: W21 stays verified (rel-v0.4), and this task does not change the arm.

## Acceptance criteria

1. **Red first.** `test/unit/arms/wingfoil-runner-arm.test.ts` gets one test that reads `RUNNER_TAG` and
   `RUNNER_DIGEST` from `arms/wingfoil-runner/setup.sh` and expects dl-021's row "B on the runner" to contain both.
   It is first shown failing on a copy of the row with the old pin (runner-1.2.11), then green on the amended dl-021.
2. **One source.** The test's expected values come from `setup.sh`, not from new constants, so a later pin move
   breaks it until dl-021's row is amended with the move.
3. **The bug.** bug-065 gets `fixed_by` this task after its done, then `approved → fixed`.
4. **Checks.** Prettier on the changed file, `npm run -s typecheck` (bug-058's known red aside), the arm's tests at low
   priority, the full suites run by the runner before review.

## Design

- **Where:** `test/unit/arms/wingfoil-runner-arm.test.ts`, next to "pins the runner's tag and manifest digest in
  arm.yaml and in the setup". It finds dl-021 by its id prefix under `docs/memory/decision-log/`, takes the table row
  whose first cell starts with `**B on the runner**`, and parses `setup.sh`'s two assignments.
- **Red:** the failing case runs the same check on a fixture string with the old row, inside the test, so no
  approved element is edited to make it fail.
- **Classification of the criteria:**
  1. Red-first: the new test fails on the fixture with the old pin (runner-1.2.11) before it is green on the amended
     dl-021.
  2. Characterization: the test reads its expected values from `setup.sh` (no new constants); it holds today's
     behaviour and breaks on a later pin move.
  3. Not a test criterion: the bug's `fixed_by` and `approved → fixed` are Memory steps after done.
  4. Not a test criterion: the checks listed.
- **Fixes:** `fixes` declares bug-065 (already in the front matter).
- **Not here:** dl-021 itself (approved, amended by the approver), the arm's files, the campaign profile.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- Built: one test in `test/unit/arms/wingfoil-runner-arm.test.ts` ("holds dl-021's row B on the runner to the pin in
  setup.sh"). It parses `RUNNER_TAG` and `RUNNER_DIGEST` from `setup.sh` (no new constants), finds dl-021's row
  `**B on the runner**`, and checks the row holds both. It also runs the same check on an in-test copy of the row with
  the pin replaced by runner-1.2.11, and expects both values missing.
- Red first: with the fixture's expectation inverted (stale row expected to hold the pin), the run failed:
  `expected [ 'runner-1.2.16', …(1) ] to deeply equal []`, 1 failed | 6 passed. The assertion restored, the same file
  gives 7 passed. Command: `nice -n 19 npm run test -- test/unit/arms/wingfoil-runner-arm.test.ts --maxWorkers=2`.
- Typecheck: `npm run -s typecheck` is red on `scripts/exec-bits.mjs(38,33)` TS2345, a file this task did not touch
  (bug-058's known red).
- Prettier: `npm run -s format -- <file>` ran on the whole repo (the script appends `.`); every file unchanged.
- Criterion 3 (bug-065 `fixed_by`, `approved → fixed`) stays a Memory step after done.
- Review round 1 (park): the full suites were red on LINT only, 7 `@typescript-eslint/no-non-null-assertion` errors
  (`tag!`, `digest!`, `file!`, `row!`) in the test this task added. Fixed for the whole class: the values are narrowed
  with guards that throw (`if (!tag || !digest) throw …`, the same for the dl-021 file and the row), no `!` is left in
  the test. `npm run -s lint` is green (eslint plus prettier check); the targeted test gives 7 passed.
- `bash scripts/pre-review.sh main` could not run in this headless step: the shell refused it (it needs approval, and
  no one can give it). The checks it bundles were run one by one through `npm run`: lint (green), typecheck (red only
  on `scripts/exec-bits.mjs`, the known bug-058 red, none in the test), the targeted test (7 passed). The runner's
  full suites remain the judge before the next review.
- Review round 2 (re-review of the fix's diff only, `b85c5b2e..7e6c9250`, by a fresh reviewer session): no blocker,
  no should-fix. The seven `!` assertions are gone and each value is narrowed by a guard that throws with a clear
  message; the assertions themselves did not change (the stale fixture still expects both values missing, the
  amended row expects none). `RUNNER_TAG=runner-1.2.16` and `RUNNER_DIGEST=sha256:8d5f…` in `setup.sh` are unquoted,
  so the regexes take the bare values that dl-021's row holds. Checks, at `nice -n 19`: `npm run -s lint` green;
  `npm run test -- test/unit/arms/wingfoil-runner-arm.test.ts --maxWorkers=2` 7 passed (the exit 1 is the global
  coverage threshold on a one-file run, not a test); `npm run -s typecheck` red only in `scripts/exec-bits.mjs`
  (bug-058). The runner's full suites: passed. Traceability: F2.8, REQ-RUN-22 and `fixes` bug-065 in the front
  matter; `acceptance: []` holds (a unit test, no scenario). No `wingfoil` command ran in this task's build, so no
  declared-vs-observed note is owed.
  - Nit (fixed here, notes only): the typecheck note above names only `scripts/exec-bits.mjs(38,33)`; the run also
    reports (29,9), (29,29) and (33,22), all in the same file and all bug-058's.
