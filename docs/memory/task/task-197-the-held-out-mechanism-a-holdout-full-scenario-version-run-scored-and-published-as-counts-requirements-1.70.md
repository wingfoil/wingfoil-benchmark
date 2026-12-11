---
id: task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70
type: task
title: "The held-out mechanism: a holdout full scenario version run, scored and published as counts (requirements 1.70)"
status: in-progress
release: v0.4
wave: W22
features: [F6.4, F6.7]
acceptance: [campaign.feature, runner.feature, scenarios.feature, scoring.feature, results.feature, comparison.feature]
requirements: [REQ-ARC-03, REQ-CLI-05, REQ-CLI-06, REQ-CLI-08, REQ-CLI-10, REQ-CLI-11, REQ-CLI-14, REQ-RUN-02, REQ-FMT-04, REQ-FMT-06, REQ-FMT-08, REQ-FMT-09, REQ-SCO-06, REQ-SCO-07, REQ-SCO-09, REQ-SCO-12, REQ-SCO-13, REQ-SCO-18, REQ-RES-02, REQ-RES-03, REQ-RES-06, REQ-RES-07]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

W22 is "Knowledge and legacy" ([plan-006](../../plans/plan-006-release-v0.4.md), Delivery order 3). Its specification
is done: [task-194](task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed.md),
2026-12-10, with features 1.8, experiment design 1.16, requirements 1.70 and traceability 1.12.

S4 and S7 are **fully held out**: their seeds, step prompts and oracles live only in the hold-out repository (the
approver's choices 1 (a) and 3 (a) of 2026-12-09). Under v0.1's rules such a version can neither run nor stay
unpublished. Requirements 1.70 amends every row that a held-out seed touches. Its "Acceptance and tests" bullet gives
**the held-out mechanism** to the first scenario task to land. On 2026-12-10 the approver chose four tasks instead of
two, because the runner's agents see only the checkout (`--add-dir {checkout}`) and cannot write the hold-out:

1. **this task**: the held-out mechanism, public code only, built by the runner;
2. task-198: S7's metrics (the regression rate per step, M-D1, M-D2), built by the runner;
3. task-199: S4's content, held out, built in the approver's session;
4. task-200: S7's content, held out, built in the approver's session.

This task tests the mechanism on a **synthetic held-out fixture scenario** (under `test/fixtures/`) that holds no S4 or
S7 content. The fixture's "hold-out" is a fixture directory the tests pass as the hold-out path; nothing is read from
the real hold-out repository.

**Done** means:

- a `holdout: full` version can be validated, dry-run, run, scored, aggregated, compared, shown and packed with the
  scripted fake agent;
- the files the run commits hold only what REQ-RES-06's closed list allows;
- every held-out file is in the private copy, and the readers behave as their rows say.

## Acceptance criteria

Each criterion names the rows it holds. Each is **red-first**: a scenario of the named feature file, or a unit test,
fails before the code. The exception is AC9, which is characterization.

1. **Format (REQ-FMT-04, REQ-FMT-09, REQ-ARC-03).** `holdout: none | additions | full`. The public card holds
   `holdout_digest: {inputs, oracle}`, written when the version is built, covered by the scenario hash, and checked by
   `validate`. Also `decisions[].kind` (`rule`, `fact`, `stale`) and `stated_at`. `validate` refuses any file other
   than the card in a full-hold-out version's public tree, and a digest that does not match. `scenarios.feature`.
2. **Commands (REQ-CLI-10, REQ-CLI-05, REQ-CLI-14, REQ-RUN-02).**
   - `campaign run` and `scenario dry-run` read the seed and prompts from the hold-out and nothing else, never an
     oracle. Each checks them against `inputs` and copies the card's digests into `run.json`.
   - The workspace's seed is the hold-out's copy, and nothing else of the hold-out is mounted.
   - `validate` refuses a campaign that names such a version without the hold-out path, and so does a dry run.
   - `scenario configure` refuses such a version.
   - Every other `bench` command does what REQ-CLI-10's closed list says.

   `campaign.feature`, `runner.feature`, `scenarios.feature`.
3. **The run's records (REQ-RES-06, REQ-FMT-06).** For a run and a dry run:
   - only REQ-RES-06's closed list is committed;
   - every other file, earlier attempts included, is written by the command that writes it, to the run's directory
     and to the private copy at the run's relative path;
   - `run.json` records `holdout: full`, the digests and the files held out.

   `campaign.feature`, `runner.feature`.
4. **Leak scan (REQ-FMT-08).**
   - A fact's literal is allowed only in its stating step's held-out prompt.
   - Every other oracle literal, every test name and the public card stay clean, and the scan fails them if they do
     not.

   `scenarios.feature`.
5. **Scoring (REQ-CLI-06, REQ-SCO-06, REQ-SCO-07, REQ-SCO-09, REQ-SCO-12, REQ-SCO-18).**
   - Scoring a run, a dry run, or an execution's aggregate needs the hold-out path and checks the oracle's digest.
   - M-F1 is read per `kind`, and a `stale` item is only `revised` or `failed`, never `respected`.
   - A failed stale item records its failure mode, `kept` or `unrecorded`.
   - The stale revision is a `content` check stored with no matched text.
   - M-R1 reads the hold-out's suites; the verdicts by test go to `score.private.json`.
   - `score.json` and the aggregate hold counts, ids, kinds and outcomes only.

   `scoring.feature`.
6. **Readers (REQ-CLI-08, REQ-CLI-11, REQ-SCO-13).**
   - `run show` and `run compare` read held-out files from the private copy and print `held out` for one they cannot
     read.
   - `transcripts pack` leaves held-out files out, counted, and checks the private copy. It is refused when a file is
     missing, or when it has no hold-out path.
   - Across two executions, M-R1 to M-R3 of such a group are `not measured (held out)`.
   - `cost-components` stores no workspace path.

   `results.feature`, `comparison.feature`.
7. **Pages (REQ-RES-02, REQ-RES-03 for F, REQ-RES-07).**
   - The pages show counts, ids and kinds only, read from the card.
   - F's page shows M-F1 per kind.
   - The comparison pages show M-R across as not measured.

   `results.feature`, `comparison.feature`.
8. **Every amended row has its scenario.** Each row of requirements 1.70 that this task holds names its feature file
   and its scenario. A row that S7's metrics hold (REQ-SCO-17, REQ-SCO-19, the D part of REQ-RES-03) points to
   task-198, and traceability rows F6.4 and F6.7 agree.
9. **Checks.**
   - prettier on every changed file;
   - `npm run -s typecheck` (bug-058's red is on `main`);
   - `node scripts/checks/governance-valid.mjs`;
   - the touched tests at low priority;
   - `bash scripts/pre-review.sh main`;
   - the full suites green at the branch's final HEAD (the runner's check);
   - an independent review (dl-020).

## Design

- **The rows are the design.** Requirements 1.70 states each rule once and names its owner row (REQ-RES-06 for where
  a held-out file lives, REQ-CLI-10 for what each command reads, REQ-CLI-11 for the pack's check). The code follows
  the same ownership: one module answers "where does this held-out file live" and every reader asks it.
- **Start from what exists.** `src/scoring/holdout.ts`, `src/scenario/leak-scan.ts`, `src/scenario/load.ts` and
  `src/core/scenario.ts` already handle `holdout: additions`. `full` extends them; it does not fork them.
- **The fixture.** A small scenario of two steps in `test/fixtures/scenarios/` with a fixture hold-out holding its seed,
  prompts and oracle, invented for the tests. It has one `rule`, one `fact` (stated at step 1, needed at step 2) and
  one `stale` decision, so that AC5's kinds are exercised. It also has one hidden suite, for M-R1. It must not
  resemble S4's domain.
- **No S4 or S7 content**, no real hold-out path, no real-agent run and no spending. The scenario pages
  `scenarios/S4.md` and `S7.md` are task-199's and task-200's.
- **Order.** Format and validate (AC1, AC4), then the run and its records (AC2, AC3), then scoring (AC5), then readers
  and pages (AC6, AC7). Each step is red first. If the change grows beyond one review's reach, the build may stop
  after AC5 and file the readers and pages as a follow-up task, named in the notes.

### Classification and code-level design (start, 2026-12-10)

**Classification.** AC1 to AC8 are red-first: each gets a failing scenario in the named feature file (or a unit test
under `test/`) committed before its code. AC8 is red-first as a check: the traceability test that every row of 1.70
this task holds names an existing scenario fails until those scenarios exist. AC9 is characterization (checks that
run over the finished change, no red). `fixes: []`: no open bug is fixed by this task.

**What exists, read at the start.** `src/core/scenario.ts` has `holdout: z.boolean()`; `src/scenario/holdout.ts` reads
a version's additions by name (`loadHoldoutAdditions`, `checkHoldoutRoot`, `holdoutSuiteIssues`);
`src/scoring/holdout.ts` groups additions per suite and hashes them (`holdoutHash`); `src/cli/preflight.ts` requires
`BENCH_HOLDOUT_PATH` for scoring only. There is no private copy yet.

1. **Format (AC1).** `holdout` becomes `none | additions | full`. The published versions keep their `true`/`false`
   (their `scenario.yaml` is covered by their scenario hash and is never rewritten, directive doc-versioning): the
   loader reads `false` as `none` and `true` as `additions`, and every caller sees the enum only. A `full` version's
   public tree is `scenario.yaml` alone, with `holdout_digest: {inputs, oracle}`; the digests reuse `holdoutHash`'s
   rule (one `<sha256>  <path>` line per file, path order) over the hold-out's `seed/` + `prompts/` (inputs) and
   `oracle/` (oracle). `decision` gains `kind: rule | fact | stale` and `stated_at` (a step id, required for `fact`).
   There is no `scenario build` verb: the digests are computed by an exported function (used by the fixture's test
   helper and, for S4 and S7, by task-199 and task-200); `validate` recomputes and compares them.
2. **One module answers "where does a held-out file live".** A new `src/scenario/held-out.ts` (pure functions):
   `isFullHoldout(scenario)`, `privatePath(holdoutRoot, runRelativePath)` (REQ-RES-06's
   `<hold-out>/results/<campaign-id>/<n>/runs/…` and `results/dry-runs/<n>/runs/…`), `committedFiles` (the closed
   list) and `isHeldOutFile(name)`. Every writer and reader asks it; no other module builds those paths.
3. **The run (AC2, AC3).** `campaign run` and `scenario dry-run` resolve the hold-out path through the existing
   preflight (`BENCH_HOLDOUT_PATH` / `--holdout`), now required for them when a scenario is `full`; they check
   `inputs`, mount the hold-out's seed copy only, and pass the prompts in memory. The records writer writes every
   held-out file twice (run directory + private copy) and writes the run's `.gitignore` from the closed list;
   `run.json` gains `holdout: full`, the digests and `held_out: [names]`. `scenario configure` refuses `full`.
4. **Leak scan (AC4).** `src/scenario/leak-scan.ts` gains the per-kind rule: a `fact` literal is allowed in its
   `stated_at` step's held-out prompt only; every other literal, test name and the card are scanned as today.
5. **Scoring (AC5).** `bench score` requires the hold-out for a `full` run, checks `oracle`, reads the oracle and suites
   from the hold-out, and splits its output: `score.json` (counts, ids, kinds, outcomes) and `score.private.json`
   (verdicts by test, matched text), the latter written to both places. M-F1 is computed per `kind`; a `stale` item is
   `revised | failed` with `failure_mode: kept | unrecorded`; the revision check is a `content` check stored without
   its match.
6. **Readers and pages (AC6, AC7).** `run show`, `run compare`, `transcripts pack`, `cost-components` and
   `campaign compare` read held-out files through module 2 only; missing → `held out` (show/compare), refusal (pack),
   `not measured (held out)` (M-R across). The site model reads counts/ids/kinds from the card.
7. **The fixture.** `test/fixtures/scenarios/HX/1.0/scenario.yaml` (`holdout: full`, an invented two-step
   "recipe-scaler" domain) and `test/fixtures/holdout/` mirroring the hold-out layout (`scenarios/HX/1.0/{seed,prompts,
   oracle}/`, one hidden suite). Tests pass it as the hold-out path; nothing reads the real hold-out.
8. **Review reach.** The change is large; the split after AC5 named above stays available and, if used, the
   follow-up task is filed before the review step.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Build, 2026-12-10 to 2026-12-11.**

- **Red-first, in order.**
  - AC1 and AC4: red `09f2fbea`, then `03f9b9d8`.
  - AC2 and AC3: red `5cf5217b`, then `ff5625b0`.
  - AC5: red `7f89cc30`, then `911e77e0`.
  - The scenarios are 17, all tagged `@F6.4 @F6.7`: seven of `scenarios.feature`, five of `campaign.feature`, two of
    `runner.feature` and three of `scoring.feature`. Each has its test on the fixture HX. The figures come from
    `git diff main...HEAD -- docs/02_specification/acceptance/<file> | grep -E "^\+ *Scenario"`.
  - The AC2/AC3 red commit notes one scenario that passed before its code: a campaign with no hold-out path was already
    refused by AC1's loader.
- **The first build step timed out** after 45 minutes with AC5's code uncommitted (N-108). The approver's session
  committed it as `911e77e0`.
- **The split after AC5 is taken.** The branch's size is from `git diff --stat main...HEAD` before this step's fix:
  `51 files changed, 2045 insertions(+), 129 deletions(-)`. The Design allows stopping after AC5 when the change
  grows beyond one review's reach.
  - AC6 (readers) and AC7 (pages) go to the follow-up
    [task-201](task-201-the-held-out-mechanism-s-readers-and-pages-run-show-run-compare-transcripts-pack-campaign-compare-and-the-site-for-a-holdout-full-version-requirements-1.70.md),
    filed by `wingfoil memory add` before the review step.
  - So does the part of AC5 that reads across runs: REQ-SCO-07's aggregate of two runs (M-R1's intersection and
    union, and "not measured" for a missing private file). It needs the readers' private-copy lookup.
  - **AC8 also goes to task-201.** This goes beyond the Design's wording, which names readers and pages only. AC8
    rewrites the rows' "scenario written by S4's task" to scenario titles in requirements.md, which needs a version
    bump. Doing it once, when every scenario exists, avoids two bumps (1.71 here, 1.72 there). The approver rules on
    it at review: if AC8 must stay here, the review rejects and this task does the rows of AC1 to AC5.
- **AC9, what this step ran on the branch:**
  - `npm run -s pre-review -- main` was red at eslint: three unused destructured bindings in
    `src/scoring/held-out.ts` (AC5's code). They are fixed by a `without()` helper in `ab0198d7`.
  - The re-run passes markdown, prettier and eslint. It stops at tsc on `scripts/exec-bits.mjs` only (4 errors,
    bug-058, on `main`).
  - `npm run -s typecheck` shows the same 4 errors in `scripts/exec-bits.mjs` and none in `src/` or `test/`.
  - `nice -n 19 npm run test -- test/acceptance/scenarios.test.ts test/acceptance/campaign.test.ts test/acceptance/runner.test.ts test/acceptance/scoring.test.ts test/unit/scenario/held-out.test.ts test/unit/scoring/continuity.test.ts test/unit/cli/dry-run.test.ts test/acceptance/traceability.test.ts --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 8 passed (8)`, `Tests 219 passed (219)`.
  - After the fix,
    `nice -n 19 npm run test -- test/acceptance/scoring.test.ts test/unit/scoring --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 17 passed (17)`, `Tests 230 passed (230)`.
  - The full suites are the runner's check.
  - **Not run here:** `npx prettier --write` on the two Memory files and `node scripts/checks/governance-valid.mjs`.
    This headless step's permissions refused both commands. The branch's own prettier check did run, inside
    pre-review. Before the review, the runner's checks or the approver's session run both.
- **`wingfoil memory add --type task --title … --tags scenario,v0.4`** (0.3.2): declared "create a document in its
  type's initial state from the type's template"; observed as declared. It created task-201 as `draft`, with
  `release`, `wave`, `features`, `acceptance` and `requirements` empty, filled in the draft afterwards.

**Review round 1, at `ab0198d7`, addressed at the start step of 2026-12-11.** The runner parked the task. Each point is
fixed for its class, in `ee50704a` (the blocker) and `d391113d` (the rest).

- **Blocker, the usage copied by hand.** The bin and unit tests now assert the exported `USAGE`. A unit test in
  `test/unit/cli/main.test.ts` holds README's `npx bench` lines to it: each names a command of the usage, and a
  synopsis with options has exactly the usage's options. Fixed with it:
  - README's dry-run and score synopses;
  - the `BENCH_HOLDOUT_PATH` rows (additions: `score`; full: `validate`, `run`);
  - a sentence on the full version's dry run;
  - `dry-run.ts`'s doc comment, which now points at `USAGE`.
- **SF1, the hold-out of a full version.** `score.json`'s `holdout` is now
  `{scored, mode: full, hash, m_q1: hold-out, steps, final, by_kind, checks}`, in counts (REQ-SCO-09 as amended in
  1.70). The hold-out input is an exhaustive switch over `none | additions | full`, with a never-check, in
  `bench score` and in `scoreRun`. `scoring.feature` gains the step, and its test asserts it.
- **SF2, the seal.** The seal now mirrors the run: it empties the run's private copy, then copies `held_out`.
  `bench score` adds `score.private.json` through `addHeldOut`, which never shrinks the list or the copy.
- **SF3, the leak scan.**
  - A fact's literals are read from its test's own call, up to the matching parenthesis.
  - M-F1 and the scan share one matcher, `testsDecision` in core.
- **SF4, the closed list.** It is derived from `RUN_FILES` (core), the names the writers use.
  - `reviewer-usage.json` and `fixer-usage.json` are committed. The fixer's `error` and the approver's replies are
    held out, as `held out`, so the count stays.
  - A unit test checks every name the writers produce.
- **SF5, configure.**
  - `fullHoldoutRefusal` runs before any hold-out read.
  - `holdout.ts` asks `heldOutVersionDir`.
  - The test's hold-out now holds HX@1.1 with a link that a read would refuse.
- **Nits.**
  - (b) Scoring checks the `inputs` digest too.
  - (c) The public score keeps `score.json`'s key order.
  - (d) `privatePath` refuses a path outside the copy or not below `results/`.
  - (e) The literal scenario tests the seed, the prompt and the card, and its steps say so.
  - (a) `campaign estimate` without the path is handed to task-201. The loader refuses a full version without the
    path even for `read: 'card'`. Letting it load the card alone makes `HeldOut`'s paths optional, and task-201's
    readers and the rest of the card-only group need that same change. It is written in task-201's Design.
- **AC9 on this step:**
  - `npm run -s pre-review -- main`: markdown, prettier and eslint pass. tsc fails only on `scripts/exec-bits.mjs`,
    bug-058, which is on `main`.
  - `nice -n 19 npm run test -- test/unit/scenario test/unit/runner test/unit/cli test/unit/scoring test/unit/results test/acceptance/scoring.test.ts test/acceptance/campaign.test.ts test/acceptance/runner.test.ts test/acceptance/traceability.test.ts --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 93 passed (93)`, `Tests 1566 passed | 10 skipped`.
  - `test/acceptance/scenarios.test.ts` gave `Tests 42 passed (42)`.
  - `npm run test:bin -- -t "exits 2 with the usage"` gave 1 passed.
  - The full suites are the runner's check.

**Review round 2, at `d391113d`, addressed at the start step of 2026-12-11.** The runner parked the task again. Each
point is fixed for its class. The red came first this time (SF-D).

- **SF-D, red first.** `a36c360b` commits every new test before its fix. Run against `d391113d`, the pre-fix HEAD,
  they gave 17 failed, each for its point:
  - SF-A: the first attempt's files were missing from the copy;
  - SF-B: `REQUIREMENT_ROWS` did not exist, and README's table had no row for it;
  - SF-C: four tests of `callEnd` and `factLiterals` failed;
  - N1: `SCORE_FILE_KEYS` did not exist;
  - N3: no refusal of `results/abc/1`;
  - N4: two synopses drifted, and the synopsis of `campaign run` was missing;
  - N5: `attempts/1/run.json` kept its error.

  The fixes followed: `118af0cf` (SF-A, N2, N3, N5), `b6907cbd` (SF-C), then SF-B, N4 and N1.
  - One test passed before its fix: N2's hand-written list of committed files. That is expected, because N2 asked for
    a test that is not circular, not for a change of behaviour.
- **SF-A, a mirror built from an incomplete source.**
  - The seal no longer empties the private copy.
  - A resume's move to `attempts/<k>/` is carried over to the copy (`moveHeldOutAttempt`, called by `nextAttempt`).
  - `held_out` keeps every file that an earlier list (the top `run.json`'s or an attempt's) names and that this
    machine does not hold.
  - The only file deleted from the copy is one that an earlier list named, the new list drops, and this machine
    holds.
  - The test runs a run whose first attempt failed, deletes its held-out files locally (another machine), resumes it
    with a review loop, and checks the copy and the list.
- **SF-B, documentation copied by hand.**
  - `REQUIREMENT_ROWS` in `preflight.ts` holds, for each variable, what it names, every command that refuses without
    it, the command that `validate` prints, and when a campaign needs it.
  - `campaignRequirements` builds every requirement from a row, and `PURPOSES` gets its hold-out sentence from the
    rows' commands.
  - A README test holds the table to the rows, row for row.
  - The table gained the missing `BENCH_CODEX_AUTH_FILE` row. The full row is now `validate`, `run`,
    `scenario dry-run`, `score`.
- **SF-C, a tokenizer that fails open.**
  - `callEnd` skips a regular expression wherever a value is expected. A division stays a division.
  - Any token that never closes leaves the call without an end, and `factLiterals` then fails closed: nothing is
    attributed to the fact, and the rest of the file is scanned as other content.
- **Nits.**
  - N1: `publicScore` is built as a typed `PublicScoreFile`, with no cast, and ordered by `SCORE_FILE_KEYS`. A
    compile-time check holds that list to `ScoreFile`'s keys, and a test checks the order.
  - N2: `run.ts` takes `run.json` and `attempts` from `RUN_FILES`. A new test checks the committed files of a fake run
    (review loop and resume) against a list written by hand. The old circular test in
    `test/unit/scenario/held-out.test.ts` is left in place, because the red step wrote that file.
  - N3: `privateRunDir` and `privatePath` accept only a run's shape,
    `results/<campaign-id>/<n>/runs/<id>@<version>/<arm>/<model>/r<k>`.
  - N4: a README line with a bracket must be the usage line, whole. Every command with options that README names
    must have its synopsis. An example may use only the usage's options, and must use the ones the usage requires.
  - N5: every committed record is redacted through one table keyed by the committed names of `RUN_FILES`, an earlier
    attempt's records included. Its type makes a new name declare what it redacts.
- **AC9, at `9bcd4d4f`, on the resumed start step:**
  - `npm run -s typecheck`: the only errors are in `scripts/exec-bits.mjs` (bug-058, on `main`).
  - `nice -n 19 npm run test -- test/unit/cli/main.test.ts test/unit/cli/preflight.test.ts test/unit/runner/held-out-records.test.ts test/unit/runner/held-out-run.test.ts test/unit/scenario/leak-scan.test.ts test/unit/scoring/public-score.test.ts test/unit/scenario/held-out.test.ts test/acceptance/scoring.test.ts --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 8 passed (8)`, `Tests 164 passed (164)`.
  - A wider run over `test/unit/{scenario,cli,scoring}` and four acceptance files hit this step's 10-minute limit for
    a background command and was stopped. The full suites are the runner's check.
- **Left as it is:** `run.json`'s `interventions[].reply` stays committed. Its text is the approver policy's reply or a
  scripted verdict of the public card, and the review did not name it. The reviewer may rule otherwise.

**Review round 3, at `9bcd4d4f`, addressed at the start step of 2026-12-11.** The runner parked the task a third
time. Each point is fixed for its class, and each fix has a red commit before it. Each red was run against the old
code by setting the fix's source files aside:

| Red commit | Points | Failed on the old code | Fix commit |
|---|---|---|---|
| `fa02b0d6` | SF-E | 5 | `e9a27b40` |
| `cb14f7b6` | SF-F, N6 | 13 | `07e04f56` |
| `ce489906` | N7, N8 | 3 | `2d16181c` |

- **SF-E, a mirror updated from a source that may be incomplete.** The copy's move is now driven by the record.
  - `moveHeldOutAttempt` moves exactly the names the top `run.json` lists to `attempts/<k>/` in the copy. A file the
    copy holds that no record names stays where it is.
  - It runs before the run's directory moves its own files, and a name already at its place is skipped. A move that
    stops part-way leaves the run's directory as it was, so the next resume finishes it at the same `k`.
  - A listed file this machine holds and the copy lacks is written to the copy from here.
  - A resume is refused before anything is built, and before the execution's record is touched, when a run it would
    run again lists a held-out file that is in neither place. The refusal names the files to copy into the private
    copy. `moveHeldOutAttempt` makes the same check again.
  - The seal now fails, rather than keep the name in `held_out`, when an earlier attempt's file is in neither place.
  - The test from the point resumes a run whose copy lacks attempt 1's files. The resume is refused, no step runs, and
    nothing moves.
  - **Not changed:** the local rename of `nextAttempt` (task-080) is still not idempotent. If it stops part-way, the
    next resume counts one attempt more. The copy is complete in that case, and the resume fails closed if a file is
    missing.
- **SF-F, documentation copied by hand from code.** The rows are now checked against what the commands do.
  - `test/unit/cli/requirement-rows.test.ts` runs every command of every row through `main()` without the row's
    variable, the others set. Each must do what the row's new field `without` says: `refused`, naming the variable,
    or `additions not scored`.
  - A command named in a row with no invocation in the test fails it.
  - The commands REQ-CLI-10 as amended in 1.70 runs without the hold-out path are checked not to refuse for it.
    Today that is `campaign presets` alone. The rest are task-201's code, kept as a `todo` naming task-201.
  - Every command of `USAGE` must be classified: in a row, run without the path, task-201's, or outside.
  - The test found that the rows were wrong beyond the hold-out:
    - the credential, the fake script and the clones are refused by `scenario dry-run` and `scenario configure` too,
      not only by `campaign run`;
    - the additions' path does not refuse `score`: without it, `score` scores the rest and says `hold-out not scored`.

    The rows now name full commands (`BenchCommand`), and README's table follows them.
  - The test also found a bug. `scenario dry-run` and `scenario configure` read an empty `BENCH_FAKE_SCRIPT` as a path
    ("cannot be read: ENOENT"), while the preflight reads it as not set. Every command now reads a variable through
    `variableValue` and refuses it through `notSetRefusal`, the one wording.
- **Nits.**
  - N6: the harness rows and their purposes come from one table, keyed by `HARNESS_SOURCE_VARIABLES`' tools. A tool
    without an entry does not compile.
  - N7: `inScoreOrder` moved to `score.ts`. `scoreRun` and `writeScore` put every score through it, so
    `SCORE_FILE_KEYS` is the only place the order is written. The test checks the keys as a set, and checks the
    written file's order against `SCORE_FILE_KEYS`.
  - N8: `factLiterals` returns the fact's test whose call it could not close. The scan adds an issue that names the
    oracle file and the test, and still fails closed.
- **For the approver** (not a finding): whether a card-sourced `interventions[].reply` in `run.json` stays public, or
  `REDACTIONS.run` holds it out. Nothing is changed here until the approver rules.
- **AC9, at `2d16181c`:**
  - `npm run -s pre-review -- main`: markdown, prettier and eslint pass. tsc is red only on `scripts/exec-bits.mjs`
    (bug-058, on `main`).
  - `npm run -s typecheck`: the same errors, none in `src/` or `test/`.
  - `nice -n 19 npm run test -- <10 files: held-out-records, held-out-run, resume, requirement-rows, preflight, main, dry-run, configure, codex-credential, score (cli)> --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 10 passed (10)`, `Tests 249 passed | 1 todo (250)`.
  - `nice -n 19 npm run test -- test/unit/scenario/leak-scan.test.ts test/unit/scenario/held-out.test.ts test/unit/scoring test/acceptance/scoring.test.ts test/acceptance/campaign.test.ts test/acceptance/scenarios.test.ts --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 22 passed (22)`, `Tests 361 passed (361)`.
  - The full suites are the runner's check.

**The approver's ruling after review round 4 (N-112, 2026-12-11).** Given in chat to the approver's session, which
wrote it here. It holds for round 5 and after.

- **No reconciliation across machines.** Resuming a held-out run on a machine whose private copy differs from the
  run's records is out of this task's scope. The resume fails closed: when the copy lacks a file an earlier `held_out`
  lists, when a name exists both at its top-level path and under `attempts/<k>/`, or when the copy holds an
  `attempts/<n>` that this checkout's records lack, it refuses and names the files to sync. No code merges, skips or
  overwrites to make two copies agree. SF-G is answered by that refusal alone.
- **SF-H stays.** The seal protects the public side before it throws: `held_out` and `.gitignore` are written for the
  attempt's local held-out files first, with a test that `.gitignore` names them after the throw.
- **Nits.** N9 (the refusal also in the `--dry-run` path), N12 (report a dropped `held_out` entry) and N13 (the leak
  scan's message says it blocks and gives the remedy) are fixed. N10 and N11 are fixed if small; otherwise they go to
  task-201's notes as follow-ups.
- **`run.json`'s `interventions[].reply` is held out.** `REDACTIONS.run` drops it from the committed record, as
  `verdicts.json` is held out and `fixer-usage.json`'s replies are redacted. A test checks it.
- **Review scope.** Round 5 reviews the fix of these points. A new finding in the cross-machine class is out of scope
  under this ruling.

**Review round 4, at `2d16181c`, addressed at the start step of 2026-12-11, under the approver's ruling above.** The
runner parked the task a fourth time. One red commit, `84a5eaca`, covers every point. Run against the old code it failed
12 tests, each for its point. The fix commits come after it:

| Fix commit | Points |
|---|---|
| `07904500` | SF-G, SF-H, N12, the `interventions[].reply` ruling |
| `64bff5f4` | N9 |
| `e1b7a7a2` | N10, N11 |
| `c66b61fa` | N13 |

- **SF-G, a copy that differs from the records.** `refuseUnsynced` now refuses three more cases, and names the files in
  each:
  - a name the top `run.json` lists that the copy holds both at the run's top and under `attempts/<k>/`;
  - any file of the copy that no record of this checkout names. This covers another machine's later attempt, at the top
    or under an `attempts/<n>` this checkout lacks;
  - a `held_out` entry that is not a path below the run (N12).

  A file under `attempts/<k>/` that the top `run.json` lists, with no copy at the top, is still the part-way move, and
  `moveHeldOutAttempt` finishes it. No code merges, skips or overwrites to reconcile copies.
  - The round-3 test "a file the copy holds that no record names stays where it is" now expects a refusal. Under the
    ruling, that file is a divergence. The development rounds wrote that test, not the red phase.
- **SF-H, the public side first.** When a seal fails (a listed file is nowhere, or an entry is invalid), it first:
  - writes `held_out` and the `.gitignore` for this attempt's held-out files and every listed name;
  - copies the files this machine holds.

  Then it throws. The message names the files, says that this attempt's files are listed and copied, and gives the
  remedy. A test checks that the `.gitignore` names the attempt's files after the throw. Nothing is deleted from the
  copy on that path.
- **N9.** `checkResume` runs the resume's held-out refusal for a campaign with a full hold-out version, so
  `campaign run --resume N --dry-run` refuses before the estimate and the gates. Other campaigns skip it, so their
  unreadable-record refusal keeps its `not started` wording (`test/unit/cli/main.test.ts`).
- **N10.** `campaign estimate` is in the full hold-out row, refused, until task-201 changes it. README's table and
  `PURPOSES` follow. `campaign presets` moved to the commands outside, and the empty "run without the path" list was
  removed.
- **N11.** `configure`, `run`, `scenario`, `score` and `transcripts` now read their variable through `variableValue`. A
  test fails any direct environment read of a row's variable outside `preflight.ts`, and the doc of
  `RequirementRow.commands` now says so.
- **N12.** A `held_out` entry that is not a path below the run is named, with the record that lists it, in the resume's
  refusal and in the seal's failure. The rewritten list keeps it as it was, so the next seal or resume names it again.
- **N13.** The issue for an unclosed fact test now says that it fails validation, and gives the remedy: balance the
  call's parentheses outside its strings and regular expressions.
- **The ruling on `interventions[].reply`.** `REDACTIONS.run` replaces each reply with `held out` and keeps the step and
  the kind, at the top and in earlier attempts. A test checks it.
- **AC9, at `c66b61fa`:**
  - `npm run -s pre-review -- main`: markdown, prettier and eslint pass. tsc is red only on `scripts/exec-bits.mjs`
    (bug-058, on `main`).
  - `nice -n 19 npm run test -- <held-out-records, held-out-run, resume, requirement-rows, preflight, main, dry-run, configure, score (cli), leak-scan, held-out> --maxWorkers=2 --coverage.enabled=false`
    gave `Tests 1 failed | 288 passed | 1 todo (290)` before the N9 scoping. The failure was `main.test.ts`'s
    unreadable-record wording. After the scoping, every one of those files passed in the two runs below.
  - `test/unit/cli`, `test/unit/scoring`, `test/unit/runner/held-out-run`, `resume` and the acceptance files
    `campaign`, `scenarios` and `scoring` gave `Test Files 37 passed (37)`, `Tests 642 passed | 1 todo (643)`.
  - `test/unit/runner` with `leak-scan` and `held-out` gave `Test Files 28 passed (28)`, `Tests 432 passed (432)`.
  - The full suites are the runner's check.

**Review round 5, at `c66b61fa`, the reviewer step of 2026-12-11.** An independent read-only subagent re-reviewed the
fix diff `2d16181c..c66b61fa` only, under the approver's ruling (N-112). It found no blocker and no should-fix.

- **Verdicts.** SF-G, SF-H, N9, N10, N11, N12, N13 and the `interventions[].reply` ruling are all fixed. Each has a test
  that fails without its fix.
  - The new refusal does not fire on a legitimate resume on one machine. The reviewer checked a part-way move of the
    copy, a move of the run's directory that stopped part-way, an attempt killed before its seal, a normal failed
    attempt, a run with no copy directory, and `score.private.json`.
  - The reviewer step also read `refuseUnsynced`, `divergedHeldOut`, `sealHeldOut` and `checkResume`. The copy is
    written only at the seal and by `addHeldOut`, in both cases after the list.
- **Nits** (the round closes; they are four, none in the cross-machine class). They are handed to task-201's Design as
  follow-ups, because they touch code that task-201 changes:
  1. `refuseUnsynced`'s remedy is wrong when the only problem is an invalid entry;
  2. `listOf` reads a non-array `held_out` as empty, without saying so;
  3. the N11 scan misses destructuring, `env?.[…]` and an aliased key;
  4. `campaign presets` lost its "runs without the path" check.
- **Out of scope by the ruling:** another machine's attempt with no held-out output, synced through the copy only, looks
  the same as a part-way move on one machine.
- **Checks at `c66b61fa`:**
  - `npm run -s typecheck`: 4 errors, all in `scripts/exec-bits.mjs` (bug-058, on `main`).
  - `npm run -s lint`: green.
  - `nice -n 19 npm run test -- <held-out-records, held-out-run, resume, requirement-rows, preflight, main, dry-run, configure, leak-scan, held-out, traceability> --maxWorkers=2 --coverage.enabled=false`
    gave `Test Files 11 passed (11)`, `Tests 287 passed | 1 todo (288)`.
  - The runner's full suites passed.
  - `ionice -c3` is not used, because the headless sandbox refuses it.
- **Traceability.** The features (F6.4, F6.7), the acceptance files and the requirements are unchanged by this round.
  AC6 to AC8 are in task-201, as round 1 recorded.
- **`wingfoil` commands:** none in this round. `memory submit` is the runner's.
