---
id: task-215-s5-s-scripted-approver-answers-every-question-of-a-message-the-replies-of-all-matching-entries-in-file-order
type: task
title: "S5's scripted approver answers every question of a message: the replies of all matching entries, in file order"
status: in-progress
release: v0.4
wave: W23
features: [F6.5]
acceptance: [runner.feature]
fixes: []             # no bug: a decision of 2026-12-23, not a defect of behaviour
requirements: [REQ-RUN-24]
tags: ["s5","runner","spec","v0.4"]
depends_on:
  - task-216-runner-1.2.31-for-line-trunk-the-two-patches-their-digest-the-loop-that-waits-and-the-denies-a-launched-agent-no-longer-reads-from-the-project-s-settings-dl-049
  - task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
  - task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count
---

## Context

W23, found on 2026-12-23 while [task-210](task-210-s5-s-spike-the-judge-s-cost-per-judgment-and-s5-s-input-on-one-dry-run-measured-before-s5-is-built.md)
(S5's spike) wrote its draft: REQ-RUN-24's scripted rule replies with the first matching entry only. An agent often
puts several questions in one message, and [task-211](task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment.md)'s
`answerFromFile` gives a message with three questions one reply. An arm whose process gathers its questions before it
asks would get less information than one that asks them one at a time, for the same questions.

**The approver's decision (2026-12-23, in chat):** a message is answered with the replies of **every** matching entry,
in file order.

**Starts after task-211 is done:** it changes the code that task builds.

**Done** means: REQ-RUN-24 states the new rule, the runner applies it, and the intervention records every entry used.

## Acceptance criteria

1. Red first, in `runner.feature` with the scripted fake agent: a message that matches several entries gets their
   replies, each once, in file order, joined as separate paragraphs; the intervention records all their ids.
2. A message that matches one entry gets that reply, and one that matches none gets the `default`, never added to
   another reply. The scenario "the first of two matching entries wins" is replaced, not kept beside the new one.
3. REQ-RUN-24 is amended with a version entry (requirements, and experiment design §4.8 where it describes the rule);
   REQ-RUN-09's and REQ-SCO-21's text is searched for a single entry id and amended where it assumes one.
4. M-A3 is unchanged: it counts the interventions answered from the file (M-K2's counting), one per message, however
   many entries reply. The requirement says so.
5. Characterization: a scenario with no answers file runs as before.
6. Checks: `scripts/pre-review.sh main`, the docs, traceability and unit tests, the full suites (the CI's live check);
   an independent review (dl-020).

## Design

**Classification of the criteria.** Criteria 1 and 2 are **red first**: the `runner.feature` scenarios (several
matching entries, one entry, none, the first-wins scenario replaced) and the unit tests of `answerFromFile` are written
and seen failing before the code changes. Criterion 3 (REQ-RUN-24, experiment design §4.8, REQ-RUN-09 and REQ-SCO-21
searched for a single entry id) and criterion 4 (M-A3 unchanged, stated in the requirement) are **characterization**:
the docs and traceability tests that pass today must pass after each edit; the M-A3 count gets a red-first assertion
only if the code is found to count replies and not messages. Criterion 5 is **characterization**: the scenario with no
answers file runs as before. Criterion 6 is the checks and the review.

**Fixes:** none. The rule is a decision (2026-12-23), not a defect of behaviour (`fixes: []`).

**Code.** `answerFromFile` (`src/core/approver.ts`) returns every matching entry, in file order, each once, instead of
the first; the reply is the replies joined as separate paragraphs (a blank line between them), the `default` only when
no entry matches, never added to another reply. The intervention records the list of entry ids (or `default`); the run
(`src/runner/run.ts`) and the intervention's record in `run.json` follow, and M-A3 still counts one per message.

**Resolved points.**

- **The policy's version.** No campaign, no dry run and no result pins v6: only task-211's own text names it. So v6 is
  **amended in place**, with the reason in the version entry of REQ-RUN-24 (the approver's decision of 2026-12-23, and
  that nothing pinned v6), not a v7. If a pin is found before the code lands, the step stops and asks for a v7.
- **Entries that overlap.** With one reply per entry, the file's phrases must name one point each, since an entry
  matched by accident now adds its reply. S5's content task writes the phrases; this task only states the rule.

**Commits.** One per part: the red scenarios and tests; the code; the documents (requirements, experiment design §4.8,
REQ-RUN-09, REQ-SCO-21) with their version entries; then `scripts/pre-review.sh main`.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on branch `task/task-215-…` (<worktree>), four commits: red tests, code, documents, formatting.

- **Red first:** the unit tests of `answerFromFile` and the `s5-answers` scenarios (several entries, one entry, none)
  failed (8 of 19 tests red) before the code changed; the first-wins scenario was replaced, not kept.
- **Record shape (a choice the design left open):** the intervention's `entry` (one id) became `entries` (the list of
  ids, file order, `['default']` for the default). No run record exists in the repository with the old field, and
  M-A3 (`questionsOf`) counts interventions carrying `entries`: one per message, asserted with a two-entry intervention
  in `s5-scoring` (count unchanged at 2).
- **Documents:** requirements 1.75 → 1.76 (REQ-RUN-24, REQ-SCO-21's M-A3 clause, an amendment entry), experiment design
  1.19 → 1.20 (§4.8 and entry 24), `runner.feature`. REQ-RUN-09's row names no entry id; it is unchanged. v6 was
  amended in place: no pin of v6 was found in the campaigns, dry runs or results of the repository.
- **Checks:** `npm run pre-review -- main` green (markdown, prettier, doc-versions, tests, related tests: 179 files,
  2867 passed, 10 skipped). The full suites and the independent review (dl-020) are the next steps' work.
- **Commands:** `npx --no-install wingfoil workflow next` behaved as declared.
- **Review round 1 (park), addressed:** (1) the experiment design's `Traces to` header now names task-215 (1.20), and
  the class is closed structurally: `scripts/doc-versions.mjs` asserts, for a bumped document whose header lists
  sources, that the header names every source of the newest version's amendment entry (unit-tested). (2) Criterion 5
  now has a characterization test (`s5-answers`): a v6 run on a scenario without answers file replies as v5 does and
  records no `entries` key. Nits: singular wording made plural (run.ts, scoring/judged.ts, REQ-RUN-24, runner.feature);
  the repeat-id check trims like the default check (so `' default '` after `'default'` is now also reported as a
  repeat, in the existing test); each reply is trimmed before the join (unit-tested). `npm run pre-review -- main`
  green again (180 files, 2877 passed, 10 skipped).

**The approver's ruling after review rounds 1 and 2 (N-142, 2026-12-24).** Given in chat to the approver's session,
which wrote it here. The fix applies the edits below to the branch at `7ae1808b` and touches nothing else.

1. **The Traces-to check is removed.** `scripts/doc-versions.mjs` and `test/unit/scripts/doc-versions.test.ts` go back
   to `main`'s text, byte for byte (they undo `eeace94d`). The header of `docs/01_vision/09_experiment-design.md`
   keeps task-215 (1.20). Why: the check is in no criterion of this task, and it refuses more valid bumps than it finds
   omissions. Run over the 146 past version bumps of `docs/01_vision/` and `docs/02_specification/`, it refuses 14; read
   from the "Source:" paragraph only, as round 2 asks, it still refuses 12, seven of them bumps of
   `docs/02_specification/scenarios/README.md`, whose header lists no source per version; at most 3 look like real
   omissions, this task's included. Round 2's should-fix and its nit on the comments of `scripts/doc-versions.mjs` and
   `scripts/pre-review.sh` fall with the check.
2. **`docs/02_specification/acceptance/scoring.feature:317`.** Replace "two of which carry an answers-file entry" with
   "two of which carry answers-file entry ids". The comment round 2 places in `test/acceptance/scoring.test.ts` was not
   found there: `test/acceptance/s5-scoring.test.ts:37` is already plural and stays.
3. **`src/core/approver.ts`, `answerFromFile`.** Replace `entry.reply.trim()` with `entry.reply.trimEnd()`: a reply
   keeps its leading indent, and one blank line still separates two replies. Red first, in the test "joins the replies with
   one blank line, whatever newlines a block reply ends with" of `test/unit/core/approver-answers.test.ts`: the first reply
   becomes `'  First.\n'` and the expected text `'  First.\n\nSecond.'`.

**Ruling N-142 applied (commit on the branch, after `7ae1808b`).** (1) `scripts/doc-versions.mjs` and its test are
back to `main`'s text (`git diff main` on both is empty); the experiment design's header keeps task-215 (1.20). (2)
`scoring.feature:317` reads "answers-file entry ids". (3) `answerFromFile` uses `trimEnd()`; the unit test was changed
first and seen failing (1 of 5 red), then green. `npm run pre-review -- main` green (180 files, 2875 passed, 10
skipped).

The next review reads this fix's diff against this ruling. It does not ask for the Traces-to check again: a header that
misses a source is corrected in the document, with no structural check.
