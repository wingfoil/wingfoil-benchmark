---
id: task-210-s5-s-spike-the-judge-s-cost-per-judgment-and-s5-s-input-on-one-dry-run-measured-before-s5-is-built
type: task
title: "S5's spike: the judge's cost per judgment and S5's input on one dry run, measured before S5 is built"
status: pending
release: v0.4
wave: W23
features: [F6.5, F4.6]
acceptance: []
requirements: [REQ-CLI-15, REQ-SCO-20]
tags: ["spike","s5","judge","v0.4"]
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. §4.8 leaves the judge's cost per judgment **not estimated**: this spike measures it with a script, and the
budget model (§6) takes the measured value. It also tries S5's input (a fixed interview, a fixed answers file) on one
dry run, so that S5's runner task and content task start from what an agent does with them.

**Done** means: the cost per judgment and the input's size are measured and recorded, the dry run (if the approver
consents) is read, and the acceptance scenarios traceability 1.16 gives the spike are written.

## Acceptance criteria

1. Characterization: a script (under `scripts/`, no network unless asked) measures, for a stored output and a draft
   oracle, the judge input REQ-SCO-20 describes (the stripped copy, the items, the counted questions): its size in
   characters and in each vendor's tokens, and the calls one judgment makes (one per judge, the repeat, the third
   pass); the figures go in the notes and in §6's input.
2. At most one dry run of a draft S5 on one arm, and at most one real call per judge on its output, only after the
   approver's consent and ceiling are recorded in these notes (dl-022). Without them the task ends with the measured
   sizes and a priced estimate from the vendors' published prices, read on their pages the day it is written.
3. The draft interview and answers file used by the spike stay out of the public tree (the hold-out, T5, T20); the
   notes name them by id only.
4. The spike's acceptance scenarios of traceability 1.16 (its F6.5 and F4.6 rows) are written; the notes list them.
5. Checks: `scripts/pre-review.sh main`, the docs and traceability tests; an independent review (dl-020).

## Design

To be written by the start step. The spike changes no requirement: a finding that would change §4.8 or a requirement
goes to the approver as a proposal for the next version, never into the text after the calibration sample is rated.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
