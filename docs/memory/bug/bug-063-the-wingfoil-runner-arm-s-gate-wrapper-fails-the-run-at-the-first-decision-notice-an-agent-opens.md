---
id: bug-063-the-wingfoil-runner-arm-s-gate-wrapper-fails-the-run-at-the-first-decision-notice-an-agent-opens
type: bug
title: "The wingfoil-runner arm's gate wrapper fails the run at the first decision notice an agent opens"
status: approved
fixed_by: task-191-fix-bug-063-the-wingfoil-runner-arm-s-wrapper-answers-a-decision-as-the-fixed-approver-answers-a-question
tags: ["runner","wingfoil-runner-arm","v0.4"]
---

## Observed

The same dry run as bug-062 (`results/dry-runs/264`, runner 1.2.11, 2026-12-05): `kanban-delivery.deliver` ended
`blocked` with a decision notice (N-002 in the run's notices, kind `decision`): "Tasks T1–T3 are approved, but no
`src/` implementation, tests or README section exist in the repository. Do you rule that the build step is redone, or
that I implement T1–T3 in this step?". `arms/wingfoil-runner/gate-wrapper.mjs` rules only `gate` items: it left the
decision to the caller ("a decision notice: the fixed approver rules gates only") and exited 3, and the Benchmark's
campaign runner recorded `outcome: failed`, `error: S1 failed at request 1: gate-wrapper.mjs ended with exit 3`.

So one question from an agent ends a step-B run, while in the wingfoil arm (step A) the fixed approver answers what it
is asked by its fixed policy (approver policy v5) and the run goes on. The two arms are not measured under the same
approver.

## Expected

The fixed approver answers a step-B run's decisions as it answers step A's, by the same fixed policy, through the
command the runner hands out for a decision (or the arm records why a kind cannot be answered and the experiment
design says how such a run is scored). A test of `planRulings` covers a waiting.json with a decision item.
