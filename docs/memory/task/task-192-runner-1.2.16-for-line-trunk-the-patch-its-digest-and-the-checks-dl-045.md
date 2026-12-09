---
id: task-192-runner-1.2.16-for-line-trunk-the-patch-its-digest-and-the-checks-dl-045
type: task
title: "Runner-1.2.16 for line trunk: the patch, its digest and the checks (dl-045)"
status: approved
release: v0.4
wave: W21
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of [plan-011](../../plans/plan-011-governance-evolution-runner-1.2.16-the-fixes-the-wingfoil-runner-arm-waits-for.md), which carries [dl-045](../decision-log/dl-045-runner-1.2.16-for-line-trunk-through-one-task-once-it-is-tagged.md). It moves line `trunk`'s
external workflow runner from runner-1.2.13 (task-189) to runner-1.2.16. Prepared on 2026-12-09; `runner-1.2.16` was tagged the same day (runner commit `816a970`). It waits for dl-045's approval.

Every file it changes is outside every runner role's allowlist, so it is built in a session, like task-183 and
task-189. The line is stopped between two steps for the merge and the home's update.

task-193 (the wingfoil-runner arm at 1.2.16) needs this task's merge commit as its pin.

**Done** means:
- the home runs runner-1.2.16;
- its `--doctor` and `--check-config` answer `ok`;
- the first run after the restart opens no notice that the move caused.

## Acceptance criteria

1. **The patch** (characterization). `patches/from-1.2.13-to-1.2.16.patch` of the runner package at the tag
   `runner-1.2.16` applies cleanly to `main` and changes only common files of the manifest: `scripts/runner/` and
   `scripts/checks/tests.mjs`. Each changed file equals the tag's `common/` copy (`cmp`).
2. **The digest** (characterization). `node scripts/runner/manifest.mjs --check --digest <the tag's digest>` answers ok.
   The tag's digest is `sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7` (plan-011's probe).
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green; the notes give the
   counts (165 passed, 1 skipped in plan-011's probe).
4. **The version mentions** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at
   `1.2.16` and the manifest digest at the tag's (its test "runs runner-1.2.13, whose common files match dl-044's
   digest" moves to 1.2.16 and dl-045), then the patch makes it pass. `docs/pack-deviations.md` D8 names runner-1.2.16 and its digest. The
   wingfoil-runner arm's pins (`arms/wingfoil-runner/`, its tests and its campaign profile) stay at 1.2.11: they are
   task-193's.
5. **The configuration** (characterization). `node scripts/runner/run.mjs --check-config` answers ok in the trunk
   checkout, where `config/runner.local.yaml` exists. No key of `config/runner.yaml` changes (dl-045 item 4); a key
   worth setting goes to a new element, named in the notes.
6. **Checks.** Prettier on every changed file, `npm run -s typecheck` (a red that is on `main` before the change goes
   in the notes), `node scripts/checks/governance-valid.mjs` ok, the full suites green on the branch at its final
   HEAD with the log named in the Review notes.
7. **After the merge and the push** (observation, recorded in the notes; the home's update is the approver's): from the
   home, `run.mjs --line trunk --doctor` and `--check-config` answer ok at 1.2.16, and the dry run proposes the step
   the line expects.

## Design

- **Order of the commits.** The red test of item 4 first, then the patch as one commit, then the docs.
- **Why the patch and not `run.mjs --update`.** Either is fine. `--update` (runner-1.2.7+) applies the patch in a
  temporary worktree from `trusted_ref` and checks the digest with the installed runner; it is the approver's
  command, from the home. If the approver runs it, the task's branch is the one it creates and the build continues
  from there.
- **Nothing else.** dl-045 keeps this task to the version. Behaviour changes the line will see (a phase's description
  in the prompt, `memory show` among the reads, the `unmoved-` notice, network waits) need no change here.
- **The stop file moved (runner-1.2.14).** The checkout's `.git/wingfoil-runner.stop` is ignored with a warning; the
  loop stops with `node scripts/runner/run.mjs --line trunk --stop` from the home (or the file in the runner's state
  folder, or the home's `.git/wingfoil-runner.stop`). The approver's stop before the merge uses that command.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on 2026-12-09 in the approver's session, on branch `task/task-192-runner-1.2.16` in its own worktree, from `main`
at `535bd639` (dl-045 approved, task submitted to `pending`, so the runner, which launches `work-item` only from
`backlog`, leaves it alone). The loop kept running: nothing here touches the trunk checkout.

| Item | Commit |
| --- | --- |
| Red: VERSION `1.2.16` and dl-045's digest in the config test | `b7239ee1` (1 failed, 16 passed) |
| The patch | `e4545ea0` |
| D8 in `docs/pack-deviations.md` | `319e8460` |

- **AC1, the patch.** `patches/from-1.2.13-to-1.2.16.patch` is in runner commit `1074880` ("Patches to 1.2.16"), one
  commit after the tag `runner-1.2.16` (`816a970`), whose tree does not hold it, as for task-189 (57a4c1d after
  d171597). `git apply --check` is clean; it changes 7 files: `scripts/runner/{MANIFEST.sha256,VERSION,journal.mjs,
  lib.mjs,run.mjs,runner.test.mjs}` and `scripts/checks/tests.mjs`. Each equals the tag's copy:
  `git -C <runner package> show runner-1.2.16:common/<file> | cmp - <file>` is silent for all 7.
- **AC2, the digest.** `node scripts/runner/manifest.mjs --check --digest
  sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`: "ok: runner 1.2.16, the 17 common files
  match the manifest, 1 machine file(s) left out: scripts/setup/codex-apparmor.sh".
- **AC3, the runner's tests.** `nice -n 19 node --test scripts/runner/runner.test.mjs`: 165 passed, 0 failed,
  1 skipped.
- **AC4, the version mentions.** The config test's `RUNNER_DIGEST` and its "runs runner-1.2.16" case: 17 of 17 after the
  patch (`nice -n 19 npx vitest run test/unit/docs/runner-config.test.ts --maxWorkers=2`). D8 names runner-1.2.16, its
  digest and the earlier versions. Left as they are: the Claude adapters' comment "(runner-1.2.13, …)", which dates
  the journal's event counting, and `test/docker/wingfoil-runner.test.ts`'s `lastCommitAtRunner`, which looks for the
  last commit at the arm's runner-1.2.11 (the commit whose parent is at 1.2.11; this task's patch has a 1.2.13
  parent, so the answer does not change). The arm's pins are task-193's.
- **AC5, the configuration.** `config/runner.local.yaml` is in the home, not in the trunk checkout as AC5 assumed. With
  the home's copy placed in the worktree for the check and removed after (git-ignored, never committed),
  `node scripts/runner/run.mjs --check-config` answers "config/runner.yaml: ok" with no warning. No key of
  `config/runner.yaml` changes.
- **AC6, checks.**
  - `npx prettier --check` on every changed file outside the copied `scripts/` folders: clean.
  - `node scripts/checks/governance-valid.mjs`: ok. `ids-unique`: ok.
    `red-tests-untouched --base b7239ee1 --head HEAD`: ok.
  - `nice -n 19 npx vitest run test/unit/docs test/unit/runner test/unit/arms --maxWorkers=2`: 47 files, 612 tests,
    green.
  - `npm run -s typecheck` is red with the 4 errors in `scripts/exec-bits.mjs` that are on `main` before this change
    (bug-058); `scripts/pre-review.sh main` stops on it ("pre-review: tsc is red"). Not this task's.
  - The full suites: see the Review notes below.

### Review

- **Round 1, 2026-12-09, at `f381c89e`, the whole diff against `main`.** The reviewer was a fresh, read-only subagent,
  in a clone under a temporary directory; the trunk checkout's reflog after it shows only `535bd639` and the two dl-045
  commits before it. It confirmed by probes: the 7 files equal the tag's `common/` copies and nothing else under
  `scripts/` changed; manifest ok and 165/0/1; red at `b7239ee1` (1 failed, 16 passed), green at HEAD, test file
  unchanged; `--check-config` ok; `config/runner.yaml` compatible with 1.2.14–1.2.16 (`update: merge`, no
  `refresh_before`, `ignore_notices: [failure-]` still matches the new `failure-<line>-pre-…` key, `--add-dir` now
  also sets `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1`, `tests.mjs`'s change applies only without a `test`
  script); every figure of these notes. No blocker. Findings:
  1. **Should-fix.** These notes pointed to a Review section that did not exist, and AC6's full suites were still open.
     **Fixed:** this section; the full suites below.
  2. **Nit.** The Design did not say that the stop file moved to the state folder (1.2.14), which the approver's stop
     before the merge needs. **Fixed:** a Design bullet.
  3. **Nit.** D8's shortened digest kept three trailing characters where the earlier kept four. **Fixed:** `…dccc7`.
  4. **Nit.** `test/docker/wingfoil-runner.test.ts`'s comment "(task-189 moved it to 1.2.13)" is one move behind; still
     true and the logic is unaffected. **Left** for task-193, which changes the arm's pin that comment is about.
- **The full suites, 2026-12-09, at `1e331504`** (the approver's go): `bash scripts/full-suites.sh
  task/task-192-runner-1.2.16` from the worktree, 09:15:09 to 09:24:42. `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0`,
  log `task_task-192-runner-1.2.16-1e331504-091509.txt` under the trunk checkout's `.cache/full-suites/2026-12-09/`.
  `bash scripts/full-suites-gate.sh task/task-192-runner-1.2.16` exits 0 ("green … at 1e3315046685"). The commit after
  it adds only these notes.
