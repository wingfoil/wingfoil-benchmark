---
id: dl-050-runner-1.2.32-for-line-trunk-with-the-approver-s-verbs-denied-in-every-npm-form-through-one-task
type: decision-log
title: "Runner-1.2.32 for line trunk, with the approver's verbs denied in every npm form, through one task"
status: approved
tags: ["governance","runner","permissions","v0.4"]
---

## Context

Line `trunk` runs runner-1.2.31 since task-216
([dl-049](dl-049-runner-1.2.31-for-line-trunk-with-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-through-one-task.md)).
Runner-1.2.32 (tag `runner-1.2.32`, 2026-12-23) corrects defects of 1.2.31 that touch this line: a red amendment never
launched, a loop that ended after a step closed by hand, and three of the approver's verbs (`memory amend`,
`memory deprecate`, `workflow rekey`) that the runner did not refuse to a launched agent. Its new keys are off by
default.

[plan-016](../../plans/plan-016-governance-evolution-runner-1.2.32-and-the-approver-s-verbs-denied-in-every-npm-form.md)
assesses the version for this line. It found two forms that the runner still leaves open to a launched agent: the
approver's verbs through `npm run wingfoil <verb>` without `--`, and `git commit` with `--amend` after another option,
which task-216's review had left for the approver.

## Options

1. **Adopt 1.2.32 now, with the two gaps closed in `config/runner.yaml`.** The loop is off already, so the line is not
   stopped for it.
2. **Adopt 1.2.32 as it is.** The two gaps stay open until 1.2.33 for the first, and with no date for the second.
3. **Wait for 1.2.33.** It has no date. The loop would restart on 1.2.31, with its defects, or stay off.

## Proposal

Option 1, through [task-223](../task/task-223-runner-1.2.32-for-line-trunk-the-patch-its-digest-and-the-denies-it-leaves-to-us-dl-050.md),
built in the approver's session (dl-048's exception: it changes the runner itself and the permissions).

1. **The patch.** `from-1.2.31-to-1.2.32.patch` (file sha256
   `d787d292d9f73bb2063a208bfa498e6d5a9639a735c16ab63a5a889a52c831cc`), through the approver's `run.mjs --update`.
2. **The digest.** `sha256:e596a3cd3275bc4620714d5862f2ec5718aff62d680ea6705b41a729118f3c5b`.
3. **`git commit --amend` in any position.** `Bash(git commit *--am*)` takes the place of `Bash(git commit --amend*)` in
   `permissions.deny`. git takes `--am`, `--ame` and `--amen` for `--amend`.
4. **The approver's verbs without `--`.** `permissions.deny` gains one rule per verb the runner forbids, in the form
   `Bash(npm *run* wingfoil *<verb>*)`: `memory approve`, `memory reject`, `memory amend`, `memory deprecate`,
   `workflow finalize`, `workflow start`, `workflow end`, `workflow rekey`. They are weighed again at 1.2.33.
5. **Kept.** dl-049's rules on `scripts/runner/`, `runner.local.yaml` and `--no-index`, which the runner now adds by
   itself: they cost nothing and hold if the runner's own list changes. The loop's keys do not change.
6. **Left off:** `budget.warn_at` (a weekly notice at a share of the budget), `launch.submits` and
   `permissions.runner_files`. Each is a later choice.

`.claude/settings.json` does not change.

## Consequences

- **Some harmless commands are refused** to a launched agent: a commit message that contains `--am`, and a `wingfoil`
  command run through npm whose arguments hold the words of a verb (a title such as "the workflow ends early"). The
  agent words it differently.
- **The denies stop at the forms known today.** They match the text of a command. Quotes inside the verb or around the
  script's name, two spaces between its words, and a script that builds the verb are not covered. The
  runner's audit of a run's commands does not find them either: it reads no command of a Claude Code launch, the only
  agent of this line (1.2.31 and 1.2.32). For these forms what is left is WingFoil's own check of the approver role,
  which reads the git identity. In 0.3.2 it covers `memory approve`, `reject` and `amend`, `workflow rekey`, and
  `workflow finalize` on a phase with an approval. It does not cover `memory deprecate`, `workflow start`, `workflow
  end` or any other `finalize`: only the history and the run's journal show those.
- **`memory submit` without `--` stays a gap.** The runner denies the verb to a step that may not submit, but not in
  this form, and its audit does not see it, as above. It waits for a later runner version.
- **Stopping the loop.** With `run.mjs --line trunk --stop`, never with a signal (Ctrl-C, `kill`, a closed terminal),
  until 1.2.33. Before a restart, check that no agent of an earlier run is alive.
- **Later updates** still go through `governance-evolution` and one task.
