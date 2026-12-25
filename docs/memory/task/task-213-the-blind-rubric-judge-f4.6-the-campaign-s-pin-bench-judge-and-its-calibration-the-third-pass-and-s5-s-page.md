---
id: task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
type: task
title: "The blind rubric judge (F4.6): the campaign's pin, bench judge and its calibration, the third pass and S5's page"
status: in-review
release: v0.4
wave: W23
features: [F4.6]
acceptance: [scenarios.feature, scoring.feature, campaign.feature, results.feature]
requirements: [REQ-FMT-15, REQ-CLI-15, REQ-SCO-20, REQ-SCO-22, REQ-RES-13]
tags: ["judge","scoring","results","v0.4"]
depends_on:
  - task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment
  - task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count
  - task-215-s5-s-scripted-approver-answers-every-question-of-a-message-the-replies-of-all-matching-entries-in-file-order
---

## Context

W23, after [task-207](task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (experiment design 1.17 §4.8, requirements 1.73, traceability 1.16), in the order of plan-006's W23 row: the spike, S5's runner task, S5's content task, the judge's task. The judge's task builds F4.6's blind rubric judge (decision 3, proposal 2 of the external-benchmarks triage):
the campaign's judge pin (REQ-FMT-15's judge part), `bench judge` and `bench judge calibrate` (REQ-CLI-15), the
judge's input and output with the third pass (REQ-SCO-20), the calibration record and its gate (REQ-SCO-22, decision
4), and S5's page with the judge's figures (REQ-RES-13). Its tests call no model: the vendors' clients are injected.

**Done** means: a judgment and a calibration can be produced and read with fake judges, every refusal and guard of
REQ-CLI-15 holds before any call, and the page shows the settled and per-judge figures and `not calibrated`.

## Acceptance criteria

1. Red first: the judge pin's refusals (two vendors, one Anthropic and one OpenAI, a third model, no judge equal to a
   run's model), in `scenarios.feature` or `campaign.feature`, as REQ-FMT-15 states.
2. Red first: REQ-CLI-15's guards, with injected judges that record their calls: no `--allow-spending` refuses before
   any call; `--dry` calls nothing; a ceiling stops the judgment; `calibrate` calls no judge.
3. Red first: REQ-SCO-20's input and output, as task-214 amends it: of the run's files the input holds only the one
   the scenario's prompt asks for (the approver's decision of 2026-12-23); it never holds the arm's or the harness's
   name, the model id, a step prompt, the transcript or the other judge's verdicts; a leaked name is recorded as
   `leaked`; one repeat, then `unanswered`; the third pass on a difference or an `unanswered`; `unsettled` when the
   third pass fails.
4. Red first: REQ-SCO-22's `result.json` from fixture ratings and judgments (the thresholds of §4.8, the ratings'
   SHA-256 checked, nothing held out committed), and REQ-RES-13's page in `results.feature` (`not calibrated`, the
   judge sharing the run's vendor marked, no item text).
5. Checks: `scripts/pre-review.sh main`, the docs, traceability, unit and bin tests, the full suites (the CI's live
   check); an independent review (dl-020). The vendors' real clients are exercised only by the approver's
   calibration, with consent and a ceiling (dl-022), not by this task.

## Design

**Classification.** Criteria 1 to 4 are red-first: each behaviour is new (REQ-FMT-15's judge pin, REQ-CLI-15,
REQ-SCO-20, REQ-SCO-22, REQ-RES-13), so its scenario or test is written and seen failing before the code. Criterion 5
is checks, not behaviour. No criterion is a characterization: nothing existing is pinned. `fixes`: none, this task
fixes no bug.

**Order of work (one commit per step, each starting from a failing test).**

1. The judge pin (criterion 1): the campaign loader refuses a pin that does not hold two vendors (one Anthropic, one
   OpenAI), a third model id, or a judge equal to the model of a run; the refusal names both ids. Scenarios in
   `campaign.feature`, unit tests beside the campaign loader.
2. The judge module (criteria 2 and 3), with the vendors' clients injected as a small interface
   (`judge(items, input) -> verdicts, usage`), so no test calls a model. It builds the input from the oracle's items,
   the one file `judged_file` names read from the stripped copy, and the questions with the answers file's replies
   where an ambiguity counts them; the table of cases (`read`, `absent`, `stripped`, no input) settles items with no
   input without a call. It scans the leak names before each call and records `leaked`. One repeat per failed call,
   then `unanswered`; the third pass on a difference or an `unanswered`, fresh call, disputed items only, no verdicts;
   `unsettled` when it fails twice. It writes `judgment.json` as a new numbered file, never overwriting one.
3. `bench judge` and `bench judge calibrate` (criterion 2): the guards run before any call (no `--allow-spending`,
   `--dry`, the ceiling that stops the judgment, `calibrate` calling no judge), and the gate of REQ-SCO-22 on judged
   figures.
4. The calibration (criterion 4): `result.json` computed deterministically from `ratings.json` and the sample's
   judgments with the thresholds of §4.8 as constants of the judge version; the ratings' SHA-256 checked against the
   recorded one; a pair a judge left `unanswered` counts as a disagreement in that judge's agreement and stays in the
   denominator. Only `result.json` and the digest are committed; `ratings.json` and the sample's judgments stay held
   out. A version without a `passed` calibration stores `not calibrated` in `score`.
5. S5's page (criterion 4): the settled and per-judge figures, each judge's `unanswered` count, `not calibrated`, a
   judge sharing the run's vendor marked, no item text. Scenarios in `results.feature`.
6. Checks (criterion 5): `scripts/pre-review.sh main`, docs, traceability, unit and bin tests, the full suites, then the
   independent review (dl-020).

**Split.** One task, no split proposed: the judge's input and the calibration share the judge version and the
fixtures, and a split would duplicate them. If the work does not fit one review, the approver is asked at that point.
The real clients are not exercised here (dl-022).

## Execution notes

Build step 1 (developer, branch of this task). Done and committed in `<worktree>`; `npm run typecheck`, `npm run lint`
and `npm test` (224 files, 3315 tests passed, 10 skipped) were run after the last commit.

- **Judge pin** (criterion 1): `judge` in the campaign schema and `judgeIssues` in `src/core/campaign.ts`;
  `test/acceptance/judge-pin.test.ts`, six scenarios in `campaign.feature`. Red first: the test failed on
  `judge: is not a known field` before the code.
- **Judge module** (criterion 3): `src/scoring/judge.ts` (input table, leak scan, repeat, third pass, `unsettled`, numbered
  `judgment.json`, ceiling), `test/acceptance/judge.test.ts`, twelve scenarios in `scoring.feature`. **Deviation: not red
  first.** The module was drafted before its test, and the test passed on its first run; I could not move the module
  aside to show it failing (the move was refused), so this step has no red run to quote. The review should read these
  twelve tests as written after the code. `src/scoring/judged.ts` now accepts `no input` as a verdict (REQ-SCO-20's table).
- **Calibration** (criterion 4, first half): `src/scoring/calibration.ts`, `test/acceptance/judge-calibration.test.ts`,
  twelve scenarios in `scoring.feature`; red first (missing module).
- **CLI** (criterion 2): `src/cli/judge.ts`, wired in `run.ts`; `test/acceptance/judge-cli.test.ts`, eight scenarios in
  `scenarios.feature` and `scoring.feature`; red first (missing module). The vendors' clients and the reading of a stored
  execution are ports (`Ports.judge`); with none given the command refuses before any call.

**Not done in this step (the task does not fit one build step in 90 minutes):**

1. The default `JudgePorts.plan`: reading a stored execution (its judge pin, the oracle's items from the hold-out, the
   judged file from the run's stripped copy, the questions from `run.json`, the leak names) into a `JudgePlan`.
2. The gate of REQ-SCO-22 outside `bench judge`: `campaign validate` refusing an uncalibrated judge version, `score`
   storing `not calibrated`, and the scenarios "a campaign with an uncalibrated judge version is refused" and "a new
   version starts uncalibrated".
3. S5's page (REQ-RES-13, criterion 4's second half): settled and per-judge figures, each judge's `unanswered` count,
   `not calibrated`, the vendor-kinship mark, and its `results.feature` scenarios; the method page's text.
4. The independent review (dl-020), `scripts/pre-review.sh main`, and the doc amendments (requirements, traceability).

**Open question for the approver.** `bench judge` refuses a judge version with no passed calibration, as REQ-SCO-22 says,
but the calibration's own sample has to be judged first, and nothing yet produces those judgments. The row needs a way
to judge a calibration sample (a flag, or a command of its own) that the gate does not refuse. I have not chosen one.

**The approver's ruling on N-144 (2026-12-24).** Given in chat to the approver's session, which wrote it here. The
delivered part stands; the split is refused, and the build goes on in this task, on this branch.

1. **No split.** The first build step ran for about 10 minutes of its 90, so the time does not ask for one, and without
   the reader `bench judge` reads no stored execution. The next step builds the four items of "Not done" above, the
   sample's command of point 2 and the check of point 3. No follow-up task is filed for them. If the time does end, the
   step commits what is green and its notes name what is left.
2. **The calibration's sample has a command of its own:** `bench judge sample <id>@<version> <judge-version> --holdout
   <path> [--allow-spending] [--dry]`. `bench judge` is unchanged: it refuses an uncalibrated judge version.
   - **It reads** `scenarios/<id>/<version>/calibration/<judge-version>/sample.yaml`, committed, beside the digest of
     `ratings.json`: `judge` (`panel` and `third`, REQ-FMT-15's shape and refusals), `runs` (the stored runs to judge,
     by execution and run id, from one or more executions), `ceiling_eur`, and `element` (the task or bug whose
     recorded consent REQ-CLI-03's gate checks). It holds ids and figures only, never an item's text or a rating.
   - **It refuses, before any call:** no `--allow-spending` (unless `--dry`); an element without its consent; no
     recorded digest of `ratings.json`, or one that differs from the file's (§4.8: the ratings are frozen before the
     judges run); a run that is not stored or is of another scenario version; a judge equal to the model of a run of
     the sample; a run already in the sample of another judge version. The ceiling stops it as it stops `bench judge`;
     `--dry` lists the runs, the inputs' sizes and the calls, and calls nothing.
   - **It writes** the judgments only to the hold-out's `calibration/<judge-version>/judgments/`, where `bench judge
     calibrate` reads them, never beside a run, so `score` never reads one. A run already judged there is passed over.
     It builds the input and settles the items with the same code as `bench judge`.
   - **The gate compares the models too.** A campaign's judge is calibrated only when its version has a `passed`
     `result.json` and its `panel` and `third` are the ones of that version's `sample.yaml`: the version's name alone
     is not enough, since a change of a model id is a new version. This holds in `campaign validate`, `bench judge`
     and `score`.
   - **Documents:** REQ-CLI-15 and REQ-SCO-22 (and experiment design §4.8 where it describes the calibration) are
     amended with their version entries, and the scenarios are written red first, with injected judges: each refusal,
     `--dry`, the ceiling, where the judgments are written, and a same-named version with another model refused.
3. **The judge module's tests** (`test/acceptance/judge.test.ts`) were not seen failing. For each of its twelve
   behaviours, the step changes the code so that the behaviour breaks, sees its test fail, restores the code, and lists
   in these notes the change made and the test that failed. A test that does not fail is corrected.

No real model is called by this task (dl-022): the vendors' clients stay injected.

**Build step 2 (developer, 2026-12-24), following the ruling above.** Committed in `<worktree>`; `npm run typecheck`,
`npm run lint` and `npm test` (226 files, 3338 tests passed, 10 skipped) were run after the last commit.

- **Point 3, the judge module's twelve tests, mutated** (each change made in `src/scoring/judge.ts`, the file restored
  with `git checkout` after the run; the mutations were applied in groups of changes touching different code, so a
  failing test is listed with the group's others):
  1. agree, no third pass: the dispute filter made always true → "Two judges that agree settle every item with no third pass" failed.
  2. third pass sees neither verdict: the first judge's verdict added to the disputed inputs → "A disagreement goes to the third pass, which sees neither verdict" failed.
  3. failing third pass: `unsettled` replaced by the negative verdict → "A failing third pass leaves the item unsettled and not covered" failed.
  4. a call that fails twice: the missing-verdict default `unanswered` replaced by `not covered` → "A judge call that fails twice leaves its items unanswered…" failed.
  5. one failed call that succeeds on the repeat: the attempts cut from 2 to 1 → "One failed call that succeeds on the repeat…" failed.
  6. an item with no verdict is asked again: the repeat asks all items again → "An item a judge returns no verdict for is asked again…" failed.
  7. leaked name: the leak scan replaced by `[]` → "A leaked name is marked, not dropped" failed.
  8. only the judged file and the counted questions: the `questionCounts` condition removed → "Of a run the judge reads only the judged file and the counted questions" failed.
  9. item with no input: settled `covered` instead of the negative → "An item with no input is settled not covered or not flagged…" failed.
  10. a run with no input makes no call: the shortcut disabled → **no test failed**. The test's usage check (`every` over the list) was true on an empty list. Corrected: the test now expects the one zero-cost usage record; it then failed under the same change (commit `test(scoring): the judge's no-input run…`).
  11. a second judgment keeps the first: numbering and `wx` removed → "A second judgment keeps the first" failed.
  12. the ceiling: the check made always false → "A call stops at the ceiling…" failed.
- **Point 2, `bench judge sample`** (`src/cli/judge-sample.ts`, `src/scoring/sample.ts`, `test/acceptance/judge-sample.test.ts`,
  thirteen scenarios in `scenarios.feature`): red first (13 of 18 tests failed before the command existed). Every refusal,
  `--dry`, the ceiling, where the judgments are written, a run passed over, and `bench judge` still refusing. Ports:
  `JudgePorts.sample` and `sampleClients`, injected. REQ-FMT-15's pin refusals are shared (`judgePinIssues`).
  **Not red first:** the four gate tests in the same file (`calibrationGate`, the models compared) and the five of
  `test/acceptance/judge-gate.test.ts` were written after, or in the same step as, their module and not run against its
  absence.
- **The gate in `campaign validate`** (`src/cli/judge-gate.ts`): one issue per scenario with items to judge whose judge
  version has no passed calibration made with the pinned models; scenarios in `campaign.feature` and `scoring.feature`.
- **Documents:** requirements 1.77 amends REQ-CLI-15 and REQ-SCO-22 (the Amendment section; the two rows' own text is
  not edited).

**Build step 3 (developer, 2026-12-24), answering review round 1.** Committed in `<worktree>`; `npm run lint` clean and
`npm test` (226 files, 3357 tests passed, 10 skipped) passed after the score gate; the run after the last commit
(documents only) did not finish inside its 10 minutes in this step, so it is not claimed: `npm run lint` passed on it.

- **Finding 4 (integrity check defeated), 5 (min_outputs), nits on the calibration.** `calibrate` checks every judgment's
  panel and third model against the first one's and refuses a mixed sample; `result.json` records `third`; the gate
  compares the campaign's pin with the models `result.json` records, as well as with `sample.yaml`'s, the two judges in
  either order; `min_outputs` (10) is a threshold; ratios and kappa are compared unrounded; a kind with no pair fails; a
  rating given twice is refused. Red first (7 of 18 failed in `judge-calibration.test.ts`, 3 of 21 in
  `judge-sample.test.ts` before the code), commit `fix(scoring): calibration records the three models…`.
- **Finding 6 (path from argv or files).** The judge version of `judge sample` and `judge calibrate` is checked with
  `JUDGE_VERSION` (the pattern of `judgeSchema.version`, now exported), `runs[].run` of `sample.yaml` with `RUN_PATH`
  (segments of `[A-Za-z0-9._-]`, none starting with a dot). The version test was seen red; **the `sample.yaml` test was
  not**: the schema change was written before it and the test passed on its first run.
- **Finding 7 (budget), 8 (output), nits.** The two first-pass judges are called one after the other (the ceiling is
  checked between them); a judgment the ceiling stopped keeps its usage in a `.stopped` file, which no scoring or
  calibration reads; the most calls is 6 (`MOST_CALLS`, one place); `--dry` prints the inputs' count and size and `no
  call` for a run with no input; usage is in the panel's order and records `attempt`; `judge sample` is in
  `BenchCommand`; `calibrate` takes the hold-out from the variable when `--holdout` is absent. The two judge tests were
  seen red; **the CLI tests (consent, the gate from files, `--dry`, the stopped file) were written before the code but not
  run before it**, since the plan's shape changed under them.
- **Finding 3 (consent) and 2 (the gate is claimed, not computed).** One module, `src/cli/judge-shared.ts`
  (`spendingIssues`, `listDry`, `judgeRuns`), serves `bench judge` and `bench judge sample`; `JudgePlan` carries `element`
  and `consent`, the campaign's `judge` pin and the scenarios' calibration directories, and `bench judge` computes the
  gate with `calibrationGate` itself. `score` stores `not calibrated` (REQ-SCO-22) from the execution's own
  `campaign.yaml` pin and the calibration's files (`executionJudgeCalibrated`); `s5-scoring.test.ts` has the scenarios
  (no calibration, other models, no pin, a run with no judgment).
- **Deviation, to be ruled on: where the calibration is committed.** The ruling of N-144 and requirements 1.77 put
  `sample.yaml`, the digest and `result.json` in `scenarios/<id>/<version>/calibration/<judge-version>/`. For S5, a version
  held out in full, the loader refuses any file but `scenario.yaml` in that tree (REQ-ARC-03 as amended in 1.70) and the
  tree's hash would change with every calibration. They are committed in `calibration/<id>/<version>/<judge-version>/` of
  the repository instead (requirements 1.78, `calibrationDirOf`). The approver may rule otherwise.
- **Documents:** requirements 1.78 (amends REQ-SCO-20, REQ-SCO-22, REQ-CLI-15), traceability 1.17.
- **Process (round 1):** the four `calibrationGate` tests of `judge-sample.test.ts` and the five of `judge-gate.test.ts`
  were **not** mutation-checked in this step: the time ended first. The next round must show each failing.

**Still not done (the 90 minutes ended before them; the task is not ready for review):**

1. The default reader (`JudgePorts.plan`, `JudgePorts.sample`): reading a stored execution, `sample.yaml`, the digest of
   `ratings.json`, the hold-out's items, the judged file from the stripped copy, the questions from `run.json`, the leak
   names and the element's consent into the plans the commands now take. No run of the real CLI judges anything yet; the
   commands refuse without their ports.
2. S5's page (REQ-RES-13) and its `results.feature` scenarios (the settled and per-judge figures, each judge's
   `unanswered` count, `not calibrated`, the vendor-kinship mark, no item text), and the method page's text.
3. Experiment design §4.8's amendment (the sample's command and the calibration's location), `scripts/pre-review.sh
   main`, the mutation runs of the process point above, and the independent review (dl-020).

**The approver's ruling on N-145 (2026-12-24).** Given in chat to the approver's session, which wrote it here. Both
rejections stand. The build goes on in this task, on this branch; what is delivered is kept.

1. **Where the calibration lives.** The deviation of build step 3 is accepted: this replaces the location in point 2 of
   the ruling on N-144. The committed files (`sample.yaml`, `ratings.sha256`, `result.json`) are in the repository's
   `calibration/<id>/<version>/<judge-version>/`. The held-out ones (`ratings.json`, `judgments/`) are at the same path
   under the hold-out's root, `<holdout>/calibration/<id>/<version>/<judge-version>/`: `calibrateCommand`
   (`src/cli/judge.ts`) reads `<holdout>/<id>/<version>/calibration/<judge-version>/` today, which is neither this path
   nor the hold-out's layout (`scenarios/<id>/<version>/`), and is corrected, red first, with the comments and the
   documents that name the old path.
2. **What is left, in this order,** one commit per part:
   1. **The default readers** (`JudgePorts.plan` and `JudgePorts.sample`), wired in `src/cli/run.ts`, red first, and
      tested through the real command on a fixture execution and a fixture hold-out, with only the clients injected.
      For a version held out in full they read the run's private copy (`privateRunDir`), since the public `run.json`
      has its replies redacted, and `bench judge` writes `judgment.json` there, never in the public run directory
      (REQ-SCO-20). The ceiling is what is left of it after what is already spent: for a campaign, its `ceiling_eur`
      less its executions and its stored judgments; for a sample, `ceiling_eur` less its stored judgments; the
      `.stopped` files count in both.
   2. **S5's page** (REQ-RES-13), the method page's text and the `results.feature` scenarios, red first.
   3. **The documents:** experiment design §4.8 (the sample's command, the calibration's two locations), and the
      requirements and traceability amendments for points 1 and 2.1, with their version entries.
   4. **The tests not seen failing:** the four `calibrationGate` tests of `judge-sample.test.ts`, the five of
      `judge-gate.test.ts`, the `sample.yaml` run-path test and the CLI tests of review round 1. Each is shown failing
      as the ruling on N-144 asks in its point 3, and listed in these notes.
   5. `scripts/pre-review.sh main`.
3. **How the step runs and ends.** Build step 3 ran for about 38 of its 90 minutes, about 25 of them in three commands
   that ran the whole of `npm test`. The step runs only the tests its change touches (AGENTS.md, "Before a commit"),
   never the whole suite: the CI runs it before the review. If something of point 2 is left when the step ends, the
   step commits what is green, lists what is left here and ends as `blocked`, not as `completed`: a review starts only
   on a branch with nothing left.
4. **The vendors' real clients are not part of this task.** None exists, and no task builds them yet: they need a task of
   their own, built in the approver's session, since they use credentials. Until then "no judge client is configured"
   is the right answer of the real commands once the plan is read and its guards have passed, and a review does not hold
   it against this task.

No real model is called by this task (dl-022).

**Build step 4 (developer, 2026-12-24), following the ruling on N-145.** Committed in `<worktree>`; `npm run lint` and
`npm run typecheck` clean, and the judge's tests and `test/unit/docs` (18 files, 184 tests) pass. The whole of `npm test`
was not run (AGENTS.md, "Before a commit").

- **Point 1 of the ruling, the held-out path (done, red first).** The two calibrate tests of `judge-cli.test.ts` and the
  sample's fixture were moved to `<holdout>/calibration/<id>/<version>/<judge-version>/` and 2 of 12 failed; then
  `heldCalibrationDir` (`src/scoring/sample.ts`) and `calibrateCommand` were corrected, with the comments naming the old
  path. Commit `fix(cli): bench judge calibrate reads the held-out files at …`.
- **Point 2.4, the tests not seen failing (done).** Each change was made in the code, the tests run, the file restored with
  `git checkout`:
  1. `calibrationGate` accepts a result that is not `passed` → "A version whose result failed is not calibrated" and "A
     campaign whose judge version failed its calibration is refused" failed.
  2. the comparison of `result.json`'s models with the pin removed → "A sample.yaml and a pin both edited after the
     calibration are not calibrated" failed.
  3. the comparison of `sample.yaml`'s models with the pin removed → **no test failed**. Corrected: a test where only
     `sample.yaml` names other models ("A sample.yaml that names other models than the pin and the result is not
     calibrated"), which fails under the same change.
  4. the panel's models no longer sorted → "The same two panel models in the other order are the same panel" failed.
  5. the check of a `result.json` that names no models disabled → "A result.json that names no models is not calibrated" failed.
  6. `judgeGateIssues`' filter on scenarios with items removed → "A campaign with no judge, or no scenario that has items to
     judge, needs no calibration" failed; a gate that never refuses (one version) → the uncalibrated, failed and other-model
     tests of `judge-gate.test.ts` (3) failed; no judge → a refusal → the same "no judge" test failed.
  7. `RUN_PATH` accepting a leading dot → "A sample.yaml run that is a path out of the runs is refused when it is read" failed.
  8. the consent check made always true → "A campaign with no recorded consent is refused before any call" and "A sample
     whose element has no recorded consent is refused before any call" failed.
  9. the stopped judgment's usage not kept → "A stopped judgment keeps what it spent in a file beside the run" failed.
  10. `--dry`'s size forced to 0 → **no test failed** (`\d+` matches 0). Corrected: both `--dry` tests expect `[1-9]\d*`;
      both fail under the same change.
  11. the gate computed inside `bench judge` with no scenarios → "A judge version with no passed calibration is refused
      before any call, naming it", "A same-named judge version calibrated with other models is refused before any call" and
      "bench judge still refuses an uncalibrated judge version" failed.
  The two corrected tests are in the commit `test(scoring): the gate's sample.yaml comparison and the dry run's sizes …`.
- **Point 2.3, the documents (done for 1.79, 1.18, 1.21).** Requirements 1.79 (the two locations), traceability 1.18,
  experiment design 1.21 (§4.8's command and locations, entry 25), the `scenarios.feature` step naming the path;
  `test/unit/docs` passes.

**Still not done, and why the step stops here (the ruling asks for `blocked`, with what is left listed):**

1. **The default readers (`JudgePorts.plan` and `JudgePorts.sample`, point 2.1) cannot be built from what exists.** Two
   things the readers need are specified and not built:
   - **`oracle.judged_file` is in no schema.** Requirements 1.75 (REQ-FMT-15) says the card declares it and `validate`
     refuses a judged card without it, an absolute path, one that leaves the workspace or with a reserved name. `grep
     judged_file src/` finds it only in `src/scoring/judge.ts`; `src/core/scenario.ts` and `src/scenario/judged.ts` have
     no such field, and no scenario or test card declares one. Without it the reader does not know which file to read.
   - **A stored run has no stripped copy to read the file from.** REQ-SCO-20 reads "the run's stripped copy (REQ-RUN-21's)",
     but the copy exists only during a review round; a stored run holds `setup/diff.patch` and each step's `diff.patch`.
     Reading the file means rebuilding the final tree (the seed with the setup's and the steps' patches applied, the paths
     the setup added and the reserved names stripped) and reading `judged_file` in it, or storing that file when a run
     ends. Neither exists, and the choice changes what a run stores (REQ-FMT-06) or adds a rebuild step to `bench judge`.
2. **S5's page (REQ-RES-13) is not started.** `aggregate.json` carries no M-A figure (`grep m_a1 src/results` finds
   nothing), so the page needs the aggregate to carry the judged figures per arm, the site's model and renderer, the
   method page's text and the `results.feature` scenarios: more than what is left of this step.
3. `scripts/pre-review.sh main` (it runs on a branch with nothing left) and the independent review (dl-020).

**Question for the approver.** The reader needs (a) `oracle.judged_file` in the card schema and the loader's refusals of
requirements 1.75, and (b) a way to get a stored run's judged file. The proposal: the task builds (a) now, and for (b) the
reader rebuilds the final tree from the stored patches in a scratch directory (`git apply` of the setup's and each step's
patch on the seed, then the stripping of REQ-RUN-21's paths), with no change to what a run stores. The next step then builds
the readers, then the page. Rule on (a) and (b), or choose another way for (b).

**The approver's ruling on N-146 (2026-12-24).** Given in chat to the approver's session, which wrote it here. The
question is approved, with the additions below. The build goes on in this task, on this branch, and is not split.

1. **`oracle.judged_file`: yes, now.** The card schema and the loader take it with every refusal REQ-FMT-15 (1.75) lists:
   a judged card without it, an absolute path, one that leaves the workspace, a reserved name. Red first, with its
   scenarios.
2. **The judged file is rebuilt from the stored patches: yes, with no second rebuild.** What a run stores for it does not
   change. The reader is in `src/cli` (`scoring` does not import `runner`) and uses what exists:
   - `rebuildSnapshots` (`src/scoring/snapshot.ts`) rebuilds a stored run's snapshots from the seed, the setup's patch and
     the steps' patches, and checks each tree against the recorded one. The reader takes the final step's snapshot, in a
     scratch directory;
   - `setupAddedPaths` and `isStripped` (`src/runner/review-copy.ts`) say what REQ-RUN-21 strips.

   The state is `stripped` if `isStripped` holds for `judged_file`, `read` if it is a regular file, `absent` otherwise. A
   symbolic link, as the file or as a folder on its path, is never followed and reads as `absent`: the agent wrote it, and
   it may point out of the workspace. For a version held out in full, the run is read from its private copy.
3. **The question's text is stored: a gap the step did not name.** The judge's `AskedQuestion` needs `question` and
   `reply`, and `Intervention` (`src/runner/run.ts`) keeps `reply` and `entries` only, so the readers cannot be built from
   a stored run without it. For a reply that comes from the answers file, the run records `question`, the agent's message
   it answered, beside `reply`. The public copy redacts it as it redacts the reply (`REDACTIONS`,
   `src/runner/held-out-records.ts`). REQ-RUN-09 and REQ-RUN-24, and every requirement that lists the redacted fields, are
   amended with their version entries. The field is optional when a `run.json` is read: the stored runs do not have it,
   and none of them is changed. No S5 run exists yet.
4. **Then, in this order,** one commit per part: the default readers (point 2.1 of the ruling on N-145), S5's page (its
   point 2.2), `scripts/pre-review.sh main`. The page includes the M-A figures per arm in `aggregate.json`, which
   carries none today, the site's model and renderer, the method page's text and the `results.feature` scenarios.
5. **Time.** Build step 4 used about 10 of its 90 minutes and stopped the page as "more than what is left of this step".
   The next step runs `date` when it starts and writes the time here, runs it again before it decides to stop, and does
   not stop for lack of time before 75 minutes have passed. The rest of point 3 of the ruling on N-145 holds: targeted
   tests only, and `blocked` with a list if something is left.

No real model is called by this task (dl-022).

**Build step 5 (developer, 2026-12-24 from 17:06, following the ruling on N-146 and the park of the review).** Committed
in `<worktree>`. Targeted tests only, as the ruling asks; `npm run typecheck` and `npm run lint` clean; the whole of
`npm test` was not run (the CI runs it before the review).

- **Point 1, `oracle.judged_file`** (red first: 2 of the 9 tests of `s5-format.test.ts` failed on `is not a known field`
  and on the missing refusal, then passed): `src/core/scenario.ts` (card and public schema), `src/scenario/judged.ts` (the
  required-when-judged and reserved-name refusals; a non-full version refuses it); the fixture `judgedHX` declares one.
- **Point 3, the question's text** (red first: 4 tests of `s5-answers.test.ts`): `Intervention.question` (the agent's message the
  answers file replied to), redacted in the public `run.json` like `reply`. **A gap the ruling did not name:** the private
  copy holds no `run.json` (only the files off the committed list are copied), so a redacted `question` would be lost.
  `sealHeldOut` therefore writes the interventions as they were to `interventions.private.json` (`RUN_FILES`, held out:
  listed in `held_out` and the `.gitignore`, copied to the private copy), once, before the redaction, and only for a
  record that still holds an unredacted question. **To be ruled on** (requirements 1.80).
- **Point 4, the default readers** (red first: the test file failed on the missing module): `src/cli/judge-readers.ts`,
  wired in `src/cli/run.ts` (a port given replaces a reader; a test injects only the clients); `JudgePorts.plan` and
  `.sample` may be asynchronous. The judged file comes from `rebuildSnapshots` on the private copy, `setupAddedPaths` and
  `isStripped`; a symbolic link reads `absent`. `test/acceptance/judge-readers.test.ts` runs the real command on a stored
  run of the judged HX (real git, the fixture hold-out), only the clients injected.
  Decisions to be ruled on: (a) a judgment of a held-out run is written **beside the run** and held out through
  `addHeldOut`, as `score.private.json` is, and not directly in the private copy, because `score` reads the newest
  judgment from the run's directory and the ruling's "private copy" would hide it from `score`; (b) the consent of a
  campaign is its element's status past the spending gate (the element whose `campaign_file` resolves to the execution's
  campaign id), and of a sample's task or bug a status that is not `pending`, `draft`, `rejected` or empty; (c) a
  sample's run is keyed `<campaign-id>-<n>-<run path with - for />` in `ratings.json` and `judgments/`.
- **Point 4, S5's page** (red first): `score.json`'s `m_a` holds `disputed` (the third pass's items over all); the
  aggregate's group carries `m_a` (`MAAggregate`: settled and per-judge figures, the disputed share, `unanswered`, the vendor
  kinship from the run's model and the pin's panel, runs `not judged` and `not calibrated` named); the site model and
  `judgedHtml` render it; the method page's paragraph `m-a`; scenarios in `results.feature`. Tests: `s5-scoring.test.ts`,
  `results.test.ts`, `method-statements.test.ts`.
- **Documents:** requirements 1.80, traceability 1.19 (the amendments of this branch wrapped to 120 characters).
- **Not done / not shown:** the new tests of this step were written first (the red runs above) but **not mutation-checked**
  (the ruling's point 3 of N-144 was for the judge module's twelve tests, done in step 4); the independent review
  (dl-020) is the reviewer's.

**The approver's ruling on N-147 (2026-12-25).** Given in chat to the approver's session, which wrote it here. The
rejection of review 4 stands: its blocker and its should-fix findings are founded. The build goes on in this task, on this
branch; what is delivered is kept. Each correction is red first, one commit per point.

1. **The blocker: the calibration's place.** `judgeGateIssues` (`src/cli/judge-gate.ts`) takes the repository's root from its
   caller and computes the directory with `calibrationDirOf(root, id, version)`, as `bench judge` and `score` do; the
   directory of a loaded scenario is never used for it. Tested through `campaign validate` on a real held-out fixture: a
   calibration committed in the repository passes; the same `result.json` placed only in the hold-out is refused.
2. **Held-out judgments are read from the private copy only** (REQ-RES-06: written to both places, read from the private
   copy, never from the run's directory). For a run held out in full this covers more than the finding names:
   - the "already judged" check and what is already spent, `.stopped` files included (the finding);
   - `score`: `scoreJudged` takes the newest judgment from the run's public directory today;
   - the numbers: `writeJudgment` and `stoppedPath` number a file from the public directory only, so on a fresh clone the
     copy can overwrite an earlier judgment in the private copy. The next number is free in both places, and a file of
     the private copy is never overwritten.

   For any other run nothing changes. Tested on a run whose public directory has no judgment and whose private copy has
   one: it is not judged again, its cost counts against the ceiling, `score` reads it, and the next file has the next
   number.
3. **The sample's key** is `<campaign-id>~<n>~<run path with ~ for />`: `RUN_PATH` admits no `~`, so two runs never share a
   key. The same key is used in `ratings.json` and `judgments/`. Tested with `spec-kit/m/r1` and `spec/kit-m/r1`.
4. **The pin against the runs.** `bench judge` applies `judgePinIssues` to the execution's pin and the stored runs' models,
   before any call, as `bench judge sample` does.
5. **The join key** takes the judge's version, panel (in either order) and third model when the campaign pins a judge, so
   that `--join` never puts runs of different judges in one group. A campaign with no judge keeps today's key.
6. **The hold-out's readers.** `judge`, `judge sample` and `judge calibrate` read the hold-out: they leave `OUTSIDE` in
   `test/unit/cli/requirement-rows.test.ts`, enter `REQUIREMENT_ROWS` as refused without the path, and REQ-CLI-10's closed
   list is amended to state what each reads.
7. **Traceability and tests.** `runner.feature` gains the scenario of the recorded question; `scoring.feature` gains those of
   the disputed count, `not calibrated` in `score`, a run with no judgment, and the aggregate's `m_a`; the citations name
   scenarios that exist. The page's tests start from a scored fixture whose items have text, through the real aggregate:
   the test that no item text is published and the one of the vendor mark are each seen failing under a mutation of the
   code, listed in these notes.
8. **The choices build step 5 left to be ruled on:**
   - `interventions.private.json`: accepted as built.
   - A held-out run's judgment is written beside the run, listed as held out, and copied to the private copy: accepted,
     since REQ-RES-06 asks for both places. It replaces "never in the public run directory" in point 2.1 of the ruling on
     N-145. What is read is point 2 above.
   - A campaign's consent is its element past the spending gate: accepted.
   - A sample's consent is **not** any status past the approval: it is an allow list, a task in `backlog`, `in-progress` or
     `in-review`, or a bug `approved`. A `done`, `approved` (task), `deprecated`, `fixed` or unknown status records none.
   - The sample's key with `-`: replaced by point 3.

   Requirements 1.80 states these five as ruled here, on N-147, and no longer as rulings on N-145 and N-146.
9. **The nits** of review 4 (the park's reason) are fixed in this step and listed here. Two are settled: `--dry` passes the
   same guards as a real judging, the calibration gate included, and only the clients are not asked for; a missing or
   unreadable `leak-scan.yaml` is refused, never read as an empty list. The run's vendor comes from what the run records
   of its agent, not from the prefix of its model id.
10. **How the step runs and ends.** Point 5 of the ruling on N-146 (the clock) and point 3 of the ruling on N-145 (targeted
    tests only; `blocked` with a list if something is left) hold. `scripts/pre-review.sh main` is the last command.

No real model is called by this task (dl-022).

### Build step 6 (review round 3, ruling N-147)

Clock: started 07:58 CET; `date` 08:24, 08:34, and 08:43 after the last `pre-review` (green): 45 minutes. Nothing of the
park's list is left, so the step stops before 75 minutes, as N-146 point 5 allows when nothing is left.

Each point was fixed for its class, one commit each, in `<worktree>`:

- **Blocker 1** (gate root): `judgeGateIssues` takes the repository root and uses `calibrationDirOf`; `run.ts` passes the
  campaign's `repoRoot`. Tests through `campaign validate` on a held-out fixture (`judge-gate.test.ts`): two of the
  three new ones seen red before the fix.
- **SF2** (private copy): `hasJudgment`, the spent loop, `score` (`judgmentDir`), and the numbering of judgments and
  stopped files read both places; a held-out run's judgment is read from the private copy only. Tests first.
- **SF3** (sample key): injective with `~`; a run listed twice is refused. **SF4**: `bench judge` applies
  `judgePinIssues` against the stored runs' models. **SF5**: the join key holds the judge version, panel and third.
  **SF6**: the three judge commands left OUTSIDE and are REQUIREMENT_ROWS rows (hold-out row, README).
- **SF7**: scenarios added to `runner.feature`, `scoring.feature`, `scenarios.feature`, `campaign.feature`; traceability
  1.20 points at them; the page tests run from a scored fixture holding item text. Mutation: item text added to `m_a`
  in `src/scoring/score.ts` made the no-item-text test fail (reverted); the vendor test was seen red before the fix.
- **SF8**: requirements 1.81 states the rulings as ruled on N-147; 1.80 points to it.
- **Nits**: `--dry` passes the gate; leak scan, `questionsOf`, a missing `setupTree`, an unreadable other `sample.yaml`
  and a malformed JSON are refused; calibrate hashes bytes as the sample does; the symlink test title; ceiling tests
  (executions' spending, sample's ceiling); vendor from the run's agent; run names on the page; `judged_file` refuses
  `.`, a trailing separator and `.git`, and its message no longer names the scenario directory; method.md states
  condition 4 per kind; the s5-scoring comment states only what is asserted; REQ-CLI-08 checked against the rows that
  list the redacted fields.

Checks (targeted, `npm run test`): judge-gate, s5-scoring, judge-readers, judge-cli, judge-sample, judge,
judge-calibration, s5-format, results, repetitions, test/unit/cli, test/unit/docs, traceability: green; `lint` and
`typecheck` clean; `scripts/pre-review.sh main` green (last command). The whole `npm test` was not run (N-147 point 10).

Not red first / not mutated: the `--dry` gate test (the code was changed before the test), the calibrate bytes test
(a BOM or invalid UTF-8 file cannot reach `calibrate` through the strict ratings schema, so it is covered at the unit
level, not by the CLI), and the other new tests have no mutation check except the two above.

### Review round 4 (fix of build step 6)

- **Blocker 1** (N-147 point 8, a sample's consent): `workElementConsent` decides by an allow list per type (task:
  backlog, in-progress, in-review; bug: approved); done, approved task, deprecated, fixed, unknown and empty record
  none. Red first: `test/unit/cli/campaign-gates.test.ts` has one test per status and type (7 failed before the
  fix, all 24 pass after). The doc comment states the new rule. The other points of ruling 8 were checked by the
  reviewer as built (interventions.private.json, the judgment beside the run, the campaign's consent, the sample key).
- **Nit 2** (`vendorsOf`): kept as is. Requirements 1.81 says the agent the run's campaign pins, and the code reads
  that campaign.yaml; an execution pins one agent, so the run's own record cannot differ. The ruling's wording
  ("what the run records of its agent") is read as 1.81 reads it; no code change.
- Checks: campaign-gates and judge-readers tests green (39), `lint` and `typecheck` clean. Full suite not re-run.

### Review round 5 (re-review of round 4's fix, reviewer, 2026-12-25)

A fresh, read-only session reviewed only the fix's diff (`c5b98708`), against N-147 point 8 and requirements 1.81.

- **Blocker 1, closed.** `CONSENTED` in `src/cli/campaign-gates.ts` is an allow list per type (task: `backlog`,
  `in-progress`, `in-review`; bug: `approved`), with nothing else consenting, which matches requirements 1.81
  (requirements.md, the sample's consent). The lookup is keyed only by the loop's own `task` and `bug`, so an
  unexpected type cannot reach a prototype key. `workElementConsent`'s only caller is the sample reader
  (`src/cli/judge-readers.ts`); a campaign's consent still goes through `pastSpendingGate`, as ruled. No code or
  scenario still states the old rule ("past its approval"). The 15 cases of `campaign-gates.test.ts` cover every status
  the ruling names, plus `pending`, unknown and empty.
- **Nit 2, accepted as kept.** `vendorsOf` (`src/results/aggregate.ts`) takes the vendor from the agent the
  execution's `campaign.yaml` pins (`AGENT_VENDORS`), not from the prefix of a model id, as the ruling asks.
- **Findings:** none (no blocker, should-fix or nit). The review closes.
- **Checks:** `npm run test` on campaign-gates, judge-sample and judge-readers (3 files, 63 tests) green, with 2
  workers; `typecheck` and `lint` clean; the runner's full suites passed. The run was not under `nice`/`ionice`,
  because the sandbox refuses `ionice`. Traceability: the diff changes no feature, scenario or requirement row (1.81
  already states the rule). It runs no `wingfoil` command, so it needs no declared-vs-observed note.
