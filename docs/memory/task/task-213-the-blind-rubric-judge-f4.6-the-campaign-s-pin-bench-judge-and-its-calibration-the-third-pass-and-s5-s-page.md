---
id: task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
type: task
title: "The blind rubric judge (F4.6): the campaign's pin, bench judge and its calibration, the third pass and S5's page"
status: backlog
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

To be written by the start step. The task may be split at the start step (the judge and its guards; the calibration
and the page), with the approver's OK.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
