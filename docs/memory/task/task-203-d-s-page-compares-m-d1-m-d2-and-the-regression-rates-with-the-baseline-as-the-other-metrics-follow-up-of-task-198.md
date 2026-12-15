---
id: task-203-d-s-page-compares-m-d1-m-d2-and-the-regression-rates-with-the-baseline-as-the-other-metrics-follow-up-of-task-198
type: task
title: "D's page compares M-D1, M-D2 and the regression rates with the baseline, as the other metrics (follow-up of task-198)"
status: in-progress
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

**Classification.** Both criteria are red-first (`results.feature`): the page has no comparison for these metrics today,
and no scenario without them shows a row. `fixes` stays empty: no bug is fixed, the comparison is new.

**Decision: a metric entry shown only when some group holds it** (the first of the two options the task left open),
not a second table: the comparison then reuses `metricRow` and `compare` unchanged (same ▲/▼ rule, n, certainty,
`comparisons` list), so the page and the campaign compare read them as they read M-D3.

1. `src/results/compare.ts`: a second list, `DEFECT_METRICS`, beside `REVIEW_METRICS` and outside `CATEGORY_MAP`
   (which stays as it is, so no other D scenario gets a "not measured" row): M-D1 and M-D2 (higher is better), and the
   hidden and the shipped regression rate (lower is better). `MetricId` gains the ids; `readMetric` reads each from
   `group.metrics.m_d1`, `m_d2` and `regression`, and returns undefined when the group lacks it. M-D1 and M-D2 take
   each run's share, a final not reached counting as a loss as the aggregate does (`mDOf`). A regression rate is per
   step, so each step is one entry of the list (`step <k>`), its figures the runs' rates at that step; a run not
   comparable at the step is left out and named in the note, as the page names it today.
2. `src/site/model.ts`: in the scenario row, after the category's metrics, the entries of `DEFECT_METRICS` kept only
   when some group of the scenario `readMetric`s them (the condition is per scenario, from its own groups, not per
   category); each goes through `metricRow` and `againstControl` as the review metrics do, and the rows go in a field of
   `ScenarioRow` that is absent for a scenario that holds none (criterion 2).
3. `src/site/render.ts`: the rows render in the S7 section (`defectsHtml`) with the same ▲/▼ cell as the other metrics;
   the per-arm lists stay (pass^k and the not-reached text), the comparison is added to them.
4. Never in a headline: like the review metrics, they enter no category headline (`aggregate.ts` reads `CATEGORY_MAP`
   only), so no existing outcome moves.

Tests: `results.feature` scenarios for the two criteria, `test/acceptance/results.test.ts`, unit tests of
`readMetric` for the new ids and of the model's condition; written red first.

## Execution notes

<!-- What happened while building. -->
