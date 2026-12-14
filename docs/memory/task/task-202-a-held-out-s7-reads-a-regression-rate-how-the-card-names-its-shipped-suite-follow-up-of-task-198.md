---
id: task-202-a-held-out-s7-reads-a-regression-rate-how-the-card-names-its-shipped-suite-follow-up-of-task-198
type: task
title: "A held-out S7 reads a regression rate: how the card names its shipped suite (follow-up of task-198)"
status: pending
release: v0.4
wave: W22
features: [F6.7]
acceptance: [scoring.feature, scenarios.feature]
requirements: [REQ-FMT-04, REQ-SCO-17]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

Found in review round 1 of
[task-198](task-198-s7-s-metrics-the-regression-rate-per-step-m-d1-and-m-d2-req-sco-17-req-sco-19.md). A card
(`cardSchema.oracle`) declares `defects` and `non_defects` by id but no `shipped`: the shipped suite's directory is a
seed path, which a public card must not hold (requirements 1.70 (a)). So a `holdout: full` version of S7 reads M-D1,
M-D2 and M-D3 but **no regression rate** (`score.json` has no `regression`). That contradicts
[task-200](task-200-s7-legacy-refactoring-1.0-its-page-its-public-card-and-its-held-out-seed-and-tests-f6.7.md)'s AC2
(the card holds `shipped`) and AC4 (zero regressions, hidden and shipped), and task-198's Done line for a held-out S7.

**Done** means: a full hold-out version's run, scored, stores the regression rate per step and the two flags, and the
public score names no seed path.

## Acceptance criteria

1. **The card says that a shipped suite exists, and the hold-out says where.** Either `shipped` on the card as a
   flag (no path), with its directory a layout entry of the hold-out's seed, or the shipped suite held as a held-out
   file set. The choice is made in Design. Red-first (`scenarios.feature`: a card with a path is refused; one without
   loads).
2. **The regression rate of a full hold-out version** is scored from the seed's copy of the shipped suite and stored
   as for a public version; `shipped_changed` stays a count. Red-first (`scoring.feature`, on the HX fixture).
3. **task-200's AC2 and AC4** are amended to name this task's choice. Characterization (a document).

## Design

Open. The two routes of AC1 are weighed against `HELD_OUT_LAYOUT` (task-197) and the leak scan (REQ-FMT-08): a shipped
suite is tests the agent can read in the seed, so it is not a leak; its path is.

## Execution notes

<!-- What happened while building. -->
