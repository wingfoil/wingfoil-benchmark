---
id: dl-046-runner-1.2.19-for-line-trunk-through-one-task
type: decision-log
title: "Runner-1.2.19 for line trunk, through one task"
status: approved
tags: ["governance","runner","v0.4"]
---

## Context

The external workflow runner runs this repository's work items on line `trunk`, at runner-1.2.16 since task-192
(dl-045). Runner-1.2.17, 1.2.18 and 1.2.19 were tagged on 2026-12-09. The approver passed over 1.2.17 and 1.2.18 and
chose to adopt at 1.2.19. For this line the three versions bring:
- the integration prompt that follows `integration.update: merge` (1.2.17). Before, the prompt said `git rebase`;
- directives named only when the project has them, and `memory amend` out of an agent's verbs (1.2.17);
- the release-file fixes (1.2.18), which change nothing here, since this line already uses an `rl-` id;
- `manual: true` bindings (1.2.19), which change nothing here, since there is no bindings file;
- console lines within 120 characters and short ids (1.2.19).

[plan-012](../../plans/plan-012-governance-evolution-runner-1.2.19-the-integration-prompt-on-merge-the-readable-log-and-the-release-file-fixes.md)
assesses the three versions and records a probe on a disposable clone with `from-1.2.16-to-1.2.19.patch`: patch,
digest, manifest, runner tests and `--check-config` are all ok on the build the tag holds.

## Options

1. **Runner-1.2.19 through one task.** One stop of the line and one run of the full suites for three versions.
2. **Stay at runner-1.2.16.** Nothing forces a move. But the integrating step's prompt keeps asking for a rebase on a
   line configured to merge, and this line falls further behind the version the runner's maintainers support.

## Proposal

Option 1, one task, built in a session like task-183, task-189 and task-192, since every file it changes is outside
every runner role's allowlist:

1. **The patch.** `patches/from-1.2.16-to-1.2.19.patch` from the runner package, applied to `scripts/runner/`. It
   changes 6 files, each equal to the tag `runner-1.2.19`'s `common/` copy.
2. **The digest.** `node scripts/runner/manifest.mjs --check --digest <the tag's digest>` answers ok. The tag's digest
   is `sha256:d39042ccde3d9fa4465f5c7ea945acb59a83b1a7accd8b241cbb23f311d7fc9c`, the one plan-012's probe checked.
3. **The checks.** `node --test scripts/runner/runner.test.mjs` is green, and `run.mjs --check-config` answers ok. The
   config test's version mentions follow (red first), and `docs/pack-deviations.md` D8 names the new version and digest.
4. **No configuration key changes.** Every key 1.2.17 to 1.2.19 add has a default or is opt-in. A key the task finds
   worth setting (`log_width`, `permissions.deny`) goes to a later decision, not into this task.

The full suites run on the task's branch. After the push the approver updates the home, and `--doctor` and
`--check-config` are checked from it.

The wingfoil-runner arm's own pin (runner-1.2.16, task-193) is not part of this decision. It is benchmark work: a later
task with its own dry run.

## Consequences

- **The integrating step.** Its prompt asks for `git merge --no-edit trunk` and `git merge --abort`, as
  `integration.update: merge` says.
- **The prompt's directives.** Only the directives under `.wingfoil/directives/` are named. `memory amend` is no longer
  among an agent's verbs; the CLI refused it in an agent's session already.
- **The console.** Lines are cut to 120 characters and long ids end in `…`. The journal, the notices and the commands to
  copy stay whole.
- **Later updates.** A later runner update still goes through `governance-evolution` and one task.
