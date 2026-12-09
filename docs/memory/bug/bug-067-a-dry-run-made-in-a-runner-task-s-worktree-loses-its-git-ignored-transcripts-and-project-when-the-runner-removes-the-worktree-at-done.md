---
id: bug-067-a-dry-run-made-in-a-runner-task-s-worktree-loses-its-git-ignored-transcripts-and-project-when-the-runner-removes-the-worktree-at-done
type: bug
title: "A dry run made in a runner task's worktree loses its git-ignored transcripts and project when the runner removes the worktree at done"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["wingfoil-runner-arm","runner","dry-run","v0.4"]
---

## Observed

task-193's dry run 265 (N-099, 2026-12-09) was made by the approver from the runner's worktree of task-193, so that the
runner's build step could read it (the session's proposal). Two runner actions on that worktree then removed parts of
the run:

1. **The resume after N-099 stashed the records.** On resuming the interrupted build step the runner set the worktree's
   untracked files aside (`git stash push -u`, "wingfoil-runner interrupted 2026-12-09T11:23:17.746Z"), so
   `results/dry-runs/265/` kept only its git-ignored transcripts. The session restored the records from the stash's
   untracked tree and committed them on the task's branch (`1b255fc9`). The stash entry is still on the stack.
2. **The done step removed the worktree.** After task-193's merge the runner removed its worktree, and the git-ignored
   files went with it: the five `results/dry-runs/265/…/steps/NN/transcript.jsonl` (`.gitignore`:
   `results/**/transcript.jsonl`) and the run's project under `runs/dry-runs/265/` (`.gitignore`: `/runs/`), with its
   git history. No other copy exists.

What survives is tracked: `dry-run.yaml`, `run.json`, the steps' `launches.json`, `commits.json`, `diff.patch` and
`usage.json`, and the v0.4 ledger line. What is lost: the transcripts that `bench transcripts pack` and a later
reading need (bug-066's counts were read before the loss), and the project the review checked for the diff stat.

## Expected

A dry run's git-ignored evidence outlives the worktree it was made in: either the run is made in a checkout the runner
does not stash or remove (the approver's main checkout, as for run 264), and the task reads it from there, or the
task copies the ignored evidence to a kept place before done.

Class: a runner worktree is disposable (stash on resume, removal at done), while a dry run's transcripts are evidence.
Never make a real-agent run inside a runner task's worktree.
