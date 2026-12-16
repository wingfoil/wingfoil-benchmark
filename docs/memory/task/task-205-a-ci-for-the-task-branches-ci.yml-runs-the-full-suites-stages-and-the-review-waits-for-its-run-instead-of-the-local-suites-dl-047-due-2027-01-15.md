---
id: task-205-a-ci-for-the-task-branches-ci.yml-runs-the-full-suites-stages-and-the-review-waits-for-its-run-instead-of-the-local-suites-dl-047-due-2027-01-15
type: task
title: "A CI for the task branches: ci.yml runs the full suites' stages and the review waits for its run instead of the local suites (dl-047, due 2027-01-15)"
status: pending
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

To be written at the task's start, after task-204 is done: the runner's version then decides how a branch reaches
origin and whether a CI check of its own exists. The stage times of plan-013 (task-203's run of 2026-12-16: `npm test`
770 s, `test:docker` 532 s, `test:bin` 151 s, the rest about a minute) suggest the first job without Docker.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built in the approver's session, as task-196 and task-204 (the approver's ruling of 2026-12-16): it changes
`config/runner.yaml`'s live check and needs task branches on origin, which no runner role pushes. It stays `pending`
while it is built, so the running loop leaves it alone; the triage comes with the review.
