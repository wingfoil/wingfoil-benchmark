---
id: task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count
type: task
title: "task-207's follow-ups: the calibration's sample size stated once, unanswered pairs in each judge's agreement, the page's unanswered count"
status: in-progress
release: v0.4
wave: W23
features: [F6.5, F4.6]
acceptance: []
fixes: []             # no bug: the points are gaps in text, not defects of behaviour
requirements: [REQ-FMT-15, REQ-SCO-20, REQ-SCO-22, REQ-RES-13]
tags: ["spec","followup","v0.4"]
depends_on:
  - task-216-runner-1.2.31-for-line-trunk-the-two-patches-their-digest-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-from-the-project-s-settings-dl-049
  - task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
---

## Context

The points that [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md)'s review rounds 4 to 6 left out of scope under the approver's rulings on N-127 and
N-128 (a finding of another class goes to a follow-up element). Small text changes to the documents task-207 wrote;
W23, before the judge's task writes its acceptance.

**Done** means: each point below is fixed or answered in the documents, with a version entry, or dropped with a
reason in these notes.

## Acceptance criteria

1. Experiment design 1.17's version entry records the whole of task-207 (it records review round 1 only).
2. §4.8 gives the calibration sample's size once: "about 10" and "at least 10" outputs, two lines apart, become one
   statement.
3. §4.8 condition 3 and REQ-SCO-22 say how an `unanswered` pair counts in each judge's own agreement with the
   approver.
4. REQ-RES-13 says whether S5's page shows each judge's `unanswered` count that REQ-SCO-21 stores.
5. §4.8's short lines (the calibration bullet's "… The panel") are reflowed with the text unchanged.
6. **What the judge reads** (the approver's decision of 2026-12-23, from the spike's finding 1 in
   [task-210](task-210-s5-s-spike-the-judge-s-cost-per-judgment-and-s5-s-input-on-one-dry-run-measured-before-s5-is-built.md)'s notes): of the run's
   output, the one file the scenario's prompt asks for, the same for every arm, and no other file the run wrote or
   changed. §4.8, REQ-SCO-20 and REQ-FMT-15 say so, with the card field that names the file and what is judged when the
   run did not write it (every item not covered or not flagged, never a refusal). The counted questions and the scan
   for `leaked` names stay.
7. Checks: `scripts/pre-review.sh main`, the docs and traceability tests; an independent review (dl-020).

## Classification of the criteria

The task changes documents, not code: no behaviour is added, so no new test is written. Criteria 1 to 6 are
**characterization**: the docs and traceability tests that pass today must still pass after each edit (they pin the
version entries, the REQ ids and the links); a wording change has no failing test to write first. Criterion 7 is the
check itself and the independent review (dl-020).

## Design

A new minor version of the documents touched (experiment design 1.18, requirements 1.74, if their text changes),
each with its version entry. Points 3, 4 and 6 change what the judge's task builds: this task goes before it.

Edits by point: 1 and 2 and 5 in experiment design §4.8 and its version entry; 3 in §4.8 condition 3 and REQ-SCO-22;
4 in REQ-RES-13; 6 in §4.8, REQ-SCO-20 and REQ-FMT-15 (one file read, named by a card field; absent file: every item
not covered or not flagged). The counted questions and the `leaked` scan are not touched. One commit per point, each
followed by the docs and traceability tests; `scripts/pre-review.sh main` at the end.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- **Versions.** Experiment design 1.19 and requirements 1.75 (1.18 and 1.74 were taken by task-211 meanwhile), each
  with its entry. The six points went in one commit on the branch, not one per point: points 2, 3, 5 and 6 edit the
  same §4.8 bullet and the version entry covers all of them; a second commit reflowed one line over 120 columns.
- **Points.** 1: entry 21 records review rounds 2 to 6 (from task-207's notes). 2 and 5: "at least 10" stated once,
  the calibration bullet reflowed. 3: an `unanswered` pair is a disagreement in that judge's own agreement, in the
  denominator (§4.8 condition 3, REQ-SCO-22). 4: REQ-RES-13 shows each judge's `unanswered` count. 6: `judged_file`
  on the card (REQ-FMT-15), the one file read (§4.8, REQ-SCO-20), an absent file judged on an empty input.
- **Decision to confirm:** the card field's name, `oracle.judged_file`, is my choice; the criterion asked for "the
  card field" without naming it.
- **Review round 1 (park of 2026-12-23), fixed by class.** (A) A rule left undefined where it meets another: §4.8 now
  has a table of the judge's input (file read, absent or stripped; a counted question asked or not) that REQ-SCO-20 and
  REQ-SCO-22 cite. It says a question the agent asked wins over a missing file; an item with no input is settled not
  covered or not flagged with no verdict from either judge (not `unanswered`, not disputed); a call carries only items
  with an input, and with none no call, scan or third pass is made, the judgment stored with model ids, a usage of
  zero and no `leaked` mark; a setup-added path reads as `stripped` and `validate` refuses a reserved name as
  `judged_file`; an `unsettled` item or one with no input takes the not covered or not flagged value in conditions 1
  and 2. (B) The paraphrase "counts the same way" in §4.8 and entry 23 now cites REQ-SCO-21's own rule (not covered or
  not flagged in a judge's M-A figures, a disagreement only in the calibration's condition 3). (C) REQ-FMT-15's
  refusals of `judged_file` (missing, absolute, leaving the workspace, reserved name) have an acceptance clause in
  the same row. Entry 21 now records N-127's "always shares it" fix and round 6's short-line point; T17 and T19 name
  the one-file input; REQ-SCO-20's input sentence is a list (a) to (c); REQ-SCO-22's note about the document is gone.
  Still open for the approver: the field name `oracle.judged_file`.
- **Checks.** `npm run pre-review -- main` green on the branch after round 1's fix too (markdown, prettier,
  doc-versions, 2 test files, 35 tests). No `wingfoil` command run but the submit. No test written: documents only,
  as the classification says.

**The approver's ruling after review rounds 1 and 2 (N-140, 2026-12-23).** Given in chat to the approver's session,
which wrote it here. The four should-fix findings of round 2 stand. The fix applies the edits below **as written**,
re-wrapped to the file's width, and touches nothing else. ED is `docs/01_vision/09_experiment-design.md`, RQ is
`docs/02_specification/requirements.md`, both as they are on the branch at `a97391db`; the versions stay 1.19 and
1.75.

1. **ED, entry 23.** Replace "a run that did not write it is judged on an empty input (every item not covered or not
   flagged, never a refusal), as a table of §4.8 fixes for the file present, absent or stripped and a counted question
   asked or not (no call on an empty input); `validate` refuses a reserved name as `judged_file`" with "what an item
   is judged on when the file or the questions are missing is fixed by §4.8's table, and an item with no input is in
   no pair of the calibration; `validate` refuses a `judged_file` with a reserved name in its path".
2. **RQ, REQ-SCO-20, acceptance.** Replace "a run without that file is judged `not covered` and `not flagged` on every
   item with no call to a judge, and is not refused" with "an item with no input is settled `not covered` or `not
   flagged` with no call to a judge for it, and the run is not refused".
3. **RQ, REQ-SCO-20, what `judgment.json` stores.** Replace "each judge's model id, every item's two verdicts (or
   `unanswered`)" with "each judge's model id, the judged file's state (`read`, `absent` or `stripped`), every item's
   two verdicts (or `unanswered`, or `no input` for an item the table settles)".
4. **An item with no input is in no pair of the calibration** (the approver's decision: the table gives its value, not
   a judge, so its agreement would raise the figures and test nobody).
   - ED §4.8, calibration, the sentence that ends "with at least 15 on each side of the approver's yes and no:": put
     before it "An item with no input (the table above) is not rated and is in no pair."
   - ED §4.8, condition 1: delete "; so does an item with no input, whose value the table above fixes".
   - RQ, REQ-SCO-22: replace "an `unsettled` item, and an item with no input (REQ-SCO-20's table), take the value not
     covered or not flagged and stay in the pairs" with "an `unsettled` item takes the value not covered or not
     flagged and stays in the pairs; an item with no input (REQ-SCO-20's table) is not rated and is in no pair".
   - RQ, Amendment 1.75's entry: replace "an `unsettled` item or one with no input takes the not covered or not
     flagged value" with "an `unsettled` item takes the not covered or not flagged value, and an item with no input is
     in no pair".
5. **An empty file is a file.** RQ, REQ-SCO-20, "An item's input, by case": after "the file `read`" add "(the stripped
   copy holds it, even when it is empty)"; and "never asked about an empty file" becomes "never asked about a missing
   file". ED §4.8: "asked to answer on an empty file" becomes "asked to answer on a missing file", and in the table's
   column "The file" the word `present` becomes `read`.
6. **A reserved name anywhere the copy strips it.** RQ, REQ-FMT-15: "or a reserved name (REQ-FMT-08)" becomes "or one
   with a reserved name in it (REQ-FMT-08: in any part of the path, or at the root for the names reserved there)"; in
   its acceptance, "with a reserved name as `judged_file`" becomes "with a reserved name in its path". ED §4.8:
   "refuses a `judged_file` that is a reserved name (REQ-FMT-08)" becomes "refuses a `judged_file` with a reserved
   name in its path (REQ-FMT-15)".
7. **RQ, REQ-SCO-21 and REQ-SCO-22:** "(added in 1.73," becomes "(added in 1.73, amended in 1.75," in each row's
   title.

**Confirmed:** the card field's name is `oracle.judged_file`.

**Dropped, with the reason:** a warning when an arm's setup adds the `judged_file` path (the judgment stores the state
`stripped`, and S5's card, task-212, picks a path no arm's setup adds); the new table's width (the markdown check
passes).

**Round 3 fix (developer).** The seven edits are applied as written on the branch, re-wrapped to 120 columns
(versions stay 1.19 and 1.75): entry 23; REQ-SCO-20's acceptance, stored fields (the file's state, `no input`) and
"even when it is empty"; an item with no input in no pair (§4.8 calibration sentence, condition 1, REQ-SCO-22,
amendment 1.75's entry); `read` in the table; the reserved name in any part of the path (REQ-FMT-15, §4.8);
"amended in 1.75" on REQ-SCO-21 and REQ-SCO-22. `npm run pre-review -- main` green. Nothing else changed.

**Round 3 checks** that the seven edits are applied and nothing else changed. A finding outside them goes to a
follow-up element and does not reject.

**Review round 3 (reviewer, 2026-12-23): accepted, one nit.** Read-only check of `git diff a97391db bff1143f` (two
files: ED and RQ only). Edits 1 to 7 are each applied as written, re-wrapped only: ED entry 23; REQ-SCO-20's
acceptance, stored fields, "(the stripped copy holds it, even when it is empty)" and "a missing file"; the calibration
sentence, condition 1's deleted clause, REQ-SCO-22 and amendment 1.75's entry; `read` twice in §4.8's table and "a
missing file" in §4.8; REQ-FMT-15's reserved name in any part of the path, its acceptance and §4.8's citation of
REQ-FMT-15; "amended in 1.75" on REQ-SCO-21 and REQ-SCO-22. Versions stay 1.19 and 1.75.
- **Nit (wording, outside the seven edits):** amendment 1.75's REQ-FMT-15 summary changed "reserved-name one" to
  "reserved-name-in-its-path one", which the ruling did not list, and the round 3 note says "Nothing else changed".
  The change matches edit 6 (the summary would otherwise contradict the row), so it is kept with no fix. It is a
  one-word doc change with no code or test, so there is no diff to check. Class: an edit that follows from a listed
  one but is not itself listed. The fix for the class is for the author's note to name every such edit.
- Checks: the runner's full suites passed (not re-run here). Traceability: features F6.5 and F4.6, the four REQ ids
  named, acceptance empty (documents only, as the classification says). No `wingfoil` command run by the reviewer.
