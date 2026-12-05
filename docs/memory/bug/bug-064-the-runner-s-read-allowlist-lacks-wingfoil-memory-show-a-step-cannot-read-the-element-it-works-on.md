---
id: bug-064-the-runner-s-read-allowlist-lacks-wingfoil-memory-show-a-step-cannot-read-the-element-it-works-on
type: bug
title: "The runner's read allowlist lacks wingfoil memory show: a step cannot read the element it works on"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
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
