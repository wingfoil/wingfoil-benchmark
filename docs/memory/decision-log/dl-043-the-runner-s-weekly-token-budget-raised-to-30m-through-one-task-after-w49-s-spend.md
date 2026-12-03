---
id: dl-043-the-runner-s-weekly-token-budget-raised-to-30m-through-one-task-after-w49-s-spend
type: decision-log
title: "The runner's weekly token budget raised to 30M through one task, after W49's spend"
status: approved
tags: ["governance","runner","v0.4"]
---

## Context

The external workflow runner's line `trunk` has a weekly budget of weighted tokens:
`lines.trunk.weekly_token_budget` in `config/runner.yaml`. When the budget is spent, the runner launches nothing more
on the line until the ISO week changes.

The value, 20000000, is the approver's provisional choice of 2026-11-24 (task-177). It was taken before any pilot task
had run, "to be replaced after the pilot's first task", and was never revisited.

On 2026-12-03 the runner opened N-086: "the weekly token budget is spent (20305688 of 20000000 weighted tokens,
2026-W49)". The line stopped on a Thursday. task-185, W21's closing task, was waiting for one start step.
[plan-009](../../plans/plan-009-runner-weekly-token-budget-30m.md) assesses the change. One task of W21's size costs
3.5M to 4M weighted tokens, so 20M is about five such tasks a week.

## Options

1. **Raise the budget to 30000000 through one task, built in a session.** This is the approver's choice of
   2026-12-03.
2. **Keep 20000000 and wait for 2026-12-07.** The line stops for three and a half days. At W49's pace it would stop
   each week before the week ends.
3. **A higher value, such as 40000000.** The line would then stop less often, but it could spend about a third of the
   account's weekly plan limit on its own. That limit is shared with every other session and with the UI's runner line.

## Proposal

Option 1:
- `lines.trunk.weekly_token_budget: 30000000`, with the comment updated: the approver's value of 2026-12-03, from
  W49's spend, replacing the provisional one of 2026-11-24.
- `test/unit/docs/runner-config.test.ts` pins the value, so that a change of the budget is a reviewed change.
- Built in a session, since `config/runner.yaml` is outside every runner role's allowlist. It goes through review, the
  full suites and the approver's gates, and the home is updated after the push. N-086 is closed by the approver once
  the home reads the new value.

## Consequences

- The line can spend half as much again in a week before it stops.
- The account's weekly plan limit stays the outer bound. The runner does not read it, so the approver's schedule
  (weekly resets, other sessions) still decides when a long run is started.
- A later change of the budget goes through `governance-evolution` and one task, like this one. Its evidence is the
  runner's journal (`journal.mjs`), which holds each launch's weighted tokens from runner-1.2.11 on.
