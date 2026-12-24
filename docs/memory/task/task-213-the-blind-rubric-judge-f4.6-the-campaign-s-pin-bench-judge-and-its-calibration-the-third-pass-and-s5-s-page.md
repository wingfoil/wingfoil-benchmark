---
id: task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
type: task
title: "The blind rubric judge (F4.6): the campaign's pin, bench judge and its calibration, the third pass and S5's page"
status: in-progress
release: v0.4
wave: W23
features: [F4.6]
acceptance: [scenarios.feature, scoring.feature, campaign.feature, results.feature]
requirements: [REQ-FMT-15, REQ-CLI-15, REQ-SCO-20, REQ-SCO-22, REQ-RES-13]
tags: ["judge","scoring","results","v0.4"]
depends_on:
  - task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
  - task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count
  - task-215-s5-s-scripted-approver-answers-every-question-of-a-message-the-replies-of-all-matching-entries-in-file-order
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. The judge's task builds F4.6's blind rubric judge (decision 3, proposal 2 of the external-benchmarks triage):
the campaign's judge pin (REQ-FMT-15's judge part), `bench judge` and `bench judge calibrate` (REQ-CLI-15), the
judge's input and output with the third pass (REQ-SCO-20), the calibration record and its gate (REQ-SCO-22, decision
4), and S5's page with the judge's figures (REQ-RES-13). Its tests call no model: the vendors' clients are injected.

**Done** means: a judgment and a calibration can be produced and read with fake judges, every refusal and guard of
REQ-CLI-15 holds before any call, and the page shows the settled and per-judge figures and `not calibrated`.

## Acceptance criteria

1. Red first: the judge pin's refusals (two vendors, one Anthropic and one OpenAI, a third model, no judge equal to a
   run's model), in `scenarios.feature` or `campaign.feature`, as REQ-FMT-15 states.
2. Red first: REQ-CLI-15's guards, with injected judges that record their calls: no `--allow-spending` refuses before
   any call; `--dry` calls nothing; a ceiling stops the judgment; `calibrate` calls no judge.
3. Red first: REQ-SCO-20's input and output, as task-214 amends it: of the run's files the input holds only the one
   the scenario's prompt asks for (the approver's decision of 2026-12-23); it never holds the arm's or the harness's
   name, the model id, a step prompt, the transcript or the other judge's verdicts; a leaked name is recorded as
   `leaked`; one repeat, then `unanswered`; the third pass on a difference or an `unanswered`; `unsettled` when the
   third pass fails.
4. Red first: REQ-SCO-22's `result.json` from fixture ratings and judgments (the thresholds of §4.8, the ratings'
   SHA-256 checked, nothing held out committed), and REQ-RES-13's page in `results.feature` (`not calibrated`, the
   judge sharing the run's vendor marked, no item text).
5. Checks: `scripts/pre-review.sh main`, the docs, traceability, unit and bin tests, the full suites (the CI's live
   check); an independent review (dl-020). The vendors' real clients are exercised only by the approver's
   calibration, with consent and a ceiling (dl-022), not by this task.

## Design

**Classification.** Criteria 1 to 4 are red-first: each behaviour is new (REQ-FMT-15's judge pin, REQ-CLI-15,
REQ-SCO-20, REQ-SCO-22, REQ-RES-13), so its scenario or test is written and seen failing before the code. Criterion 5
is checks, not behaviour. No criterion is a characterization: nothing existing is pinned. `fixes`: none, this task
fixes no bug.

**Order of work (one commit per step, each starting from a failing test).**

1. The judge pin (criterion 1): the campaign loader refuses a pin that does not hold two vendors (one Anthropic, one
   OpenAI), a third model id, or a judge equal to the model of a run; the refusal names both ids. Scenarios in
   `campaign.feature`, unit tests beside the campaign loader.
2. The judge module (criteria 2 and 3), with the vendors' clients injected as a small interface
   (`judge(items, input) -> verdicts, usage`), so no test calls a model. It builds the input from the oracle's items,
   the one file `judged_file` names read from the stripped copy, and the questions with the answers file's replies
   where an ambiguity counts them; the table of cases (`read`, `absent`, `stripped`, no input) settles items with no
   input without a call. It scans the leak names before each call and records `leaked`. One repeat per failed call,
   then `unanswered`; the third pass on a difference or an `unanswered`, fresh call, disputed items only, no verdicts;
   `unsettled` when it fails twice. It writes `judgment.json` as a new numbered file, never overwriting one.
3. `bench judge` and `bench judge calibrate` (criterion 2): the guards run before any call (no `--allow-spending`,
   `--dry`, the ceiling that stops the judgment, `calibrate` calling no judge), and the gate of REQ-SCO-22 on judged
   figures.
4. The calibration (criterion 4): `result.json` computed deterministically from `ratings.json` and the sample's
   judgments with the thresholds of §4.8 as constants of the judge version; the ratings' SHA-256 checked against the
   recorded one; a pair a judge left `unanswered` counts as a disagreement in that judge's agreement and stays in the
   denominator. Only `result.json` and the digest are committed; `ratings.json` and the sample's judgments stay held
   out. A version without a `passed` calibration stores `not calibrated` in `score`.
5. S5's page (criterion 4): the settled and per-judge figures, each judge's `unanswered` count, `not calibrated`, a
   judge sharing the run's vendor marked, no item text. Scenarios in `results.feature`.
6. Checks (criterion 5): `scripts/pre-review.sh main`, docs, traceability, unit and bin tests, the full suites, then the
   independent review (dl-020).

**Split.** One task, no split proposed: the judge's input and the calibration share the judge version and the
fixtures, and a split would duplicate them. If the work does not fit one review, the approver is asked at that point.
The real clients are not exercised here (dl-022).

## Execution notes

Build step 1 (developer, branch of this task). Done and committed in `<worktree>`; `npm run typecheck`, `npm run lint`
and `npm test` (224 files, 3315 tests passed, 10 skipped) were run after the last commit.

- **Judge pin** (criterion 1): `judge` in the campaign schema and `judgeIssues` in `src/core/campaign.ts`;
  `test/acceptance/judge-pin.test.ts`, six scenarios in `campaign.feature`. Red first: the test failed on
  `judge: is not a known field` before the code.
- **Judge module** (criterion 3): `src/scoring/judge.ts` (input table, leak scan, repeat, third pass, `unsettled`, numbered
  `judgment.json`, ceiling), `test/acceptance/judge.test.ts`, twelve scenarios in `scoring.feature`. **Deviation: not red
  first.** The module was drafted before its test, and the test passed on its first run; I could not move the module
  aside to show it failing (the move was refused), so this step has no red run to quote. The review should read these
  twelve tests as written after the code. `src/scoring/judged.ts` now accepts `no input` as a verdict (REQ-SCO-20's table).
- **Calibration** (criterion 4, first half): `src/scoring/calibration.ts`, `test/acceptance/judge-calibration.test.ts`,
  twelve scenarios in `scoring.feature`; red first (missing module).
- **CLI** (criterion 2): `src/cli/judge.ts`, wired in `run.ts`; `test/acceptance/judge-cli.test.ts`, eight scenarios in
  `scenarios.feature` and `scoring.feature`; red first (missing module). The vendors' clients and the reading of a stored
  execution are ports (`Ports.judge`); with none given the command refuses before any call.

**Not done in this step (the task does not fit one build step in 90 minutes):**

1. The default `JudgePorts.plan`: reading a stored execution (its judge pin, the oracle's items from the hold-out, the
   judged file from the run's stripped copy, the questions from `run.json`, the leak names) into a `JudgePlan`.
2. The gate of REQ-SCO-22 outside `bench judge`: `campaign validate` refusing an uncalibrated judge version, `score`
   storing `not calibrated`, and the scenarios "a campaign with an uncalibrated judge version is refused" and "a new
   version starts uncalibrated".
3. S5's page (REQ-RES-13, criterion 4's second half): settled and per-judge figures, each judge's `unanswered` count,
   `not calibrated`, the vendor-kinship mark, and its `results.feature` scenarios; the method page's text.
4. The independent review (dl-020), `scripts/pre-review.sh main`, and the doc amendments (requirements, traceability).

**Open question for the approver.** `bench judge` refuses a judge version with no passed calibration, as REQ-SCO-22 says,
but the calibration's own sample has to be judged first, and nothing yet produces those judgments. The row needs a way
to judge a calibration sample (a flag, or a command of its own) that the gate does not refuse. I have not chosen one.
