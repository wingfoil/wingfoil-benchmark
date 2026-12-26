---
id: task-212-s5-s-content-task-the-interview-the-answers-file-and-the-oracle-s-items-in-the-hold-out-and-s5-s-public-card
type: task
title: "S5's content task: the interview, the answers file and the oracle's items in the hold-out, and S5's public card"
status: in-progress
release: v0.4
wave: W23
features: [F6.5]
acceptance: []
requirements: [REQ-FMT-04, REQ-FMT-15, REQ-RUN-24]
tags: ["s5","holdout","v0.4"]
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. S5's content task writes the scenario itself: the fixed interview with its deliberate ambiguities, the fixed
answers file and the oracle's items (decisions 1 and 2 of 2026-12-22), all in the hold-out, and the public card
`scenarios/S5.md` with ids and kinds only. It touches the hold-out repository, so it runs in the approver's session,
never on the runner's line (dl-048).

**Done** means: S5@1.0 is in the hold-out with its digest, the card is public, `validate` accepts it, and the approver
has read the interview and the items.

## Acceptance criteria

1. The interview, the answers file (entries and one `default`) and the items (`expected[]` requirements,
   `ambiguities[]` with `question_counts`) are in the hold-out, each item one decidable statement with its evidence;
   the oracle's digest covers them (REQ-FMT-04 as amended in 1.70).
2. `scenarios/S5.md` and the scenario's public files hold no held-out text (the leak scan and the held-out checks
   green); `holdout: full`.
3. `bench validate` accepts S5 with the hold-out path and refuses it without; S5's runner task must be done first.
4. The approver's reading of the interview, the answers and the items is recorded in these notes, with the item counts
   (at least the numbers the calibration in §4.8 needs, so that 10 outputs give at least 100 rated pairs).
5. Checks: `scripts/pre-review.sh main`, the docs, traceability and held-out tests; an independent review (dl-020)
   that reads the hold-out in the approver's session.

## Design

As task-199 (S4) and task-200 (S7): the goal phase in chat, the content in the hold-out, the page and the card by role
only, the digests last. The reference is a specification, since S5 has no hidden test to run (T20).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built from 2026-12-26 in the approver's session (dl-048's exception), on branch `task/task-212-s5-content` in its own
worktree; the benchmark's loop is off.

**The approver's choices (2026-12-26, in chat, written here by the approver's session).** From the spike's findings:

- the requirements stay 14, harder: some direct ones give way to rules that take a closer reading;
- the ambiguities go from 6 to 9: two were in the draft's text, unlisted, and one is new;
- the items' ids are `Need1`–`Need14` and `Gap1`–`Gap9`, unlike a specification's own numbering;
- the answers file's phrases are made narrower, since some matched questions about other points.

**The answers' phrases, measured.** The phrases as first narrowed were tried with the runner's own function
(`answerFromFile`) on questions written by a separate agent that had read the interview only: three sets, each with
108 questions on the nine ambiguities and 40 on other points. The first set showed them too narrow, so they were
widened twice and fixed before the third set, on which nothing was tuned. The draft's own dry run is the last check:
its closing message gets the entries of the five ambiguities it asks about.

| Set | Phrases | The right entry replied | Other points that got an entry's reply |
|---|---|---|---|
| 1 | as first narrowed | 37 of 108 | 1 of 40 |
| 2 | widened once | 52 of 108 | 1 of 40 |
| 3 | widened twice, final | 95 of 108 | 2 of 40 |

Set 2 was asked to avoid the usual wordings, set 3 to use them, so the last two rows are not one scale. After the
review (below) a few phrases were added from the questions its reader wrote, and one was dropped that answered
questions about another point; none came from set 3. The final file gives the right entry to **94 of 108** of set 3,
and an entry to 2 of its 40 other questions. The three sets and the script that repeats this last measure are in the
hold-out, `reference/S5/1.0/phrases/`; its README has the command.

Each reply now says by itself what it is about, since several can come together. A question that misses its entry
gets the default and still counts as asked, unless its message also asks an approval: under approver policy v7 it
then gets the approval alone and is not counted (requirements 1.82, known limit).

**T20's reference specification** is in the hold-out (`reference/S5/1.0/`). T20 has the panel judge it before the
version is frozen; no judge can be called before task-217 builds the clients and the approver consents to the
spending. S5.md §10 puts it with the first paid calls, before the calibration's runs.

**The draft** that dry run 266 ran, and that run's private records, are a commit of their own in the hold-out,
before the final content.

**Criterion 2's page** is `docs/02_specification/scenarios/S5.md`. **Criterion 3:** `scenario validate S5@1.0` is
valid with the hold-out path and refused without. **Criterion 4:** 23 items, up to 230 pairs on 10 outputs; the
approver's reading is below.

**Checks (2026-12-26):** docs, scripts, scenario and cli unit tests 945 passed, 10 skipped; traceability and S5's three
acceptance files 64 passed; typecheck clean.

**The approver's reading (2026-12-26, in chat, written here by the approver's session), criterion 4.** The approver read
the prompt, the interview, the 14 requirements, the 9 ambiguities, the replies and the reference specification, and
accepted them as they are, with the panel's judgment of the reference (T20) left to the judges' first paid calls, before
the calibration: until then the version is not frozen.

**The independent review, round 1 (2026-12-26, dl-020).** Two fresh read-only agents, one on the public branch and
one on the hold-out. No blocker and no held-out text in the public files; both digests recomputed and matching;
every requirement supported by the interview, every ambiguity unsettled in it, and the reference specification
judged 14 of 14 and 9 of 9.

- **Public branch**, 5 should-fix and 8 nits: S5.md's wording of the step, of what an unmatched question gets and of the
  calibration's conditions; the traceability page's T20 row and the order of its amendments; a warning in the spike's
  campaign file; these notes. Applied.
- **Hold-out**, 5 should-fix and 7 nits: two replies that could mislead a careful agent, one requirement whose evidence
  was looser than its statement, and the evidence of all nine ambiguities, which did not say what a plain question or a
  choice marked as an assumption is worth.

**The approver's decision on the hold-out's corrections (2026-12-26, in chat, written here by the approver's
session).** Accepted as proposed. A question asked about the point flags an ambiguity; so does a choice marked as an
assumption, a proposal or a point to confirm, while the same choice stated as a plain rule does not. The two replies
and the requirement are corrected, five requirements say more exactly what they accept, and the card's two digests
are recomputed.

**Checks after the corrections (2026-12-26):** `scenario validate S5@1.0` valid with the hold-out path and refused
without; docs, scripts, scenario and cli unit tests 945 passed, 10 skipped; traceability and S5's three acceptance files
64 passed; typecheck clean.

**The re-review of the corrections (2026-12-26, dl-020).** A fresh read-only agent on the corrections' two diffs only:
no blocker and no leak, 2 should-fix and 3 nits; the reference specification again 14 of 14 and 9 of 9 under the new
wording, and the phrases' figures repeated. Applied: every ambiguity says that a question about the point counts
whatever the specification then says, which is the approver's decision made explicit; the phrase sets' README says how
the phrases changed after the review; one reply and one requirement worded more plainly. One nit is left: the
requirement's evidence already excludes the case it raises. The digests are recomputed and `scenario validate S5@1.0` is
valid with them.

The same reviewer then read the applied fixes: every finding resolved, nothing new, and the nit left as it is agreed.
`scripts/review-guard.sh check`: unchanged after the round.

**The CI (2026-12-26).** The full suites at 18dbe721, workflow `ci` run 52013150204: lint, test, build, bin, runner and
docker green. The commits after it touch this file only. The hold-out is published at its commit f126675, whose digests
the card holds.
