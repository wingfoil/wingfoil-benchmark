---
id: task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed
type: task
title: "W22's specification: S4 and S7, their questions, hypotheses, requirements and acceptance, with the external benchmarks' proposals 3 and 4 weighed"
status: in-progress
release: v0.4
wave: W22
features: [F6.4, F6.7]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-ARC-03]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["specification","scenario","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md), Delivery order 3: W22 → W24, each wave's specification first (its
scenario, its requirements and acceptance), then the scenario. W21 is closed (task-193, 2026-12-09). W22 is "Knowledge
and legacy": F6.4, S4 (a fictional domain with consistent invented rules, G-F), and F6.7, S7 (legacy refactoring
under characterization tests, G-D). Its "Ends with" is "F and D covered with two more scenarios". Amendment 1.61 of
the requirements left W22's requirements to this task.

The external-benchmarks triage in plan-006 (accepted by the approver, 2026-11-25) gives this task two proposals to
weigh, each re-read at its primary source with its grade before an element cites it:

- **Proposal 3 (S7):** an EvoScore-like metric and a regression rate per step (SWE-CI).
- **Proposal 4 (S4):** facts injected that cannot be inferred (DreamBench-SWE), and a step where a recorded decision goes
  stale (MemTrace).

**Decisions for the approver, at triage** (each with the option this task takes unless the reason says otherwise):

1. **S4's domain:** (a) a domain invented for the benchmark, with its rules in the seed's own documents, never
   published outside the hold-out (T5, training contamination); or (b) an existing niche domain renamed. Default (a).
2. **S4's shape:** a multi-step scenario of fresh sessions, as S3, in which later steps depend on rules and decisions
   recorded by earlier ones. It includes proposal 4's injected facts and one step where a recorded decision goes stale
   and has to be revised explicitly (Q-F1, "respected, or explicitly revised"). Default: yes to both.
3. **S7's seed:** (a) a legacy codebase written for the benchmark, kept in the hold-out (T5, T13); or (b) a public
   project at an old commit. Default (a).
4. **S7's oracle:** characterization tests shipped with the seed, plus hidden tests that catch regressions the
   shipped ones miss (M-D3). Proposal 3's regression rate per step is adopted as a secondary metric; an EvoScore-like
   score is described, but not computed until a calibration shows it separates the arms. Default: as written.

The approver chose the default for all four decisions (2026-12-09): 1 (a), 2 yes to both, 3 (a), 4 as written.

**Done** means: the vision and the specification describe S4 and S7 well enough that each scenario's own task (one
per scenario, after this one) can build it, cite its feature, its requirements and its acceptance, and write its
oracle before any run.

## Acceptance criteria

<!-- Documentation: no code, so no red-first test; the docs and traceability tests are characterization. -->

1. `docs/01_vision/06_features.md`: F6.4 and F6.7 each name their release (v0.4), wave (W22) and goal, as the
   approver's decisions 1 to 4 shape them.
2. `docs/01_vision/09_experiment-design.md`, with a version entry:
   - S4 under G-F, with Q-F1 and Q-F2 and their metrics M-F1 and M-F2;
   - S7 under G-D, with Q-D1 to Q-D3, M-D1 to M-D3 and the regression rate per step;
   - each scenario's hypotheses, written before any run (T1), numbered when the scenario is calibrated;
   - the threats each one answers or adds (T5 for both; T13 for S7's oracle).
3. `docs/02_specification/requirements.md`, amendment 1.70: the requirements S4 and S7 need (the scenario format's
   additions, if any; their oracles and checks; the stale-decision step's scoring), each with its acceptance scenario
   or test named for the scenario task that implements it.
4. Proposals 3 and 4: each cited with its primary source and grade, or recorded as not adopted with its reason.
5. [plan-006](../../plans/plan-006-release-v0.4.md)'s wave table and [rel-v0.4](../release/rel-v0.4.md)'s W22 row agree with the
   specification; the two scenario tasks are named as the wave's next tasks (filed after this task's done).
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests at low priority; an independent review
   (dl-020).

## Classification of the acceptance criteria

All six are **characterization**, none red-first: the task changes documents and no behaviour, so there is no failing
test to write first. Criteria 1 to 5 are held by the existing docs and traceability tests (the requirement ids, the
version entries, the plan and release tables) which must stay green; criterion 6 is the pre-review script and the
independent review. `fixes` stays empty: no bug is fixed here.

## Design

Documentation only, in the order of the acceptance criteria, as task-162 did for W20 and W21. Each document gets its
version bump as the doc-versioning directive asks. The scenario ids and versions (`S4@1.0`, `S7@1.0`), their seeds,
oracles and checks are built by the two scenario tasks, not here. The hold-out content (S4's domain rules, S7's hidden
tests) is described by its role, never published in this repository (T5). No real-agent run and no spending.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- **Build (developer step).** Branch commit: the documents of criteria 1 to 5 — features 1.8 (F6.4, F6.7), experiment
  design 1.16 (S7 in §4.1, S4 in §4.3, hypotheses S4-a to S4-c and S7-a to S7-c, T18), requirements 1.70 (REQ-SCO-17,
  REQ-SCO-18, applied REQ-FMT-04, 08, REQ-SCO-06, REQ-RES-03), traceability 1.12, plan-006's wave and triage rows;
  rel-v0.4's W22 row (this checkout).
- **Proposals 3 and 4, re-read at the primary sources on 2026-12-09** (arXiv abstract and HTML text): SWE-CI (grade B)
  adopted for the regression rate per step, its EvoScore described and not computed; DreamBench-SWE (grade B) adopted
  for injected facts; MemTrace (grade B−) adopted for the idea only. Corrections to the first reading, kept out of the
  documents: MemTrace never says "stale" (task-state drift); SWE-CI's "below 0.25" is read from a plot; DreamBench's
  section numbers for its injection design were not verifiable in the text read, so none is cited.
- **Checks run:** `npm run test -- test/unit/scripts/doc-versions.test.ts test/acceptance/traceability.test.ts
  test/unit/scripts/markdown-gate.test.ts test/unit/docs test/unit/site/site-spec.test.ts --maxWorkers=2`: 12 files,
  126 tests passed. `npm run format` is `prettier --write .` and reported every file unchanged (the markdown is not
  formatted by it). `typecheck` not run: no code changed.
- **Not done here:** `bash scripts/pre-review.sh main` was refused as a command in this headless run (it asks for
  approval); it is left to the review round. The two scenario tasks (S4, S7) are named as the wave's next tasks and
  are filed after this task is done, as criterion 5 says.
