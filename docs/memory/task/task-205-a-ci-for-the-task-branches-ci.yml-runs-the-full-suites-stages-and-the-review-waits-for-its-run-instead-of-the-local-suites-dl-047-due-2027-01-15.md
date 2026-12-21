---
id: task-205-a-ci-for-the-task-branches-ci.yml-runs-the-full-suites-stages-and-the-review-waits-for-its-run-instead-of-the-local-suites-dl-047-due-2027-01-15
type: task
title: "A CI for the task branches: ci.yml runs the full suites' stages and the review waits for its run instead of the local suites (dl-047, due 2027-01-15)"
status: in-review
release: v0.4
wave: W22
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","ci","governance","v0.4"]
---

## Context

Part C of [dl-047](../decision-log/dl-047-runner-1.2.26-for-line-trunk-with-four-keys-through-one-task-the-full-suites-and-the-integration-test-stay-local-until-a-ci-task-closes-the-exception-by-2027-01-15.md), filed by the apply step of [plan-013](../../plans/plan-013-governance-evolution-runner-1.2.26-the-loop-that-waits-longer-build-steps-environment-halts-and-the-dated-exception-for-the-checks-the-ci-will-take.md). The common rule of
the projects on the runner (relayed on 2026-12-16) moves to a project's CI every check the runner runs on this machine
that takes more than 5 minutes per round on average. Two of line `trunk`'s checks are over it: the full suites before
each review round (20.7 minutes per round, 35 rounds) and the integration test before each integration (14.3 minutes,
14 rounds). This repository has no CI, so dl-047 keeps both local as a **dated exception until 2027-01-15**, and this
task closes it. If it is not done by then, the approver decides again.

It comes after [task-204](../task/task-204-runner-1.2.26-for-line-trunk-the-patch-its-digest-stop-on-none-longer-build-steps-and-the-environment-exit-dl-047.md) (runner-1.2.26). It is filed under W22 because that is the wave open when it
was filed; it is governance, not part of W22's "Ends with".

**Done** means:
- each push of a `task/*` branch runs the full suites' stages on GitHub's runners;
- the review step's live check waits for that run's outcome for the step's head commit instead of running the suites
  on this machine;
- the integration test either waits for the same run or is shown under 5 minutes per round;
- dl-047's exception is recorded as closed.

## Acceptance criteria

1. **The workflow** (red first where a test can hold it). `.github/workflows/ci.yml` runs on pushes of `task/**` and
   `main`: lint, `npm test` with coverage, build, `test:bin` and `test:runner` first, `test:docker` after them in a job
   of its own if GitHub's runners serve it (else the notes say why and keep it local, a narrower exception for the
   approver). The WingFoil clone is taken in the job from the public repository at the pinned version; no machine path,
   no credential, no private project's name in the file.
2. **The branches reach origin.** A task branch is pushed when the runner's step leaves it, through the runner's own
   key or a push workflow, whichever the runner of that day supports. The design names the choice and why.
3. **The review waits for the CI.** The `full-suites` live check becomes a wait on the CI run of the step's head commit
   (`gh run watch --exit-status`, within `limits.step_timeout_minutes`), or the runner's own CI check if the runner has
   one by then. A missing run or a CI outage exits 75 with `environment: <why>` (dl-047 as amended, task-204), not as a red
   of the code: the review step reads the exit and its reason. Runner-1.2.26 halts the line on that exit for bound
   checks only; if the runner of that day halts on a live check's exit too (asked on 2026-12-16), the line halts.
4. **The integration test.** `integration.test_command` waits for the same run, or the notes show it under 5 minutes
   per round over a week of the journal.
5. **The figures.** The notes give each stage's time on GitHub's runners next to the local figures of plan-013, and
   the local time the line saves per round.
6. **Checks.** Prettier, typecheck (bug-058's red is on `main`), `governance-valid.mjs`, the CI green on the task's own
   branch, and an independent review.

## Design

Written at the task's start (2026-12-21), on runner-1.2.30, with the approver's choices of that day.

- **The workflow** `.github/workflows/ci.yml`, named `ci`, on pushes of `main`, `runner/ci/**` and `task/**` (and by
  hand). Job `suites`: lint, `npm test` (coverage), build, `test:bin`, `test:runner`, in the order of
  `scripts/full-suites.sh`. Job `docker`, after it: `test:docker`, with the public clones it reads, WingFoil at
  `v0.3.1` (the WingFoil under test of `test/docker/run.test.ts`) and Spec Kit at `v1.1.0` (the arm's pin), both passed
  as `BENCH_WINGFOIL_REPO` and `BENCH_SPECKIT_REPO`. `permissions: contents: read`, no secret, no machine path.
- **The hold-out stays off GitHub, and nothing is lost.** Without it, `npm test` skips 10 of 3 237 tests (S2's
  reference, S3, S8 and S10's held-out parts) and passes, coverage above the thresholds (a throwaway clone, 2026-12-21,
  `vitest run --coverage --reporter=json`). The runner's line has no hold-out either (its local siblings file names
  only the WingFoil clone), so its full suites skip the same tests today: the CI checks what the line checks. **The
  approver (2026-12-21): CI only**, no local check beside it; the held-out tests stay those of the sessions in the
  main checkout.
- **How a commit reaches GitHub (AC2):** the runner's own CI ref, `runner/ci/<line>/<element>` (`ci_push.allowed:
  true`, the default `ci_push.ref`; **the approver's choice**). The runner force-pushes the step's head there with the
  machine's git credentials and an explicit URL (so the trunk's push guard is not in its way), and deletes the ref once
  the element is integrated. Task branches stay local.
- **The review waits for the CI (AC3):** the live check `full-suites` becomes `ci: {workflows: [ci], timeout_minutes:
  40}` (runner-1.2.27's CI check, a live check since 1.2.28). The runner reads the runs of the commit through the
  GitHub API with the token of `credentials.github_token_file` (the home's `config/runner.local.yaml`, the approver's
  file: a fine-grained token with Actions read on this repository). No run, a CI past its time, no token: an
  environment fault, the line halts at once (a `ci:` check is not retried); a red CI fails the check, and the step gets
  the failed jobs.
- **The integration (AC4):** `integration.ci: {workflows: [ci], timeout_minutes: 40}` in place of
  `integration.test_command`: the integration's merged head goes to the same ref and waits for its run.
- **Docs:** rule 5 of directive `code-review` and AGENTS.md say the runner's line waits for the CI; a session still runs
  `scripts/full-suites.sh` and its gate. D8 of `docs/pack-deviations.md` follows. dl-047's exception is closed by the
  approver's amendment after the merge.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built in the approver's session, as task-196 and task-204 (the approver's ruling of 2026-12-16): it changes
`config/runner.yaml`'s live check and needs task branches on origin, which no runner role pushes. It stays `pending`
while it is built, so the running loop leaves it alone; the triage comes with the review.

### Build (2026-12-21, in the approver's session)

- **The measure behind the design.** `npm test` with coverage in a throwaway clone with no hold-out beside it
  (`vitest run --coverage --maxWorkers=2 --reporter=json`): 3 227 passed, 10 skipped (`s2.test.ts` 7, `s3`, `s8`,
  `s10` 1 each), none failed, coverage above the thresholds. The four files with the hold-out: 36 passed, 10 skipped
  in the worktree too, which takes its siblings from the trunk's local file (WingFoil clone only): the line already
  skips them.
- **First CI run** (GitHub Actions run 50842222246, `e6faa230`): `suites` green, `docker` red, 17 tests: a run writes
  the mounted workspace as the image's `node` (uid 1000) and GitHub's runner user is uid 1001. Filed as
  [bug-070](../bug/bug-070-a-run-in-a-container-fails-on-a-host-whose-user-is-not-uid-1000-the-agent-writes-the-mounted-workspace-as-node.md)
  (approved); **the approver's choice:** the docker job runs as a uid-1000 user until the fix, the step naming the
  bug.
- **Second CI run** (50851606802, `36ed795b`): green, 11 min 49 s from start to end. `npm test` 3 229 passed and 10
  skipped, `test:bin` 22, `test:docker` 23 passed and 2 skipped (S2's reference, in the hold-out).
- **The figures (AC5)**, seconds per step from the runs' jobs (`gh api …/actions/runs/<id>/jobs`), next to plan-013's
  local ones (task-203's run of 2026-12-16):

  | Stage | Local | CI, run 1 (cold) | CI, run 2 |
  | --- | ---: | ---: | ---: |
  | `npm ci` | — | 53 | 5 |
  | lint | about 60 | 23 | 15 |
  | `npm test` (coverage) | 770 | 346 | 210 |
  | build | — | 7 | 4 |
  | `test:bin` | 151 | 60 | 36 |
  | `test:runner` | — | 11 | 7 |
  | `test:docker` | 532 | red | 382 |

  The line saves the whole local time of both checks: 20.7 minutes per review round and 14.3 per integration
  (plan-013's means), now spent on GitHub's runners; the review and the integration wait about 12 minutes for the CI
  instead, with this machine idle.
- **Checks.** Prettier on every changed file; typecheck red only on `scripts/exec-bits.mjs` (bug-058, as on `main`);
  `governance-valid.mjs` ok; `test/unit/docs` 79 passed; `run.mjs --check-config` ok with the home's local file, which
  now names the GitHub token file; `--doctor` from the worktree fails only on "run from the home" and notes that a ref
  guard must accept `runner/ci/**` (the repository has no ruleset, no branch protection, no push hook).

### Review round 1 (2026-12-21, an independent read-only agent on a throwaway clone at 36ed795b): changes needed, all small

No blocker; the runner's own `configProblems` and `ciPushProblems` find nothing in the configuration.

1. **should-fix, the retries.** A `ci:` live check is not retried: `waitForCi`'s fault halts the line at once
   (`runLiveChecks` retries `run:` checks only), and `integration.ci` likewise. The comments of `config/runner.yaml`, the
   config test and the Design said otherwise: fixed; `environment_retries` stays for a `run:` check.
2. **should-fix, the jobs' bounds.** `docker` waits for `suites`, so two 40-minute bounds could pass the runner's wait
   and turn a hung job into an environment halt. Now 15 and 20 minutes, and the test checks that their sum is at most
   35 (a test of red's file changed after red, in a session: the reason is this finding).
3. **should-fix, AC5 and AC6 unrecorded.** The figures and checks are in the build notes above.
4. **nits:** `actions/checkout` and `actions/setup-node` at v5 (v4 warned of Node 20's deprecation); the WingFoil tag's
   comment says what the step does; `pipefail` in the uid-1000 wrapper; `scripts/full-suites.sh`'s exit-75 comment; rule
   5 names the CI run's address in place of the log on the runner's line; D8 says a hand push to `task/**` gives a
   second run of the same commit, the newest one read.

**Final review** (an independent read-only agent on a throwaway clone, `d4976fc2`): every fix of round 1 correct and
complete, no blocker, no should-fix. Two nits left as they are, since a test change would need the suites again: the
"thirty minutes" comment of `runner-config.test.ts`'s retry test still speaks of the local suites, and `ci.yml`'s
bound comment does not name the queue (the test does).

**Review notes.** The full suites on this machine at `d4976fc2`: `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0`, log
`task_task-205-…-d4976fc2-182440.txt`; `scripts/full-suites-gate.sh` green there, before the approver's triage commit
`20d97d70`, which changes this file only. The CI at the branch's head `20d97d70`: run 50868706048 green, `suites` 453 s,
`docker` 449 s (actions v5, `pipefail` in the uid-1000 wrapper). After the merge: the home's `--doctor` and
`--check-config`, and the approver's amendment of dl-047 closing its exception (AC, last bullet of Done).
