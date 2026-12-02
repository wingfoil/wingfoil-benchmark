---
id: task-184-dl-033-s-cost-by-component-on-the-site-the-results-page-the-method-page-and-the-landing-link
type: task
title: "dl-033's cost by component on the site: the results page, the method page and the landing link"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RES-02, REQ-NFR-06]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["costs","results","site","dl-033","v0.4"]
needs: [task-175-dl-033-cost-differences-between-arms-decomposed-by-component]
---

## Context

Split from task-175 by the approver's ruling on N-052 (2026-11-30): task-175's second review found its diff at 2250
added lines across 23 files, against the code-review directive's limit of about 1200, and the approver chose to move
the presentation into a task of its own rather than waive the limit. Task-175 keeps the decomposition (dl-033 points
1-4), the per-step cache figures (its criterion 3a), `bench cost-components` writing `cost-components.json`, and the
characterization on a committed v0.3 execution. This task shows what that file holds.

A first version of this presentation was written on task-175's branch (commit `7f142b10`: `src/site/cost-components.ts`,
`src/site/build.ts`, `src/site/render.ts`, `src/site/method.ts`, `test/unit/site/cost-components.test.ts` and the
results acceptance test). It is a starting point, not a delivered change: it was reviewed only as part of task-175's
rejected diff, and it reads the file shape task-175 had before its round-2 fixes.

**Done** means: the results site shows each arm's cost difference by component and the per-step cache figures from
`cost-components.json`, and the method page states how they are computed.

## Acceptance criteria

1. `cost-components.html` per execution, built from `cost-components.json` as task-175 leaves it: each arm's
   difference by component against the baseline, base apart from specific, each arm's fixed context, unattributed
   cost shown as such; linked from the landing page; an execution with no `cost-components.json` gets no page and no
   link. (red first)
2. The per-step cache figures (task-175's criterion 3a): the hit rate per step and, where the records tell it apart,
   the rules-and-decisions share, with a low-cache step flagged. (red first, a fixture with a low-cache step)
3. The method page's "Cost by component" statement, citing dl-033 and, for the cache figures, imec's broken-cache build
   at grade B, re-read at its source before the page cites it (task-175's criterion 3a). (characterization)
4. The results acceptance scenarios for the page; the site's existing pages unchanged on an execution without the
   file. (characterization)
5. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

<!-- Modules, interfaces, data formats touched; decisions taken and their reasons. -->

## Execution notes

- **Built (branch commits `01ca1d4e`, `7d19e6cf`)**: `src/site/cost-components.ts` ported from task-175's `7f142b10`
  and extended to the merged file shape (`cache`, `cache_notes`); `cost-components.html` per execution, linked from the
  landing page, absent (page and link) without the file; per-step cache table with a low-cache row flagged and the rules
  share shown only where present ("not told apart" otherwise, with the file's note); method page section
  "Cost by component"; requirements 1.65 (REQ-RES-02 names the page, which `site-spec.test.ts` demands). Only the site
  files and the results test were taken from `7f142b10`; its docs and scoring-test hunks were not (task-175 merged them).
- **Red first**: the cache tests of `test/unit/site/cost-components.test.ts` failed (2) before the cache section existed.
- **Checks**: `npm run typecheck`, `npm run lint` clean; `test/unit/site`, `test/unit/docs` and
  `test/acceptance/results.test.ts`: 340 passed. `scripts/pre-review.sh main` and the full suites were not run: the
  headless run refuses the script; the full suites wait for the approver's go. The independent review (dl-020) is next.
- **Review 1 fixes (branch commit `678e7178`)**: (1) the method page's "Cost by component" statement is now built
  only when the execution has `cost-components.json` (`costByComponentSection`, as `reviewLoopSection` is for a loop);
  the no-file acceptance test asserts `method.html` lacks `id="cost-by-component"`. (3) Citations now read REQ-RES-02 as
  amended in 1.65 (task-184), keeping REQ-SCO-13 as amended in 1.62 only for the file's contract. Checks:
  `test/unit/site`, `test/unit/docs`, `test/acceptance/results.test.ts` 340 passed; typecheck and lint clean.
- **Criterion 3 (review point 2, N-069)**: the approver rejected moving it and gave the source re-read at its origin on
  2026-12-01 (imec aistack, published 2026-09-01, "When prefix caching fails"). The method page's section now cites it
  at grade B (one run per cell): Claude Code v2.1.233 mean prefix-cache hit rate 29.84% (p10-p90 23.4-37.8%) against
  97.36% (95.9-98.6%) for the patched release, attributed to a dynamic element early in the context
  (claude-code issue 87227), with the URL and the re-read date. Only in an execution that has the file. Requirements
  1.65 text updated; the acceptance test asserts the figures, grade, URL and date. `test/unit/site`, `test/unit/docs`
  and `test/acceptance/results.test.ts`: 340 passed.
- **Review 2 fixes (branch commit `5bf4ed15`)**: (2) an absent value is no longer a measured zero: the file schema
  refines every comparison so `fixed_context` and `labels` hold both arm and against (and every component's label for
  each), refusing the file by name (`cost-components.json.comparisons.N.fixed_context.<arm>`); the page drops the `?? 0`
  and the label fallback to a dash; tests with a fixture missing one arm's fixed_context and missing labels. Checks:
  `test/unit/site`, `test/unit/docs`, `test/acceptance/results.test.ts` 345 passed; typecheck, lint clean.
  (1) The full suites and `scripts/pre-review.sh main` are not run here: the headless run refuses the script and the
  full suites need the approver's go. Before in-review: run `scripts/full-suites.sh` on the branch's final HEAD
  (`5bf4ed15` or later), name the log in Review notes, and run `scripts/pre-review.sh main`.

## Review notes

- **Review 3 (accepted, N-073)**: the code passed review (reviews 1 and 2 fixed in `678e7178` and `5bf4ed15`). The
  full suites at `5bf4ed15` were red on BIN and DOCKER because bug-056 refused them
  (`.cache/full-suites/2026-12-01/task_task-184-dl-033-s-cost-by-component-on-the-site-the-results-page-the-method-page-and-the-landing-link-5bf4ed15-195146.txt`).
  The approver session merged main into the branch (`db418150`, which brings bug-056's fix). `scripts/full-suites.sh` on
  `db418150` is green: LINT 0, TEST 0, BUILD 0, BIN 0, DOCKER 0, RUNNER 0, with BENCH_WINGFOIL_REPO set. The log is
  `.cache/full-suites/2026-12-01/task_task-184-dl-033-s-cost-by-component-on-the-site-the-results-page-the-method-page-and-the-landing-link-db418150-202533.txt`,
  and `full-suites-gate.sh` is green. `scripts/pre-review.sh main` is red only on tsc in `scripts/exec-bits.mjs`. That
  failure comes from main and is filed as bug-058, outside this task's scope.
