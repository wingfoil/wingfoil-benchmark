---
id: task-212-s5-s-content-task-the-interview-the-answers-file-and-the-oracle-s-items-in-the-hold-out-and-s5-s-public-card
type: task
title: "S5's content task: the interview, the answers file and the oracle's items in the hold-out, and S5's public card"
status: in-progress
release: v0.4
wave: W23
features: [F6.5]
acceptance: []
requirements: [REQ-FMT-04, REQ-FMT-15, REQ-RUN-24]
tags: ["s5","holdout","v0.4"]
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. S5's content task writes the scenario itself: the fixed interview with its deliberate ambiguities, the fixed
answers file and the oracle's items (decisions 1 and 2 of 2026-12-22), all in the hold-out, and the public card
`scenarios/S5.md` with ids and kinds only. It touches the hold-out repository, so it runs in the approver's session,
never on the runner's line (dl-048).

**Done** means: S5@1.0 is in the hold-out with its digest, the card is public, `validate` accepts it, and the approver
has read the interview and the items.

## Acceptance criteria

1. The interview, the answers file (entries and one `default`) and the items (`expected[]` requirements,
   `ambiguities[]` with `question_counts`) are in the hold-out, each item one decidable statement with its evidence;
   the oracle's digest covers them (REQ-FMT-04 as amended in 1.70).
2. `scenarios/S5.md` and the scenario's public files hold no held-out text (the leak scan and the held-out checks
   green); `holdout: full`.
3. `bench validate` accepts S5 with the hold-out path and refuses it without; S5's runner task must be done first.
4. The approver's reading of the interview, the answers and the items is recorded in these notes, with the item counts
   (at least the numbers the calibration in §4.8 needs, so that 10 outputs give at least 100 rated pairs).
5. Checks: `scripts/pre-review.sh main`, the docs, traceability and held-out tests; an independent review (dl-020)
   that reads the hold-out in the approver's session.

## Design

To be written in the approver's session, following task-199 (S4) and task-200 (S7): the same steps for a held-out
scenario's version, its digest and its card.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
