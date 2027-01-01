---
id: task-227-the-ci-skips-its-docker-job-when-a-branch-changes-documents-only
type: task
title: "The CI skips its docker job when a branch changes documents only"
status: in-review
release: v0.4
wave: W24
features: []
acceptance: []
requirements: [REQ-NFR-04]
fixes: []
tags: ["ci","review-practice","v0.4"]
---

## Context

Every review round on the runner's line waits for the whole CI of the branch's head (dl-044, dl-047 C), also when the
branch changes documents only. The workflow has two jobs, one after the other: `suites` (7.0 to 8.3 minutes in the four
runs before 2027-01-01 17:00) and `docker` (5.3 to 7.4). task-225 changes files of `docs/` only, and each of its rounds
waited for both.

The docker suite builds images and runs the scripted fake agent against fixtures. It reads nothing of `docs/`, so a
change there cannot turn it red. The `suites` job does read `docs/`: the docs and traceability tests are there.

**The rule this changes, for the approver.** Rule 5 of the code-review directive wants the full suites green at the
commit a review reads. With this task, on the runner's line, a branch whose every change is under `docs/` is reviewed
and integrated on the `suites` job alone. Moving this task to the backlog accepts that. Every push to `main` still runs
both jobs, whatever it changes, and so does every other branch.

**Done** means: a branch that changes `docs/` only gets a green run with `docker` skipped, and any other change, or any
doubt, runs both jobs.

## Acceptance criteria

1. **Red-first.** A script, tested in `test/unit/scripts/` on throwaway repositories, answers whether the docker suite
   is needed for a head against a base. It answers **no** only when there is at least one changed file and every one
   is under `docs/`. It answers **yes** for: a file outside `docs/`, such as `README.md`, `.wingfoil/` or
   `site-content/`; a file renamed from outside `docs/` into it, and the reverse; a deleted file outside `docs/`; no
   change at all; a base that does not exist or shares no history; any failure of git.
2. **Red-first.** `test/unit/docs/ci-workflow.test.ts`: the `suites` job asks the script after the checkout and gives
   the answer as its output, and the `docker` job runs unless the answer is **no**. A push to `main` and a run started
   by hand never ask: they run both. The existing tests of the workflow still hold (the order, the bounds, no secret).
3. **Red-first.** A test finds that no file of `test/docker/` names a path of this repository's `docs/`, so that the
   reason for the rule cannot stop being true unseen.
4. **Characterization.** The workflow still runs on every push it runs on today. It has no `paths` and no
   `paths-ignore`: a push without a run is an environment fault for the runner, and halts the line.
5. **Documents.** Rule 5 of the code-review directive, `docs/pack-deviations.md` and the comment of `live_checks` in
   `config/runner.yaml` say what the rule now is, in one sentence each: on the line, a green CI whose `docker` job is
   skipped because only `docs/` changed counts as the full suites. `scripts/full-suites.sh` and its gate do not change:
   in a session the author runs every stage.
6. **Checks.** `npm run -s lint`, `npm run -s typecheck` and `scripts/pre-review.sh main`; the CI green on this task's
   own branch, which runs both jobs, since it changes files outside `docs/`; an independent review (dl-020). The first
   branch of documents after this task shows the skip on GitHub, and the approver's session notes its run here.

## Out of scope

Skipping a stage of the `suites` job; caching images; the runner's files (`scripts/runner/`, `scripts/checks/`,
`scripts/lib/`); the local full suites.

## Design

- **The base** is the merge base of the head and `origin/main`, which `fetch-depth: 0` brings. The line's `main` can be
  ahead of `origin/main`: the commits not pushed yet are then part of the difference. That only makes the answer **yes**
  more often, never wrongly **no**.
- **The script** reads `git diff --name-only --no-renames -z <merge base> <head>`. `--no-renames` lists both ends of a
  rename. It prints the answer and the reason, and the job writes the reason in its summary, so that the run's page says
  why `docker` was skipped.
- **The condition** is written so that an empty output runs `docker`: `if: needs.suites.outputs.docker != 'no'`. A red
  `suites` still stops it, since GitHub adds `success()` to a condition that names no status function.
- **The runner** reads the run's conclusion: a run with a skipped job and the others green is `success`. Nothing changes
  in its configuration but the comment.
- **No new job:** the answer is a step of `suites`, so the two bounds still add up to 35 minutes, under the runner's 40.
- **Order:** after [task-226](task-226-fix-bug-073-the-typecheck-reads-this-repository-s-own-scripts.md), which the line
  builds first.

## Execution notes

**Build (developer), on `task/task-227-…`, three commits in the worktree.**

- Red first: `test/unit/scripts/docker-needed.test.ts` (criterion 1), the new cases of
  `test/unit/docs/ci-workflow.test.ts` (criteria 2 and 4) and `test/unit/docs/docker-reads-no-docs.test.ts`
  (criterion 3) failed before the code (`npm run test -- <the three files>`: 11 failed of 19).
- Code: `scripts/docker-needed.sh <base> <head>` (merge base, `git diff --name-only --no-renames -z`; first line `no` or
  `yes`, second the reason; every failure of git answers `yes`). `.github/workflows/ci.yml`: the step `docker-needed` of
  `suites` after the checkout, on a push to a branch other than `main` only, writes the job output `docker` and the
  run's summary; the `docker` job has `if: needs.suites.outputs.docker != 'no'`. No `paths` and no `paths-ignore`.
- Criterion 3 reads this repository through `repoPath(`, `REPO_ROOT` or a relative path up to it: the fixture run's own
  `docs/` in `test/docker/run.test.ts` is not this repository's, and the test says so.
- Criterion 5: one sentence each in rule 5 of `.wingfoil/directives/custom/code-review.md`, `docs/pack-deviations.md`
  and the comment of `live_checks` in `config/runner.yaml`. `scripts/full-suites.sh` and its gate are untouched.
- Checks run: `npm run test -- test/unit/scripts/docker-needed.test.ts test/unit/docs/ci-workflow.test.ts
test/unit/docs/docker-reads-no-docs.test.ts` green (19 tests); `npm test` green; `npm run -s lint`, `npm run -s
typecheck` and `bash scripts/pre-review.sh main` green.
- Left for the review and the approver: the CI green on this branch (it changes files outside `docs/`, so both jobs
  run), and the skip shown on GitHub on the first branch of documents after this task (criterion 6).

**Review (reviewer, round 1, independent and read-only, at `595831d7`): accepted, no finding.**

- CI: the runner's live check `full-suites` passed at the review step's head (both jobs, since the branch changes files
  outside `docs/`).
- `npm run test -- test/unit/scripts/docker-needed.test.ts test/unit/docs/ci-workflow.test.ts
  test/unit/docs/docker-reads-no-docs.test.ts`: 19 passed.
- Design against code: merge base with `origin/main`, `--no-renames -z`, every doubt answers `yes` (the `||` in the
  step covers a missing script too); `if: needs.suites.outputs.docker != 'no'` with the implicit `success()`; the step
  asks only on a push to a branch other than `main`; no `paths`, no `paths-ignore`. The runner's `CI_GREEN`
  (`scripts/runner/lib.mjs`) already counts a `skipped` job as green, so a run with `docker` skipped passes its check.
- Reason of the rule, checked past `test/docker/`: the run image's build context is `docker/run-image/` only;
  `wingfoil-runner.test.ts` archives this repository at the commit pinned for runner 1.2.16, not at the head; the `src/`
  reads of `docs/` (`campaign-gates.ts`) take the test's temporary root. Criterion 3's guard reads `test/docker/` only,
  as the criterion asks; no read of the head's `docs/` was found through `src/`.
- Criterion 5: the three sentences agree with each other and with AGENTS.md; `scripts/full-suites.sh` is untouched.
  Traceability: REQ-NFR-04 (the review practice enforced by a script) fits. No `wingfoil` command was run by the build.
- Left for the approver, as criterion 6 says: the skip shown on GitHub on the first branch of documents.
