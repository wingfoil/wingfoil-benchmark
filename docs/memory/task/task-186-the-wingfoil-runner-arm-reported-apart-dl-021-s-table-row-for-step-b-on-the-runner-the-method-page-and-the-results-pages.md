---
id: task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages
type: task
title: "The wingfoil-runner arm reported apart: dl-021's table row for step B on the runner, the method page and the results pages"
status: pending
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-FMT-05, REQ-RUN-17]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","step-b","dl-037","site","v0.4"]
needs: [task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first]
---

## Context

The reporting half of [task-173](task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first.md)'s acceptance
criterion 4, filed by its review round 1 (F1). **Done** means: dl-021 carries the row for step B on the runner and the
site reports the arm apart, never as the wingfoil arm's headline.

## Acceptance criteria

1. [dl-021](../decision-log/dl-021-the-wingfoil-arm-follows-wingfoil-s-workflow-model-in-three-steps-each-on-the-wingfoil-release-that-enables-it.md)'s table gains the row for step B on the runner. A body edit of an approved
   decision is a memory write refused to a headless session: **the approver's session makes it** (the row's text is
   dl-037 B: the runner, its tag and digest, reported apart, read against D on WingFoil 0.4).
2. The method page names the arm, its hypothesis and its failure rule, and says it is reported apart (red first: the
   site tests).
3. The results pages report the arm apart from the wingfoil arm's headline and step A (red first).

## Design

The site reads arms through `loadArm` (a `step_of` arm loads with its base's fields): `src/site/method.ts` and the
results pages key on `arm.name`; the arm's manual is its own.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
