---
id: dl-047-runner-1.2.26-for-line-trunk-with-four-keys-through-one-task-the-full-suites-and-the-integration-test-stay-local-until-a-ci-task-closes-the-exception-by-2027-01-15
type: decision-log
title: "Runner-1.2.26 for line trunk with four keys, through one task; the full suites and the integration test stay local until a CI task closes the exception by 2027-01-15"
status: approved
tags: ["governance","runner","ci","v0.4"]
---

## Context

The external workflow runner runs this repository's work items on line `trunk`, at runner-1.2.19 since task-196
(dl-046). Runner-1.2.26 was announced on 2026-12-15 by the runner's coordination, and replaces the 1.2.25 announced
before it. On 2026-12-16 the coordination also relayed a rule common to every project on the runner: a check the runner
runs on this machine that takes more than 5 minutes per round on average moves to the project's CI, and a project
without CI keeps it local only as a dated exception in its own governance, closed by the task that creates the CI. The
approver chose on 2026-12-16 to settle both in one `governance-evolution` run, and chose the keys and the date below.

[plan-013](../../plans/plan-013-governance-evolution-runner-1.2.26-the-loop-that-waits-longer-build-steps-environment-halts-and-the-dated-exception-for-the-checks-the-ci-will-take.md) assesses runner-1.2.20 to 1.2.26 for this line, records a probe on a disposable clone
with `from-1.2.19-to-1.2.26.patch` (patch, digest, manifest, runner tests and `--check-config`, all ok, also with the
two tracked keys set), and gives the two long checks' figures: the full suites before each review round, 20.7 minutes
per round over 35 rounds, and the integration test, 14.3 minutes over 14 rounds; together 48 % of the line's time. This
repository has no CI.

## Options

1. **Runner-1.2.26 with the four keys through one task; the two checks stay local as a dated exception, and a second
   task creates the CI by 2027-01-15.** One stop of the line and one run of the full suites for seven versions; the
   common rule met in the only way a project without CI can meet it.
2. **Runner-1.2.26 alone, no key.** The version's own fixes (self-closing notices, `gate --wait`, the merge of a task
   branch with merge commits, the auth halt) without the keys. The loop keeps ending on every notice and the build
   steps keep their 45 minutes, both seen five and three times this week.
3. **Stay at runner-1.2.19.** Nothing forces a move, but the line keeps the refusals of 2026-12-16 (a gate and a close
   refused while a step ran) and falls further behind the version the runner's maintainers support. The common rule
   still asks for the exception.

## Proposal

Option 1.

**A. Runner-1.2.26 through one task**, [task-204](../task/task-204-runner-1.2.26-for-line-trunk-the-patch-its-digest-stop-on-none-longer-build-steps-and-the-environment-exit-dl-047.md), built in a session like task-196, since every file it
changes is outside every runner role's allowlist:

1. **The patch.** `patches/from-1.2.19-to-1.2.26.patch` from the runner package. It changes 8 files (6 under
   `scripts/runner/`, `scripts/checks/commit-trailers.mjs` and `scripts/checks/red-tests-untouched.mjs`), each equal
   to the tag `runner-1.2.26`'s `common/` copy.
2. **The digest.** `node scripts/runner/manifest.mjs --check --digest
   sha256:55392f477baf352f5db43b85875690c16372faf0618f21d56310e5439f8b7fcb` answers ok.
3. **Three tracked keys** in `config/runner.yaml`:
   - `loop.stop_on: none`: a halt or a notice that holds the line makes `--watch` wait, and the loop starts again on its
     own after `--resume` or the decision;
   - `limits.step_timeout_phases: { work-item.build: 90, work-item.start: 90 }`: the build and the fixer get 90
     minutes, every other phase keeps 45, each under `limits.lock_stale_minutes` (120);
   - the full-suites live check exits 75 with a line `environment: <why>` when the machine, not the code, stopped it: the
     40-minute `timeout` reached, or another run holding the suites' lock. The review step's prompt then shows the exit
     and its reason instead of a gate's red; a red stage still fails the check as today. Runner-1.2.26 halts the line
     with `halt-trunk-environment` on an environment fault of a bound check only, not of a live check (task-204's review
     round 1, 2026-12-16): that halt is asked of the runner, and adopted with a later version.
4. **One machine key, not tracked:** `credentials.claude_token_file` in the home's git-ignored
   `config/runner.local.yaml`, set by the approver with a token from `claude setup-token` kept outside every repository.
5. **The checks.** The runner's tests green, `--check-config` ok, the config test pins the version, the digest and the
   three keys (red first), `docs/pack-deviations.md` D8 names runner-1.2.26 and its digest, the full suites green on
   the task's branch, and an independent review.

**B. The dated exception.** From this decision's approval until **2027-01-15**, two checks the runner runs on this
machine stay local although they take more than 5 minutes per round on average:
- the full suites before each review round (`live_checks: full-suites`);
- the integration test before each integration (`integration.test_command`).

**C. The CI that closes it**, [task-205](../task/task-205-a-ci-for-the-task-branches-ci.yml-runs-the-full-suites-stages-and-the-review-waits-for-its-run-instead-of-the-local-suites-dl-047-due-2027-01-15.md), due by 2027-01-15:
- a `ci.yml` on `task/**` that runs the full suites' stages, the stages without Docker first (lint, `npm test` with
  coverage, build, `test:bin`, the runner's tests), `test:docker` after them if GitHub's runners serve it, the WingFoil
  clone taken in the job from the public repository;
- the task branches reach origin (today the line has `push: false` and `push_workflows` holds `sync` and `branch`
  only), through a runner key or a push workflow, whichever the runner of that day supports;
- the review's live check waits for the CI run of the step's head commit (`gh run watch --exit-status`, within
  `limits.step_timeout_minutes`) instead of running the suites, and the integration test follows the same way or
  is shown under 5 minutes.

If task-205 is not done by 2027-01-15, the approver decides again; the exception does not renew itself.

## Consequences

- **The loop.** `--watch` no longer ends on a notice or a halt. It prints "waiting (approver: …)" once and starts
  again after the decision. `--max-hours`, `--max-steps` and the stop file still end it.
- **Build and fixer steps.** Up to 90 minutes each; work still uncommitted at 90 minutes goes to the worktree's stash,
  as at 45 today.
- **The suites under load.** A suites run stopped by the machine reaches the reviewer as exit 75 with its reason, not
  as a gate's red; the line halts on it only once the runner applies the environment halt to live checks.
- **The token.** An expired login no longer stops an unattended loop for as long as the token holds. Without the file
  the line still halts with `halt-trunk-auth` at the first refusal (1.2.23).
- **What the version brings without a key** (plan-013): self-closing notices, `gate.mjs --wait`, a task branch with
  merge commits integrated by a merge, approval phases closed by `gate.mjs` only, a failed check's output in the next
  step's prompt.
- **The exception** ends with task-205's done or on 2027-01-15, whichever comes first. **Closed on 2026-12-21**:
  task-205 done (merge `9dfe2ef6`). Both checks wait on `.github/workflows/ci.yml` through runner-1.2.30's own CI check
  (`live_checks` with `ci:`, `integration.ci`, the runner's ref `runner/ci/<line>/<element>`) rather than
  `gh run watch` and task branches on origin, which C allowed; `test:docker` runs on GitHub as a uid-1000 user until
  bug-070 is fixed.
- **Later updates.** A later runner update still goes through `governance-evolution` and one task. The wingfoil-runner
  arm's own pin (runner-1.2.16, task-193) is not part of this decision.
