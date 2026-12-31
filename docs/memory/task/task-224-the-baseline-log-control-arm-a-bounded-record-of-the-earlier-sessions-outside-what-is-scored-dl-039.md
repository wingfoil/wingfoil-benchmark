---
id: task-224-the-baseline-log-control-arm-a-bounded-record-of-the-earlier-sessions-outside-what-is-scored-dl-039
type: task
title: "The baseline-log control arm: a bounded record of the earlier sessions, outside what is scored (dl-039)"
status: in-progress
release: v0.4
wave: W24
features: [F2.5]
acceptance: [runner.feature, scoring.feature]
requirements: [REQ-FMT-05, REQ-FMT-06, REQ-RUN-05, REQ-SCO-06, REQ-SCO-18, REQ-RES-06]
fixes: []
tags: ["arms","runner","scoring","v0.4"]
---

## Context

[dl-039](../decision-log/dl-039-a-baseline-log-control-arm-the-verbatim-log-of-earlier-sessions-with-no-process.md)
(approved 2026-12-30) adds `baseline-log`, a control arm: `baseline` plus a bounded record of the run's earlier
sessions. It tells what the wingfoil arm's continuity owes to its structure from what a plain record would give. dl-039
says what the record holds, its cap, its delivery and its limits; this task builds it and does not restate it.

It is outside W24's "Ends with", and must be done before the release's calibration
([plan-006](../../plans/plan-006-release-v0.4.md) step 3), which dry-runs the arm.

**Done** means: a fake-agent run of S2, S3 and S4 in the arm gives each session the record that dl-039 describes, and
the run's score is what it would be without the record's file.

## Acceptance criteria

1. **The specification** (characterization; the docs and traceability tests).
   - `09_experiment-design.md`, a new version: §2's row and parity rule, §3.4's exception, T3, and dl-039's hypotheses,
     how they are read and their limits.
   - `requirements.md`, an amendment: a new requirement for the record, and REQ-FMT-05, REQ-FMT-06, REQ-RUN-05,
     REQ-SCO-06, REQ-SCO-18 and REQ-RES-06 as dl-039's Consequences list them; `traceability.md` with them.
   - The method page's text names the arm as a control and states its limits.
2. **The extract** (red first). From stored transcripts of Claude Code, a pure function gives per earlier step, in
   order: the prompt, the agent's text messages whole, and one line per tool call with the tool's name and the first 200
   characters of its command or file path. Tool output and thinking are not in it. The same transcripts give the same
   bytes. At the first step the record says that no session came before.
3. **The cap** (red first). Above the scenario's cap whole tool-call lines go first, then whole messages, the oldest
   first in both; a prompt never goes; each step says how many of its items were dropped. Prompts that alone pass the
   cap stay whole, and the excess is recorded.
4. **The delivery** (red first). The record is written and committed after a step's snapshot and before the next
   session. No step's `diff.patch` and no `commits.json` holds it, also after a `--resume`. The arm's instruction file
   names it and says that it is generated, rewritten before each session, and no place to record anything.
5. **Outside the score** (red first). A run whose record holds the words of a content check does not pass that check by
   it, nor when the agent edits the record; the quality metrics do not read the file. `run.json` says when the agent
   edited it.
6. **What a run records** (red first). `run.json` holds, per step, the record's size in characters and the items dropped
   by kind, and the cap used. For a scenario version that declares `holdout: full`, the record itself is a held-out
   file: never committed in the public repository, written to the private copy, never packed.
7. **The scope** (red first). The arm is refused, naming the reason, on a scenario version with one step or with no cap,
   and with an agent whose transcripts the extract does not read (Codex).
8. **S4's size** (a measure, first of all, in the approver's session). S4's `baseline-docs` rendering is generated and
   its size, with the prompts' own, goes in the notes as numbers only. The prompts before S4's last step are 4,734
   characters (measured 2026-12-30). If they alone fill the cap, the task stops and dl-039 goes back to the approver.
9. **The plan.** plan-006's step 3 notes that the arm runs on S2, S3 and S4 only.
10. **Checks.** Prettier, `npm run -s typecheck`, `scripts/pre-review.sh main`, the full suites on the CI at the
    branch's head, and an independent review (dl-020). No real agent runs in this task.

## Design

- **Classification of the criteria.** Characterization: 1 (docs and traceability tests), 9 (the plan's text) and 8
  (a measure, met before the start). Red first: 2, 3, 4, 5, 6 and 7, each with a failing test written before its code.
  Criterion 10 is the checks, neither kind. The task fixes no bug: `fixes` stays empty.
- **The cap is a number in the arm's definition**, one per scenario version, with the digest of the `PROJECT_RULES.md`
  it was measured on. The campaign file that runs this arm holds `baseline` and need not hold `baseline-docs`, whose
  rendering needs the wingfoil arm and its harness, so the cap cannot be read from the campaign. Where a campaign does
  render `baseline-docs`, a digest that differs from the recorded one is reported, not hidden.
- **The figures to expect**, from dl-039, before the last step on Sonnet 5.5: about 5.9 thousand characters on S2 and
  7.8 on S3, against a cap of 8.4.
- **Where.** The extract beside the transcript readers (`src/agents/transcript.ts`), pure; its writing in the step loop
  of `src/runner/run.ts`; the arm in `arms/baseline-log/`; the exclusion where the step's patch and the snapshots are
  taken, so that the scorer needs no case of its own if possible.
- **A resumed run** rebuilds the record from the stored transcripts: it is never a state of its own.
- **Real transcripts in tests** come from public scenarios only (S2, S3), cut to what the test needs. S4's tests use a
  made-up fixture that declares `holdout: full`.
- **The campaign file and its spending** are not here: they belong to the calibration and the approver's consent
  (dl-022).

## Execution notes

**S4's size (2026-12-30, before the start, criterion 8: met).** The `baseline-docs` rendering was generated with the
runner's own functions, with no agent and no spending, on the WingFoil pins v0.3.1 and v0.3.2:

| Scenario version | `PROJECT_RULES.md`, characters | SHA-256, first 12 | Prompts before the last step | Left for the rest |
|---|---|---|---|---|
| S2@1.1 | 8,410 | b9589d201849 | not measured here | |
| S3@1.1 | 8,410 | b9589d201849 | not measured here | |
| S4@1.0 | 8,410 | b9589d201849 | 4,734 | 3,676 |

The file is the same on the three scenarios and the two pins, so the cap is 8,410 characters for all three. S4's
prompts do not fill it: the task goes on. S4's messages and tool calls are unknown until its dry runs.

**Build, first part (2026-12-30; criteria 2 and 3: the pure core done, the rest open).** On the task's branch:
`src/agents/session-record.ts` (`extractSteps`, `buildSessionRecord`) with `test/unit/agents/session-record.test.ts`, the
tests committed red first (module absent) and then green: 11 tests, run with `npm run test --
test/unit/agents/session-record.test.ts`. Prettier, lint and `npm run -s typecheck` pass. Not yet done, in this order:

- the wiring of criteria 2 and 3: the extract reads each step's stored `transcript.jsonl` and its prompt; the cap comes
  from the arm definition, one number per scenario version with the `PROJECT_RULES.md` digest (8,410 characters,
  `b9589d201849`, from the measure above);
- criterion 4: the write and commit after a step's snapshot in `src/runner/run.ts`, outside `diff.patch` and
  `commits.json`, also after `--resume`; the arm directory `arms/baseline-log/` and its instruction file;
- criteria 5, 6 and 7: the scorer's exclusion, `run.json`'s fields, the held-out record, the refusal of the arm on a
  one-step scenario, one with no cap, and Codex;
- criteria 1 and 9: the specification documents, the traceability and plan-006's step 3.

**Build, second part (2026-12-30; criteria 1 to 7 and 9 done on the branch; 8 met before).** Commits on the task's
branch, in order: the delivery and the arm; the requirements and traceability; the experiment design, the method page
and the plan.

- *Criteria 2 and 3, wired.* `src/runner/run.ts` builds the record from the run's own steps (their stored prompt and
  transcript) before each step, with the arm's cap (`src/runner/session-record.ts`, `capOf`); the cap is a field of
  `arm.yaml`, `session_record.caps`, one entry per scenario version with the 12-digit digest, in `arms/baseline-log/`
  (8,410 characters, `b9589d201849`, for S2@1.1, S3@1.1 and S4@1.0, from the measure above).
- *Criterion 4.* The record (`SESSION_LOG.md`) is written and committed (`session record before step NN`) after the
  last snapshot and before the session; the step's commits are read from that commit; the file is taken out of the
  workspace before the step's snapshot commit, so that no patch, tree or `commits.json` holds it. A run that is resumed
  is rerun whole and rebuilds the record from its own steps. `arms/baseline-log/manual.md` names the file and says that
  it is generated, rewritten before each session and no place to record anything.
- *Criteria 5 and 6.* `run.json` holds, per step, `session_record` (`characters`, `cap`, `excess`, `dropped`,
  `dropped_by_step`, `edited`). The record each step was given is `steps/NN/session-record.md`, which the committed list
  of REQ-RES-06 does not name, so a `holdout: full` version holds it out through the existing seal (the test uses the
  fixture HX).
- *Criterion 7.* `sessionRecordRefusal`, called by the campaign check and by the run: one step, no cap, Codex.
- *Tests.* `test/unit/runner/session-record-run.test.ts` (9 tests, the scripted fake agent) and
  `test/unit/agents/session-record.test.ts` (11). They were written before the code; the first run of the run tests was
  red (the arm and its field did not exist). The full suite, `npm test`: 234 files, 3,563 tests passed, 10 skipped.
  Prettier, lint and `npm run -s typecheck` pass.
- *Not done, and why.* `scripts/pre-review.sh main` could not be run in this headless step (its call needs approval): the
  reviewer runs it. The check that reports a `PROJECT_RULES.md` digest differing from the recorded one, where a campaign
  renders `baseline-docs`, is not built: the cap holds its digest, and nothing reads it yet. The acceptance features
  (`runner.feature`, `scoring.feature`) have no scenario of their own for the arm: its acceptance tests are the unit
  tests above, which the traceability names. The CI at the branch's head and the independent review (criterion 10) are
  the next steps of the workflow. The `baseline-log` campaign file and its spending are the calibration's (dl-022).

**Review 1's findings, answered (2026-12-30).** On the task's branch, in two commits.

- *S1, S6, S7 (docs).* The method page's baseline-log line is wrapped to 120. REQ-RES-06 (requirements 1.86) now says
  that `steps/NN/session-record.md` is git-ignored (`results/**/steps/*/session-record.md`) and never packed (the pack
  collects `transcript.jsonl` only), and that `session-record.lines` is committed. REQ-RUN-25's Acceptance and the
  traceability name the unit tests and say no feature scenario was written. `scripts/pre-review.sh main` could not run
  in this headless step (it needs approval); the width of the added lines was checked by search, and the full suite
  (`npm test`: 234 files, 3,573 tests) and `npm run -s lint` and `typecheck` pass.
- *S2, the class: a record line that reaches a file other than the record's.* Structural fix, by content and not by
  name: the runner writes `steps/NN/session-record.lines`, the truncated SHA-256 of each trimmed non-blank line of the
  record (no text); a content check (`contains` and `words`, patch lines and commit message lines) leaves a line with
  such a key out of the agent's own text, as it leaves out the setup's lines; `run.json` counts them per step
  (`session_record.copied_lines`). A copy, a `git mv` and an edit of the record itself are covered by one rule.
- *S3, S4, S5 (tests).* `session-record-run.test.ts`: a copy of the record scored with and without the agent's own line
  (both matches), the edit of the record, the keys file not read by other checks; a resume checked on every step's
  `diff.patch` and `commits.json`; the private copy holds `session-record.md` and the keys of each step; the pack leaves
  `session-record.*` out (`transcripts.test.ts`); `.gitignore` (`ignored-files.test.ts`).
- *N1.* The figures take the size from the scrubbed text. *N2.* The 200 are code points; the size and the cap are in
  UTF-16 units, said in the code and in REQ-RUN-25. *N3.* `excess` is the prompts' own length above the cap. *N4.* The
  agent check is an allow-list (`claude-code`, `fake`). *N5.* A subagent's turns (`parent_tool_use_id`) are left out;
  the call that started it is a line; stated in REQ-RUN-25. *N6.* The test asserts the record commit's SHA is the base of
  `messagesSince` and `commitsSince`.

**Ruling on review 2 (N-154, 2026-12-31): proposed in the approver's session, in force once the approver resumes the
line.** It settles how R2-S1 is fixed, and replaces the forms the review proposed.

1. **What counts as the record.** The scorer leaves out a file whose lines added in the step hold the record's own first
   line, `# Record of the earlier sessions`: a copy, a `git mv` or a paste of the record from its top. The whole of that
   file's added lines is left out, and the same for a commit message that holds the line. Every other line is the
   agent's own, also when it repeats a prompt or an earlier message: what an agent chooses to write down is what a
   content check reads in every arm, and `baseline` would pass by the same line.
2. **What goes away.** The keys of the record's lines: `src/core/record-lines.ts`, `steps/NN/session-record.lines`, the
   filters by key in `src/scoring/checks.ts` and `copied_lines`. In its place `run.json` counts the files left out,
   `session_record.copied_files`. The first line is one constant, which the extract writes and the scorer reads.
   With the keys go N9 and N10.
3. **The limits, stated** in REQ-SCO-06 and on the method page: a part of the record copied without its first line is
   read as the agent's own text, and an agent that pastes the whole record into a file of its own loses that file's
   added lines for the step. Both are to be looked for in the runs by `edited` and `copied_files`, and by reading them.
4. **Red tests first**, in `test/unit/scoring/checks.test.ts` for both match kinds (this answers N7): an agent's line
   equal to a prompt line of the record passes; a file with the record's first line does not pass; the agent's own file
   beside that copy still passes.
5. **R2-S2.** The rows of REQ-SCO-06, REQ-FMT-06 and REQ-RES-06 themselves say what is built after points 1 and 2, then
   the documents, these notes excepted, are searched for the removed terms (`session-record.lines`, `copied_lines`).
6. **N8 and N11** are fixed: the two assertions that cannot fail are made able to, or removed with their reason here;
   the test's 1.87 becomes 1.86.
7. **The digest of the cap.** The Design's report of a differing `PROJECT_RULES.md` digest is not built here. The
   calibration renders `baseline-docs` again and compares the digest before the arm runs: plan-006's step 3 says so.

Nothing else is added to the task. The next review reads the change against these points.

**The ruling of N-154, built (2026-12-31).** On the task's branch, in three commits: the red tests, the code, the
documents.

- *Point 1 and 2 (R2-S1).* `src/core/record-header.ts` holds `RECORD_FIRST_LINE`, which the extract writes and the
  scorer reads, `holdsRecordHeader` and `copiedFilesIn`. `contentStep` and `wordsStep` leave out a file whose added
  lines hold it and a commit message that holds it; every other line counts. Gone: `src/core/record-lines.ts`,
  `steps/NN/session-record.lines`, the filters by key and `copied_lines`; `run.json` holds
  `session_record.copied_files`. N9 and N10 go with the keys (nothing hashed is committed); the limit of a reformatted
  copy is stated with the others (point 3).
- *Point 3.* The limits are in REQ-SCO-06, the method page and the experiment design 1.26's parity rule.
- *Point 4 (N7).* `test/unit/scoring/checks.test.ts`, written red first, for `contains` and `words`: an agent's line
  equal to a prompt line passes; a file with the first line does not, also after the agent's own text; the agent's
  own file beside the copy passes; a commit message with the first line does not and one without it passes.
- *Point 5 (R2-S2).* REQ-SCO-06, REQ-FMT-06 and REQ-RES-06 amended in place (requirements 1.86), the 1.86 summary and
  REQ-RUN-25 rewritten; the traceability names the tests. A search of the documents, these notes excepted, finds no
  `session-record.lines`, `copied_lines` nor keys of lines.
- *Point 6 (N8, N11).* The resume test now reads the base of each step's `messages` call (the head after the record's
  commit), which the double's answer for any base could not show; the metrics test, which compared two scores of a
  pattern nothing matches, is replaced by a test that only the step's own `session-record.md` holds the first line;
  `ignored-files.test.ts` says 1.86.
- *Point 7.* plan-006's step 3 says that the calibration renders `baseline-docs` again and compares the digest.
- *Checks.* `npm run -s typecheck` and `npm run -s lint` pass; `npm test`: 234 files, 3,582 passed and one failed,
  `v0-3-reference.test.ts` (a 66 s test under the full load), which passes alone (5 tests). `scripts/pre-review.sh
  main` is not run in this headless step.

**Ruling on review 4 (N-155, 2026-12-31): proposed in the approver's session, in force once the approver resumes the
line.** The ruling of N-154 stands. This one settles review 4's findings and closes the task's scope.

1. **S1: the copies are counted only where a record exists.** `copied_files` stays in `session_record`, for the
   `baseline-log` arm alone. The count at the step for the other arms goes away: `copiedOutsideRecordArm`,
   `StepResult.copiedFiles`, the step's own `copied_files` in `run.json`, and the test that copies the first line in
   `baseline`. In those arms no record is written, so there is nothing to copy; the scorer's rule stays the same in
   every arm, and nothing is added to `src/runner/workflow-run.ts`. This replaces the fix of review 3's N1 and the
   shared writer review 4 proposed.
2. **The documents say that**, and no more. "Counted in every arm" goes from REQ-SCO-06, REQ-FMT-06 and the method
   page. The method page and the experiment design also stop saying that `run.json` shows every limit: `copied_files`
   counts a file that holds the record's first line, `edited` says the record itself was changed, and a part copied
   without the first line, or a record pasted into a commit message that lost it, is found only by reading the run.
3. **S2.** The assertion at `session-record-run.test.ts:240` is made on `RECORD_FIRST_LINE`, beside a positive one that
   the same step's `session-record.md` holds it.
4. **The nits.** N1: the assertion on `said at 2` is dropped, or its comment says what it catches. N2: the line the task
   added to the experiment design is wrapped to 120; the older long lines are not touched. N3: the method page words
   git's cleanup as REQ-SCO-06 does. N4: the 1.86 summary and the traceability follow points 1 and 2 and name
   `test/unit/core/record-header.test.ts`. N5: the alias `patchOfOther` goes. N6: `record-header.test.ts` gets a
   `GIT binary patch` case and a rename case. N7: these notes record the answers to reviews 3 and 4.
5. **The next review** reads the change against points 1 to 4. It rejects for a blocker, for a point not met, or for a
   defect that makes a score or a published statement wrong. Anything else it finds is listed in these notes for the
   approver to read at the gate, and does not open another round.

Nothing else is added to the task.

**Reviews 3 and 4, answered (2026-12-31).** On the task's branch. Review 3 (B1, S1, N1-N3) was fixed in `3038d28e`: one
parser of added lines (`src/core/patch.ts`) for the scorer and for `copied_files`; the record's test double can
produce what it denies (`patchOfWorkspace`); the strip-cleanup limit stated. Review 4 is answered by the ruling of
N-155, in `46cd7d17`:

- *S1 (point 1).* The step-level count in the arms without a record is gone: `copiedOutsideRecordArm`,
  `StepResult.copiedFiles` and the step's `copied_files` in `run.json`; `copied_files` stays in `session_record`.
  `workflow-run.ts` and `records.ts` are untouched (the shared writer is not built). The test that pasted the first line
  in `baseline` now says that no `copied_files` is written there, and shows the pasted file in that step's patch.
- *Documents (point 2).* "Counted in every arm" is gone from REQ-SCO-06, REQ-FMT-06, the 1.86 summary and the method
  page; they say what `copied_files` and `edited` count and that the other cases are found by reading the run.
- *S2 (point 3).* `session-record-run.test.ts` asserts `RECORD_FIRST_LINE` absent from `run.json` and, beside it, that
  the record the step was handed holds it.
- *N1.* The comment on `said at 2` says what the assertion catches (a record written after the session). *N2.* The
  experiment-design line is wrapped to 120. *N3.* The method page words the `strip` cleanup as REQ-SCO-06 does. *N4.* The
  1.86 summary has the `strip` limit; the traceability names `record-header.test.ts` and the no-copy test. *N5.* The alias
  `patchOfOther` is gone. *N6.* `record-header.test.ts` has a rename case and a `GIT binary patch` case.
- *Checks.* `npm run lint` and `npm run typecheck` pass; the 53 test files under `test/unit/runner`, `site`, the
  record header and the checks pass (745 tests).

**Review 5 (2026-12-31): accepted, against N-155 points 1 to 4.** An independent read-only agent read `46cd7d17`
against the ruling: points 1, 2, 3 and 4 met; no blocker, no point unmet, no score or published statement made wrong.
The S2 assertions can fail (`held` is empty if the record branch never runs). Checks on the branch: `npm run -s
typecheck` and `npm run -s lint` pass; the touched tests (`record-header`, `session-record-run`, `checks`,
`agents/session-record`) pass, 74 tests; `npm run pre-review -- main` was red on two lines over 120 that `46cd7d17` added
(requirements.md's 1.86 summary, traceability.md), wrapped with the text unchanged in `0011cfc6`, then green (192 files,
3,142 passed, 10 skipped). The full suites: passed (the runner's live check). Nits, listed for the gate and not fixed
(N-155 point 5: they open no round):

- *N1.* `session-record-run.test.ts`: the `baseline` paste test was kept and inverted (no `copied_files`, the paste in
  the patch) where the ruling says it goes; disclosed above.
- *N2, class: a test whose fixture cannot reach the branch it names.* `record-header.test.ts`'s `GIT binary patch` case
  has no `+++` nor `@@` line, so it passes without the binary branch of `src/core/patch.ts`; the rename case does test.
- *N3.* The `strip` cleanup is still worded differently in REQ-SCO-06 ("a first line that starts with `#`"), the method
  page and the 1.86 summary ("every `#` line"); each is true.
- *N4.* `09_experiment-design.md`'s limits list "a whole record pasted into a file of the agent's" among those found by
  reading the runs; with its first line it is counted by `copied_files`. Imprecise, not wrong.
- *N5.* The 1.86 summary's REQ-FMT-06 line names `copied_files` without "in `session_record`, the log arm alone"; the
  lines above it say so.

`wingfoil` commands of this review, declared vs observed: `npx --no-install wingfoil workflow next
plan-006-release-v0.4`, declared to show the ready steps, observed to list this review as ready with `memory.submit` and
the state evidence missing; nothing written.
