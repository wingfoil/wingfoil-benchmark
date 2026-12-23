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

Build step, developer. Red first: each criterion's tests were committed failing before the code (`test(task-211): red
tests …` commits on the branch), then the code that turns them green.

**Where the work is** (all in `<worktree>`): `src/scenario/judged.ts` (loader: items' text, the answers file),
`src/scenario/held-out.ts` (layout: `oracle/items.yaml`, `answers/<file>`; `inputsDigest` now covers `answers/`),
`src/core/scenario.ts` (card fields `oracle.expected`, `oracle.ambiguities`, `answers`), `src/core/approver.ts`
(`answerFromFile`, `answersPolicyIssue`, policy v6), `src/runner/run.ts` (the scripted reply and the intervention's
`entry`), `src/scoring/judged.ts` and `score.ts` (`m_a`). Acceptance tests: `test/acceptance/s5-format.test.ts`,
`s5-answers.test.ts`, `s5-scoring.test.ts`, with the feature scenarios added to `scenarios.feature`, `runner.feature`
and `scoring.feature`; the fixture is `test/support/s5-fixture.ts`.

**Decisions the Design left open, settled here:**

- **The open point (the question's kind).** The policy already has `question` as an intervention kind, so no new kind is
  added. The rule is a change of policy (REQ-RUN-24: "a change of the rule is a new approver policy version"), so it is
  **policy v6** (v5 plus the answers file); a scenario with an answers file is refused under v1 to v5 at the campaign
  check and the dry run, naming the policy to pin, as `verdictPolicyIssue` does for verdicts. A scenario with no answers
  file reads v6 as v5. The five tests that listed the policy versions or used `v6` as the version that does not exist
  were updated (`v7`).
- **Held-out replies.** A run held out in full keeps `held out` as the reply of every intervention in `run.json`
  (existing rule, REQ-RES-06); the new `entry` field is kept, since it is an id. The run log names the entry, never the
  reply of a held-out file. The reply sent to the session is the file's.
- **File names the judge's task must follow.** `judgment.json` is the first judgment of a run, `judgment-<n>.json` the
  nth (n from 2): the newest is the highest number. REQ-SCO-20 says "a new file with the next number" without a name;
  this is the name scoring reads. What scoring reads of a judgment: `judge_version`, `judges` (two entries with
  `model`), and per item `id`, `kind`, `verdicts` (the two judges', in the judges' order) and `settled` (`unsettled`
  when the third pass failed); anything else in the file (reasons, usage, `leaked`, the third pass's verdict) is
  ignored. A judgment holding no verdict for a declared item, or not of this shape, is refused naming the file.
- **`score.json`.** A new optional key `m_a` (after `regression` in `SCORE_FILE_KEYS`), absent for a scenario with no
  judged item, so that no existing score changes a byte and `score_version` stays. It holds `judge_version`, `m_a1` and
  `m_a2` (`covered`/`flagged`, `total`, `unsettled`, `ratio`, or the string `not judged`), `m_a3` (`questions`), and per
  judge `model`, `m_a1`, `m_a2` (counts, `unanswered`, `ratio`). No item id, verdict, reason or text is in it. M-A3 is
  counted from the interventions of `run.json` that carry an `entry`, also for a run with no judgment.
- **`items.yaml`** maps an item id to its text, and an item with no non-empty text is refused; text of an id the card
  does not declare is not read. The loaded `Scenario` carries each item's text only when the hold-out's oracle was read
  (`validate`, scoring): a run's load (`read: 'inputs'`) opens the answers file and never `items.yaml`.
- A public (not full hold-out) `scenario.yaml` declaring the new fields is parsed, then refused naming each field
  (`answers`, `oracle.expected`, `oracle.ambiguities`), not as unknown keys.

**Not done, by the task's scope:** the judge, the judge pin, `bench judge`, the page and the real S5 content. No
traceability row changed: the rows already name the three feature files. One requirement row changed, found in the
review (round 1, SF3): `inputsDigest` covers `answers/`, so REQ-FMT-04 now says `inputs` is over the seed, the step
prompts and the answers file; requirements are at 1.74 (amendment 1.74), the version bumped once, as doc-versioning asks.

**Review round 1 (parked), each point answered** (commit `fix(task-211): review round 1 …` on the branch):

- **SF1 (a validation skipped on the card-only load):** the card-only `Scenario` now carries `answersFile`, the card's
  declaration, set in the card-only and the full load alike, and `answersPolicyIssue` reads it; `campaign validate` and
  `estimate` refuse an answers scenario under v1 to v5 as a run does (test in `s5-answers.test.ts` with `read: 'card'`,
  and in `approver-answers.test.ts`). `verdictPolicyIssue` reads the card's steps and needed no change.
- **SF2 (a ratio over an empty denominator):** two layers. The card declares both lists or neither (`validate` refuses
  one list without the other, `cardJudgedIssues`); and `ratioOf` gives `not measured`, never 0, whenever a total is 0,
  for the settled figures and for each judge's own (`own()`).
- **SF3 (spec and comment drift):** REQ-FMT-04 amended (requirements 1.74) and the comment in `held-out.ts`; no other
  text in Design, notes or README says "seed and the step prompts" of this digest.
- **N1:** a judgment item whose kind is not the card's, or an id that repeats, is refused naming the file and the item.
  **N2:** an answers entry with an empty id, the id `default` or an empty reply is refused by `validate`. **N3:**
  `verdictPolicyIssue`'s message names v6. **N4:** tests for `judgment-10` against `judgment-9`, the bytes of a score with
  no judged item scored twice, and the issue a missing `items.yaml` gives.

**Checks.** `npm run -s typecheck` and `npm run lint` were clean after the last code change. The full suite was run with
`npm test` and the pre-review with `npm run pre-review -- main`. Outcomes, as the commands printed them: `npm test`
exited 0 (`Test Files 219 passed (219)`, `Tests 3247 passed | 10 skipped (3257)`; it ran before the last commit, which
adds one unit-test file); `npm run pre-review -- main` ended `pre-review: green` (prettier, eslint, tsc, doc-versions,
the touched tests, and 179 related test files, all passed; `test:bin` skipped by the script, as nothing under
`src/cli`, `src/site` or `test/bin` changed). The CI runs the full suites (`scripts/full-suites.sh`) before the review.

**Follow-ups for the judge's task** (not filed here, they are its scope): write `judgment.json` /
`judgment-<n>.json` in the shape above; put the judge's cost apart from M-K1; show `m_a` on the page (REQ-RES-13).

**The approver's ruling after review rounds 1 and 2 (N-136, 2026-12-23).** Given in chat to the approver's session,
which wrote it here. It holds for round 3 and after.

- **The should-fix stays.** REQ-FMT-04 defines **the hold-out's inputs** once: the seed, the step prompts and the
  answers file (when the card names one). Every place below refers to that term instead of listing its parts.
- **The closed list** (the reviewer's places, and those the approver's session found on the branch at `26778db3`):
  - requirements: REQ-ARC-03; REQ-FMT-04 (what `full` keeps in the hold-out, and what `campaign run` recomputes
    `inputs` from); REQ-CLI-05's dry run; REQ-CLI-10 (its exception, and the group that reads the hold-out's inputs);
  - `docs/01_vision/09_experiment-design.md` §4.1, "for such a scenario's seed and prompts and for nothing else";
  - `docs/01_vision/06_features.md`, F3.5; `README.md`, the dry run's paragraph on a version held out in full;
  - comments: `src/core/scenario.ts` (at 347, 495, 724 and 811), `src/scenario/load.ts` (113 and 129),
    `src/runner/campaign.ts` (191), `src/runner/dry-run.ts` (46), `src/cli/preflight.ts` (253 and 323).
- **Left as they are:** the past versions' amendment entries, REQ-FMT-08's leak scan and REQ-FMT-09, the acceptance
  scenarios' and tests' names, and the descriptions of S4, S7 and HX, which name no answers file.
- **Versions:** requirements stay at 1.74, which is not on `main` yet, and its entry names every row it amends; the
  experiment design and the features document each take their next version with an entry.
- **The four nits of round 2 are fixed:** REQ-FMT-15 says both lists or neither and the entry rules (an id not empty and
  not `default`, a reply not empty); `not measured` is explained as a defensive value where it is written; the two
  scoring tests also assert the file's name; an entry's id is trimmed before both checks.
- **Review scope.** Round 3 reviews the fix diff of these points only. A place outside the closed list is a nit; a new
  finding of another class goes to a follow-up element, not to a should-fix of this task.

**The approver's ruling after review round 3 (N-137, 2026-12-23).** Given in chat to the approver's session, which
wrote it here. The findings of round 3 stand; the approver's session found the fourth edit below on the branch at
`04708725`. The fix applies these edits **as written**, re-wrapped to the file's width, and touches nothing else.

1. **`docs/02_specification/requirements.md`, REQ-ARC-03's row** (the table, not an amendment entry). Replace "holds the
   version's seed, step prompts and oracle, at the paths a public version would hold them" with "holds the version's
   inputs (the hold-out's inputs, REQ-FMT-04) and oracle, at the paths a public version would hold them".
2. **The same file, the entry of Amendment 1.70:** restore its bullets REQ-ARC-03 and REQ-CLI-10 to their text at
   `26778db3` ("a full-hold-out version's seed, prompts and oracle"; "a `holdout: full` scenario's seed and prompts, and").
3. **The same file, REQ-FMT-04's row, 1.70 (a).** Replace "for `full` the seed, the step prompts and the oracle are in
   the hold-out" with "for `full` the hold-out's inputs (defined below in this row) and the oracle are in the hold-out".
4. **`docs/01_vision/09_experiment-design.md`:** version 1.18 has no entry. Add, after entry 21:
   "22. **Amendment 1.18 (v0.4, W23, 2026-12-23).** §4.1: what a run reads of a version held out in full is now the
   hold-out's inputs (REQ-FMT-04, which defines them once: the seed, the step prompts and the answers file), since a run
   of S5 also reads the answers file (REQ-RUN-24). No design choice changes. Source:" followed by the link to task-211,
   as entry 21 links task-207, and "(requirements 1.74)."
5. **`src/scenario/load.ts`, the comment at line 129.** Replace "then its seed, prompts and oracle read from the
   hold-out" with "then its inputs (REQ-FMT-04) and oracle read from the hold-out".
6. **`docs/01_vision/06_features.md`, entry 13 (Amendment 1.8):** remove "(the record of 1.8, kept as it was; 1.10
   amends the wording)", so that the entry is again the text at `26778db3`.
7. **Width:** re-wrap to 120 columns the lines that round 3's fix made longer: `src/cli/preflight.ts` (253),
   `src/core/scenario.ts` (347, 495, 724), `src/scenario/load.ts` (113), the experiment design's line 230 and the
   README's paragraph on a version held out in full. Lines that were already longer stay as they are.

- **Before submitting,** the fix answers the seven edits one by one in these notes, each with the file and the line where
  the new text stands, read again after the commit.
- **Review scope.** Round 4 checks that the seven edits are in place as written, and that the checks are green. Any other
  finding, of any class, is listed as a follow-up and does not reject this task, unless a check is red or the diff
  changes the behaviour of the code.

**Round 3 fix: the seven edits of N-137, read again after the commit** (branch commits `docs(task-211): round 3 fix` and
`wrap the entry 22 line`):

1. `docs/02_specification/requirements.md`, REQ-ARC-03's row, 1.70 part: "holds the version's inputs (the hold-out's
   inputs, REQ-FMT-04) and oracle, at the paths a public version would hold them".
2. The same file, Amendment 1.70's entry, bullets REQ-ARC-03 (line 1410) and REQ-CLI-10 (line 1412): back to their text
   at `26778db3`.
3. REQ-FMT-04's row, 1.70 (a): "for `full` the hold-out's inputs (defined below in this row) and the oracle are in the
   hold-out".
4. `docs/01_vision/09_experiment-design.md`, entry 22 (Amendment 1.18) after entry 21 (line 895), linking task-211 and
   "(requirements 1.74)".
5. `src/scenario/load.ts`, the doc comment of the full hold-out loader (line 129): "then its inputs (REQ-FMT-04) and oracle
   read from the hold-out".
6. `docs/01_vision/06_features.md`, entry 13 (line 213): the parenthesis removed; the entry reads as at `26778db3`.
7. Width: `src/cli/preflight.ts` (253), `src/core/scenario.ts` (347, 495, 724), `src/scenario/load.ts` (113), the
   experiment design's §4.1 paragraph (230) and the README's paragraph (163) re-wrapped to 120 columns; the 1.74
   entry's paragraph also re-wrapped.

The class search for 'seed and prompts' (and the variants) over the closed list's files, outside the amendment entries
and the left-as-is list, leaves only: REQ-ARC-03's row and REQ-CLI-05 and REQ-CLI-10's acceptance parentheticals that
repeat the names of acceptance scenarios ("reads its seed and prompts and not the oracle"), which the ruling leaves as
they are. A follow-up may reword those parentheticals together with the scenarios' names.
`npm run pre-review -- main`: markdown, prettier, eslint, tsc, doc-versions, exec-bits and the touched tests green.

**Review round 4 (reviewer, a fresh headless session, read-only on the branch at `3a2931cc`), scope of N-137.**

- **The seven edits, each checked against the ruling's text.** 1: REQ-ARC-03's row (line 29) holds "holds the
  version's inputs (the hold-out's inputs, REQ-FMT-04) and oracle, at the paths a public version would hold them". 2:
  `git diff 26778db3 HEAD` on `requirements.md` has no hunk in Amendment 1.70's entry; lines 1410 and 1412 read "a
  full-hold-out version's seed, prompts and oracle" and "a `holdout: full` scenario's seed and prompts, and". 3:
  REQ-FMT-04's row (line 42) holds "for `full` the hold-out's inputs (defined below in this row) and the oracle are in
  the hold-out". 4: entry 22 of `09_experiment-design.md` stands after entry 21 with the ruling's words, the link to
  task-211 and "(requirements 1.74)". 5: `src/scenario/load.ts` 129 reads "then its inputs (REQ-FMT-04) and oracle read
  from the hold-out". 6: `git diff 26778db3 HEAD` on `06_features.md` leaves entry 13 untouched (only F3.5's row, the
  header and entry 15 differ). 7: every line the round 3 fix wrote is within 120 columns; `git diff --stat 04708725
  HEAD` touches only the seven files of the list, and in code only comments. All seven are in place.
- **Checks** (this session, on the branch): `npm run -s typecheck` clean; `npm run -s lint` clean; `npm run test --
  test/acceptance/traceability.test.ts test/unit/scripts/doc-versions.test.ts test/unit/cli/requirement-rows.test.ts
  test/acceptance/s5-format.test.ts test/acceptance/s5-answers.test.ts test/acceptance/s5-scoring.test.ts` passed (81
  tests; the exit code 1 is only the global coverage threshold, which a targeted run cannot reach); `npm run pre-review
  -- main` ended `pre-review: green` (179 related files, 2862 tests passed, `test:bin` 22 passed). The runner's live
  check `full-suites` passed. `nice`/`ionice` were refused by the sandbox, so the commands ran at normal priority.
- **Follow-up (a nit, outside N-137's scope, does not reject):** four doc comments this task added are one column past
  120, which prettier does not wrap: `src/core/scenario.ts` 413 and 659, `src/scenario/judged.ts` 115,
  `src/scoring/judged.ts` 12. Structural fix: a markdown/comment width check in `pre-review` for comments, if the
  project wants one; left to a follow-up element.
- **Verdict:** accepted. No blocker, no should-fix; no `wingfoil` command run by this step besides `workflow next`
  (declared: prints the next step and the ready ones; observed: the same).
