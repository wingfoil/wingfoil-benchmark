---
id: task-204-runner-1.2.26-for-line-trunk-the-patch-its-digest-stop-on-none-longer-build-steps-and-the-environment-exit-dl-047
type: task
title: "Runner-1.2.26 for line trunk: the patch, its digest, stop_on none, longer build steps and the environment exit (dl-047)"
status: in-progress
release: v0.4
wave: W22
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of [plan-013](../../plans/plan-013-governance-evolution-runner-1.2.26-the-loop-that-waits-longer-build-steps-environment-halts-and-the-dated-exception-for-the-checks-the-ci-will-take.md), which carries [dl-047](../decision-log/dl-047-runner-1.2.26-for-line-trunk-with-four-keys-through-one-task-the-full-suites-and-the-integration-test-stay-local-until-a-ci-task-closes-the-exception-by-2027-01-15.md) (part A). It moves line
`trunk`'s external workflow runner from runner-1.2.19 (task-196) to runner-1.2.26, and sets the keys the approver chose
on 2026-12-16. Prepared on 2026-12-16, while the line had no work left. It waits for dl-047's approval.

Every file it changes is outside every runner role's allowlist, so it is built in a session, like task-196. The line
is idle or stopped for the merge and the home's update. It is filed under W22 because that is the wave open when it
runs; it is governance, not part of W22's "Ends with".

**Done** means:
- the home runs runner-1.2.26 with the three tracked keys;
- its `--doctor` (the token file checked) and `--check-config` answer `ok`;
- the first run after the restart opens no notice that the move caused.

## Acceptance criteria

1. **The patch** (characterization). `patches/from-1.2.19-to-1.2.26.patch` of the runner package applies cleanly to
   `main` and changes only common files of the manifest (8 in plan-013's probe). Each changed file equals the tag
   `runner-1.2.26`'s `common/` copy (`cmp`).
2. **The digest** (characterization). `node scripts/runner/manifest.mjs --check --digest
   sha256:55392f477baf352f5db43b85875690c16372faf0618f21d56310e5439f8b7fcb` answers ok.
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green; the notes give the
   counts (217 passed, 1 skipped in plan-013's probe).
4. **The version and the keys** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at
   `1.2.26`, the manifest digest at the tag's (dl-047), `loop.stop_on` at `none` and
   `limits.step_timeout_phases` at `{ work-item.build: 90, work-item.start: 90 }`, each value under
   `limits.lock_stale_minutes`; then the patch and the keys make it pass. `docs/pack-deviations.md` D8 names
   runner-1.2.26 and its digest. The wingfoil-runner arm's pins stay at 1.2.16.
5. **The environment exit** (red first). The full-suites live check exits 75 and prints a line starting with
   `environment:` when the 40-minute `timeout` stops the suites (exit 124 or 137 from `timeout`), and when another run
   holds the suites' lock; a red stage still makes it fail through `scripts/full-suites-gate.sh` as today, and a green
   run still passes. The exit and its line reach the review step's prompt; runner-1.2.26 halts the line on them for
   bound checks only (review round 1), so no halt is expected here. Tests in `test/unit/scripts/full-suites.test.ts` and the config test.
6. **The configuration** (characterization). `node scripts/runner/run.mjs --check-config` answers ok with the home's
   `config/runner.local.yaml` in place. The token file is the approver's: the task writes no credential and no machine
   path; `config/runner.local.example.yaml` shows the key with a placeholder path.
7. **Checks.** Prettier on every changed file, `npm run -s typecheck` (bug-058's red is on `main`),
   `node scripts/checks/governance-valid.mjs` ok, the full suites green on the branch at its final HEAD with the log
   named in the Review notes, and an independent review (dl-020).
8. **After the merge and the push** (observation, recorded in the notes; the home's update and the token are the
   approver's): from the home, `run.mjs --line trunk --doctor` and `--check-config` answer ok at 1.2.26, and the dry run
   proposes the step the line expects.

## Design

- **Order of the commits.** The red tests of items 4 and 5 first, then the patch as one commit, then the keys, the
  environment exit and the docs.
- **The patch or `run.mjs --update`.** Either is fine. `--update` applies the patch in a temporary worktree from
  `trusted_ref` and checks the digest with the installed runner; it is the approver's command, from the home. If the
  approver runs it, the task's branch is the one it creates and the build continues from there.
- **The environment exit.** In the live check's command: after `timeout`, an exit of 124 or 137 prints
  `environment: the full suites ran past 40 minutes (the machine's load); no summary for <branch>` and exits 75. In
  `scripts/full-suites.sh`: when `flock -n` finds the lock held it prints `environment: another full-suites run holds
  the lock` and exits 75 instead of 0 (a person who runs it by hand sees the same line). Nothing else in the script
  exits 75 today (checked in the build); the gate keeps its exits 0, 1 and 2.
- **`stop_on: none` and `ignore_notices`.** `ignore_notices` matters only with `stop_on: open`; the comment above
  `loop:` says what `none` does instead of `line`.
- **The token.** `config/runner.local.example.yaml` gains `credentials: { claude_token_file: <path outside every
  repository> }` as a commented example; the real line goes into the home's git-ignored `config/runner.local.yaml` by
  the approver's hand.
- **The stop.** The approver stops the loop (if one runs) with `node scripts/runner/run.mjs --line trunk --stop` from
  the home before the merge.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on 2026-12-16 in the approver's session, on branch `task/task-204-runner-1.2.26` in its own worktree, from
`main` at `6dd8a0ec` (dl-047 approved, the task in `pending`, so the runner, which launches `work-item` only from
`backlog`, leaves it alone). The loop had ended with no work left.

| Item | Commit |
| --- | --- |
| Red: VERSION `1.2.26`, dl-047's digest, `stop_on: none`, the 90-minute phases, the live check's command, `full-suites.sh`'s exit on a held lock | `77c626d1` (5 failed, 38 passed) |
| The patch, 8 files, each equal to the tag's `common/` copy | `cfb84a35` |
| The keys, the environment exit, the token example, D8 | `c7c13e1b` |

- **AC1, the patch.** `git apply` clean; the 8 changed files compared with `git show runner-1.2.26:common/<file>`:
  all the same.
- **AC2, the digest.** `node scripts/runner/manifest.mjs --check --digest sha256:55392f47…b7fcb`: ok.
- **AC3, the runner's tests.** `node --test scripts/runner/runner.test.mjs`: a first run under load gave 216 passed, 1
  failed, 1 skipped; the rerun 217 passed, 0 failed, 1 skipped, as plan-013's probe. The failing test was not
  identified (a timing test under the machine's load, by the rerun); noted, not chased.
- **AC4 and AC5.** `test/unit/docs` and `test/unit/scripts`: 25 files, 205 passed. The environment exit is tested by
  running the configured command against stub scripts (exit 124 and 137 → 75 with the `environment:` line, 75 → 75,
  the gate's 1 and 0 pass through); `full-suites.sh` with its lock held exits 75 and prints the line.
- **AC6.** `run.mjs --check-config` with the home's `config/runner.local.yaml` copied in: ok. The example file shows
  `credentials.claude_token_file` commented, with a placeholder path; the local-file test allows that one key.
- **AC7, checks.** `npm run -s lint` green; `npm run -s typecheck`: only bug-058's 4 errors in `scripts/exec-bits.mjs`;
  `node scripts/checks/governance-valid.mjs`: ok. The full suites and the independent review follow.
- **Full suites.** Green at `c7c13e1b` (`task_task-204-runner-1.2.26-c7c13e1b-130614.txt`: LINT 0 TEST 0 BUILD 0 BIN 0
  DOCKER 0 RUNNER 0), run by the approver's session with the line idle.

### Review round 1 (independent read-only agent, 2026-12-16, on `77c626d1..c7c13e1b`)

- **Blocker, the documented effect.** Runner-1.2.26 applies `environmentFault` to bound pre/post checks only
  (`scripts/runner/run.mjs` around line 971); `runLiveChecks` (around line 742) returns name, status and tail, and sets
  no environment flag, so `env=1` is never recorded for a live check and the line does not halt on its exit 75. The
  reviewer's prompt shows `full-suites: FAILED (exit 75)` with the `environment:` line. Checked by the approver's
  session in the code. The comments of the branch, plan-013's assessment and dl-047 said the line would halt.
- **Should-fix:** none in the code. **Nits:** a held lock no longer falls through to the gate (the Design's choice);
  "the machine load" for "the machine's load" (a single-quoted YAML string); `work-item.start` called "the fixer"
  (dl-047's word).
- **Checks of the reviewer:** patch and digest ok, red first seen (5 failed, 38 passed at `77c626d1`), lint green,
  typecheck only bug-058, runner tests 217 passed 0 failed 1 skipped, governance-valid ok.
- **The approver's ruling (2026-12-16):** keep the exit 75 (the reviewer sees the reason), correct the comments and the
  texts, amend dl-047, and ask the runner, with the approver's OK, for the environment halt on live checks.
  Comments corrected in `23089ccc`; plan-013 and this task corrected on the trunk; dl-047's amendment is the
  approver's (`memory amend`).
