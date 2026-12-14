---
id: task-203-d-s-page-compares-m-d1-m-d2-and-the-regression-rates-with-the-baseline-as-the-other-metrics-follow-up-of-task-198
type: task
title: "D's page compares M-D1, M-D2 and the regression rates with the baseline, as the other metrics (follow-up of task-198)"
status: backlog
release: v0.4
wave: W22
features: [F6.7]
acceptance: [results.feature]
requirements: [REQ-RES-03]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

Found in review round 1 of
[task-198](task-198-s7-s-metrics-the-regression-rate-per-step-m-d1-and-m-d2-req-sco-17-req-sco-19.md) (its deviation
6). D's page shows M-D1, M-D2 and the regression rates per step and per arm with n, in the scenario's section beside
pass^k. They are not entries of `CATEGORY_MAP`, so the page makes no ▲/▼ comparison with the baseline for them, as it
does for the other metrics. Adding them to the map would give a "not measured" row on every other D scenario, so the
comparison needs a per-scenario condition.

**Done** means: for a scenario that declares them, D's page compares each arm's M-D1, M-D2 and regression rate with
the baseline's, in the manner of M-D3, and shows no row for a scenario that declares none.

## Acceptance criteria

1. **The comparison.** M-D1 and M-D2 (higher is better) and the hidden and shipped rates (lower is better) of an arm
   are compared with the baseline's, with n. Red-first (`results.feature`).
2. **No row elsewhere.** Another scenario's page shows none of them. Red-first (`results.feature`).

## Design

Open: a metric entry that is shown only when some group of the scenario holds it, or a second table of the page.

## Execution notes

<!-- What happened while building. -->
