---
id: task-198-s7-s-metrics-the-regression-rate-per-step-m-d1-and-m-d2-req-sco-17-req-sco-19
type: task
title: "S7's metrics: the regression rate per step, M-D1 and M-D2 (REQ-SCO-17, REQ-SCO-19)"
status: pending
release: v0.4
wave: W22
features: [F6.7]
acceptance: [scoring.feature, results.feature]
requirements: [REQ-FMT-04, REQ-SCO-12, REQ-SCO-17, REQ-SCO-19, REQ-RES-03]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

The second of W22's four tasks (the approver's choice of 2026-12-10; see
[task-197](task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70.md)'s
Context). Requirements 1.70 gives S7's task "the regression rate and M-D1/M-D2". This task builds them as public code,
tested on a synthetic fixture, so that the runner can build it. S7's held-out content is task-200's.

Experiment design 1.16, §4.1, defines:

- **M-D1:** the share of the defects the steps ask to fix whose own hidden test passes.
- **M-D2:** the share of the reported non-defects left unchanged. A non-defect is behaviour a characterization test
  pins as intended.
- **M-D3:** read on the final snapshot from the hold-out's suites.
- **The regression rate per step:** at each snapshot k after the first, the tests that passed at k − 1 and fail at k,
  over those that passed at k − 1. Hidden and shipped tests are counted apart, never pooled. Per run, two flags say
  whether there was zero regression at every step. A repair is never netted against a regression. A step a run did not
  reach is "not comparable".

It comes after task-197, whose held-out mechanism S7 also uses (`holdout: full`). It does not depend on task-197's
readers, so it may be built as soon as task-197's scoring part is on `main`.

**Done** means: a scored run of a scenario that declares `defects[]`, `non_defects[]` and `shipped` reports M-D1,
M-D2, M-D3 and the regression rates, and D's page shows them.

## Acceptance criteria

All are **red-first** (a scenario of the named feature file, or a unit test, fails before the code), except AC6.

1. **Format (REQ-FMT-04).** `defects[]` and `non_defects[]`, each with an id whose hidden tests are named `<id>:`.
   `shipped` names the characterization tests the seed ships. `validate` checks that every declared id has at least
   one hidden test. `scenarios.feature` if the validator's scenario is there, otherwise a unit test.
2. **The regression rate per step (REQ-SCO-17).**
   - Hidden and shipped are computed apart; the shipped tests run from the seed's copy.
   - Repairs are not netted.
   - The run's two zero-regression flags are stored.
   - The count of shipped files changed is stored as a count, never as paths.
   - An unreached step is "not comparable".

   `scoring.feature`.
3. **M-D1 and M-D2 (REQ-SCO-19).** Both are computed from the hidden tests named by `defects[]` and `non_defects[]`,
   and stored with their n. `scoring.feature`.
4. **M-D3 (REQ-SCO-12).** Read from the hold-out's suites for a held-out S7. With a fixture of `holdout: full`, it holds
   counts only. `scoring.feature`.
5. **D's page (REQ-RES-03).** M-D1, M-D2 and the regression rates per step and per arm, each with n, and the
   zero-regression flags counted beside the mean. No EvoScore-like score appears: it is described, not computed
   (experiment design §4.1). `results.feature`.
6. **Checks.** As task-197's AC9: prettier, typecheck, governance-valid, the touched tests at low priority,
   pre-review, the full suites at the final HEAD, and an independent review.

## Design

- **A fixture of three steps** in `test/fixtures/scenarios/` with two defects, one non-defect and two shipped tests.
  Its scripted fake agent fixes one defect at step 1, regresses a hidden test at step 2 and repairs it at step 3. A
  second script changes the non-defect. Every quantity of AC2 and AC3 then has a known value. It holds no S7 content.
- **Where the code goes.** Next to M-D3's existing scoring, in `src/scoring/`. The stored fields go in `score.json`
  (counts) and, for a held-out run, the verdicts by test go in `score.private.json` (task-197's REQ-RES-06 module).
- **No EvoScore.** No field and no page for it until a calibration shows that it separates the arms.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
