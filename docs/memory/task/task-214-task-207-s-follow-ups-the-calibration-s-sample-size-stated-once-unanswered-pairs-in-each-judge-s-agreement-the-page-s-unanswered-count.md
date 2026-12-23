---
id: task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count
type: task
title: "task-207's follow-ups: the calibration's sample size stated once, unanswered pairs in each judge's agreement, the page's unanswered count"
status: backlog
release: v0.4
wave: W23
features: [F6.5, F4.6]
acceptance: []
requirements: [REQ-FMT-15, REQ-SCO-20, REQ-SCO-22, REQ-RES-13]
tags: ["spec","followup","v0.4"]
depends_on:
  - task-216-runner-1.2.31-for-line-trunk-the-two-patches-their-digest-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-from-the-project-s-settings-dl-049
  - task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
---

## Context

The points that [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md)'s review rounds 4 to 6 left out of scope under the approver's rulings on N-127 and
N-128 (a finding of another class goes to a follow-up element). Small text changes to the documents task-207 wrote;
W23, before the judge's task writes its acceptance.

**Done** means: each point below is fixed or answered in the documents, with a version entry, or dropped with a
reason in these notes.

## Acceptance criteria

1. Experiment design 1.17's version entry records the whole of task-207 (it records review round 1 only).
2. §4.8 gives the calibration sample's size once: "about 10" and "at least 10" outputs, two lines apart, become one
   statement.
3. §4.8 condition 3 and REQ-SCO-22 say how an `unanswered` pair counts in each judge's own agreement with the
   approver.
4. REQ-RES-13 says whether S5's page shows each judge's `unanswered` count that REQ-SCO-21 stores.
5. §4.8's short lines (the calibration bullet's "… The panel") are reflowed with the text unchanged.
6. **What the judge reads** (the approver's decision of 2026-12-23, from the spike's finding 1 in
   [task-210](task-210-s5-s-spike-the-judge-s-cost-per-judgment-and-s5-s-input-on-one-dry-run-measured-before-s5-is-built.md)'s notes): of the run's
   output, the one file the scenario's prompt asks for, the same for every arm, and no other file the run wrote or
   changed. §4.8, REQ-SCO-20 and REQ-FMT-15 say so, with the card field that names the file and what is judged when the
   run did not write it (every item not covered or not flagged, never a refusal). The counted questions and the scan
   for `leaked` names stay.
7. Checks: `scripts/pre-review.sh main`, the docs and traceability tests; an independent review (dl-020).

## Design

A new minor version of the documents touched (experiment design 1.18, requirements 1.74, if their text changes),
each with its version entry. Points 3, 4 and 6 change what the judge's task builds: this task goes before it.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
