---
id: task-187-the-wingfoil-runner-arm-run-end-to-end-in-a-campaign-the-profile-that-pins-harnesses.wingfoil-runner-and-a-real-agent-dry-run-with-the-approver-s-consent
type: task
title: "The wingfoil-runner arm run end to end in a campaign: the profile that pins harnesses.wingfoil-runner and a real-agent dry run with the approver's consent"
status: backlog
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-22, REQ-FMT-01]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","dry-run","v0.4"]
needs: [task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup]
---

## Context

Filed by task-185's review round 1 (F4).
[task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md) built the
arm's harness, run and records, and showed them with doubles and with the scripted fake agent in a container. No
campaign file or dry-run profile pins `harnesses.wingfoil-runner`, so "the arm runs in a campaign" is not shown end to
end. **Done** means: a profile pins the arm, and one real-agent dry run of it is recorded, with the approver's consent
and its ledger line.

## Acceptance criteria

1. A dry-run profile pins `harnesses.wingfoil` and `harnesses.wingfoil-runner`, the latter at a commit of this
   repository holding the runner's files at `runner-1.2.11` (red first: the profile's check).
2. The approver's consent to the spending is recorded before the run (dl-006).
3. The run's records are read and noted: the transcripts read from Claude Code's session files, usage with real
   subagents, auto-memory off between launches, and the observed model. None of these was observed with a real agent in
   task-185 (observation).
4. The harness archive of the execution holds the runner's files (characterization: tested with doubles in task-185).

## Design

<!-- Modules, interfaces, data formats touched; decisions taken and their reasons. -->

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
