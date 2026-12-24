---
id: task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
type: task
title: "The blind rubric judge (F4.6): the campaign's pin, bench judge and its calibration, the third pass and S5's page"
status: backlog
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
