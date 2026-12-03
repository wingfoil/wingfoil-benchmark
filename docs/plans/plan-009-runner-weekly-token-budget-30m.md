---
id: plan-009-runner-weekly-token-budget-30m
type: plan
title: "governance-evolution — the runner's weekly token budget at 30M"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","v0.4"]
---

## Context

This is the third `governance-evolution` run of this repository. The first two moved the external workflow runner
to a new version ([plan-007](plan-007-governance-evolution-runner-1.2.6.md),
[plan-008](plan-008-governance-evolution-runner-1.2.11.md)). This one changes one value of `config/runner.yaml`.

On 2026-12-03 the runner opened N-086, a budget notice: "the weekly token budget is spent (20305688 of 20000000
weighted tokens, 2026-W49)". Its unblock is "wait for the next week, or raise lines.trunk.weekly_token_budget in
config/runner.yaml (governance-evolution, on the trunk)". The runner launches nothing on the line until 2026-12-07,
when the ISO week changes. task-185, W21's closing task, waits for one start step that fixes a requirement's text
(N-085's ruling).

The approver chose to raise the budget to 30000000 on 2026-12-03.

### Assessment

**Where the value comes from.** task-177 needed a positive `weekly_token_budget` for the runner's doctor before any
pilot task had run. On 2026-11-24 the approver chose a provisional 20000000, "set from the pilot's first task". The
`config/runner.yaml` comment still says so. The value was never revisited.

**What a week costs now.** W49 is the first week the line ran at its full pace on runner-1.2.11:
- task-184's done;
- task-173's review rounds 1 to 5 and its done;
- task-185's start, two build runs and two review rounds.

The runner's journal, which exists only from the move to 1.2.11 on 2026-12-02, holds about 3.8M weighted tokens for
task-173 and 3.6M for task-185. One task of W21's size costs 3.5M to 4M, so 20M covers about five such tasks a week.
The line spent it by Thursday.

**The other limit.** The account's weekly plan limit, shared with every other session and with the UI's runner line,
was at 59% on 2026-12-03, with its reset on 2026-12-04. The runner's budget is the narrower of the two. It is also
the only one the runner can read before a launch.

**The change.** `lines.trunk.weekly_token_budget: 30000000` in `config/runner.yaml`, with its comment saying that it
is the approver's value of 2026-12-03, from W49's spend. Nothing else changes: the runner's version, the per-role
tools, the loop and the limits stay as they are.

**What it costs.** The line can spend half as much again in a week before it stops. At W49's pace, that is two or
three more tasks a week.

**Who carries it.** `config/runner.yaml` decides what runs, and the runner's agents may not write it. So the task is
built in a session, with the line stopped by the budget notice until it is merged and pushed.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | a decision-log: the budget at 30000000 through one task |
| 3 | approve | approver | the ruling on the decision-log; a reject goes back to step 2 |
| 4 | apply | facilitator | the task, built in a session: the value, its comment, a guard in `test/unit/docs/runner-config.test.ts`, the full suites, the home's doctor |

## Handoff

- **The approver:**
  - the decision-log's ruling;
  - the task's triage, review and approve gates;
  - the push, and the home's update after the merge;
  - N-086's close and the loop's restart.
- **The agent alone:** the assessment, the decision-log, and the task's build on a task branch.
- **Done when:**
  - `config/runner.yaml` on `origin/main` reads `weekly_token_budget: 30000000`;
  - the full suites are green;
  - from the home, the runner's doctor answers `ok`.
