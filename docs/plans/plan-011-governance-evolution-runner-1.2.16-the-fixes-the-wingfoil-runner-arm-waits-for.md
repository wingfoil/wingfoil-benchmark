---
id: plan-011-governance-evolution-runner-1.2.16-the-fixes-the-wingfoil-runner-arm-waits-for
type: plan
title: "governance-evolution — runner-1.2.16, the fixes the wingfoil-runner arm waits for"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","v0.4"]
---

## Context

This is the fifth `governance-evolution` run of this repository, after
[plan-007](plan-007-governance-evolution-runner-1.2.6.md), [plan-008](plan-008-governance-evolution-runner-1.2.11.md),
[plan-009](plan-009-runner-weekly-token-budget-30m.md) and
[plan-010](plan-010-governance-evolution-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired.md).
It moves the external workflow runner of line `trunk` from runner-1.2.13 (task-189) to runner-1.2.16.

On 2026-12-09 the approver asked whether 1.2.16 fixes what this repository reported, and chose to prepare its adoption
before the tag. Two of the bugs this repository filed against the runner are fixed in 1.2.15 (tagged 2026-12-08), and
1.2.16 carries them:
- [bug-062](../memory/bug/bug-062-the-wingfoil-runner-arm-s-build-step-implements-nothing-the-runner-prompts-a-phase-without-actions-as-a-checkpoint.md) (a phase with a role and no actions was written "a checkpoint", so task-187's dry run
  implemented nothing): 1.2.15, item 5;
- [bug-064](../memory/bug/bug-064-the-runner-s-read-allowlist-lacks-wingfoil-memory-show-a-step-cannot-read-the-element-it-works-on.md) (`memory show` missing from the reads every role may run): 1.2.15, item 6.

The same release carries this repository's requests 3 (the `--add-dir` rules reach Claude Code) and 4 (the live checks'
times in the record). bug-061 was this repository's own and is fixed by task-190.

The wingfoil-runner arm pins its own runner (runner-1.2.11, `arms/wingfoil-runner/`), apart from this repository's
line. Moving the arm is benchmark work, not governance: a separate W21 task, outside this run, with its own dry run.

### Assessment

**1. What 1.2.14 to 1.2.16 change for line `trunk`.**
- **1.2.14:** a shell that runs a script from a pipe it cannot see is refused; the stop file moves to the state
  folder; costs in the journal carry at most 4 decimals; `integration.refresh_before`; opencode in container mode.
- **1.2.15:**
  - the home fetches `trusted_ref` before its drift check;
  - a network that does not answer no longer stops the loop (`network.*`);
  - desktop notifications through one gate (`notify_per_minute`);
  - a phase's description reaches the prompt (bug-062);
  - `memory show` among the reads (bug-064);
  - `refresh_before` always merges, and a conflict opens a notice;
  - defaults and doctor checks for the limits;
  - `resumes=` on a resumed step;
  - the `--add-dir` rules and the live checks' times (requests 3 and 4);
  - `lines.<line>.not_owned`; `workflow end` only on the line's own runs.
- **1.2.16:**
  - a failed check's reason is its verdict and first failed test, not the first line of stderr (a jsdom warning, for
    this repository's vitest output);
  - `resumes=` after any rejection;
  - `run.mjs --check-config`;
  - `tests-red` without a `test` script;
  - a notice when a held step waits on elements no step moves (`unmoved-<line>-<element>`);
  - the `distinct` notice and the doctor's `distinct_from` warning with `agents: team`;
  - the verb test runs `config.cli` from the project root.
- **Keys this repository's `config/runner.yaml` would need:** none. Every new key has a default.

**2. A probe on a disposable clone of the trunk, 2026-12-09, at `bf2e9539`.**
- `git apply --check <runner package>/patches/from-1.2.13-to-1.2.16.patch`: clean. It changes 7 files:
  `scripts/runner/{MANIFEST.sha256,VERSION,journal.mjs,lib.mjs,run.mjs,runner.test.mjs}` and
  `scripts/checks/tests.mjs`.
- `node scripts/runner/manifest.mjs --check --digest
  sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`: ok, runner 1.2.16, 17 common files, the
  machine file `scripts/setup/codex-apparmor.sh` left out.
- `node --test scripts/runner/runner.test.mjs`: 165 passed, 0 failed, 1 skipped.
- `node scripts/runner/run.mjs --check-config`: ok, with two warnings for `checkout` and `worktrees`, which live in the
  git-ignored `config/runner.local.yaml` that a clone does not have.
- **Not yet true:** 1.2.16 has no tag. Its changelog gives the digest above for the untagged build. The apply waits for
  the tag and takes the tag's digest; if it differs, the task records both.

**3. What it does not change.** The runner's roles, permissions and live check (`full-suites`, plan-010) stay as they
are. `scripts/checks/tests.mjs` is a common file of the manifest: its change (item 5 of 1.2.16) is the runner's.

**4. Why now.** No task is in review and W21's tasks are done, so the line can stop between two steps. The adoption
comes before plan-006's calibration (step 3), which measures the wingfoil-runner arm; the arm's own move is the
separate task above.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | a decision-log carrying the move to runner-1.2.16 through one task |
| 3 | approve | approver | the ruling on the decision-log, once 1.2.16 is tagged; a reject goes back to step 2 |
| 4 | apply | facilitator | the task, built in a session: the patch, the digest, the runner's tests, the config test's version mentions, the full suites |

## Handoff

- **The approver:**
  - the decision-log's ruling, after the tag;
  - the task's triage, review and approve gates;
  - stopping the line between two steps for the apply;
  - the push, and the home's update after the merge;
  - the loop's restart.
- **The agent alone:**
  - the assessment and the decision-log;
  - the task's build on a task branch.
- **Done when:**
  - `origin/main` has runner-1.2.16 under `scripts/runner/`;
  - the full suites are green;
  - from the home, the runner's doctor and `--check-config` answer `ok` at 1.2.16.
