---
id: bug-064-the-runner-s-read-allowlist-lacks-wingfoil-memory-show-a-step-cannot-read-the-element-it-works-on
type: bug
title: "The runner's read allowlist lacks wingfoil memory show: a step cannot read the element it works on"
status: approved
fixed_by: task-193-the-wingfoil-runner-arm-pinned-to-runner-1.2.16-and-its-s1-dry-run-again-fixes-bug-062-and-bug-064
tags: ["runner","wingfoil-runner-arm","v0.4"]
---

## Observed

The same dry run as bug-062 (`results/dry-runs/264`, runner 1.2.11, 2026-12-05). The developer of
`kanban-delivery.build` ran `git status --short; wingfoil memory show plan:sw-life-cycle-1-plan`: the command needed
an approval that a headless step cannot get, and the step went on without reading the plan. `wingfoil memory show` is
not in the runner's read verbs (`WF_READ` in `scripts/runner/lib.mjs`: `workflow next|status|show|list`,
`memory search|history`, `directives list`, `agent list|show`), the same at 1.2.13; `git status` is allowed. Its next
try, `git -C /workspace status --short`, was denied by the runner's own deny list (`Bash(git -C:*)`, by design: git
outside the worktree).

The denials did not cause bug-062 (the agent had already read the step as a checkpoint), but a step that cannot run
`memory show` cannot read the element it works on through the CLI, which WingFoil's directives tell it to use.

## Expected

`memory show` is a read verb of every role in the runner's allowlist, beside `memory search` and `memory history`, with
a test of `permissionArgs`. The fix is in the runner's files (its maintainer's); the Benchmark's pinned runner takes it
at its next adoption.

## Notes

- 2026-12-08, the runner's maintainer: `wingfoil memory show` exists only from WingFoil 0.4. WingFoil 0.3.2, the
  Benchmark's pin and the dry run's, has no such command: the agent wrote it on its own. With the allowlist fixed, a
  step on 0.3.2 gets "unknown command" instead of a permission refusal that stopped the whole compound command. The
  fix (`memory show` in `WF_READ` for every role, with a `permissionArgs` test that accepts its absence only for a CLI
  older than 0.4.0) goes into runner 1.2.15, not tagged when this note was written. The Benchmark takes it when it
  adopts 1.2.15.
