---
id: task-170-sync-the-wingfoil-feedback-inbox-after-the-approver-files-f-040-to-f-047
type: task
title: "Sync the WingFoil feedback inbox after the approver files F-040 to F-047"
status: in-progress
release: v0.4
wave: W20
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-02]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["wingfoil","feedback","v0.4"]
---

## Context

[rel-v0-3](../release/rel-v0-3.md)'s decision on the inbox (2026-11-22): the approver files F-040 to F-047 and the open
notes in WingFoil with the findings (dl-009), and the inbox is synced afterwards (dl-163's process). Last in W20; it
waits for the approver's filing, and may move earlier if that is done sooner.

**Done** means: every note's status in `docs/wingfoil-feedback/` matches WingFoil's answer, and the ledger says so.

## Acceptance criteria

1. `scripts/wingfoil-sync.mjs` run against WingFoil's latest release; its output quoted.
2. Each filed note gets its WingFoil reference and status; resolved notes are moved as the inbox's README says;
   `needs-info` notes answered or kept with the question.
3. The ledger updated; `memory amend`/`park` filed as the next free note (triage row 9) if not yet there.
4. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

No design change: the sync is `scripts/wingfoil-sync.mjs` by `COLLABORATION.md`'s mapping, and a note's status is set
only by what WingFoil published.

## Execution notes

- **Approver's ruling (N-034, 2026-11-27):** F-040 to F-047 are filed; WingFoil's `origin/main` (`ffad37db869e`) reads
  all eight in `docs/09_retrospectives/rl-v1/rel-v0.4-planning-feedback-triage.md` (since 2026-11-05), and bug-477,
  478, 488, 489, 492 and dl-214, 215, 218 cite them. The checkout (`~/Workspaces/WingFoil2`) is outside this run's
  reach, so the approver's session ran the sync read-only; this run did not run it.
- **AC 1 — output quoted (approver's run):** `node scripts/wingfoil-sync.mjs ~/Workspaces/WingFoil2 v0.3.2`
  (`6de2e13c004b`), grep-ref `origin/main`. Counts: resolved 25, captured 6, needs-info 4, open 15. Every note's
  status unchanged (F-040 to F-050: not read by retro-v0.3: unchanged). Warnings: F-046 cited by dl-215, F-009 and
  F-030 by dl-219, F-023 by dl-225, F-035 by dl-226, none named by a row.
- **AC 2:** no note changes status or `answered_by`: the retrospective that would read F-040 to F-050 is WingFoil's
  retro-v0.4, which has not run. Nothing to move; the four `needs-info` notes keep their answers (task-112).
- **AC 3:** the ledger's README records a sync on 2026-11-27 with no change and that F-040 to F-050 wait for
  retro-v0.4. `memory amend`/`park` (triage row 9): F-015 and F-020 already hold both (resolved), and task-127
  adopted the verbs (`amendable`, `returns:`), so no new note is filed.
- **AC 4:** `test/unit/docs/wingfoil-feedback.test.ts` and `test/unit/scripts/wingfoil-sync.test.ts`: 14 passed (the
  global coverage threshold fails on a two-file run, as expected). `scripts/pre-review.sh` is refused to a headless
  run; it, the full suites and the independent review (dl-020) are for the review step, on the approver's go.
- Commit in the task branch: the README's `Last sync` paragraph.
