---
id: task-204-runner-1.2.26-for-line-trunk-the-patch-its-digest-stop-on-none-longer-build-steps-and-the-environment-exit-dl-047
type: task
title: "Runner-1.2.26 for line trunk: the patch, its digest, stop_on none, longer build steps and the environment exit (dl-047)"
status: pending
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
   run still passes. Tests in `test/unit/scripts/full-suites.test.ts` and the config test.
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
