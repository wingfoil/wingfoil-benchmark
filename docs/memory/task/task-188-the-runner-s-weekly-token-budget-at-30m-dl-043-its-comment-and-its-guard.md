---
id: task-188-the-runner-s-weekly-token-budget-at-30m-dl-043-its-comment-and-its-guard
type: task
title: "The runner's weekly token budget at 30M (dl-043), its comment and its guard"
status: done
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of [plan-009](../../plans/plan-009-runner-weekly-token-budget-30m.md), which carries
[dl-043](../decision-log/dl-043-the-runner-s-weekly-token-budget-raised-to-30m-through-one-task-after-w49-s-spend.md).

On 2026-12-03 the runner stopped the line with N-086: the weekly budget of 20000000 weighted tokens was spent in
2026-W49. That value is the provisional one of 2026-11-24 (task-177). The approver chose 30000000 on 2026-12-03.

`config/runner.yaml` decides what runs, and no runner role may write it, so this task is built in a session, like
task-180 and task-183. **Done** means: the home's runner reads the new budget, and N-086 can be closed.

## Acceptance criteria

1. `lines.trunk.weekly_token_budget` is `30000000`. Its comment names the approver's choice of 2026-12-03 and W49's
   spend, in place of "provisional… set from the pilot's first task" (red first: the config test).
2. `test/unit/docs/runner-config.test.ts` pins the value, so that a change of the budget is a red test until it goes
   through review (red first).
3. The full suites are green on the branch at its final HEAD, and the log is named in the Review notes.
4. After the merge and the push, the home's runner doctor answers `ok`, and its dry run shows no budget notice for the
   line (observation, recorded in the notes; the home's update and N-086's close are the approver's).

## Design

- One value and its comment in `config/runner.yaml`, under `lines.trunk`. Nothing else in the file changes.
- One test in `runner-config.test.ts`, beside the ones that pin the launch keys, the per-role tools and the loop.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Build, 2026-12-03 (the approver's session, as task-180 and task-183).** Red first: `046eeaa1` pins
`lines.trunk.weekly_token_budget` at `30000000` in `test/unit/docs/runner-config.test.ts`; `bf5eb70b` sets the value
and its comment in `config/runner.yaml`. `npx vitest run test/unit/docs/runner-config.test.ts`, at `046eeaa1`:
`Tests  1 failed | 13 passed (14)`; at `bf5eb70b`: `Tests  14 passed (14)`. Prettier is clean on both files.
No other file names the line's budget: a grep for `20000000` finds only the campaigns' `step_tokens` caps, a different
key. Nothing was launched and nothing spent.

Commands: `wingfoil workflow start governance-evolution --title …` added plan-009 and refused to submit it ("missing
required field on submit: workflow, phase"), as F-051 records; the fields were filled by hand and `memory submit`
passed. `workflow finalize --step governance-evolution.assess`, `memory add --type decision-log --workflow … --step
governance-evolution.propose` and `memory add --type task` behaved as declared.

**Review, 2026-12-03 (an independent read-only agent, in a temporary clone, at `e67337c7`): accepted.** One should-fix,
the figures above typed with no command (rule 3), fixed by quoting it. Two nits, both fixed: a blank line at the
file's end, and the config comment that had dropped why the key cannot be removed ("the runner refuses a line without
one"), now kept.

## Review notes

- **Full suites, 2026-12-03, at `28f4b14a` (the final code and config HEAD):** `scripts/full-suites.sh
  task/task-188-runner-budget-30m` with `BENCH_WINGFOIL_REPO` set: `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0`
  (log `.cache/full-suites/2026-12-03/task_task-188-runner-budget-30m-28f4b14a-131052.txt`); `full-suites-gate.sh`
  green at `28f4b14a`. The commit adding these notes changes this file only, so the gate reads its line at `28f4b14a`.
- A first run at `e67337c7` was stopped before its end, since the review's nit changed `config/runner.yaml`.
- **AC4, observed 2026-12-03 after the merge (`163e285a`) and the push:** the home pulled to `0561056f` and reads
  `weekly_token_budget: 30000000`; its doctor answered `ok`, and the approver closed N-086 at 14:29Z. The loop restarted
  at 14:30Z with no budget notice, opened N-087 (this task's real-agent-check gate, left open until W21's end like the
  wave's other ones) and launched `work-item.start` of task-185 at once.
