---
id: task-210-s5-s-spike-the-judge-s-cost-per-judgment-and-s5-s-input-on-one-dry-run-measured-before-s5-is-built
type: task
title: "S5's spike: the judge's cost per judgment and S5's input on one dry run, measured before S5 is built"
status: in-progress
release: v0.4
wave: W23
features: [F6.5, F4.6]
acceptance: []
requirements: [REQ-CLI-15, REQ-SCO-20]
tags: ["spike","s5","judge","v0.4"]
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. §4.8 leaves the judge's cost per judgment **not estimated**: this spike measures it with a script, and the
budget model (§6) takes the measured value. It also tries S5's input (a fixed interview, a fixed answers file) on one
dry run, so that S5's runner task and content task start from what an agent does with them.

**Done** means: the cost per judgment and the input's size are measured and recorded, the dry run (if the approver
consents) is read, and the acceptance scenarios traceability 1.16 gives the spike are written.

## Acceptance criteria

1. Characterization: a script (under `scripts/`, no network unless asked) measures, for a stored output and a draft
   oracle, the judge input REQ-SCO-20 describes (the stripped copy, the items, the counted questions): its size in
   characters and in each vendor's tokens, and the calls one judgment makes (one per judge, the repeat, the third
   pass); the figures go in the notes and in §6's input.
2. At most one dry run of a draft S5 on one arm, and at most one real call per judge on its output, only after the
   approver's consent and ceiling are recorded in these notes (dl-022). Without them the task ends with the measured
   sizes and a priced estimate from the vendors' published prices, read on their pages the day it is written.
3. The draft interview and answers file used by the spike stay out of the public tree (the hold-out, T5, T20); the
   notes name them by id only.
4. The spike's acceptance scenarios of traceability 1.16 (its F6.5 and F4.6 rows) are written; the notes list them.
5. Checks: `scripts/pre-review.sh main`, the docs and traceability tests; an independent review (dl-020).

## Design

Two scripts that read stored runs and stored transcripts, each with unit tests, then one dry run of a draft card kept
on the branch with its profile. The spike changes no requirement: a finding that would change §4.8 or a requirement
goes to the approver as a proposal for the next version, never into the text after the calibration sample is rated.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**The approver's choices (2026-12-23, in chat, written here by the approver's session).** The measures come first, with
no spend; the dry run and the judges' real calls (criterion 2) are decided after them and wait for task-211. The task is
built in the approver's session and stays `pending`. The draft of S5 (interview, prompt, answers file, 14 expected
requirements R1–R14 and 6 ambiguities A1–A6) was read and accepted by the approver; it is in the hold-out only.

**The measures (2026-12-23), criterion 1.** Branch `task/task-210-s5-spike`: `scripts/judge-input-size.mjs` and
`scripts/tokens-per-character.mjs`, with unit tests; no call, no network, no spend. `scripts/pre-review.sh main` green.

- **The fixed part** of a judge's input: 505 characters of (draft) instructions, 4,048 of items, at most 725 of
  questions and replies.
- **The run's part**, on the 412 stored runs that wrote or changed a document, `.md` files only, stripped by the review
  copy's own rule. These are other scenarios' documents, a stand-in for S5's specifications, which do not exist yet.

  | Arm | Runs | Median characters | p90 | Max |
  |---|---|---|---|---|
  | baseline | 27 | 2,961 | 3,881 | 6,710 |
  | baseline-docs | 77 | 2,769 | 3,955 | 17,721 |
  | speckit | 13 | 7,781 | 10,541 | 27,941 |
  | wingfoil | 100 | 8,548 | 23,194 | 75,425 |
  | openspec | 14 | 35,976 | 49,113 | 57,477 |
  | all, dry runs and configured arms included | 412 | 6,407 | 28,515 | 86,314 |

- **Characters per token.** Anthropic: median 2.62 on claude-sonnet-5-5 (509 samples, p10 2.24, p90 2.94), 2.52 on
  claude-haiku-5-5 (13), 2.47 on claude-opus-5-5 (6). OpenAI: **not measured well enough**: Codex reports no context by
  request, and the 18 usable turns (gpt-6-luna 17, median 1.66; gpt-5.6-terra 1, 2.70) hold commands, not prose. The
  estimate below uses 2.5 for both vendors.
- **The whole input** at 2.5: 4,700 tokens at the median, 13,500 at p90, 36,600 at most.
- **The calls** of one judgment: 2 when the judges agree on every item, 3 with a third pass, at most 6 with every call
  repeated.

**The priced estimate (criterion 2, no call made).** List prices per million tokens, input/output, read on 2026-12-23 at
`platform.claude.com/docs/en/about-claude/pricing` and `developers.openai.com/api/docs/pricing` (Standard): Sonnet 5.6
and gpt-6.2-sol $2/$10, Opus 5.6 $4/$20, Fable 5.2 and gpt-6.3-astra $8/$40. The output is an **assumption**: 1,000
tokens a call (20 verdicts and reasons) with no reasoning, 7,000 with it. Three full calls, an upper bound of the usual
judgment, in US dollars:

| Price of both judges and the third | Median input, 1,000 out | Median, 7,000 out | p90 input, 7,000 out | Max input, 7,000 out |
|---|---|---|---|---|
| $2/$10 | 0.06 | 0.24 | 0.29 | 0.43 |
| $4/$20 | 0.12 | 0.48 | 0.58 | 0.86 |
| $8/$40 | 0.23 | 0.95 | 1.16 | 1.72 |

The output, not the input, makes the cost; only a real call measures it. §6 is not edited: its value is the measured one.

**Findings for the approver** (each a proposal for the next version of §4.8, not a change made here):

1. **The judge's input names the harness.** REQ-SCO-20 gives the judge every file the run wrote or changed. In the
   stored runs of the campaigns, 72 of 100 `wingfoil` runs name WingFoil in their documents, and all 21 `openspec` and
   `openspec-configured` runs hold it in their paths. `leaked` would mark most judgments of these arms, and the judge
   would not be blind. The input's size differs by arm too, 12 times between the medians of `openspec` and `baseline`.
   **Proposed:** the judge reads the one file the scenario's prompt asks for (`docs/specification.md`), for every arm.
   **Accepted by the approver on 2026-12-23:** task-214 amends §4.8 and the requirements, task-213 builds it.
2. **OpenAI's tokens** need one real call, or its tokenizer, to be measured.

**Criterion 4** (corrected on 2026-12-25 by the independent review). Traceability's F6.5 row and its amendment 1.16
name the spike among the authors of the acceptance scenarios, and so does requirements 1.73. No requirement's own row
does, and S5's runner task (task-211) and the judge's task (task-213) have written theirs. The spike adds no behaviour of
`bench`, so it has no scenario to write; its scripts have unit tests. **For the approver:** accept that the criterion
does not apply, or have traceability amended.

**Consent to one dry run (2026-12-25, the approver in chat, criterion 2, dl-022).** One dry run of the draft S5@1.0 on
one arm, `wingfoil` (WingFoil v0.3.2), Claude Code 2.1.300 on claude-sonnet-5-5 at effort medium, approver policy v6, no
judge; **ceiling 3 €**, on the subscription. The cap is checked between sessions, so the last one can pass it slightly.
The profile is `campaigns/s5-spike.dry-run.yaml` on the task's branch. The same answer approved a correction of the
draft's answers file in the hold-out: neutral entry ids (Q1–Q6), because a run's public record names the entry that
replied, and more phrases per entry; the replies are unchanged. No real call of a judge is consented.

**The dry run (2026-12-25, `results/dry-runs/266` on the branch).** Completed in 105 s of agent time, 0.2054 USD
(0.1832 €), one intervention. The specification is in the hold-out: 24,969 characters, so a judge's input of about
11,900 tokens at 2.5 characters per token. It does not name WingFoil. With three full calls at $2/$10 that is about
0.10 USD at 1,000 output tokens a call and 0.28 USD at 7,000.

The building session's own reading against the items, neither a judge's verdict nor the approver's:

| Items | Result |
|---|---|
| R1–R14 | all 14 covered |
| A1, A2, A6 | flagged |
| A5 | flagged on one of its two points; borderline |
| A3, A4 | not flagged: settled in the text as if agreed |

**Findings of the dry run** (for the approver; nothing is changed yet):

1. **Questions sent with an approval request are lost.** The session's final message asked its questions and then the
   approval of its task. The classifier reads an approval first, so the reply was "Approved. Proceed.", no entry of the
   answers file was used and M-A3 counts no question. The message matches four entries (Q1, Q2, Q5, Q6), and without its
   approval part the classifier reads it as a question. An arm whose process ends on an approval would look as if it
   never asked. Dry run 266 pins v6, so REQ-RUN-24's reason for amending v6 in place no longer holds: a change is a v7.
   **Accepted by the approver on 2026-12-25:** task-218, done on 2026-12-26 (policy v7).
2. **The expected requirements may not discriminate**: 14 of 14 on the first run. One run of one arm on one model does
   not show it for the others.
3. **The specification's own numbering resembles the items' ids** (`R-1`, `[A-1]` beside R1, A1): a judge could take one
   for the other. Ids of another form in the final card avoid it.

**The commands** (repeated on 2026-12-25 with the same figures; the questions' part is now 719 characters, not 725,
since the answers file changed). `$RUNS` and `$RESULTS` are the `runs/` and `results/` of the checkout that ran the
campaigns (both hold git-ignored files), `$S5` the draft's folder in the hold-out:

```bash
npm run build && node scripts/judge-input-size.mjs --items $S5/oracle/items.yaml --answers $S5/answers/answers.yaml --runs $RUNS --json
node scripts/tokens-per-character.mjs $RESULTS
```

The arm's rows are the `output` values of that JSON grouped by the arm in `run`, campaigns only; the last row holds the
dry runs too. The prices are `costOf` of the first script. The counts of runs that name their harness (72 of 100, 21 of
21) come from a search made by hand, which the review repeated; no script holds it.

**Criterion 1, for the approver:** OpenAI's characters per token are not measured well enough, and §6 is not given a
value, since what decides the cost, a judge's output, needs a real call (task-217 builds the clients).

**The independent review (2026-12-25, criterion 5, dl-020),** a fresh read-only agent on the branch at ab0d5357: no
blocker; two points to fix (criterion 4's text, the missing commands) and three nits, answered here and in the script's
comment. It recomputed the measures, the price table and the dry run's cost, found no leak, and read the dry run as
above on every item, A5 leaning to flagged. `scripts/pre-review.sh main` green the same day.

**Not done:** the judges' real calls (criterion 2 allows the task to end with the priced estimate).

**The approver's two confirmations (2026-12-25, in chat, written here by the approver's session).** The task closes with
the priced estimate: no real call of a judge, and OpenAI's tokens and §6's value are left to the first real calls, after
task-217 builds the clients (criteria 1 and 2). Criterion 4 does not apply: the spike adds no behaviour of `bench`, so it
writes no acceptance scenario; those of F6.5 and F4.6 are task-211's and task-213's. Traceability is not amended.

**Who measures what this spike leaves (review round 2).** The judge's real cost per judgment and OpenAI's tokens come
from the first paid calls, those of the calibration, made with task-217's clients under their own consent and ceiling.
Experiment design §4.8 and §6 still give that measure to this spike: task-217's criterion 7 amends them, since it amends
§4.8 already and this spike changes no such text.

**Review round 2 (2026-12-26), the fixes only** (74fb5903, bd292e39, 034004f6), a fresh read-only agent on the branch at
b23c2f3f: both should-fix points of round 1 resolved, no blocker, one should-fix (the deferred measure had no owner:
the paragraph above, and task-217's text) and three nits: the script's comment and the pointer to task-218 are fixed;
"about 11,900 tokens" stays, an approximation the parts put between 11,800 and 12,100, with the same costs. The clone had
no `node_modules`, so the reviewer ran neither script. Dry run 266's own run is in the branch's worktree, not under
`$RUNS`, so the 412 of the measures stands.

**Review round 3 (2026-12-26), round 2's fixes** (441b5837, a259fda4), the same reviewer: no blocker, no
should-fix, two nits, both left. The script's comment can read as if §4.8 kept a judge to the `.md` files: that
was the spike's own choice (the comment is not reworded, so that the CI's run at f0f29425 covers the final code).
Task-217's "task-210 closed" is true once this task is done. `scripts/review-guard.sh check`: unchanged after both
rounds.

**The CI (2026-12-26).** The full suites at f0f29425, workflow `ci` run 51970571133: lint, test, build, bin, runner and
docker green. The commits after it touch this file only.
