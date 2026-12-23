---
id: task-216-runner-1.2.31-for-line-trunk-the-two-patches-their-digest-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-from-the-project-s-settings-dl-049
type: task
title: "runner-1.2.31 for line trunk: the two patches, their digest, the loop that waits, and the denies a launched agent no longer reads from the project's settings (dl-049)"
status: done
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

### Build (2026-12-23, in the approver's session, dl-048's exception; the loop stopped)

- **The run's bookkeeping (WingFoil 0.3.2).** `workflow start --title` added plan-015 and stopped before its submit:
  "missing required field on submit: workflow, phase". The fields were written by hand and the plan submitted. dl-049
  was added without `--workflow` and `--step`, so the propose step did not count it; `workflow adopt` linked it.
- **Red first.** `test/unit/docs/runner-config.test.ts` (the version, dl-049's digest, the two loop keys, the five
  allows, the 17 denies) and `test/unit/docs/agent-permissions.test.ts` (each deny of `.claude/settings.json` is closed
  to a launched developer and reviewer): 6 tests red at 5828f9f9.
- **The red test corrected after its commit.** The coverage test handed `permissionArgs` the raw scripts of
  `package.json`, where `run.mjs` hands it `cliScripts(package.json)`; it reported four denies of `memory approve` and
  `memory reject` as open that the runner closes. Only that argument changed. With one deny taken out of
  `config/runner.yaml` the test names it (tried on four: `Read` of the local file, `git grep --no-index`,
  `npm run publish`, `Edit` of the runner's files, each by hand and put back).
- **AC1, AC2, the patches and the digest.** The first `run.mjs --update`, with `from-1.2.30-to-1.2.31.patch` alone as
  ADOPTION.md says, was refused: "scripts/runner/install-schedule.sh differs from the announced runner". The check reads
  every file of the manifest, and a machine file that is present must match too, so a project that keeps the machine
  files cannot apply the two patches one after the other. The approver ran it again with the two files joined
  (both sha256 checked first): 76474e79, 9 files under `scripts/runner/`, merged here as ece6c96d. `manifest.mjs
  --check --digest`: "ok: runner 1.2.31, the 19 common files match the manifest, 1 machine file(s) left out:
  scripts/setup/codex-apparmor.sh". The refusal goes to the runner's coordination.
- **AC3.** `node --test scripts/runner/runner.test.mjs`: 244 passed, 0 failed, 1 skipped.
- **AC4 to AC6.** `config/runner.yaml` and D8 of `docs/pack-deviations.md`. The denies left to the approver's user
  settings, which a launch still reads: `memory amend`, `memory deprecate` and `workflow rekey` through `npm run`, with
  and without `-s`; the test lists them.
- **AC9, so far.** `test/unit/docs` and the traceability tests: 111 passed; Prettier, ESLint on the changed tests,
  `npm run -s typecheck` and `scripts/checks/governance-valid.mjs` clean.
- **Not done yet, at the build's end.** AC7 (the live check), AC8 (`--check-config`, the approver's), the full suites
  on the CI, the independent review, AC10.

### AC7, the live check (2026-12-23, one launch, with the approver's consent)

Claude Code 2.1.355 on `claude-sonnet-5-5`, in a throwaway repository of dummy files, with the developer's
`permissionArgs` of this branch, `--setting-sources user`, `--permission-mode acceptEdits` and `--add-dir` of a second
folder outside the worktree. The approver's user settings hold none of the rules tried, so the refusals are
`config/runner.yaml`'s. 14 turns, 9 refusals:

- **Refused**, in the worktree and by absolute path in the other folder: `Read` of `config/runner.local.yaml`, `Write`
  of a new file and `Edit` of a file under `scripts/runner/`. Refused too: `npm run publish`, `git diff --no-index`,
  `git commit --amend`. No dummy value reached the output, and the files were unchanged.
- **Allowed**, as controls: `Read` of a plain file in both folders, `Write` of a file in the worktree, `git status`.

### Review round 1 (2026-12-23, an independent read-only agent at 29a74645): changes requested, no blocker

1. **should-fix, what ends the loop.** The comment of `config/runner.yaml` and D8 said that it ends only at `max_hours`,
   `--max-steps` or the stop file. `watchNext` also ends it when nothing is left to do and on a run that exits 2 or 3,
   and a signal does. Both corrected. **dl-049's Consequences hold the same "only"**: the approver's to amend.
2. **should-fix, the coverage test's false green.** `Bash(git commit:*)` or `Bash(git * --no-verify*)` added to the
   settings left it green, as each `*` was read as the letter x. No deny of today was hidden. A deny now counts as open
   when its literal start may meet an allow's and one of its example commands is not denied; the reviewer's cases are in
   the test.
3. **nit, D8** now names the three verbs that only the approver's user settings deny.
4. **nit, the limits of dl-049's list**, implemented as approved: `git commit -q --amend` passes (only `--amend` as the
   first option is denied, as in the settings' `ask`); `npm test -- --config vitest.docker.config.ts` still reaches the
   docker suite; `*docker*` also refuses `test/unit/ports/docker.test.ts` in the `nice` form, which `npm test -- <file>`
   runs. For the approver.

### Review round 2 (2026-12-23, the same agent at 7fc15f86): changes requested, one should-fix

Findings 1 and 3 of round 1 are fixed, and 2 but for one case: an allow on a folder (`Bash(node scripts/checks/:*)`)
never met a deny of a file in it. `wordsOf` now writes that form as `/*`, and the case is in the test.

### Review round 3 (2026-12-23, the same agent at 06de1495): accept

The case of round 2 is closed: the reviewer's mutation turns the coverage test red. Left for the approver: dl-049's text
on what ends the loop, and the limits of its deny list (round 1, finding 4).

### The CI and the configuration (2026-12-23)

- **AC9.** The full suites on the CI at feb590af, workflow `ci` run 51363651911: lint, test, build, bin, runner and
  docker green. The commits after it touch this file only.
- **AC8.** The approver ran `run.mjs --check-config` on this branch with the home's local configuration and reported it
  ok; its output was not seen by the session.
- **dl-049** amended by the approver on `main` (b10d36b3): its Consequences name every case that ends the loop.
- **AC10** follows the merge and the push.

### After the merge and the push (2026-12-23, AC10)

Merged as a5f113e4 and pushed by the approver; the home is at 1.2.31 on bc591e6d, and the approver reports `--doctor`
and `--check-config` ok there. The loop started at 16:34 from the home. Its first two rounds opened no notice and
launched nothing: the 1-minute load of the machine, from another project's tests, was over `limits.max_load`, and
task-214 waited for it. A launch by the loop with 1.2.31's arguments has not been seen yet.
