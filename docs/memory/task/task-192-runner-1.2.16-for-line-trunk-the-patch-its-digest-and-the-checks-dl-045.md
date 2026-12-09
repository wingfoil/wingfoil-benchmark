---
id: task-192-runner-1.2.16-for-line-trunk-the-patch-its-digest-and-the-checks-dl-045
type: task
title: "Runner-1.2.16 for line trunk: the patch, its digest and the checks (dl-045)"
status: draft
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
external workflow runner from runner-1.2.13 (task-189) to runner-1.2.16. Prepared on 2026-12-09, before the tag: it
stays a draft until `runner-1.2.16` is tagged and dl-045 is approved.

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
   The notes record the tag's digest and, if it differs, the untagged build's
   (`sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`, plan-011).
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green; the notes give the
   counts (165 passed, 1 skipped on the untagged build).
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

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
