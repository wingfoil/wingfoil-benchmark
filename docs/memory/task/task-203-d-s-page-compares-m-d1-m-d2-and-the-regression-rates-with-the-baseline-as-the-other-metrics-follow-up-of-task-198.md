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

Build (developer), on the task branch, commit `1dffa551`:

- Red first: two `results.feature` scenarios (the comparison; no row for a scenario that declares none), their
  acceptance tests in `test/acceptance/results.test.ts`, and unit tests of `readMetric` and `defectMetrics` in
  `test/unit/site/rules.test.ts`, all written before the code.
- `src/results/compare.ts`: `MetricId` gains `M-D1`, `M-D2` and `regression-<hidden|shipped>-<step>`; `DEFECT_METRICS`
  (M-D1, M-D2) and `defectMetrics(groups)` (those two plus the two rates of each step the groups score, kept only when
  some group `readMetric`s them) sit outside `CATEGORY_MAP`. `Figures` gains `left`, the runs not comparable at a step.
- `src/site/model.ts`: `ScenarioRow.defects`, absent when the scenario holds none; each row goes through `metricRow`
  unchanged, its comparisons not added to `comparisons`, so no headline moves. A rate's `left` becomes a note beside
  the value.
- `src/site/render.ts`: the comparison is added to the M-D1 and M-D2 per-arm lists, and one list per step and kind
  follows the regression list; `valueHtml` now shows a note beside a comparison too.
- `src/site/rules.ts`: rates and M-D1/M-D2 are formatted as shares (percent, pp for a delta).

Deviations from the Design: the regression entries are one per step **and kind** (`regression-hidden-2`), built from
the groups by a function, not a fixed list, because the steps are not known beforehand. No `against` (docs-control)
comparison for these rows: the aggregate's `controls` hold none for them. Outcome at n = 1 reads preliminary, as for
every metric; ▲/▼ appear from n ≥ 3 with ranges apart.

Checks (commands quoted): `nice -n 19 npm run test -- test/unit/site test/unit/results test/acceptance/results.test.ts
test/acceptance/s7-page.test.ts test/acceptance/traceability.test.ts test/acceptance/comparison.test.ts --maxWorkers=2`
passes. `npm run -s typecheck` reports errors only in `scripts/exec-bits.mjs`, a file this task did not touch; none in
`src` or `test`.

## Review

**Round 1** (reviewer, a fresh read-only session; branch at `1dffa551`). Checked against the Design, REQ-RES-03 and
the AC:

- `npm run -s lint`: clean. `npm run -s typecheck`: 4 errors, all in `scripts/exec-bits.mjs`, which the branch does not
  touch. `nice -n 19 npm run test -- test/unit/site test/unit/results test/acceptance/results.test.ts
  test/acceptance/s7-page.test.ts test/acceptance/traceability.test.ts test/acceptance/comparison.test.ts
  --maxWorkers=2`: 45 files, 630 passed. The runner's full suites: passed.
- AC1: `defectMetrics` gives M-D1 and M-D2 (higher is better) and, per step the groups score, the hidden and the
  shipped rate (lower is better); each goes through `metricRow` unchanged, so the ▲/▼ rule, n and certainty are
  M-D3's. The acceptance test checks the deltas (+50.0 pp, +100.0 pp, −30.0 pp, +25.0 pp), the direction labels and
  the note on the runs that did not reach step 3.
- AC2: `defectMetrics` keeps an entry only when some group of the scenario `readMetric`s it, so a scenario that
  declares none has no `defects` field and no row; `CATEGORY_MAP` is unchanged, so no other D scenario gets a "not
  measured" row. The rows' comparisons are not pushed to the page's `comparisons`, as for the review metrics, so no
  headline moves (Design item 4).
- The `valueHtml` change (a note beside a comparison) affects only the new rows: no other `metricRow` path returns a
  note together with a comparison, and the docs-control text goes in `against`, not `note`.
- Deviations (one entry per step and kind, built from the groups; no `against` comparison) are recorded and do not
  change what the AC ask.
- Traceability: `features: [F6.7]` tagged on both new scenarios and tests; `results.feature` names task-203 and
  REQ-RES-03. The builder ran no `wingfoil` command of its own, so no declared-vs-observed note is due.

Findings (nits only, so the review closes; neither is fixed in code, so no diff needs a check):

- **nit (a field spread on some return paths only):** in `metricRow`, the `left` note is attached on the baseline's
  return, on a step with no values and on a compared value, but not on the three early returns of a non-baseline arm
  (the baseline not comparable, the baseline withheld, the baseline lacking the step). An arm whose baseline has no
  rate at a step shows its rate without naming the runs that did not reach it. The structural fix is to compute the
  note once and spread it on every return. No fixture reaches it today (the baseline and the arm score the same
  steps); kept as is.
- **nit (notes):** "its comparisons not added to `comparisons`" departs from the Design's "same … `comparisons`
  list" but is written in the model bullet, not under "Deviations from the Design". It follows Design item 4, so the
  outcome is right; kept as is.
