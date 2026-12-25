---
id: dl-049-runner-1.2.31-for-line-trunk-with-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-through-one-task
type: decision-log
title: "Runner-1.2.31 for line trunk, with the loop that waits and the denies a launched agent no longer reads, through one task"
status: approved
tags: ["governance","runner","permissions","v0.4"]
---

## Context

Line `trunk` runs runner-1.2.30 since task-206 (dl-048). Its adoption sent the runner's coordination three requests:
launched agents read the project's `.claude/settings.json`, whose `ask` rules are refusals there (the resume after an
interrupted run needs `git stash`); the loop ends on a notice that holds the line; ADOPTION.md's push sequence.
Runner-1.2.31 (tag `runner-1.2.31`, 2026-12-22) answers the three, with every new key off by default.

One change is not a key: every Claude Code launch now passes `--setting-sources user`. The project's settings no
longer reach a launched agent, neither the allows nor the **denies**. What a launched agent may do is the runner's own
list, less its denials and `permissions.deny`, plus `permissions.extra`, in `config/runner.yaml`.

[plan-015](../../plans/plan-015-governance-evolution-runner-1.2.31-the-loop-that-waits-and-the-denies-of-a-launched-agent.md) assesses the version for this line and records a probe on a disposable clone.

## Options

1. **Adopt 1.2.31 now, before task-214, with the two keys that keep the loop on and the denies moved.** One stop of the
   line between two tasks; W23's remaining tasks run on the loop that waits.
2. **Adopt after W23.** No stop inside the wave, but the loop ends, or needs the approver's hand, at each notice until
   then.
3. **Stay at 1.2.30.** Launched agents keep the refusal on `git stash`, so an interrupted step cannot resume as the
   runner tells it to.

## Proposal

Option 1 (the approver, 2026-12-23), through [task-216](../task/task-216-runner-1.2.31-for-line-trunk-the-two-patches-their-digest-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-from-the-project-s-settings-dl-049.md), built in the approver's session (dl-048's
exception: it changes the runner itself and the permissions).

1. **The patches.** `from-1.2.30-to-1.2.31.patch` (file sha256 `05808fa3…`), through the approver's `run.mjs
   --update`, and `from-1.2.30-to-1.2.31.machine.patch` (`23dc0e50…`), applied by the approver on the update's branch:
   this repository has the machine files.
2. **The digest.** `sha256:b4a4edcb73c8699b827356abf7c1b18ff65f07dbbbc46ce53f6ba8ed8143a727`.
3. **The loop.** `loop.on_approver: wait` and `loop.on_line_notice: wait`; `max_hours: 8` and the other keys unchanged.
4. **The denies a launched agent no longer reads**, in `permissions.deny`:
   - `Edit` and `Write` under `scripts/runner/`, and `Read` of `runner.local.yaml`, each in the worktree and by absolute
     path;
   - `npm run publish`, with and without `-s`;
   - `git diff` and `git grep` with `--no-index`;
   - `git commit --amend` and `git rebase`: `ask` for a session, denied to a launched agent, as they were in effect;
   - the docker suite in its three forms: it starts containers, and the CI runs it.
   `git stash` stays allowed: the runner asks for it.
5. **The allows a launched agent uses**, in `permissions.extra`: `npx --no-install prettier`, `npx --no-install tsc`,
   `nice -n 19 npx --no-install vitest run`, `gh run view` and `gh run list` (a red CI's log, read-only).
6. **Left off:** the service that restarts the loop at login (`runner-watch@`), installed off; `launch.identity:
   gitconfig`, `launch.wait_for_gates`, `elements.<id>.hold`. Each is a later choice.

`.claude/settings.json` does not change: it stays the sessions' file.

## Consequences

- **The loop** ends at `max_hours`, `--max-steps`, the stop file or a signal, when nothing is left to do, and on a run
  that stops on the home or the configuration (exit 2 or 3). A notice that holds the line, a halt and a gate make it
  wait, and it goes on when they are closed.
- **Two lists to keep.** A deny added to `.claude/settings.json` does not reach the launched agents: whoever adds one
  asks whether `config/runner.yaml` needs it too. A test pins the runner's list.
- **Known limit.** A deny on a tool does not stop a Bash command that reads or writes the same file (ADOPTION.md).
- **The signature check** (the coordination's command, version 1.2) found 29 commits of 200 on `main` since 2026-12-22
  without the pair: `memory submit` and park commits written by the CLI in a launched step. History is not rewritten;
  the finding goes to the runner's coordination.
- **Later updates** still go through `governance-evolution` and one task.
