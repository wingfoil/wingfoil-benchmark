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
### Session 2 (build, after ruling N-031)

- **AC 3, closed with its reason (ruling N-031, approved):** REQ-CLI-10 says `campaign run` never reads the hold-out, so
  no execution runs hold-out content and REQ-RES-02's excluded branch has no trigger (task-150 deviation 1);
  `score.holdout` is the hidden tests' counts, not an execution marker. No marker is built here: a later private
  scenario's loop is the decision of its own that REQ-RES-02 names. The test that pins today's behaviour was added
  (`test/unit/results/review.test.ts`, "publishes the findings of every run with a loop, in every arm"; it passes, and
  was not red first since it pins existing behaviour).
- **AC 1, the list.** Command (Grep, case-insensitive, over the v0.2 and v0.3 tasks, task-100 to task-159):
  `grep -rniE 'follow-up|deferred|not done|left for|left to|\bgap' docs/memory/task/task-1[0-5][0-9]-*.md`
  (41 matches in 26 files), each read by hand. Dispositions:

  | Source task | Follow-up | Disposition |
  | --- | --- | --- |
  | task-109 (needs-info answers) | four `needs-info` notes unanswered | fixed: task-112 answered them |
  | task-109 (retrospective phase) | what closes the phase | placed: WingFoil's feedback (W-19), not this repository's code |
  | task-100 | F-042 (`directive create` writes no body) | placed: a WingFoil feedback note, not ours to fix |
  | task-106 | classifier v2's gaps | placed: W25, as the triage says |
  | task-107 | Resource's size under Codex | closed: dropped as a stated limit, as the triage says |
  | task-116 | S10's fifth step (a request to another role) | placed: v0.4's planning (dl-029/dl-036) |
  | task-124 | the manual's second "then `workflow next`" after a `finalize` | closed: the manual is part of the measured arm and its digest; a change is a method change for the arm's own task (task-173), not a cleanup |
  | task-135 finding 6 | classifier policy on the method page | fixed: task-136 |
  | task-140 | record dates not ordered; profile `harnesses` keys unchecked | fixed: task-141 (`configurations.test.ts` "records whose dates are not in non-decreasing order"; `dry-runs.ts` reads the profile's harnesses) |
  | task-142 | method-page block for the configuring agent | fixed: task-146 (`configuring.test.ts`) |
  | task-152 | pin refresh | placed: task-171 |
  | task-153 | the loop's two writers extracted | fixed: task-164 (bug-052, a tested writer) |
  | task-154 | 1.1 dry runs unscored, ledger lines 208–215 | fixed: `docs/calibration/v0.3-ledger.md` holds lines 208–215 now |
  | task-132, 138, 103, 126, 129, 133, 139 | "left to" the maintainer, the approver or a later task | each read: the later task or the approver's wording exists; nothing left in code |

  Nothing remains for AC 5: no item needs a code fix of its own, so no test is added beyond AC 2 and AC 3.
- **AC 4, `docs/evaluate.md` against the published figures.** The published site could not be fetched from this session
  (WebFetch was denied), so the check is against the stored aggregate the site is built from
  (`results/81ebb2691f9c/1/aggregate.json`, Sonnet 5.5, S1 the mean of three runs): the arm costs recomputed by a
  throwaway test (deleted) are baseline 1.1648, baseline-docs 1.5340, WingFoil 1.8988, Spec Kit 2.0652, speckit-docs
  1.1458, OpenSpec 3.2057, openspec-docs 1.1457 USD, ratios 1.317, 1.630, 1.773, 0.984, 2.752, 0.984: every figure of
  the page's table matches. The checks-kept and hidden-test counts were recomputed from the stored scores by task-155's
  second review (2026-11-18) and are not recomputed here. The page's v0.3 figures come from the calibration, which no
  site publishes (v0.3's reference campaign has not run). No difference found: `docs/evaluate.md` is unchanged. Deviation,
  for the gate: the site itself was not read.
- **AC 4, second attempt (after the review's park of 2026-11-27).** The site was tried again through the web-fetch
  agent and failed the same way (WebFetch permission not granted, before any page was read); a `curl` of the page needs an
  approval a headless run cannot get. The site stays unread. Ruling asked of the approver: accept the stored-aggregate
  check above as AC 4's evidence, or read the site and compare its table.
- **AC 4, ruling N-032 (approved):** the stored-aggregate check is AC 4's evidence. The site is generated from
  `aggregate.json` alone (REQ-RES-02), and the approver's session read the published execution 81ebb2691f9c/1 on
  2026-11-27: its figures match the stored aggregate (e.g. S1 baseline-docs M-K1 0.4609 EUR published, 0.46087 stored),
  and the site shows no per-arm USD totals, which `docs/evaluate.md` takes from the release notes and the aggregate. No
  site fetch is needed; AC 4 is closed with `docs/evaluate.md` unchanged.
- **AC 2, the whole class (review of 2026-11-27).** `.prettierignore`'s unanchored `docs/` also hid `test/unit/docs/`
  (six test files, five of them unformatted). Now `/docs/`, `/dist/`, `/coverage/`, `/runs/`, `/results/` and `/spikes/`
  are anchored, and `npm run format` formatted `test/unit/docs/{evaluate-page,required-lists,runner-config,
  wingfoil-feedback,workflows-config}.test.ts`. `test/unit/scripts/prettierignore.test.ts` checks, for each of the six
  patterns, that the top-level folder is ignored and `src/<dir>/` and `test/unit/<dir>/` are not, and that no
  `name/` pattern is left unanchored. `.wingfoil/` stays unanchored on purpose: anchoring it would reformat
  `test/fixtures/scenarios/T2/1.0/arms/wingfoil/.wingfoil/dna.yaml`, a fixture whose bytes are hashed. Checks:
  `npm run format -- --check` clean; `npm run test -- test/unit/scripts/prettierignore.test.ts test/unit/docs`: 7 files,
  53 tests passed.
- **AC 6, partial:** `scripts/pre-review.sh main` first reported two files Prettier still flagged
  (`src/results/aggregate.ts`, `test/unit/results/aggregate.test.ts`); formatted and committed.
