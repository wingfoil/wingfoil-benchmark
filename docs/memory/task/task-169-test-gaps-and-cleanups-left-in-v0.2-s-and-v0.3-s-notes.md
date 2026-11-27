---
id: task-169-test-gaps-and-cleanups-left-in-v0.2-s-and-v0.3-s-notes
type: task
title: "Test gaps and cleanups left in v0.2's and v0.3's notes"
status: in-progress
release: v0.4
wave: W20
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-04]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["tests","cleanup","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md), triage row 9, and [rel-v0-3](../release/rel-v0-3.md)'s Retrospective ("What to change" 8): about
fourteen follow-ups were left in task notes, and plan-005's test-gap and cleanup tasks were never filed. The ones
that belong elsewhere are placed by the triage (classifier v2's gaps and the `ambiguous` hook answer with W25; the
Resource's size under Codex dropped as a stated limit; `memory amend`/`park` as a feedback note).

**Done** means: every follow-up of the list below is fixed, or closed with its reason in this task's notes.

## Acceptance criteria

1. The list: the follow-ups left in v0.3's task notes, collected by script (its command quoted) and checked by
   hand, each with its source task.
2. `.prettierignore`'s `results/` (no leading slash) hides `src/results/` from Prettier: anchored, and the files it
   hid formatted.
3. The review loop's hold-out branch (task-150): a test for the case REQ-RES-02 excludes.
4. `docs/evaluate.md` after publication (task-155): its figures checked against the published v0.3 site.
5. Each other item fixed with a test (red first for behaviour) or closed with its reason.
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

Order of work, one small commit per item, tests red first for behaviour:

1. **The list (AC 1).** A script greps the Execution notes of the v0.2 and v0.3 tasks (`docs/memory/task/`) for
   follow-ups, deferred items and "not done" lines; its command is quoted in the notes, and the output is checked by
   hand. Each item is recorded with its source task and a disposition: fixed (with its test) or closed (with its
   reason). Items the triage places elsewhere (classifier v2 gaps and the `ambiguous` hook answer with W25, the
   Resource's size under Codex, `memory amend`/`park`) are listed as placed, not worked here.
2. **`.prettierignore` (AC 2).** Anchor `results/` as `/results/`, run Prettier on the files it used to hide under
   `src/results/`, and add a test that the anchored pattern ignores the top-level folder only.
3. **Hold-out branch (AC 3).** A test for the case REQ-RES-02 excludes in the review loop (task-150).
4. **`docs/evaluate.md` (AC 4).** Check each figure against the published v0.3 site; fix the ones that differ.
5. **Other items (AC 5).** Fix each with a test, or close with its reason.
6. **Checks (AC 6).** `scripts/pre-review.sh main`, the docs and traceability tests; the full suites on the
   approver's go; then an independent review (dl-020).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

### Session 1 (build, partial)

- **AC 2, done** (branch commit "fix(prettier): anchor results/ …"): `.prettierignore` now has `/results/`. `npm run
  format` then reformatted the files the old pattern hid: `src/results/*.ts` (aggregate, campaign-compare, detail,
  dry-runs, execution, executions, finding, judgements, parity, recorded, review, runs, transcripts) and
  `test/unit/results/*.test.ts` (aggregate, campaign-compare, detail, executions, finding-values, finding,
  ignored-files, judgements, m-r-across, recorded, review, runs, transcripts). New test
  `test/unit/scripts/prettierignore.test.ts` (Prettier's `getFileInfo` with the repository's ignore file): the top-level
  `results/` is ignored, `src/results/` and `test/unit/results/` are not. It passes (2 tests); it was not run red
  first, the old pattern being replaced in the same commit.
- **AC 1, started, not finished:** a first sweep (Grep, case-insensitive, `follow-up|deferred|not done|left for|gap`
  over `docs/memory/task/task-1[0-5]*.md`) found candidates to check by hand: task-109 (needs-info answers left for the
  approver), task-136, task-141 (profile consistency, record order: both deferred from task-140's review, check if
  fixed), task-154 ("Not done yet": 1.1 dry runs not scored, ledger lines 208–215), task-124 (one-line manual
  follow-up), task-135 (finding 6, method page's classifier policy), task-150 (deviation 1, below), task-106
  (classifier v2 gaps: placed with W25), task-107 (Resource size under Codex: dropped as a stated limit), task-152
  (pin refresh: v0.4's task-171). The script and the per-item dispositions are still to be written.
- **AC 3, needs a ruling:** task-150's deviation 1 says nothing marks an execution as running hold-out content
  (REQ-CLI-10: `campaign run` never reads the hold-out), so the branch REQ-RES-02 excludes has no trigger in the code
  and no test can reach it. Proposed: close AC 3 with that reason, plus a test that a loop's findings are never
  published as such for an execution without a marker, unless the approver wants the marker built.
- **AC 4, 5, 6: not started.**
