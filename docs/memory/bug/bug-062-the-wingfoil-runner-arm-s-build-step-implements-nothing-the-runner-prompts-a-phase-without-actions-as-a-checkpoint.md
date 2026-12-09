---
id: bug-062-the-wingfoil-runner-arm-s-build-step-implements-nothing-the-runner-prompts-a-phase-without-actions-as-a-checkpoint
type: bug
title: "The wingfoil-runner arm's build step implements nothing: the runner prompts a phase without actions as a checkpoint"
status: approved
fixed_by: task-193-the-wingfoil-runner-arm-pinned-to-runner-1.2.16-and-its-s1-dry-run-again-fixes-bug-062-and-bug-064
tags: ["runner","wingfoil-runner-arm","v0.4"]
---

## Observed

task-187's consented real-agent dry run of S1@1.1 in the wingfoil-runner arm (N-093, run by the approver on
2026-12-05, `results/dry-runs/264` in the approver's checkout, not tracked), with the runner at 1.2.11:

- The runner launched, for request 1 on instance `sw-life-cycle-1-plan`: `sw-life-cycle.inception`,
  `sw-life-cycle.specification`, `kanban-delivery.plan` (the product-owner wrote and submitted T1–T3), then
  `kanban-delivery.build`, whose developer wrote nothing (512 output tokens, `result: completed`). Its final answer:
  "This step is a checkpoint with no actions, so there was no work for me to do."
- The cause: S1's project is WingFoil 0.3.2's Kanban scaffold, whose `kanban-delivery.build` phase has a description
  ("Implement the work test-first (TDD).") and no `actions`. The runner's prompt (`scripts/runner/lib.mjs`, the
  `Actions:` line, the same at 1.2.11 and 1.2.13) writes `Actions: none (a checkpoint).` for a phase without actions
  and does not give the phase's description, so the agent reads the step as having nothing to do.
- What followed: the review gate approved T1–T3 with no implementation (the fixed approver approves every gate), and
  `kanban-delivery.deliver` found nothing to integrate and asked a decision (N-002 in the run's notices), which ended
  the run (bug-063). The run scores `failed` at request 1 at 0.40 EUR.

The wingfoil arm (step A) runs the same phase from WingFoil's own `workflow next`, where the agent implements T1–T3.

## Expected

A step-B run of S1 implements the requests: a phase without actions is not presented as "nothing to do". Either the
runner's prompt gives the phase's description and does not call a phase with a role and no actions a checkpoint, or
the arm gives S1's scaffold what the runner needs. Where the fix belongs (the runner's files, maintained by the
runner's maintainer, or the arm) is the fixing task's to decide; a regression test reproduces the prompt for S1's
`kanban-delivery.build`.
