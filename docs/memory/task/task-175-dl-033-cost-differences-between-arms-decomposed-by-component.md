---
id: task-175-dl-033-cost-differences-between-arms-decomposed-by-component
type: task
title: "dl-033: cost differences between arms decomposed by component"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-SCO-13, REQ-NFR-06]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["costs","results","dl-033","v0.4"]
---

## Context

[dl-033](../decision-log/dl-033-cost-differences-between-arms-decomposed-by-component-base-and-scenario-specific.md), approved; placed in W21 by the approver (2026-11-23) to read the next campaign's costs:
the difference between arms split into a base component and a scenario-specific one. The Determinism Index's *P*
read from the workflow (the WingFoil maintainer's point of 2026-10-24) is weighed here as a metric candidate.

**Done** means: each arm's cost difference by component, from the runs' own records, is written per execution in
`cost-components.json`; task-184 shows it on the site.

## Acceptance criteria

1. The decomposition as dl-033 states it, computed from the run records by a tested module (red first).
2. `bench cost-components` writes it beside the aggregate (`cost-components.json`), and a committed v0.3 execution
   under `results/` is re-read with it (characterization: `run.json`, `score.json` and `aggregate.json` unchanged).
   The results and the method page that show it are task-184's (the approver's ruling on N-052, 2026-11-30).
3. *P*: kept as a candidate with its reason, or added as a metric through the experiment design.
3a. From the runs' usage records, per step: the prompt-cache hit rate, and the share of input tokens spent reading the
   arm's rules and decisions where the records tell it apart; a step's cache rate far below its arm's is flagged
   ([plan-006](../../plans/plan-006-release-v0.4.md)'s external-benchmarks triage, row 6; imec's broken-cache build,
   grade B, in [X_external-benchmarks-2026-11-25.md](../../01_vision/X_external-benchmarks-2026-11-25.md), re-read
   at its source before the method page cites it). Red first, against a fixture with a low-cache step.
4. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

Plan (red first at each step; code in the task's worktree):

1. **Module** `src/scoring/cost-components.ts` (next to `src/scoring/cost.ts`, which holds the run's token and cost
   figures): attributes a run's cost to dl-033's catalogue (fixed context, setup, exploration, the work, process
   recording, gates and approvals, recovery) from the run's records; what a record cannot place is reported as
   `unattributed`, never spread. Each component carries its per-arm base or specific label, written before the runs.
2. **Comparison**: for two arms, the total ratio plus per-component differences, base apart from specific, the base
   estimated from the scenarios whose specific components are absent or small; the docs controls' fixed context is
   reported on its own (dl-033 point 5).
3. **Per-step cache figures** (criterion 3a): cache hit rate per step, the share of input tokens reading rules and
   decisions where records tell it apart, a step far below its arm's rate flagged; fixture with a low-cache step first.
   The imec source is re-read at its origin before the method page cites it.
4. **Presentation**: `src/results` and `src/site` show the decomposition; the method page and experiment design
   §4.2/§4.6 and the REQ-SCO/REQ-RES wording are amended; a v0.3 execution is re-read as a characterization test
   (no published figure changes).
5. ***P*** (Determinism Index): decided in the experiment design, as candidate with its reason or as a metric.
6. Checks as in the acceptance criteria.

## Execution notes

Build step, 2026-11-30 (branch `task/task-175-…`):

- **Done (criteria 1, 3, 3a):** `src/scoring/cost-components.ts` with `test/unit/scoring/cost-components.test.ts`
  (8 tests, red first): the catalogue, `attributeCost` (unplaced cost is `unattributed`; over-attribution flagged),
  `compareComponents` (total ratio, per-component differences, base apart from specific, each arm's fixed context),
  `stepCacheFigures` (hit rate per step, rules share where given, a step below half its arm's rate flagged; fixture
  with a low-cache step). Docs: experiment design 1.15 (§4.2 M-K5 and cache figures; §4.5 *P* decided as a candidate,
  with its reason) and requirements 1.62. The docs tests pass.
- The imec claim is only referenced in the design, not asserted: grade B, from the vision's source note.

Resume after the park (review of 2026-11-30), same day, branch `task/task-175-…`:

- **Finding 2 (points 3 and 4 as inputs):** `src/scoring/attribution.ts` builds the `Attribution` from a step's
  transcript, one reader per agent format (`claude-code` stream-json, `codex` exec JSON, whose turn usage is a running
  total): a step's recorded cost is apportioned over its messages by token weight, placed by `classifyCall` (what each
  tool call did; a failed call is recovery); a step with no transcript, or an agent with no reader, stays
  `unattributed`. `estimateBase` (in `cost-components.ts`) is the cross-scenario base: the median of the base
  differences of the scenarios whose specific components are at most 10 % of the pair's cost, none qualifying giving
  no estimate. Both tested red first against inline fixtures (`attribution.test.ts`, `cost-components.test.ts`).
- **Finding 3 (per-arm data as shared):** `compareComponents` takes labels keyed by arm and returns a `Result`: each
  arm is summed by its own labels, the comparison carries both arms' labels, and two arms of one name, or an arm
  with no labels, are refused. `armLabels` (`execution-components.ts`) holds the per-arm labels, written before the
  runs.
- **Criterion 2, the display:** `componentsOfExecution` / `bench cost-components <campaign>/<n>` write
  `cost-components.json` beside the aggregate (a file of its own: transcripts are git-ignored, so it cannot be part
  of the aggregate, which is read from committed records only); `src/site/cost-components.ts` reads it and builds
  `cost-components.html`, linked from the landing page; the method page has a "Cost by component" statement.
  Scenarios `@F4.3` (two) in `scoring.feature` 1.1, with tests in `test/acceptance/`.
- **Characterization:** `test/unit/cli/cost-components.test.ts` and the `@F4.3` acceptance test run the command on
  a scored execution (real `score.json` and `aggregate.json` from the scorer) and check that every `run.json`,
  `score.json` and `aggregate.json` is byte for byte unchanged. It is a scored fixture execution, **not a committed
  v0.3 execution**: the committed executions' transcripts are git-ignored, so on them every step would read
  `unattributed` and the characterization would prove less.
- **Finding 4 (spec amended ahead of the code):** requirements 1.62 no longer carries a "Not yet" list; it states what
  is delivered (REQ-SCO-13, REQ-CLI, REQ-RES-02, REQ-NFR-06) in the change that delivers it.
- **Checks:** `npm run pre-review -- main`: markdown, prettier, eslint, tsc and the related unit tests green; its last
  stage, `test:bin`, is red on one test, `test/bin/bench.test.ts` "W5's Ends with: a campaign refuses to start above
  the ceiling", which fails on "no campaign element … names campaigns/c.yaml": the fixture gap
  bug-056 / task-182 file, not this change (nothing here touches the campaign gate). The full suites
  (`scripts/full-suites.sh`) are not run: they wait for the approver's go. The independent review (dl-020) is the
  next step, not done here.
- **Not done, and why:** the imec source (`aistack.imec-int.com/blog/harness-cost`) was **not re-read at its origin**:
  the headless run's fetch was refused. No page of the site cites it and the design says so, so the criterion's
  condition ("before the method page cites it") holds, but the re-read is still owed before any page does; this step
  adds no element, so it stays here. *P* stays a candidate (experiment design 1.15 §4.5).

**The approver's ruling on N-052 (2026-11-30), after review round 2's park:**

- **Findings 1-3 are fixed in this task**, with the reviewer's structural solutions:
  1. "opens a session" read from the transcript (Claude Code's `system/init`, Codex's `thread.started`), not from a
     step's position, so every step's first input is fixed context; red first on a two-step fixture, and the test
     "first step is the first reached one" corrected;
  2. `stepCacheFigures` called from `componentsOfExecution`, its per-step figures and low-cache flag written to
     `cost-components.json` and tested at execution level with a low-cache step; `rules_share` gets a transcript
     reader (reads of the arm's rules and decisions paths), or is always null with the reason stated;
  3. criterion 2's characterization on a committed v0.3 execution under `results/` (for example
     `results/1f70fcaf2ec2/1/`): every step reading `unattributed` there is expected, and the test proves that
     `run.json`, `score.json` and `aggregate.json` stay unchanged.
- **Finding 4 (size): split, not waived.** The presentation moves to task-184, which needs this task. Remove from this
  branch what commit `7f142b10` added for the site: `src/site/cost-components.ts`, the `cost-components.html` page and
  landing link in `src/site/build.ts` and `src/site/render.ts`, the method page's statement in `src/site/method.ts`,
  `test/unit/site/cost-components.test.ts`, and the site's part of `test/acceptance/results.test.ts`. The
  specification and experiment-design text that describes the site page moves with it (amended in task-184's
  change); what this task delivers keeps its text. The imec re-read belongs to task-184's method page.

Resume after review round 2 (2026-11-30), branch `task/task-175-…`:

- **Finding 1 (session boundary):** `opensSession` reads it from the transcript (`system/init`, `thread.started`);
  `attributeRun` no longer carries a "first step" flag, so every step's first input is fixed context. Red first on a
  two-step run; "first step is the first reached one" replaced. A transcript with no session start places no fixed
  context. Found on the way and fixed: transcripts were read from `steps/1/`, the runner writes `steps/01/`, so no real
  execution's transcripts would have been found (the earlier fixtures shared the mistake); now `padStart(2, '0')`.
- **Finding 2 (cache figures):** `componentsOfExecution` calls `stepCacheFigures` per run and writes `cache` (per step:
  hit rate, flag) to `cost-components.json`, tested at execution level with a low-cache step. `rules_share` is always
  `null` and `cache_notes` says why: the usage records give tokens per message, not per file read, and an estimate
  from file sizes would be invented. Flagged against the run's own rate (spec and design say "its run's").
- **Finding 3 (criterion 2):** the characterization now runs on the committed v0.3 execution `results/1f70fcaf2ec2/1`
  (its aggregate and each run's `run.json`, `score.json` copied to a temp folder): every step reads `unattributed`,
  and the three files are byte for byte unchanged after `cost-components.json` is written.
- **Finding 4 (size), per the approver's ruling:** the site page, landing link, method statement, their tests, the
  `@F4.3` site scenario and the REQ-RES-02 text are removed (the site files are as at the merge-base). The diff is
  still about 1,990 lines (most of it tests), 17 files, against the 1,200 guide: the presentation split is what the
  ruling asked for; no further split was made.
- **Checks:** lint (eslint, prettier) and typecheck green; 312 unit tests (scoring, docs, cli main) and the 75 of the
  five touched files, incl. `test/acceptance/scoring.test.ts`, pass. `test:bin`'s bug-056/task-182 red and the full
  suites are not run here. The imec re-read stays owed to task-184.
