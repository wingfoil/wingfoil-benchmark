---
id: task-196-runner-1.2.19-for-line-trunk-the-patch-its-digest-and-the-checks-dl-046
type: task
title: "Runner-1.2.19 for line trunk: the patch, its digest and the checks (dl-046)"
status: approved
release: v0.4
wave: W22
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of
[plan-012](../../plans/plan-012-governance-evolution-runner-1.2.19-the-integration-prompt-on-merge-the-readable-log-and-the-release-file-fixes.md),
which carries [dl-046](../decision-log/dl-046-runner-1.2.19-for-line-trunk-through-one-task.md). It moves line
`trunk`'s external workflow runner from runner-1.2.16 (task-192) to runner-1.2.19 (tagged 2026-12-09). Prepared on
2026-12-10, while task-194 was on the line. It waits for dl-046's approval.

Every file it changes is outside every runner role's allowlist, so it is built in a session, like task-183, task-189
and task-192. The line is stopped between two steps for the merge and the home's update. It is filed under W22 because
that is the wave open when it runs. It is governance, not part of W22's "Ends with"; plan-006 and rel-v0.4 name it
after task-194, which edits both, is done.

**Done** means:
- the home runs runner-1.2.19;
- its `--doctor` and `--check-config` answer `ok`;
- the first run after the restart opens no notice that the move caused.

## Acceptance criteria

1. **The patch** (characterization). `patches/from-1.2.16-to-1.2.19.patch` of the runner package applies cleanly to
   `main` and changes only common files of the manifest under `scripts/runner/` (6 in plan-012's probe). Each changed
   file equals the tag `runner-1.2.19`'s `common/` copy (`cmp`).
2. **The digest** (characterization). `node scripts/runner/manifest.mjs --check --digest <the tag's digest>` answers ok.
   The tag's digest is `sha256:d39042ccde3d9fa4465f5c7ea945acb59a83b1a7accd8b241cbb23f311d7fc9c` (plan-012's probe).
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green; the notes give the
   counts (172 passed, 1 skipped in plan-012's probe).
4. **The version mentions** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at
   `1.2.19` and the manifest digest at the tag's (its test "runs runner-1.2.16, whose common files match dl-045's
   digest" moves to 1.2.19 and dl-046), then the patch makes it pass. `docs/pack-deviations.md` D8 names runner-1.2.19
   and its digest. The wingfoil-runner arm's pins (`arms/wingfoil-runner/`, its tests, dl-021's row B) stay at 1.2.16:
   moving them is a later benchmark task.
5. **The configuration** (characterization). `node scripts/runner/run.mjs --check-config` answers ok with the home's
   `config/runner.local.yaml` in place, with no warning about a check that no command decides. No key of
   `config/runner.yaml` changes (dl-046 item 4); a key worth setting goes to a new element, named in the notes.
6. **Checks.** Prettier on every changed file, `npm run -s typecheck` (a red that is on `main` before the change goes
   in the notes; bug-058 is), `node scripts/checks/governance-valid.mjs` ok, the full suites green on the branch at its
   final HEAD with the log named in the Review notes, and an independent review (dl-020).
7. **After the merge and the push** (observation, recorded in the notes; the home's update is the approver's): from the
   home, `run.mjs --line trunk --doctor` and `--check-config` answer ok at 1.2.19, and the dry run proposes the step
   the line expects.

## Design

- **Order of the commits.** The red test of item 4 first, then the patch as one commit, then the docs.
- **The patch or `run.mjs --update`.** Either is fine. `--update` applies the patch in a temporary worktree from
  `trusted_ref` and checks the digest with the installed runner; it is the approver's command, from the home. If the
  approver runs it, the task's branch is the one it creates and the build continues from there.
- **Nothing else.** dl-046 keeps this task to the version. Behaviour changes the line will see need no change here:
  the merge wording of the integrating prompt, directives named only when present, `memory amend` out of the verbs, the
  120-column console.
- **The stop.** The approver stops the loop before the merge with `node scripts/runner/run.mjs --line trunk --stop`
  from the home.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on 2026-12-10 in the approver's session, on branch `task/task-196-runner-1.2.19` in its own worktree, from `main`
at `dc054c7a` (dl-046 approved, the task in `pending`, so the runner, which launches `work-item` only from `backlog`,
leaves it alone). The loop kept running on task-194: nothing here touches the trunk checkout.

| Item | Commit |
| --- | --- |
| Red: VERSION `1.2.19` and dl-046's digest in the config test | `3f3f53b4` (1 failed, 16 passed) |
| The patch | `af07e75a` |
| D8 in `docs/pack-deviations.md` | `db46786f`, `6ccc34d6` |

- **AC1, the patch.** `patches/from-1.2.16-to-1.2.19.patch` is in runner commit `b8283a4` ("Patches to 1.2.19"), after
  the tag `runner-1.2.19` (`6246738`), as for task-192. `git apply --check` is clean; it changes 6 files:
  `scripts/runner/{MANIFEST.sha256,VERSION,gate.mjs,lib.mjs,run.mjs,runner.test.mjs}`. Each equals the tag's copy:
  `git -C <runner package> show runner-1.2.19:common/<file> | cmp - <file>` is silent for all 6.
- **AC2, the digest.** `node scripts/runner/manifest.mjs --check --digest
  sha256:d39042ccde3d9fa4465f5c7ea945acb59a83b1a7accd8b241cbb23f311d7fc9c`: "ok: runner 1.2.19, the 17 common files
  match the manifest, 1 machine file(s) left out: scripts/setup/codex-apparmor.sh".
- **AC3, the runner's tests.** `nice -n 19 node --test scripts/runner/runner.test.mjs`: 172 passed, 0 failed,
  1 skipped.
- **AC4, the version mentions.** The config test's `RUNNER_DIGEST` and its "runs runner-1.2.19" case: 17 of 17 after the
  patch. D8 names runner-1.2.19, its digest and the earlier versions. The wingfoil-runner arm's pins stay at 1.2.16.
- **AC5, the configuration.** With the home's `config/runner.local.yaml` placed in the worktree for the check and
  removed after (git-ignored, never committed), `node scripts/runner/run.mjs --check-config` answers
  "config/runner.yaml: ok" with no warning. No key of `config/runner.yaml` changes.
- **AC6, checks.**
  - `npx prettier --check` on every changed file outside the copied `scripts/` folders: clean.
  - `node scripts/checks/governance-valid.mjs`: ok. `ids-unique`: ok.
    `red-tests-untouched --base 3f3f53b4 --head HEAD`: ok.
  - `nice -n 19 npx vitest run test/unit/docs test/unit/runner test/unit/arms test/acceptance/traceability.test.ts
    --maxWorkers=2`: 48 files, 640 tests, green.
  - `npm run -s typecheck` is red with the 4 errors in `scripts/exec-bits.mjs` that are on `main` before this change
    (bug-058); `scripts/pre-review.sh main` stops on it ("pre-review: tsc is red"). Not this task's.
  - The full suites and the review: see the Review notes below.

### Review

- **Round 1, 2026-12-10, at `96403391`, the whole diff against `main`.** The reviewer was a fresh, read-only subagent,
  in a clone under a temporary directory, since removed; the trunk checkout's reflog and this worktree's after it show
  only the line's and this branch's own commits. Verdict: approve, no blocker or should-fix. It confirmed by probes:
  - the 6 changed files equal the tag's `common/` copies, all 18 common files of the tag match but the machine file,
    and the patch applied to `dc054c7a` in a second clone gives exactly the tree of `af07e75a`;
  - manifest ok, 172/0/1; red at `3f3f53b4` (1 failed, 16 passed), green at HEAD, test file unchanged;
  - `--check-config` ok; `config/runner.yaml` compatible with 1.2.17–1.2.19 (`update: merge` now gets the merge
    prompt, `release_line: rl-001` unaffected, every new key opt-in or defaulted);
  - no runner-version mention left behind outside the wingfoil-runner arm (out of scope) and historical records;
  - the Execution notes' commits and counts; typecheck's 4 errors are bug-058, the same on `main` at `378ea927`.
  - **Nits.** This section did not exist yet when it read the notes (now written). plan-012 still reads
    `phase: assess`: the CLI does not move a plan's phase, and plan-011 reads the same; left as it is.
- **The full suites, 2026-12-10, at `c40c16b6`:** LINT 0, TEST 0, BUILD 0, BIN 0, DOCKER 0, RUNNER 0 (log
  `task_task-196-runner-1.2.19-c40c16b6-092421.txt` under the main checkout's `.cache/full-suites/2026-12-10/`). A first
  attempt at 09:19 ran nothing: the runner's own run for task-194's review held the lock.
