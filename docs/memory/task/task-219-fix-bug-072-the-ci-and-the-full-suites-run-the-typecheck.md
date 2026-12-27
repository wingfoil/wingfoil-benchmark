---
id: task-219-fix-bug-072-the-ci-and-the-full-suites-run-the-typecheck
type: task
title: "Fix bug-072: the CI and the full suites run the typecheck"
status: pending
release: v0.4
wave: W23
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: []      # e.g. [REQ-FMT-01, REQ-FMT-02]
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

<!-- Modules, interfaces, data formats touched; decisions taken and their reasons. -->

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
