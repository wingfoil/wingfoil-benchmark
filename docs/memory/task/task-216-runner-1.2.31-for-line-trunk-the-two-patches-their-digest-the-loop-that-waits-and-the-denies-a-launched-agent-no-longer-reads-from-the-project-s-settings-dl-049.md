---
id: task-216-runner-1.2.31-for-line-trunk-the-two-patches-their-digest-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-from-the-project-s-settings-dl-049
type: task
title: "runner-1.2.31 for line trunk: the two patches, their digest, the loop that waits, and the denies a launched agent no longer reads from the project's settings (dl-049)"
status: in-progress
release: v0.4
wave: W23
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","permissions","v0.4"]
---

## Context

The apply step of [plan-015](../../plans/plan-015-governance-evolution-runner-1.2.31-the-loop-that-waits-and-the-denies-of-a-launched-agent.md), which carries [dl-049](../decision-log/dl-049-runner-1.2.31-for-line-trunk-with-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-through-one-task.md): line `trunk`'s external workflow runner moves
from runner-1.2.30 (task-206) to runner-1.2.31, with the two keys that keep the loop on, and the denies that a
launched agent no longer reads from the project's settings. It waits for dl-049's approval. It changes the runner's
files and the agents' permissions, so it is built in the approver's session (dl-048's exception). task-214 and
task-215 wait for it.

**Done** means:
- the home runs runner-1.2.31 with dl-049's keys and permissions;
- its `--doctor` and `--check-config` answer `ok`;
- the loop's first round opens no notice that the move caused.

## Acceptance criteria

1. **The patches** (characterization). `from-1.2.30-to-1.2.31.patch` (file sha256
   `05808fa36b928e240def65dfb9b7bfbcf928ef05290c8e516201a4eae77632e6`) and `from-1.2.30-to-1.2.31.machine.patch`
   (`23dc0e506cb97dbbba1f7ac59dcc0465064852a1382bdb28daf5a1de14c66a25`) are applied by the approver, and change only
   the 9 files under `scripts/runner/` of plan-015's probe.
2. **The digest** (characterization). `node scripts/runner/manifest.mjs --check --digest
   sha256:b4a4edcb73c8699b827356abf7c1b18ff65f07dbbbc46ce53f6ba8ed8143a727` answers ok.
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green, with its counts
   in the notes (244 passed, 1 skipped in the probe).
4. **The version and the loop** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at
   `1.2.31`, dl-049's digest, and `loop` with `on_approver: wait` and `on_line_notice: wait` beside today's keys.
   `docs/pack-deviations.md` names runner-1.2.31 and its digest. The wingfoil-runner arm's pins stay where they are.
5. **The denies** (red first). The same test pins `permissions.deny` as dl-049 lists it, and checks that every `deny`
   of `.claude/settings.json` is covered for a launched agent: by the runner's own denials, by `permissions.deny`, or
   by not being in the runner's allowlist. A deny added to the settings alone turns it red. The approver's verbs that
   the user's settings deny on this machine (`memory amend`, `memory deprecate`, `workflow rekey`) are listed as such.
6. **The allows** (red first). `permissions.extra` holds the five of dl-049 besides today's; `git stash` is not denied.
7. **The absolute path** (a live check, with the approver's consent for the launch). One Claude Code launch with the
   runner's arguments, in a throwaway folder with dummy files, is refused the `Read` of a `runner.local.yaml` and the
   `Edit` of a `scripts/runner/` file, in the worktree and by absolute path outside it. The notes hold the outcome.
8. **The configuration** (characterization, the approver's command). `run.mjs --check-config` answers ok.
9. **Checks.** Prettier, `npm run -s typecheck`, `scripts/checks/governance-valid.mjs`, the full suites green at
   the branch's final head, and an independent review (dl-020).
10. **After the merge and the push** (observation, in the notes). From the home, `--doctor` and `--check-config`
    answer ok at 1.2.31, and the loop's first round opens no notice the move caused.

## Design

- **Order of the commits.** The red tests of criteria 4 to 6; the approver's update branch merged into the task's; then
  the keys, the permissions and D8 of `docs/pack-deviations.md`.
- **Who applies the patches.** The approver: `run.mjs` refuses an agent, and `.claude/settings.json` denies an agent the
  edits under `scripts/runner/`.
- **Comments.** The comment above `loop:` says when the loop still ends; the one above `permissions:` says that a
  launched agent does not read `.claude/settings.json` (`--setting-sources user`), so a deny there may be needed here
  too.
- **The stop.** The task-to-task pause is given by `depends_on` in task-214 and task-215; the approver stops the loop
  before the merge and starts it again from the updated home.

## Execution notes
