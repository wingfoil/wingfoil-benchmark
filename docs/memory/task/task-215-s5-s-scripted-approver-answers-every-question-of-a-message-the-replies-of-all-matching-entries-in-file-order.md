---
id: task-215-s5-s-scripted-approver-answers-every-question-of-a-message-the-replies-of-all-matching-entries-in-file-order
type: task
title: "S5's scripted approver answers every question of a message: the replies of all matching entries, in file order"
status: backlog
release: v0.4
wave: W23
features: [F6.5]
acceptance: [runner.feature]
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

To be written by the start step. Two points to settle there:

- **The policy's version.** REQ-RUN-24 makes a change of the rule a new approver policy version. If no campaign and no
  dry run has pinned task-211's version, amending it in place is allowed, with the reason in the version entry;
  otherwise a new version.
- **Entries that overlap.** With one reply per entry, the file's phrases must name one point each, since an entry
  matched by accident now adds its reply. S5's content task writes the phrases; this task only states the rule.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
