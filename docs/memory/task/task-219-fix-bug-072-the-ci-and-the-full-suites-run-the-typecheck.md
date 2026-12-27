---
id: task-219-fix-bug-072-the-ci-and-the-full-suites-run-the-typecheck
type: task
title: "Fix bug-072: the CI and the full suites run the typecheck"
status: in-progress
release: v0.4
wave: W23
features: []
acceptance: []
requirements: [REQ-NFR-04]
fixes: [bug-072-neither-the-ci-nor-the-full-suites-run-npm-run-typecheck-so-a-type-error-in-scripts-reaches-main-unseen]
tags: ["bug","ci","review-practice","v0.4"]
---

## Context

[bug-072](../bug/bug-072-neither-the-ci-nor-the-full-suites-run-npm-run-typecheck-so-a-type-error-in-scripts-reaches-main-unseen.md),
approved on 2026-12-23: `npm run typecheck` runs only in `scripts/pre-review.sh`, which an agent runs by hand, so a
type error reached `main` and stayed there for three weeks (bug-058).

W23, after its other tasks. **Done** means: a type error in any file `npm run typecheck` reads turns the CI and the full
suites red, and `scripts/full-suites-gate.sh` refuses the branch. Which files it reads does not change here: bug-073
holds the scripts it does not cover.

## Acceptance criteria

1. Red first: `test/unit/docs/ci-workflow.test.ts` asks for `npm run typecheck` in the `suites` job, right after the
   lint, and fails before `.github/workflows/ci.yml` has the step. The job keeps its bound of 15 minutes.
2. Red first: `scripts/full-suites.sh` runs `npm run typecheck` after the lint, writes `TYPECHECK <code>` in the log and
   the code in the summary line (`test/unit/scripts/full-suites.test.ts`).
3. Red first: `scripts/full-suites-gate.sh` refuses a summary line whose `TYPECHECK` is not 0, and one that has no
   `TYPECHECK` (`test/unit/scripts/full-suites-gate.test.ts`).
4. Checked by hand, output in the notes: a type error put on purpose in a file that `tsconfig.json` covers makes
   `npm run typecheck` exit non-zero; it is removed before the commit.
5. Documents: the texts that list the stages (the scripts' headers, the CI's job name, any runbook or directive found
   by a search) name the typecheck. bug-072's sentence on `scripts/` is corrected by the approver at its closing
   (`memory amend` is theirs); the notes give the exact words.
6. Checks: `scripts/pre-review.sh main`, the CI green before the review, an independent review (dl-020). No real-agent
   check: nothing in a run changes.

## Out of scope

The scripts the typecheck does not read (bug-073), and `scripts/runner/`.

## Design

**Classification of the criteria**

| # | Kind | Why |
|---|------|-----|
| 1 | red-first | `ci-workflow.test.ts` gains the assertion; it fails until `ci.yml` has the step. |
| 2 | red-first | `full-suites.test.ts` gains the assertions on the `TYPECHECK` stage and the summary line; they fail first. |
| 3 | red-first | `full-suites-gate.test.ts` gains two cases (`TYPECHECK` not 0, no `TYPECHECK`); they fail first. |
| 4 | characterization | `tsconfig.json` and `npm run typecheck` do not change; a type error put on purpose is observed, then removed. Output in the notes. |
| 5 | characterization | Text only: a search for the places that list the stages; no behaviour changes. |
| 6 | characterization | Checks run on the finished branch; nothing to write first. |

**Changes (each in a small commit, test first)**

- `.github/workflows/ci.yml`: in the `suites` job, a step `typecheck` (`run: npm run typecheck`) right after `lint`;
  the job name lists the typecheck; `timeout-minutes: 15` is kept.
- `scripts/full-suites.sh`: `low npm run typecheck; echo "TYPECHECK $?"` after the lint; the grep that builds the
  summary line's codes takes `TYPECHECK` too, so the summary reads `LINT 0 TYPECHECK 0 TEST 0 …`; the header names it.
- `scripts/full-suites-gate.sh`: `TYPECHECK` joins the stages that must be `0` (`for stage in LINT TYPECHECK TEST …`).
  It is required, with no `-` allowed: a summary line from before this task has no `TYPECHECK` and is refused, so the
  branch is run again. This is wanted (criterion 3) and costs one rerun on branches already summarised.
- The texts that name the stages (script headers, the CI job name, any runbook or directive found by a search of the
  repository) are updated in the same task. bug-072's sentence on `scripts/` is not edited here: the approver amends
  it at the closing, and the notes give the exact words.

**Decisions**

- The typecheck stays `npm run typecheck`, as `scripts/pre-review.sh` calls it: no new script, no new tsconfig. Which
  files it reads is bug-073's, not this task's.
- The typecheck sits after the lint and before the tests, so the cheapest checks fail first.
- The gate requires the stage rather than tolerating its absence: a tolerant gate would let a run that skipped the
  typecheck pass, which is bug-072 again.

## Execution notes

- Criteria 1 to 3 (red first): the three tests were changed first and failed (5 failed of 39 in
  `ci-workflow.test.ts`, `full-suites.test.ts`, `full-suites-gate.test.ts`), then `ci.yml`, `full-suites.sh` and
  `full-suites-gate.sh` were changed and the 39 pass. Command: `npm run test -- <the three files>`. The gate takes
  `TYPECHECK` as a required stage: a line without it, or with `TYPECHECK -`, is refused.
- Criterion 4 (by hand): a file `src/zz-type-error-probe.ts` holding `export const typeErrorOnPurpose: number = 'x';`
  made `npm run typecheck` exit 2 (`error TS2322: Type 'string' is not assignable to type 'number'`). The file was
  removed before any commit; `npm run typecheck` is clean again.
- Criterion 5: the search found the stage lists in the scripts' headers, the CI job name (`lint, typecheck, test, build,
  bin, runner`) and the README's "Full suites" section; all three name the typecheck now. `AGENTS.md`,
  `config/runner.yaml` and the directives list no stage. Older tasks' notes quote past summary lines and are history,
  unchanged.
- Words for the approver's `memory amend` of bug-072's sentence on `scripts/` (not edited here): "`npm run typecheck`
  reads `src`, `test`, `eslint` and `*.config.ts` (`tsconfig.json`), and 5 of the 34 files in `scripts/`; the others
  are bug-073's."  The figure 5 of 34 is bug-073's title, not measured here.
- Criterion 6: `bash scripts/pre-review.sh main` ends `pre-review: green` on the branch. The CI and the independent
  review follow: the CI is NOT yet recorded green. The branch is not pushed by the agent (no push allowed), so no CI
  run exists for it; run 52147012883 of 68780656 was red only at `required-lists.test.ts` (this task's empty
  `requirements`, fixed in round 2 with REQ-NFR-04). The green run id goes here before the next review. One cost, stated in the design: a branch summarised before this task needs one full-suites rerun.

**The approver's ruling after review rounds 1 and 2 (N-151, 2026-12-27).** Given in chat to the approver's session,
which wrote it here and made the edits of points 1 and 2 on the task's branch.

1. **The red CI.** The task was registered with an empty `requirements` list, which `required-lists.test.ts` refuses: it
   turned red both the branch and `main` at 1937d9ab. Round 2 put REQ-NFR-04 on `main` only, so the branch stayed red.
   `main` is merged into the branch, which brings the field; nothing else in the branch's work changes.
2. **The two long lines.** The comment of `scripts/full-suites-gate.sh` is wrapped again, and `scripts/full-suites.sh`
   keeps the stages' names in a variable that its `grep` reads. The behaviour is the same.
3. **Criterion 6's green CI.** The agent does not push, so it cannot write a run's id before the review. The evidence is
   the runner's own check, which waits for the CI on the branch's commit and gives its result to the review
   (`live=full-suites:…` in `docs/runs/`). The missing id in these notes is not a finding.
4. **The next step has nothing to build:** it checks the branch and submits it to the review.
