---
id: bug-059-the-review-loop-of-a-workflow-runner-arm-launches-its-fixer-from-the-benchmark-not-through-the-runner
type: bug
title: "The review loop of a workflow runner arm launches its fixer from the Benchmark, not through the runner"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["arm","runner","review-loop","v0.4"]
---

## Observed

Filed by task-185's review round 1 (F4). `executeRun` (`src/runner/run.ts`) ends the run of an arm with a
`workflow_runner` through the same `finish()` as every arm, so a campaign that pins `review_loop` runs the loop after
it. A round with a blocker or a should-fix then starts the fixer with the Benchmark's own agent port, in the run's
container (`src/runner/review-loop.ts`), not through the external workflow runner.

Read in the code. Only a round with no finding has been run, with doubles
(`test/unit/runner/workflow-arm-run.test.ts`): no fixer round on this arm has been run at all. No campaign file pins
this arm with a review loop.

## Expected

The arm's frame is that the runner drives the steps and the Benchmark writes no driver of its own (REQ-RUN-22). A
campaign either refuses `review_loop` together with such an arm, or the fixer's work goes through the runner; which of
the two is the approver's choice. Until then no campaign should pin both.
