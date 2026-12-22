---
id: task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
type: task
title: "S5's runner task: the oracle's expected and ambiguity items, the answers file's scripted approver and M-A1 to M-A3 from a stored judgment"
status: in-progress
release: v0.4
wave: W23
features: [F6.5]
acceptance: [scenarios.feature, runner.feature, scoring.feature]
requirements: [REQ-FMT-15, REQ-RUN-24, REQ-SCO-21]
tags: ["s5","runner","scoring","v0.4"]
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. S5's runner task builds what the bench needs to run and score S5 with no judge call: the oracle's
`expected[]` and `ambiguities[]` (REQ-FMT-15's oracle part), the answers file and the neutral approver's scripted rule
(REQ-RUN-24), and M-A1 to M-A3 from a stored judgment (REQ-SCO-21). It writes no held-out content: S5's content task
does, in the approver's session.

**Done** means: a fully held-out scenario can declare the oracle's items and an answers file, `validate` refuses what
REQ-FMT-15 refuses, a run answers questions by the scripted rule, and `score` reads a stored `judgment.json` into
`score.json` (settled and per-judge figures, `not judged` with no judgment).

## Acceptance criteria

1. Red first: REQ-FMT-15's `validate` refusals (answers or judged items without `holdout: full`, duplicate ids, an
   empty list, items with no text in the hold-out, an answers file with no `default`, an empty `match`), in
   `scenarios.feature`, on fixture scenarios with a fixture hold-out.
2. Red first: REQ-RUN-24's rule with the scripted fake agent, in `runner.feature`: a matching entry's reply, the
   default, the first of two matching entries, a session not waiting left unanswered, the reply and the entry's id
   recorded as the intervention.
3. Red first: REQ-SCO-21's scoring, in `scoring.feature`: the same `judgment.json` scores the same `score.json`,
   `unsettled` counted as not covered with its count beside, each judge's own M-A1 and M-A2 with its `unanswered`
   count, M-A3 from the interventions, `not judged` with no judgment, no verdict by item in `score.json`.
4. Characterization: every scenario without the new fields validates, runs and scores as before.
5. Checks: `scripts/pre-review.sh main`, the docs, traceability and unit tests, the full suites (the CI's live check);
   an independent review (dl-020).

## Design

The fixtures' interview, answers and items are invented for the tests and are not S5's; nothing of S5's real content
enters the public tree. The work follows requirements 1.73 (REQ-FMT-15, REQ-RUN-24, REQ-SCO-21) and builds on the
held-out mechanism of task-197 (`src/scenario/held-out.ts`) and the neutral approver (`src/core/approver.ts`).

### Classification of the acceptance criteria

| # | Criterion | Kind |
|---|---|---|
| 1 | `validate`'s refusals for the oracle's items and the answers file (`scenarios.feature`) | red first |
| 2 | The scripted rule, with the scripted fake agent (`runner.feature`) | red first |
| 3 | M-A1 to M-A3 from a stored `judgment.json` (`scoring.feature`) | red first |
| 4 | A scenario without the new fields validates, runs and scores as before | characterization |
| 5 | Checks and the independent review (dl-020) | checks, no new behaviour |

Each red scenario is written first, on invented fixtures, and seen failing for the right reason before the code.

### Scenario format (REQ-FMT-15, oracle and answers part)

- `src/core/scenario.ts`: the card's `oracle` gains `expected[]` (items `{id, kind: requirement}`) and `ambiguities[]`
  (items `{id, kind: ambiguity, question_counts}`); both default to `[]` and are absent from every existing card, so
  criterion 4 holds by construction. The card gains `answers: {file}`. Fields are by id and kind only.
- The hold-out holds the text: `oracle/items.yaml` (id → text, covered by the `oracle` digest, which already hashes
  `oracle/`) and the answers file (entries `{id, match[], reply}` and one `default`), read by the run like the
  prompts. The answers file lies under a new `answers/` directory that `inputsDigest` adds to its tops; the layout
  constants and path helpers stay in `held-out.ts`, the one place that builds those paths.
- `src/scenario/load.ts` checks, naming the field: `answers` or judged items with a `holdout` other than `full`;
  duplicate ids across the two lists; an empty list (declared and empty); an item with no text in `items.yaml`; an
  answers file with no `default`; an entry with an empty `match` (or an empty phrase in it). Entries with a repeated id
  are refused too, since the id is what the intervention records.
- The loaded `Scenario` carries the items and the parsed answers for the run; `read: 'inputs'` opens the answers file
  and never `items.yaml`, so a run never reads the oracle (REQ-CLI-10 as amended in 1.70).

### The scripted approver (REQ-RUN-24)

- A pure function in `src/core/approver.ts`, `answerFromFile(question, answers)`: the first entry in file order with a
  `match` phrase the question contains (case-insensitive), else the `default`; it returns the reply and the entry id or
  `default`. No model is called.
- `runStep` (`src/runner/run.ts`): where the neutral approver replies to a waiting session, a scenario with `answers`
  asks the function when the session ends on a question. A session the policy does not see as waiting is not answered
  (REQ-RUN-06). The reply and the entry id are recorded in the `Intervention` (a new optional `entry` field), so the
  record keeps REQ-RUN-09's shape for every other intervention. The rule is a change of approver policy version: the
  scenario is refused under a policy older than the one that implements it, as `verdictPolicyIssue` does for verdicts.
- Open point, settled in the red step: which `InterventionKind` a question gets (`question` if the policy has one, else
  a new kind). It is read from `src/core/approver.ts` there and noted if it changes the policy's version.

### Scoring (REQ-SCO-21)

- A new `src/scoring/judged.ts`, called from `scoreRun` only for a scenario with items: it reads the newest
  `judgment.json` of the run (never calls a judge) and returns `m_a`: for the settled verdicts M-A1 (covered ÷
  expected), M-A2 (flagged ÷ ambiguities), their counts, the `unsettled` count beside (an unsettled item counts as not
  covered or not flagged), M-A3 (the count of questions put to the approver, from the run's interventions that carry an
  answers-file entry id), the judge version, and for each judge its own M-A1 and M-A2 counts and ratios with its `unanswered`
  count. With no judgment, M-A1 and M-A2 are `not judged`, never zero.
- `judgment.json`'s reader is a small validated type for what scoring needs (the judge's task owns the writer); it
  refuses a malformed file with the path. Same judgment, same bytes: ratios are computed once, from integers, in the
  key order of `SCORE_FILE_KEYS`.
- `score.json` (public form, `src/scoring/held-out.ts`) holds ids, kinds, counts and ratios only; no verdict by item and
  no reason. The judge's cost is stored apart from M-K1 and is the judge's task's, not this one's.
- `ScoreFile` gains an optional `m_a` key (absent for a scenario with no items, so criterion 4's bytes do not change);
  the key is added to `SCORE_FILE_KEYS`, and `score_version` stays unless a characterization scenario shows a change.

### Out of scope

The judge itself, its pin in the campaign file, REQ-CLI-15, the page (REQ-RES-13) and S5's real content: the judge's
task and S5's content task. Acceptance features gain scenarios, and `traceability.md` the rows that name them.

### Fixes

No bug is fixed by this task.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
