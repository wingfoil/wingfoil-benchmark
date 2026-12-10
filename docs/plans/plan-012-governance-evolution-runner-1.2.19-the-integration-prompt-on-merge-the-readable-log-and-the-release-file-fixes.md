---
id: plan-012-governance-evolution-runner-1.2.19-the-integration-prompt-on-merge-the-readable-log-and-the-release-file-fixes
type: plan
title: "governance-evolution — runner-1.2.19, the integration prompt on merge, the readable log and the release-file fixes"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","v0.4"]
---

## Context

This is the sixth `governance-evolution` run of this repository, after plan-007, plan-008, plan-009, plan-010 and
[plan-011](plan-011-governance-evolution-runner-1.2.16-the-fixes-the-wingfoil-runner-arm-waits-for.md). It moves the
external workflow runner of line `trunk` from runner-1.2.16 (task-192, dl-045) to runner-1.2.19. dl-045 says a later
runner update still goes through `governance-evolution` and one task.

Runner-1.2.17, 1.2.18 and 1.2.19 were all tagged on 2026-12-09. The approver passed over 1.2.17 and 1.2.18 as they came
out and chose to adopt at 1.2.19, so the line stops once for three versions. The runner's coordination session
announced 1.2.19 on 2026-12-10. Its probe ran on a copy of this repository at runner-1.2.13 with
`from-1.2.13-to-1.2.19.patch`. This repository has been on 1.2.16 since task-192, so the probe below uses
`from-1.2.16-to-1.2.19.patch` instead.

### Assessment

**1. What 1.2.17 to 1.2.19 change for line `trunk`.**
- **1.2.17:**
  - `co_author: agent`, a trailer with the agent's name (opt-in; this line keeps `self`);
  - `permissions.deny` and `deny_by_role`, which move tools to `--disallowedTools` (opt-in);
  - **the integration prompt follows `integration.update`.** This line sets `update: merge`. Before 1.2.17 the
    integrating step's prompt still said `git rebase <line>` and `git rebase --abort`. From 1.2.17 it says
    `git merge --no-edit <line>` and `git merge --abort`, as this line's configuration asks;
  - a directive is named in the prompt only when `.wingfoil/directives/` has it, and `memory amend` leaves the verbs an
    agent may run (the CLI refuses it in an agent's session; an amend is the approver's here too);
  - `lines.<line>.release_states` (opt-in).
- **1.2.18:**
  - a release's `release-line` is read through `lib.releaseLineId`, and a trailing ` # comment` in a frontmatter value
    is dropped. This line already declares `release_line: rl-001`, so nothing changes;
  - the new key `release_workflows`, default `[release-flow]` (opt-in).
- **1.2.19:**
  - `manual: true` check bindings are honoured. This repository has no bindings file, so nothing changes;
  - `--doctor` and `--check-config` list the checks of launched phases that no command decides;
  - console lines are cut to 120 characters (`log_width`, 0 = no cut) and long ids are shortened with `…`. Commands to
    copy, the journal and the notices stay whole.
- **Keys this repository's `config/runner.yaml` would need:** none. Every new key has a default or is opt-in.

**2. A probe on a disposable clone of the trunk, 2026-12-10, at `96eb5550`.**
- `git apply --check <runner package>/patches/from-1.2.16-to-1.2.19.patch`: clean. It changes 6 files:
  `scripts/runner/{MANIFEST.sha256,VERSION,gate.mjs,lib.mjs,run.mjs,runner.test.mjs}`.
- Each changed file equals the tag `runner-1.2.19`'s `common/` copy (`cmp`).
- `node scripts/runner/manifest.mjs --check --digest
  sha256:d39042ccde3d9fa4465f5c7ea945acb59a83b1a7accd8b241cbb23f311d7fc9c`: ok, runner 1.2.19, 17 common files, the
  machine file `scripts/setup/codex-apparmor.sh` left out. This is the digest the tag's changelog publishes and the
  coordination announced.
- `node --test scripts/runner/runner.test.mjs`: 172 passed, 0 failed, 1 skipped.
- `node scripts/runner/run.mjs --check-config`, with the home's git-ignored `config/runner.local.yaml` copied in: ok,
  with no warning (so no launched phase has a check that no command decides).

**3. What it does not change.** The runner's roles, permissions, live check (`full-suites`) and `launch.allow`
(`work-item` only) stay as they are. The wingfoil-runner arm pins its own runner (runner-1.2.16 since task-193). Moving
the arm is benchmark work, not governance: a later task with its own dry run, outside this run.

**4. When.** task-194 (W22's specification) is in its third round on the line. Preparing the decision-log and the task
touches no file task-194 changes. The task waits in `pending` until dl-046 is approved and is built in a session, like
task-192. The line is stopped between two steps for the merge and the home's update.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | a decision-log carrying the move to runner-1.2.19 through one task |
| 3 | approve | approver | the ruling on the decision-log; a reject goes back to step 2 |
| 4 | apply | facilitator | the task, built in a session: the patch, the digest, the runner's tests, the config test's version mentions, the full suites |

## Handoff

- **The approver:**
  - the decision-log's ruling;
  - the task's triage, review and approve gates;
  - stopping the line between two steps for the apply;
  - the push, and the home's update after the merge;
  - the loop's restart.
- **The agent alone:**
  - the assessment and the decision-log;
  - the task's build on a task branch.
- **Done when:**
  - `origin/main` has runner-1.2.19 under `scripts/runner/`;
  - the full suites are green;
  - from the home, the runner's doctor and `--check-config` answer `ok` at 1.2.19.
