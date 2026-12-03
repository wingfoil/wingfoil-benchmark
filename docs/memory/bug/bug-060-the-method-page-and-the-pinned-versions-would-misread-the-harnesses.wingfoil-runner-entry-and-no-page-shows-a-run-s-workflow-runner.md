---
id: bug-060-the-method-page-and-the-pinned-versions-would-misread-the-harnesses.wingfoil-runner-entry-and-no-page-shows-a-run-s-workflow-runner
type: bug
title: "The method page and the pinned versions would misread the harnesses.wingfoil-runner entry, and no page shows a run's workflow runner"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["arm","runner","site","v0.4"]
---

## Observed

Filed by task-185's review round 1 (F4), for
[task-186](../task/task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages.md),
which reports the arm. Read in the code on task-185's branch, not run; no execution holds such a record yet.

- The method page (`src/site/method.ts`) takes every `harnesses` entry as an arm's: it would list
  `harnesses.wingfoil-runner` as one and say that no run recorded a commit, since a run records the runner as
  `workflow_runner`, not as `harness`.
- `pinnedVersions` (`src/site/model.ts`) keys by entry name, so the entry's `1.2.11` could label the arm
  `wingfoil-runner` when a run records no harness version.
- `bench run show` prints a run's `harness` and not its `workflow_runner`.
- A step's `launches.json` has a writer and a reader (`readStepLaunches`) that only tests call: no metric or page reads
  it.
- REQ-RUN-22 asks the arm's tasks for `results.feature` scenarios; none is written (task-185 wrote the
  `runner.feature` one).

## Expected

The runner's entry is shown as the arm's workflow runner, with the commit its runs record, never as an arm's harness or
version; the pages say what ran; the arm's `results.feature` scenarios are written with them (REQ-RUN-22, REQ-RES-02).
