---
id: task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
type: task
title: "S5's runner task: the oracle's expected and ambiguity items, the answers file's scripted approver and M-A1 to M-A3 from a stored judgment"
status: backlog
release: v0.4
wave: W23
features: [F6.5]
acceptance: [scenarios.feature, runner.feature, scoring.feature]
requirements: [REQ-FMT-15, REQ-RUN-24, REQ-SCO-21]
tags: ["s5","runner","scoring","v0.4"]
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. S5's runner task builds what the bench needs to run and score S5 with no judge call: the oracle's
`expected[]` and `ambiguities[]` (REQ-FMT-15's oracle part), the answers file and the neutral approver's scripted rule
(REQ-RUN-24), and M-A1 to M-A3 from a stored judgment (REQ-SCO-21). It writes no held-out content: S5's content task
does, in the approver's session.

**Done** means: a fully held-out scenario can declare the oracle's items and an answers file, `validate` refuses what
REQ-FMT-15 refuses, a run answers questions by the scripted rule, and `score` reads a stored `judgment.json` into
`score.json` (settled and per-judge figures, `not judged` with no judgment).

## Acceptance criteria

1. Red first: REQ-FMT-15's `validate` refusals (answers or judged items without `holdout: full`, duplicate ids, an
   empty list, items with no text in the hold-out, an answers file with no `default`, an empty `match`), in
   `scenarios.feature`, on fixture scenarios with a fixture hold-out.
2. Red first: REQ-RUN-24's rule with the scripted fake agent, in `runner.feature`: a matching entry's reply, the
   default, the first of two matching entries, a session not waiting left unanswered, the reply and the entry's id
   recorded as the intervention.
3. Red first: REQ-SCO-21's scoring, in `scoring.feature`: the same `judgment.json` scores the same `score.json`,
   `unsettled` counted as not covered with its count beside, each judge's own M-A1 and M-A2 with its `unanswered`
   count, M-A3 from the interventions, `not judged` with no judgment, no verdict by item in `score.json`.
4. Characterization: every scenario without the new fields validates, runs and scores as before.
5. Checks: `scripts/pre-review.sh main`, the docs, traceability and unit tests, the full suites (the CI's live check);
   an independent review (dl-020).

## Design

To be written by the start step. The fixtures' interview, answers and items are invented for the tests and are not
S5's; nothing of S5's real content enters the public tree.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
