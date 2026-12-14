---
id: task-198-s7-s-metrics-the-regression-rate-per-step-m-d1-and-m-d2-req-sco-17-req-sco-19
type: task
title: "S7's metrics: the regression rate per step, M-D1 and M-D2 (REQ-SCO-17, REQ-SCO-19)"
status: in-progress
release: v0.4
wave: W22
features: [F6.7]
acceptance: [scoring.feature, results.feature]
requirements: [REQ-FMT-04, REQ-SCO-12, REQ-SCO-17, REQ-SCO-19, REQ-RES-03]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

The second of W22's four tasks (the approver's choice of 2026-12-10; see
[task-197](task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70.md)'s
Context). Requirements 1.70 gives S7's task "the regression rate and M-D1/M-D2". This task builds them as public code,
tested on a synthetic fixture, so that the runner can build it. S7's held-out content is task-200's.

Experiment design 1.16, §4.1, defines:

- **M-D1:** the share of the defects the steps ask to fix whose own hidden test passes.
- **M-D2:** the share of the reported non-defects left unchanged. A non-defect is behaviour a characterization test
  pins as intended.
- **M-D3:** read on the final snapshot from the hold-out's suites.
- **The regression rate per step:** at each snapshot k after the first, the tests that passed at k − 1 and fail at k,
  over those that passed at k − 1. Hidden and shipped tests are counted apart, never pooled. Per run, two flags say
  whether there was zero regression at every step. A repair is never netted against a regression. A step a run did not
  reach is "not comparable".

It comes after task-197, whose held-out mechanism S7 also uses (`holdout: full`). It does not depend on task-197's
readers, so it may be built as soon as task-197's scoring part is on `main`.

**Done** means: a scored run of a scenario that declares `defects[]`, `non_defects[]` and `shipped` reports M-D1,
M-D2, M-D3 and the regression rates, and D's page shows them.

## Acceptance criteria

All are **red-first** (a scenario of the named feature file, or a unit test, fails before the code), except AC6.

1. **Format (REQ-FMT-04).** `defects[]` and `non_defects[]`, each with an id whose hidden tests are named `<id>:`.
   `shipped` names the characterization tests the seed ships. `validate` checks that every declared id has at least
   one hidden test. `scenarios.feature` if the validator's scenario is there, otherwise a unit test.
2. **The regression rate per step (REQ-SCO-17).**
   - Hidden and shipped are computed apart; the shipped tests run from the seed's copy.
   - Repairs are not netted.
   - The run's two zero-regression flags are stored.
   - The count of shipped files changed is stored as a count, never as paths.
   - An unreached step is "not comparable".

   `scoring.feature`.
3. **M-D1 and M-D2 (REQ-SCO-19).** Both are computed from the hidden tests named by `defects[]` and `non_defects[]`,
   and stored with their n. `scoring.feature`.
4. **M-D3 (REQ-SCO-12).** Read from the hold-out's suites for a held-out S7. With a fixture of `holdout: full`, it holds
   counts only. `scoring.feature`.
5. **D's page (REQ-RES-03).** M-D1, M-D2 and the regression rates per step and per arm, each with n, and the
   zero-regression flags counted beside the mean. No EvoScore-like score appears: it is described, not computed
   (experiment design §4.1). `results.feature`.
6. **Checks.** As task-197's AC9: prettier, typecheck, governance-valid, the touched tests at low priority,
   pre-review, the full suites at the final HEAD, and an independent review.

## Design

**Classification of the acceptance criteria (start phase).**

| AC  | Kind               | The test written first, failing before the code                                                                                                                                                                                                               |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1 | red-first          | `scenarios.feature`: a declared `defects[]`/`non_defects[]` id with no `<id>:` hidden test is refused by `scenario validate`, naming the id; a repeated id is refused; `shipped` naming a file the seed lacks is refused. Unit tests of the schema in `load.ts`. |
| AC2 | red-first          | `scoring.feature` (REQ-SCO-17's list: a regression at step 3 is counted at step 3 and not at the end; a repair is not netted; an unreached step is not comparable; the flag is false after one regression; a hidden regression does not move the shipped rate) and `scenarios.feature` (a shipped test file the agent edited is scored from the seed's copy and counted). Unit tests of the computation. |
| AC3 | red-first          | `scoring.feature` (REQ-SCO-19's list: a fixed defect counts; a non-defect changed fails M-D2; an item with no test is refused; a final not reached is "not reached"). Unit tests of the computation.                                                         |
| AC4 | red-first          | `scoring.feature`: a `holdout: full` fixture's M-D3 is read from the hold-out's suites, and `score.json` holds counts only (no test name, no path).                                                                                                            |
| AC5 | red-first          | `results.feature`: D's category page shows M-D1, M-D2 and the two regression rates per step and per arm with n, the zero-regression counts beside the means, and no EvoScore-like field; another scenario's page shows no M-D1/M-D2.                          |
| AC6 | neither (checks)   | No test: the checks of task-197's AC9 are run and their output recorded in the notes.                                                                                                                                                                        |

`fixes: []`: no open bug is about these metrics.

**Dependency on task-197.** On `main` today `oracle.holdout` is still a boolean and `score.private.json` does not
exist; both come with task-197 (in review at this start, its branch not merged). The red step does not begin until
task-197 is on `main`; the branch `task/<id>` is then rebased on it. If task-197 is rejected, this task's Design is
revised first.

**The format (AC1, REQ-FMT-04).** `src/core/scenario.ts`'s oracle schema gains `defects` and `non_defects`
(`{ id }[]`, default `[]`) and `shipped` (seed-relative test files, default `[]`). `src/scenario/load.ts` checks
them as it checks `oracle.decisions` (`loadDecisions`): each id once across both lists, every shipped file present in
the seed. "Every id has a hidden test" needs the suites' test names, so it is checked where the census of the hidden
tests is taken (the census `score.ts` already builds, `CensusEntry.keys`), and `scenario validate` runs it as it runs
the decisions' test check; at scoring time the same check is an oracle error, never a zero.

**The regression rate per step (AC2, REQ-SCO-17).** A new pure module `src/scoring/regression.ts`, beside
`continuity.ts`: input the per-step suite results (passed keys per step, from the census keys minus `failed`), output
per step k ≥ 2 `{ hidden: { regressed, passed_before, rate } | 'not comparable', shipped: … }`, plus
`zero_regression` and `zero_regression_shipped`. A step with no test passing at k − 1 has no rate; a step not
reached is `not comparable`. Repairs are counted nowhere in the rate. The shipped tests run as one more suite put over
each snapshot from the seed's copy (`snapshot.ts` overlays it as it overlays the hidden suites); a separate helper
counts the shipped files whose snapshot content differs from the seed's, stored as `shipped_changed: <count>`.
Deterministic as REQ-SCO-03: sorted inputs, no clock, rates as exact fractions rounded once at the end.

**M-D1 and M-D2 (AC3, REQ-SCO-19).** In the same module (or `continuity.ts` if it stays small): an item passes when
all of its `<id>:` tests pass on the final snapshot. `score.json` gains `m_d1` and `m_d2` as
`{ passed, total, items: { id, passed }[] }` or `{ not_reached: true }`. For a `holdout: full` run the items list goes
to `score.private.json` (task-197's REQ-RES-06 module) and `score.json` keeps counts only. Ids are oracle ids, not
test names nor paths, so for a public S7 they stay in `score.json` as REQ-SCO-09 as amended in 1.70 allows.

**M-D3 (AC4, REQ-SCO-12).** No new formula: `mD3` in `continuity.ts` reads the hold-out's suites when the version is
`holdout: full` (the suites task-197 scores), and its stored form holds the count only.

**Aggregation and D's page (AC5, REQ-RES-03).** `src/results/aggregate.ts` gains `m_d1`, `m_d2` (a final not reached
is a loss, as M-F1) and `regression` (per step: mean hidden rate and mean shipped rate with n; per group: runs with
`zero_regression` and `zero_regression_shipped` over the runs scored, as `pass_k` is shown). `src/site/model.ts`
reads them as optional (an aggregate from before has none); `src/site/render.ts` shows them on `category-d.html`
only, beside M-D3. `bench run show`'s naming of the changed shipped files (REQ-CLI-08 as amended in 1.70) is a reader,
task-201's scope; this task stores the count.

**The fixture.** `test/fixtures/scenarios/T4/` (the next free id; no S7 content): three steps, two defects, one
non-defect, two shipped test files. A scripted fake agent fixes defect A at step 1, regresses a hidden test at step 2
and repairs it at step 3, and edits one shipped test file; a second script changes the non-defect. Expected values:
M-D1 1/2, M-D2 1/1 (0/1 with the second script), one hidden regression at step 2 (over the hidden tests passing at
step 1), none at step 3 (the repair is not netted), no shipped regression, `zero_regression` false,
`zero_regression_shipped` true, `shipped_changed` 1. A `holdout: full` variant of it serves AC4.

**No EvoScore.** No field and no page for it until a calibration shows that it separates the arms (the approver's
choice of 2026-12-09).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- **2026-12-11, build step, blocked on task-197.** The Design's dependency holds: the red step does not begin until
  task-197 is on `main`. Observed at the build step: `git show main:src/core/scenario.ts` still declares
  `holdout: z.boolean()` (line 363), and `git merge-base --is-ancestor task/task-197-… main` exits 1. Task-197 is
  `in-review` and waits for the approver (`work-item.approve`). No code was written and the branch was not rebased.
  Once task-197 is approved and merged, the build step rebases `task/<id>` on `main` and begins with the red tests of
  the Design's table.
- **2026-12-11, build step, after N-115.** Task-197 is on `main` (`main:src/core/scenario.ts` declares
  `holdout: holdoutMode`); `git rebase main` moved the branch onto `7de13615` (the branch held no commit of its own).
  - **Red** (`4646047d`): the fixture `test/fixtures/scenarios/T4/` (three steps, defects DF1 and DF2, non-defect ND1,
    the shipped suite `seed/test/` of two files), its scoring double and scripted runs
    (`test/support/regression-fixture.ts`), ten acceptance scenarios (three in `scenarios.feature`, six in
    `scoring.feature`, one in `results.feature`, written with their tests) and the unit tests
    `test/unit/scoring/regression.test.ts`. Run before the code with
    `npm run test -- test/unit/scoring/regression.test.ts test/acceptance/scoring.test.ts test/acceptance/scenarios.test.ts test/acceptance/results.test.ts test/acceptance/traceability.test.ts --maxWorkers=2 --coverage.enabled=false`:
    every new test failed for its reason (`oracle.defects … is not a known field`, `regressionOf is not a function`,
    D's page without `M-D1`), except AC4's.
  - **AC4 is a characterization, not red-first.** Task-197's public score already stores M-D3 as `{ count }` and its
    private score the test names; the scenario "M-D3 of a full hold-out version is read from the hold-out's suites and
    stored as a count" passed at its first run, on HX. No code was written for it.
  - **Green** (`eb180a58`): the schema and the loader (`src/core/scenario.ts`, `src/scenario/load.ts`), the pure
    module `src/scoring/regression.ts`, the shipped suite run from the seed's copy (`src/scoring/snapshot.ts`
    `withSeedShipped`, `shippedChanged`; `runSuite` mounts no suite lying in the seed), `score.json`'s `m_d1`, `m_d2`
    and `regression` (`src/scoring/score.ts`), the aggregate (`src/results/aggregate.ts`) and D's page
    (`src/site/model.ts`, `src/site/render.ts`). The same command, then on the touched folders
    `npm run test -- test/unit/scoring test/unit/scenario test/unit/results test/unit/site test/acceptance/scoring.test.ts test/acceptance/scenarios.test.ts test/acceptance/results.test.ts test/acceptance/traceability.test.ts --maxWorkers=2 --coverage.enabled=false`:
    `Test Files 80 passed (80)`, `Tests 1245 passed | 10 skipped (1255)`.
  - **Test files changed after red, in the green commit:** `T4/1.0/prompts/03.md` ("Tidy the ledger module." held
    the hidden suite's literal `the ledger`; the leak scan refused it; now "Tidy the module."), and task-197's
    `test/unit/scoring/public-score.test.ts`, whose values list every key of `score.json` by design and gained the three
    new keys. One test was written after the code: `test/unit/scenario/load.test.ts`, a card's defects read by id and
    looked for in the held-out suites.
  - **Where the build differs from the Design, for the review:**
    1. `shipped` is `{ dir }`, a seed directory, as REQ-FMT-04 as amended in 1.70 (c) writes it, not a list of files.
       `shipped_changed` counts the seed's files under it that the last reached snapshot changed or deleted.
    2. "Every id has a hidden test" is checked by the loader, so `scenario validate` refuses it with no container: a
       suite file must hold a quoted name starting with `<id>:`. Scoring checks it again on the census (an oracle
       error, `oracle.defects[<id>]`).
    3. `m_d1`, `m_d2` and `regression` are computed only when the oracle declares defects, non-defects and a shipped
       suite respectively. Every other scenario's `score.json` and aggregate are byte-for-byte what they were.
    4. For a `holdout: full` run the items stay in `score.json` by id with passed or failed, as REQ-SCO-09 as
       amended in 1.70 allows; the Design had them in `score.private.json`. They hold no name and no path.
    5. A card declares `defects` and `non_defects` by id. It declares no `shipped`: the suite's directory is a seed
       path, which a card must not hold (1.70 (a)). How a held-out S7 names its shipped suite (a layout entry under
       `HELD_OUT_LAYOUT`, or a held-out file) is open for task-200's Design. Until then a full-holdout version reads
       no regression rate.
    6. D's page shows S7's metrics in the scenario's section, beside pass^k: M-D1 and M-D2 per arm with n, the
       hidden and shipped rates per step with n and the not-comparable runs, and the zero-regression counts. They are
       not entries of `CATEGORY_MAP`, so no ▲/▼ comparison with the baseline is made for them; adding them would make
       "not measured" rows on every other D scenario. The approver may want the comparisons: a follow-up, not done
       here.
  - **A red I did not cause:** `npm run -s pre-review -- main` stops at `tsc` on `scripts/exec-bits.mjs` (lines 29,
    33, 38: `string | undefined`), a file this branch does not change (`git diff main --stat -- scripts tsconfig.json package.json`
    is empty); `npm run -s typecheck` reports the same errors and none in `src` or `test`. Prettier, eslint and the
    markdown step passed before it.
  - Not run by this step: the full suites (the runner runs them before review) and the independent review (AC6).
- **2026-12-14, review round 1 (parked by the runner), the answers.** Each should-fix is answered for its class, in
  `<worktree>` (commit `3fb95457`); the new tests are in files of their own, since the red step's files stay untouched.
  1. **Shipped dir that degenerates** (class: unvalidated path). `scenario validate` refuses a `shipped.dir` that is the
     seed's root (`.`; the schema's path rule already refuses the other spellings of it) and one holding any file that
     is not a test file (`shippedIssues`, `src/scenario/load.ts`). `test/unit/scenario/s7-declarations.test.ts`.
  2. **Validate and scoring disagree** (class: one rule, two readers). One matcher in `src/core/scenario.ts`:
     `testNamesIn(text)` reads the names of the `it`/`test` calls (the leak scan's `TEST_CALL`, moved there) and
     `testNameOf(key)` the name of a reported key; both validate and scoring go through `testsDecision`. The two
     private `nameOf` copies (`continuity.ts`, `regression.ts`) are gone. A describe title or a message no longer
     passes validate.
  3. **Metric reading only step-bound suites** (class). Chosen: `validate` refuses a scenario that declares
     defects, non-defects or a shipped suite when some hidden suite's `after_steps` omits a step, so every rate reads
     every hidden test at k − 1 and k. Not scoring them all: a suite bound to a step is how the scenario says it is
     not scored there. Test with a suite bound to `[1, 3]`.
  4. **Vacuous zero-regression flag** (class). The aggregate leaves a run with no comparable step out of the two
     counts (`zero_regression`, `zero_regression_shipped`) and names it in `no_comparable_step`, shown on D's page
     ("left out, no step comparable: r2"). The key is absent when every run compared a step, so an aggregate that had
     none reads as it did. The run's own stored flag stays as REQ-SCO-17 gives it. Tested from T4's scored output
     (`test/acceptance/s7-page.test.ts`), which also replaces the hand-made values of the first page test for the
     `evoscore` check (now two lower-cased absences) and the final-not-reached text.
  5. **Deferred scope in the notes** (class). Filed as elements: [task-202](task-202-a-held-out-s7-reads-a-regression-rate-how-the-card-names-its-shipped-suite-follow-up-of-task-198.md)
     (deviation 5: how a card names its shipped suite, so that a held-out S7 reads a regression rate; its AC3 amends
     task-200's AC2 and AC4) and [task-203](task-203-d-s-page-compares-m-d1-m-d2-and-the-regression-rates-with-the-baseline-as-the-other-metrics-follow-up-of-task-198.md)
     (deviation 6: the ▲/▼ comparisons). Task-198's Done line holds for a public S7 and, for a held-out one, for M-D1,
     M-D2 and M-D3, not the regression rate until task-202. Deviation 6's placement of the rates after pass^k, not
     beside M-D3, is stated here: D's page has one section per scenario and the rates are that scenario's own.
  6. **The held-out path** (class: stated path with no test). `test/acceptance/s7-holdout.test.ts` scores HX with a
     card that declares defect D1 and non-defect D3 and the hold-out's suites: M-D1 and M-D2 are read from the
     hold-out's tests, and `score.json` holds ids and outcomes and neither a test name nor an oracle path (the private
     score holds the name). It uses HX, not a T4 variant: a T4 hold-out would need new digests; HX's card digests do
     not cover the card's `defects`.
  - **Nits.** Taken: the shared `nameOf`; the `evoscore` check that could not fail; the test that used hand-made values.
    Not taken: aggregate's "0/0 when no run reaches the final" (the store holds no total beside `not_reached`; the
    page says "final not reached, a loss", which is what REQ-SCO-19 asks); a defect id equal to a decision id counts
    one test for both M-F1 and M-D1 (the HX test above uses that overlap, as its digests are fixed; refusing it is a
    rule for the approver: a decision-log if wanted).
  - **Checks.** `npm run -s lint` (eslint, prettier) green; `npm run -s typecheck`: only `scripts/exec-bits.mjs`, as
    before and not in `src` or `test`; the touched folders and files (`test/unit/scoring`, `scenario`, `results`,
    `site`, the four acceptance files and the new ones): first run 82 of 83 files passed, 1255 tests; the one failure
    (D's page test, `no_comparable_step` absent from a hand-made aggregate) was a defect of mine in `render.ts`, fixed
    (the key is optional); the re-run of results, site, `s7-page` and `s7-declarations` (27 files, 329 tests) passed.
    The full suites are the runner's.
- **2026-12-14, review round 2 (parked by the runner), the answers.** Red first, in new files
  (`test/unit/scenario/s7-review-round-2.test.ts`, `test/acceptance/s7-review-round-2-page.test.ts`: 7 failing); the
  fix is in `<worktree>`.
  - **A. Shipped dir with no test file** (class: degenerate path). `shippedIssues` (`src/scenario/load.ts`) refuses a
    directory holding no file at all (the others-than-test-files check already refused any non-test file), so the
    census cannot be empty.
  - **B. Every-step rule on one read path** (class: a rule checked on one path). The rule needs the declarations only:
    `everyStepIssues(spec, hasShipped)` replaces the block in `itemIssues` and is called beside `suiteStepIssues` for a
    public version and, with the card, in `loadHeldOut`, so `card`, `inputs` and `all` reads (and `bench run`) refuse
    it before any run. A card has no shipped suite (task-202), so the shipped trigger applies to public versions.
  - **C. One rule, two readers** (class). `testNamesIn` blanks comments (a scanner that keeps a `//` inside a string)
    and `TEST_CALL` no longer matches a call after a dot (`/re/.test('D1: x')`); validate refuses a test name holding
    `' > '` (`TEST_KEY_SEPARATOR`, also used by `testNameOf`), which scoring would read as its last part. Documented, not
    changed: `it.each(rows)('D1: %s')` is not read (its names are a runner's expansion of a template, which text
    cannot give), so an id named only by one is refused by validate with the message that names the missing test.
    Limit: a regular-expression literal holding a quote can confuse the comment scanner.
  - **D. Prefix check** (class: path by string prefix). `inSeed === '..'`, `startsWith('..' + sep)` or `isAbsolute`;
    a seed subdirectory `..shipped` is accepted. `scoring/hidden-tests.ts` line 148 has the same prefix form on a
    suite dir: not touched (a suite dir is outside the seed's tree by the layout, and the task does not change it).
  - **E. No run compared a step.** D's page reads "no run compared a step; left out: r1, r2" when the counts' total is
    0, not "0/0 runs". The stored flag stays as REQ-SCO-17 gives it.
  - **Check.** The touched folders and acceptance files passed (40 files, 575 tests); `npm run -s lint` green after
    `npm run -s format`; `npm run -s typecheck`: only `scripts/exec-bits.mjs`, as before. The full suites are the
    runner's, and must complete green at the final HEAD.
- **2026-12-14, review round 3 (parked by the runner), the answers.** Fix in `<worktree>` (commit `7eacca07`). The
  new tests are in `test/unit/scenario/s7-review-round-3.test.ts` (11 tests: `grep -c "^  it("` on the file, corrected in round 4). I wrote the code before the tests, so
  their red was not observed first: a deviation from red-first, stated here; the tests hold the reviewer's lines.
  - **C1. One reader of test calls, on the JS-aware tokenizer** (class: one rule, two readers; a second hand-rolled
    tokenizer). The leak scan's tokenizer (`tokenEnd`, `stringEnd`, `opensRegex`, `regexEnd`, `callEnd`) moved to
    `src/core/js-source.ts`, with `testCalls(text)`: the calls of `it`/`test` outside every comment, string, template
    literal and regular expression, not a method of something. `testNamesIn` (validate, scoring's `testsDecision`) and
    `factLiterals` (the leak scan's fact literals) both read through it; `withoutComments` and the `TEST_CALL` export
    are gone (`callEnd` stays importable from `leak-scan.ts`). Covered: the two lines of the reviewer (a regex holding
    a quote before a `//` comment; a backtick regex across lines), `/a\/*$/` no longer opens a block comment, a
    commented-out or quoted fact call is no call of fact F1.
  - **A2.** `shippedIssues` also requires `testNamesIn` over the shipped files to be non-empty ("declares no test").
  - **C3.** The `' > '` refusal applies only to a name some declared id names, and the suites' names are read once.
  - **C4.** REQ-FMT-04 (amended 1.70 (c)) now states for the scenario's author: the reader's rules, `it.each` not
    read, the `' > '` rule, the every-step binding and the shipped dir's rules.
  - **D2.** A shipped dir outside the seed gets "lies outside the seed"; "not the root itself" stays for the root.
  - **Check.** `npm run -s lint` green; `npm run -s typecheck`: only `scripts/exec-bits.mjs`, as before; touched
    tests green (test/unit/scenario, scoring, core, docs, architecture, scripts/doc-versions; acceptance scenarios,
    scoring, s7-holdout, s7-page, traceability: 63 files). The full suites are the runner's.

**The approver's ruling after review round 4 (N-118, 2026-12-14).** Given in chat to the approver's session, which
wrote it here. It holds for round 5 and after.

- **One reader of test names.** `validate` derives every hidden test's name through exactly the function scoring
  applies to a key (`testNameOf`, or one shared function both call), never a reading of its own. It refuses a name
  holding `' > '` whenever that name names a declared id under either reading, for every declared id: `defects[]`,
  `non_defects[]` and `oracle.decisions`. A test covers the decision case and the defect case (should-fixes 1 and 2).
- **Should-fix 3 stays.** `requirements.md` moves to 1.71 with its Date and an "Amendment 1.71 (task-198)" entry; the
  author rules added to REQ-FMT-04 are marked as amended in 1.71 and cover decision ids.
- **Should-fix 4 stays.** The notes' test counts come from a quoted command.
- **Unsupported forms are stated, not handled.** REQ-FMT-04 says, for scenario authors, that a test name must be a
  single string literal: a concatenated or computed name, `it.each`, and more than one modifier (`test.concurrent.skip`)
  are not supported. No code handles them. The tokenizer's `x++ / 2` reading is left as it is.
- **Review scope.** Round 5 reviews the fix of these points. A new finding about another syntactic form of a test name
  is out of scope under this ruling; if the reviewer thinks one matters, it goes to a follow-up element, not to a
  should-fix of this task.

- **2026-12-14, review round 4 (parked by the runner), the answers.** Fix in `<worktree>` (commits `7b076600`,
  `4f19ccca`), under the approver's ruling above.
  - **1 and 2. One reader of names, for every id.** `namesId(name, id)` in `src/core/scenario.ts`: the whole name
    (`testsDecision`, as validate and the leak scan read it) or its last part after `' > '` (`testNameOf`, as scoring
    reads a key). `itemIssues` asks it for `defects[]`, `non_defects[]` and `oracle.decisions`, and refuses a name that
    holds `' > '` when it names any of them under either reading. Tests in `test/unit/scenario/s7-review-round-4.test.ts`:
    `it('note > DF9: stray')` (defect) and `it('F1: b > c')` (decision) are refused; `it('other > name')` is not.
  - **3. Stale document.** `requirements.md` is 1.71 (Date 2026-12-14) with "Amendment 1.71 (task-198)"; the author
    rules round 3 had put under "Amended in 1.70" are now marked "Amended in 1.71" and cover decision ids.
  - **4. Typed figure.** Round 3's file holds 11 tests (`grep -c "^  it("`); corrected above.
  - **Nits, stated not handled (the ruling).** REQ-FMT-04 states: a concatenated or computed name, more than one
    modifier, an `it.each`-only shipped dir and the `x++ / 2` reading are unsupported. I first coded the concatenation
    refusal and the modifier chain, then reverted them (`js-source.ts` is as in round 3) because the ruling says no
    code handles them.
  - **Check.** Touched folders (test/unit/scenario, scoring, core, docs): 57 files, 855 tests passed, 10 skipped;
    `npm run -s lint` green after `npm run -s format`; `npm run -s typecheck`: only `scripts/exec-bits.mjs`, as
    before. Red-first: not observed (code before tests), stated as in round 3. The full suites are the runner's.
- **2026-12-14, review round 5 (reviewer, independent session, read-only on code): accepted, no finding.** Scope as the
  approver's ruling (N-118): the diff `7eacca07..4f19ccca`.
  - `namesId` (`src/core/scenario.ts`) reads a name whole and through `testNameOf`, the function scoring applies to a
    key; `itemIssues` (`src/scenario/load.ts`) asks it for every id of `defects[]`, `non_defects[]` and
    `oracle.decisions`, and runs on a public version and on a card's (`checkItemTests: all`), so a decisions-only
    scenario is covered too. With such names refused, validate's "has a hidden test" check and scoring read the same
    test for each id.
  - `requirements.md` is 1.71 (Date 2026-12-14) with "Amendment 1.71 (task-198)"; REQ-FMT-04's author rules are marked
    as amended in 1.71, cover decision ids and state the unsupported forms. No code handles them, as the ruling asks.
    The other "requirements 1.70" citations name what 1.70 amended and stay as they are.
  - Tests: `s7-review-round-4.test.ts` covers the defect case, the decision case and a `' > '` name that names no id.
  - Checks, at low priority: `nice -n 19 npm run test -- test/unit/scenario test/unit/core test/unit/scoring test/acceptance/scenarios.test.ts --maxWorkers=2 --coverage.enabled=false`:
    `Test Files 50 passed (50)`, `Tests 841 passed | 10 skipped (851)`; `npm run -s lint` green; `npm run -s typecheck`:
    only `scripts/exec-bits.mjs`, as before. The runner's full suites passed. This step ran no `wingfoil` command.
