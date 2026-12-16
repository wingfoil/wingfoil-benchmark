---
id: plan-013-governance-evolution-runner-1.2.26-the-loop-that-waits-longer-build-steps-environment-halts-and-the-dated-exception-for-the-checks-the-ci-will-take
type: plan
title: "governance-evolution — runner-1.2.26, the loop that waits, longer build steps, environment halts, and the dated exception for the checks the CI will take"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","ci","v0.4"]
---

## Context

This is the seventh `governance-evolution` run of this repository, after plan-007 to
[plan-012](plan-012-governance-evolution-runner-1.2.19-the-integration-prompt-on-merge-the-readable-log-and-the-release-file-fixes.md).
It does two things the approver chose on 2026-12-16 to settle in one run:

1. **Runner-1.2.26.** It moves line `trunk`'s external workflow runner from runner-1.2.19 (task-196, dl-046) to
   runner-1.2.26, announced by the runner's coordination on 2026-12-15 (it replaces the 1.2.25 announced before). The
   approver chose four opt-in keys to set with it (2026-12-16).
2. **The common rule on long local checks.** The coordination relayed on 2026-12-16 a rule for every project on the
   runner: a check the runner runs on this machine that takes more than 5 minutes per round on average moves to the
   project's CI; a project without CI keeps it local only as a dated exception in its own governance, closed by the
   task that creates the CI. Two of this line's checks are over the threshold, and this repository has no CI.

### Assessment

**1. What 1.2.20 to 1.2.26 change for line `trunk`** (the runner package's ADOPTION.md, one section per version).
- **Behaviour this line gets with the version alone:**
  - notices for a stale lock or uncommitted files close themselves once their cause is gone (1.2.22);
  - `gate.mjs --wait` waits for the running step instead of refusing (1.2.22). On 2026-12-16 a gate and a close were
    refused for that reason while the line ran task-203's suites;
  - at `done`, a task branch that holds merge commits is integrated with a merge, not a rebase (1.2.24). N-125's
    resolution was such a merge commit;
  - an expired or refused agent login halts the line at its first error with `halt-trunk-auth` (1.2.23; N-113 was one);
  - a phase that declares `approval:` is closed by the approver with `gate.mjs`, never by the agent (1.2.25);
  - a failed check leaves the tail of its output in the step's journal folder, and the step that runs again gets it in
    its prompt (1.2.25). On 2026-12-15 task-201's reviewer had to guess why the full suites had no summary;
  - `--dry-run` fetches origin and says when the line is behind (1.2.20); `CLAUDE_CODE_OAUTH_TOKEN` and
    `ANTHROPIC_API_KEY` reach only the claude launches (1.2.26). This line launches no other agent, and no check reads
    them.
- **Opt-in keys the approver chose to set:**
  - `loop.stop_on: none` (1.2.20): a halt or a notice that holds the line makes `--watch` wait and start again on its own
    after `--resume` or the decision, instead of ending. On 2026-12-14 and 2026-12-15 the loop ended on N-117, N-118,
    N-120, N-121 and N-122 and had to be started again by hand each time;
  - `limits.step_timeout_phases` (1.2.22): 90 minutes for `work-item.build` and `work-item.start` (the build and the
    fixer), 45 for every other phase. N-108, N-111 and N-121 were build or fixer steps stopped at 45 minutes with their
    work uncommitted. Each value stays under `limits.lock_stale_minutes` (120);
  - an environment exit from the full-suites live check: when the suites cannot judge the code because of the machine
    (the 40-minute `timeout` reached under load, or another run holding the suites' lock), the check prints
    `environment: <why>` and exits 75, so the review step's prompt shows the exit and its reason instead of a gate's red.
    On 2026-12-14 (task-198) and 2026-12-15 (task-201) the suites stopped at 40 minutes under load, and the review
    rounds read that as a red. **Corrected by task-204's review round 1 (2026-12-16):** runner-1.2.26 halts the line with
    `halt-trunk-environment` on an environment fault of a *bound* check only (`run.mjs`, `environmentFault`); a live
    check's exit reaches the reviewer and does not halt. The halt for live checks is asked of the runner;
  - the Claude token from a file (1.2.26): `credentials.claude_token_file` in the home's git-ignored
    `config/runner.local.yaml`, the token made by the approver with `claude setup-token` and kept outside every
    repository. Nothing about it goes into a tracked file; `run.mjs --doctor` checks the file, never its content.
- **Opt-in keys left out:** `co_author.mode: agent` and `co_author.emails` (1.2.20), `fallback_adapters` and
  `fallback_agents` (1.2.20, 1.2.21), `hand_records` (1.2.25, 1.2.26), `co_author.runner_commits` (1.2.25). This line
  has one agent family and records no state by hand.

**2. A probe on a disposable clone of the trunk, 2026-12-16, at `2e390b5d`.**
- `git apply --check <runner package>/patches/from-1.2.19-to-1.2.26.patch`: clean. It changes 8 files:
  `scripts/checks/{commit-trailers,red-tests-untouched}.mjs` and
  `scripts/runner/{MANIFEST.sha256,VERSION,gate.mjs,lib.mjs,run.mjs,runner.test.mjs}`.
- Each changed file equals the tag `runner-1.2.26`'s `common/` copy (`cmp`).
- `node scripts/runner/manifest.mjs --check --digest
  sha256:55392f477baf352f5db43b85875690c16372faf0618f21d56310e5439f8b7fcb`: ok, runner 1.2.26, 17 common files, the
  machine file `scripts/setup/codex-apparmor.sh` left out. This is the digest the coordination announced and the tag's
  changelog publishes.
- `node --test scripts/runner/runner.test.mjs`: 217 passed, 0 failed, 1 skipped (218 tests).
- `node scripts/runner/run.mjs --check-config`, with the home's git-ignored `config/runner.local.yaml` copied in: ok at
  1.2.26 as is, and ok again with `loop.stop_on: none` and
  `limits.step_timeout_phases: { work-item.build: 90, work-item.start: 90 }`.

**3. The checks over the 5-minute threshold** (the coordination's figures, from the runner's journal 2026-12-02 to
2026-12-16).
- **The full suites before each review round** (`live_checks: full-suites`, `scripts/full-suites.sh`): 20.7 minutes per
  round on average over 35 rounds, 72 minutes of the machine a day.
- **The integration test** (`integration.test_command`, `nice npm test --maxWorkers=2`): 14.3 minutes over 14 rounds.
- Together they are 48 % of the line's time. **This repository has no CI**: no workflow file, and no `task/*` branch on
  origin (`push: false`; `push_workflows` holds `sync` and `branch` only).
- **The stages, for the first `ci.yml`.** The logs of `.cache/full-suites/` give each vitest run's duration but no time
  per stage. Task-203's run of 2026-12-16 (25 minutes 20 seconds in all) reads: `npm test` with coverage 770 s (213
  files), `test:bin` 151 s (4 files), `test:docker` 532 s (7 files), lint, build and the runner's tests about a minute
  together.

**4. What it does not change.** The runner's roles, permissions, live check (`full-suites`, apart from its environment
exit) and `launch.allow` (`work-item` only) stay as they are. The wingfoil-runner arm pins its own runner (runner-1.2.16
since task-193): moving it is benchmark work, outside this run.

**5. When.** W22's runner tasks are done (task-203 on 2026-12-16) and the loop has ended with no work left; task-199
and task-200 are pending and built in sessions. The apply runs while the line is idle.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | dl-047: runner-1.2.26 with the four keys through one task, and the dated exception for the two long checks, closed by a CI task |
| 3 | approve | approver | the ruling on dl-047; a reject goes back to step 2 |
| 4 | apply | facilitator | task-204, built in a session: the patch, the digest, the keys, the environment exit, the config test, the full suites; task-205 filed for the CI, due by 2027-01-15 |

## Handoff

- **The approver:**
  - dl-047's ruling;
  - task-204's triage, review and approve gates, and task-205's triage;
  - the token: `claude setup-token`, the file outside every repository, and its line in the home's
    `config/runner.local.yaml`;
  - the push, the home's update after the merge, and the loop's restart.
- **The agent alone:**
  - the assessment, dl-047, task-204 and task-205's text;
  - task-204's build on a task branch.
- **Done when:**
  - `origin/main` has runner-1.2.26 under `scripts/runner/` and the three tracked keys in `config/runner.yaml`;
  - the full suites are green on task-204's branch;
  - from the home, `--doctor` and `--check-config` answer `ok` at 1.2.26, with the token file checked;
  - task-205 is in the backlog, its due date 2027-01-15 recorded in dl-047 and in the task.
