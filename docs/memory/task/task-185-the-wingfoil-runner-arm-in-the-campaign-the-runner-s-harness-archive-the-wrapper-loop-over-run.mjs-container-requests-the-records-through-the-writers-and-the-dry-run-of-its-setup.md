---
id: task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup
type: task
title: "The wingfoil-runner arm in the campaign: the runner's harness archive, the wrapper loop over run.mjs --container --requests, the records through the writers, and the dry run of its setup"
status: pending
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-17, REQ-FMT-13]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","step-b","dl-037","v0.4"]
needs: [task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first]
---

## Context

The campaign half of [task-173](task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first.md)'s acceptance
criterion 3, filed by its review round 1 (F1): `arms/wingfoil-runner/` is admitted (pins, hypothesis, manual, setup,
S1 runner configuration, gate wrapper, the base arm's files reused through `step_of`), but the Benchmark's campaign
runner cannot run it. **Done** means: the arm runs in a campaign and its records are measured as every arm's.

## Acceptance criteria

1. A harness archive of the tool `wingfoil-runner`, the runner's files at `runner-1.2.11` (`common/`, `adapters/`),
   built, hashed and pinned by the campaign (T12), copied to `~/runner-harness.tgz` before the arm's setup, which
   reads it (red first).
2. The run of a step-of arm that runs the runner: `run.mjs --container --requests <the scenario's requests>
   --until-idle`, each exit 12 answered by `gate-wrapper.mjs`, the loop ending at the runner's idle or a stop, with
   no Benchmark-side feeder (dl-021's option A stays rejected) (red first).
3. Records measured as every arm's: transcripts, usage including subagents, the observed model, the exit status, the
   request index of each launch, written through the existing record writers (red first).
4. **A dry run of the arm's setup and the runner in a container, before the arm is called ready (review F3).** The
   runner opens one instance per request, which starts at `sw-life-cycle`'s inception, outside `launch.allow`
   (`kanban-delivery`); step A records inception and specification complete in its setup. Observe whether the run
   waits there; then either the setup records them (a red test pins it), or `requests.workflow` and `launch.allow`
   are set so that the instance starts where the runner launches. The observation is recorded in the notes.

## Design

Nothing is fixed here: the order is the criteria's. The base arm's directory is already copied beside the arm's
(`src/runner/run.ts`), and the setup sources `arms/wingfoil/prelude.sh` from it.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
