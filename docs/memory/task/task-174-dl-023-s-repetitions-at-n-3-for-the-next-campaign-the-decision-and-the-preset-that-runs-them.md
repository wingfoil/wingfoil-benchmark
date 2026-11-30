---
id: task-174-dl-023-s-repetitions-at-n-3-for-the-next-campaign-the-decision-and-the-preset-that-runs-them
type: task
title: "dl-023's repetitions at n = 3 for the next campaign: the decision and the preset that runs them"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-SCO-07, REQ-CLI-13]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["campaign","repetitions","dl-023","v0.4"]
---

## Context

[dl-023](../decision-log/dl-023-three-repetitions-per-scenario-and-arm-run-as-campaigns-of-their-own-from-a-preset.md) planned three repetitions per scenario and arm, as campaigns of their own from a preset;
they never ran in v0.3, so its results stay preliminary (n = 1 on S2, S3, S8 and the Haiku slice; [rel-v0-3](../release/rel-v0-3.md),
"What to change" 7). The approver's decision of 2026-11-22: decided before the next campaign, and [plan-006](../../plans/plan-006-release-v0.4.md)
reads every group at n = 3 in the reference campaign. Placed before the campaign's estimate.

**Done** means: the way the reference campaign reaches n = 3 is decided by the approver and can be run.

## Acceptance criteria

1. A decision-log: n = 3 through repetition campaigns of the same key or through a preset that runs them;
   how results group the repetitions; the variance rule (bug-030) at n = 3; the cost's upper bound.
2. Red first: the preset (or the campaign option) produces the three repetitions with distinct execution ids and the
   same pins; a dry run lists them and their estimate.
3. The results pages read a group at n = 3 (characterization against a fixture of three runs).
3a. With the mean, each group also reports the checks passed in every one of its runs (pass^k), and S8 the share of
   runs that kept every rule, next to its per-check share ([plan-006](../../plans/plan-006-release-v0.4.md)'s
   external-benchmarks triage, row 5; the Harness Leaderboard's 51.4% against 33.0% and OctoBench's CSR against ISR
   in [X_external-benchmarks-2026-11-25.md](../../01_vision/X_external-benchmarks-2026-11-25.md), re-read at their
   sources before the method page cites them). Red first: a fixture of three runs where one check fails once.
4. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

[dl-040](../decision-log/dl-040-n-3-for-the-v0.4-reference-campaign-through-repetition-campaigns-of-the-same-key-run-from-the-repetitions-preset.md)
(approved, N-049): repetition campaigns of the same key from the `repetitions` preset, the min–max non-overlap variance
rule (already in `certaintyOf`), pass^k beside the mean. The joining rule is `aggregateJoined(executionDirs)`
(`src/results/aggregate.ts`): runs of several executions grouped by scenario version, arm, model and harness commit;
`n` counts the joined runs. `Group.metrics.pass_k` holds `checks[{id, step, all_passed}]` and `runs_all_checks`
(runs whose every check step passed, of the runs scored with checks). The estimate comes from the dry run, not from
dl-040's bound.

## Execution notes

- Red first: `test/unit/results/repetitions.test.ts` (6 of 7 failed), then green; `test/unit/results/` 254 pass and
  `test/unit/campaign/presets.test.ts` 24 pass. REQ-RES-03's 1.61 amendment already states the joining rule.
- Park review (2026-11-30), answered:
  - Join key: one `JoinPins` record per run (`src/results/aggregate.ts`): scenario version, arm digest and effort
    from the run's execution `campaign.yaml` (`arm_digests`, `agent.effort`), harness commit from `run.json` for an
    arm the campaign pins a harness for, model. A run that lacks a pin its key needs is refused, naming the run and
    the pin; nothing defaults to `''`. Runs do record these pins (in the campaign file), so dl-040 needs no amendment.
  - Pages: `bench score <exec> --join <campaign>/<n>…` aggregates the execution with its repetition campaigns
    (`joined` in `aggregate.json`); the site reads runs of any campaign (a joined run's page path keeps its campaign
    and execution) and shows n over the joined runs, and pass^k per scenario (S8: "kept every rule").
  - AC2: `campaign.feature` scenario "A repetition campaign run three times…" (three executions, one
    `campaign.yaml`, dry run and estimate). AC3, AC3a: four `results.feature` scenarios, their tests in
    `test/acceptance/results.test.ts`; the failing-once fixture is in `test/unit/results/repetitions.test.ts`.
    REQ-RES-03's 1.61 amendment states `--join`, the refusal and pass^k.
  - AC4: `npm run pre-review -- main`: prettier, eslint, tsc and the touched tests (196 + 35) passed; its
    related-tests stage was still running when this was written. The independent review (dl-020) was not run by the
    developer step: it is the review phase's. The full suites run on the approver's go. No follow-up element is
    claimed.
