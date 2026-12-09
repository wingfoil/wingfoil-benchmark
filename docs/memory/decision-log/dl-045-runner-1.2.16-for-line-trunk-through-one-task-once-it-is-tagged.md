---
id: dl-045-runner-1.2.16-for-line-trunk-through-one-task-once-it-is-tagged
type: decision-log
title: "Runner-1.2.16 for line trunk, through one task, once it is tagged"
status: approved
tags: ["governance","runner","v0.4"]
---

## Context

The external workflow runner runs this repository's work items on line `trunk`, at runner-1.2.13 since task-189
(dl-044). Runner-1.2.15 (tagged 2026-12-08) fixes two bugs this repository filed against it, bug-062 and bug-064, and
carries this repository's requests 3 and 4. Runner-1.2.16, tagged on 2026-12-09 (runner commit `816a970`), carries 1.2.15
and adds a readable reason for a failed check, `--check-config`, and a notice for a held step that nothing moves.
[plan-011](../../plans/plan-011-governance-evolution-runner-1.2.16-the-fixes-the-wingfoil-runner-arm-waits-for.md) assesses the three versions and records a probe on a disposable clone: patch, digest,
manifest, runner tests and `--check-config` are all ok on the build the tag holds.

On 2026-12-09 the approver chose to prepare the adoption before the tag; the runner's coordination session announced the tag the same day, with the same digest and the same probe on a clean copy of this repository's HEAD.

## Options

1. **Runner-1.2.16 through one task.** One move instead of two, and 1.2.16's check reasons help
   every review round of this line.
2. **Runner-1.2.15 first, 1.2.16 later.** It means two moves, two stops of the line and two
   runs of the full suites for files no runner role may write.
3. **Stay at runner-1.2.13.** Line `trunk` does not hit bug-062: it launches only `work-item` (`launch.allow`), whose phases all declare actions but the retired, optional `real-agent-check`, so
   nothing forces a move. But this line would fall further behind the version the wingfoil-runner arm moves to.

## Proposal

Option 1, one task, built in a session like task-180, task-183 and task-189, since every file it changes is outside
every runner role's allowlist:

1. **The patch.** `patches/from-1.2.13-to-1.2.16.patch` from the runner package at the tag `runner-1.2.16`, applied to
   `scripts/runner/` and `scripts/checks/tests.mjs` (a common file of the manifest).
2. **The digest.** `node scripts/runner/manifest.mjs --check --digest <the tag's digest>` answers ok. The tag's digest is `sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`, the one plan-011's probe checked.
3. **The checks.** `node --test scripts/runner/runner.test.mjs` is green. `run.mjs --check-config` answers ok in the
   trunk checkout. The config test's version mentions follow (red first). `docs/pack-deviations.md` names the new
   version and digest.
4. **No configuration key changes.** Every key 1.2.14 to 1.2.16 add has a default. A key the task finds worth setting
   goes to a later decision, not into this task.

The full suites run on the task's branch. After the push the approver updates the home, and `--doctor` and
`--check-config` are checked from it.

The wingfoil-runner arm's own pin (runner-1.2.11) is not part of this decision: it is benchmark work, a separate W21
task with its own dry run.

## Consequences

- **The prompt.** A phase's description reaches every step's prompt, and a phase with a role and no actions is no
  longer a checkpoint.
- **The reads.** `memory show` is allowed to every role. On WingFoil 0.3.2 it answers "unknown command"; it becomes
  useful with WingFoil 0.4.
- **The notices.** A held step that nothing moves opens `unmoved-trunk-<element>` instead of waiting in silence. A
  network that does not answer makes the line wait and retry instead of opening a failure notice.
- **The reviewer and the approver.** A failed check's reason in a notice is its verdict and first failed test.
- **Later updates.** A later runner update still goes through `governance-evolution` and one task.
