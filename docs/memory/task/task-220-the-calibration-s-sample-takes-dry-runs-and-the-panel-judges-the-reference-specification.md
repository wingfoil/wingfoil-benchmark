---
id: task-220-the-calibration-s-sample-takes-dry-runs-and-the-panel-judges-the-reference-specification
type: task
title: "The calibration's sample takes dry runs, and the panel judges the reference specification"
status: backlog
release: v0.4
wave: W23
features: [F4.6]
acceptance: [scenarios.feature]
requirements: [REQ-CLI-15, REQ-SCO-20, REQ-SCO-22, REQ-RES-06]
fixes: []
tags: ["judge","calibration","s5","v0.4"]
depends_on:
  - task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
  - task-217-the-judge-s-real-clients-one-per-vendor-its-prompt-its-priced-usage-and-its-credentials
---

## Context

Found on 2026-12-27 while estimating S5's calibration (REQ-SCO-22). Three things the calibration needs are missing:

- Experiment design §4.8 takes the sample's outputs from S5's dry runs, but `sample.yaml` accepts only a campaign's
  execution (`<campaign-id>/<n>`, `src/scoring/sample.ts`), so `bench judge sample` can judge none of them.
- T20 has the panel judge the author's reference specification before the version is frozen and before any run of the
  calibration (S5's page, §10). No command does it.
- Dry run 266 is recorded as `S5@1.0`, as the next ones will be, but it ran the draft. Nothing compares the hold-out
  digests a run recorded with the card's, so a sample could mix outputs of two contents.

W23, after task-219. It reads the hold-out, so it is built in the approver's session, never on the runner's line
(dl-048), and stays `pending` until then. **Done** means: the calibration can be made with the commands as they are.
The task itself makes no paid call.

## Acceptance criteria

1. Red first: `sample.yaml` accepts `dry-runs/<n>` as an execution beside `<campaign-id>/<n>`. `bench judge sample`
   judges such a run from its private copy, and `bench judge calibrate` pairs its judgment with the ratings.
2. Red first: a run whose recorded hold-out digests differ from the card's is refused before any call, naming the run.
3. Red first: `bench judge reference <id>@<version> <judge-version> [--holdout <path>] [--allow-spending] [--dry]`
   judges the hold-out's reference specification with the panel, third pass, prompt and items of a run's judgment, no
   questions, under the guards, the consent and the one ceiling of the judge version's sample.
   - It passes when every requirement is settled covered, and exits non-zero otherwise. It blocks no other command
     (the approver's choice, 2026-12-27): what to correct is the approver's decision.
   - It prints ids, kinds and counts only. The judgment, with its reasons, is written to the hold-out alone, outside
     `judgments/`, so that `bench judge calibrate` never reads it.
   - What it spent counts against the ceiling of `bench judge sample`, and the reverse; its ledger line is written.
4. Red first: a `sample.yaml` with the models, the ceiling, the rate and the element but no run is valid, since the
   reference is judged before the dry runs exist. `bench judge sample` and `bench judge calibrate` refuse it, saying
   that the sample lists no run.
5. Documents: amendment 1.84 of the requirements, `scenarios.feature`, the README's commands and variables, and S5's
   page §10, which lists the calibration's steps in order: the reference, the dry runs, the ratings and their digest,
   the sample's judgments, the result. The experiment design changes only if its text no longer holds.
6. Checks: `scripts/pre-review.sh main`, the CI green before the review, an independent review (dl-020) that also reads
   the change for held-out text in what is printed or committed.

## Out of scope

The dry runs, any real call of a judge, the choice of the models and the ceiling: they belong to the calibration's own
task, which records the approver's consent (dl-022).

## Design

<!-- Modules, interfaces, data formats touched; decisions taken and their reasons. -->

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
