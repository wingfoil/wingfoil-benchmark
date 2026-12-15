---
id: task-201-the-held-out-mechanism-s-readers-and-pages-run-show-run-compare-transcripts-pack-campaign-compare-and-the-site-for-a-holdout-full-version-requirements-1.70
type: task
title: "The held-out mechanism's readers and pages: run show, run compare, transcripts pack, campaign compare and the site for a holdout full version (requirements 1.70)"
status: in-progress
release: v0.4
wave: W22
features: [F6.4, F6.7]
acceptance: [scoring.feature, results.feature, comparison.feature, runner.feature]
requirements: [REQ-CLI-08, REQ-CLI-11, REQ-SCO-07, REQ-SCO-13, REQ-RES-02, REQ-RES-03, REQ-RES-06, REQ-RES-07]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

The follow-up that
[task-197](task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70.md)'s
Design allows: "If the change grows beyond one review's reach, the build may stop after AC5 and file the readers and
pages as a follow-up task". task-197's branch reached about 2,000 changed lines with AC1 to AC5 (format, validate, leak
scan, run, dry run, records, scoring), and its first build step timed out. task-197 stops after AC5. This task holds
its AC6, AC7 and AC8.

It builds on what task-197 lands: the fixture HX (`test/fixtures/scenarios/HX/1.0/`) and its fixture hold-out
(`test/fixtures/holdout/`), `src/scenario/held-out.ts` (where a held-out file lives) and `score.private.json`. It holds
no S4 or S7 content, reads no real hold-out path, runs no real agent and spends nothing.

**Done** means a `holdout: full` version can be shown, compared, packed, compared across executions and published
with the scripted fake agent, and every row of requirements 1.70 that task-197 or this task holds names its feature
file and its scenario.

## Acceptance criteria

Each of AC1 to AC4 is **red-first**: a scenario of the named feature file that fails before the code. AC5 (the checks)
is **characterization**: it adds no behaviour, it holds the suites green and the review done.

1. **Aggregate across runs (REQ-SCO-07).** The aggregate of two runs of a full hold-out version holds M-R1's counts and
   the pair's intersection and union. It holds no test name or workspace path. A missing private file gives "not
   measured". `scoring.feature`.
2. **Readers (REQ-CLI-08, REQ-CLI-11, REQ-SCO-13).** These are task-197's AC6.
   - `run show` and `run compare` read held-out files from the private copy and print `held out` for one they cannot
     read. A file present only in the run's directory is also `held out`.
   - `transcripts pack` leaves held-out files out, counted, and checks the private copy. It is refused when a file is
     missing, or when it has no hold-out path.
   - Across two executions, M-R1 to M-R3 of such a group are `not measured (held out)`.
   - `cost-components` stores no workspace path.

   `results.feature`, `runner.feature`, `scoring.feature`.
3. **Pages (REQ-RES-02, REQ-RES-03 for F, REQ-RES-07).** These are task-197's AC7.
   - The pages show counts, ids and kinds only, read from the card.
   - F's page shows M-F1 per kind.
   - The comparison pages show M-R across as not measured.

   `results.feature`, `comparison.feature`.
4. **Every amended row has its scenario.** This is task-197's AC8. Each row of requirements 1.70 that task-197 or this
   task holds replaces "scenario written by S4's task" with its feature file and scenario title. Requirements bumps
   once (doc-versioning). A row that S7's metrics hold (REQ-SCO-17, REQ-SCO-19, the D part of REQ-RES-03) points to
   task-198. Traceability rows F6.4 and F6.7 agree.
5. **Checks.**
   - prettier;
   - `npm run -s typecheck` (bug-058's red is on `main`);
   - `node scripts/checks/governance-valid.mjs`;
   - the touched tests at low priority;
   - `bash scripts/pre-review.sh main`;
   - the full suites green (the runner's check);
   - an independent review (dl-020).

## Design

- **Readers ask one module.** Every reader resolves a held-out file through `src/scenario/held-out.ts` (task-197),
  never by building the private path itself (REQ-RES-06 owns the rule).
- **The site reads the card.** The site model reads counts, ids and kinds from the public card and `score.json`, and
  never reads `score.private.json`.
- **The card without the hold-out path.** REQ-CLI-10 as amended in 1.70 lets the readers (`run show`, `run compare`,
  `cost-components`) and the card-only group except `campaign validate` (`campaign estimate`, `finding`,
  `campaign compare`, `site build`, `site publish`) run without the hold-out path. task-197's loader still refuses a full
  version without it, even for `read: 'card'`, so `campaign estimate` refuses today: task-197's review round 1, nit (a),
  handed here. The loader loads the card alone when the command's row allows it, and `HeldOut`'s paths become absent
  then, never guessed.
- **Order.** Aggregate (AC1), then readers (AC2), then pages (AC3), then the rows (AC4). Each is red first.
- **Follow-ups from task-197's review round 5 (nits, handed here, 2026-12-11).** Each is red first.
  - `refuseUnsynced` (`src/runner/held-out-records.ts`) gives the "make the private copy … those of the machine that
    ran the run last" remedy when the only problem is a `held_out` entry that is not a path below the run. The right
    remedy is the seal's "correct the entries named in those records" (class N12, a message that does not match its
    cause).
  - `listOf` reads a `held_out` that is not an array as empty, without saying so, and the seal overwrites it. A resume
    still fails closed (the copy's files are then unrecorded), but does not name the cause (class N12, an entry dropped
    unsaid).
  - The N11 scan in `test/unit/cli/requirement-rows.test.ts` misses destructuring (`const { X } = process.env`),
    `env?.[…]` and an aliased key. No such read exists today. A structural fix is an eslint `no-restricted-properties`
    or `no-restricted-syntax` rule on `process.env` outside `preflight.ts`.
  - `campaign presets` moved to `OUTSIDE`, so no test checks any more that it runs without the hold-out path. When
    this task lets the card-only group run without the path, restore the "runs without the path" check for
    `campaign presets` and that group.

- **Classification (start step).** AC1 aggregate: red-first (`scoring.feature`). AC2 readers: red-first, one scenario
  per bullet (`results.feature`, `runner.feature`, `scoring.feature`). AC3 pages: red-first (`results.feature`,
  `comparison.feature`). AC4 rows: red-first, a test over the requirements rows that fails while a held row still reads
  "scenario written by S4's task". AC5 checks: characterization. The review round 5 nits are red-first, each with its own
  test, except the eslint rule on `process.env`, which is checked by running lint over a planted violation.
- **Fixes.** `fixes` stays empty: no registered bug is fixed here. The nits above are follow-ups of a review, not bugs.
- **Branch.** `task/<id>` in a worktree of its own (`<worktree>`), opened from `main`.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

### Build step 1 (developer)

- **AC1 done, red first.** Two scenarios in `test/acceptance/scoring.test.ts` (describe "the aggregate of a full
  hold-out version") failed before the code (`m_r1` undefined; no `not_measured`) and pass after it: the aggregate of
  two HX runs holds M-R1 `{agree: 2, total: 3}` and one pair's intersection and union for M-R2 and M-R3, and holds
  none of the fixture's test name, file names or workspace paths; a run whose `score.private.json` is gone from the
  private copy makes the group `not_measured`, naming the run, with no M-R value.
- **How.** `src/results/aggregate.ts` reads a held-out run's private score from the private copy through
  `privatePath` (`src/scenario/held-out.ts`), and `aggregateExecution` and `aggregateJoined` take the hold-out root;
  `src/cli/score.ts` passes it. `src/results/runs.ts` reads `held_out` from `run.json`.
- **Checks run.** `scoring.test.ts` and `test/unit/results`: 18 files, 297 tests, green. `npm run -s typecheck` reds
  only on `scripts/exec-bits.mjs` (bug-058, on `main`).
- **Size.** `git diff --shortstat main...HEAD` in the worktree: 4 files changed, 157 insertions(+), 15 deletions(-).
- **Not done, left for further build steps:** AC2 (readers: `run show`, `run compare`, `transcripts pack`, M-R across
  executions, `cost-components`), AC3 (pages), AC4 (the requirement rows), the four review round 5 nits and the
  card-only loading. They are too wide for one step (task-197 timed out at a like size), so this step stopped after AC1.

### Build step 2 (developer), AC2

The approver ruled (N-120) that task-201 continues in further build steps, one acceptance criterion each. This step is AC2.

- **Readers.** `run show` and `run compare` read a held-out run's transcript, diff and commits from the private copy only
  (`readRunDetail(runDir, holdoutRoot)`), and print `held out` when there is no hold-out path or the file is not in the
  copy; a file only the run's directory holds is not read. Tests: `test/acceptance/held-out-readers.test.ts` (4).
- **`transcripts pack`.** Leaves a held-out run's files out, prints how many ("N held-out files left out of the asset"),
  checks the private copy, and is refused (no asset) without the hold-out path or with a listed file missing, naming it.
  Tests: `test/acceptance/held-out-pack.test.ts` (3).
- **M-R across executions.** `campaign compare` records M-R1 to M-R3 as `not_measured: { reason: 'held out' }` with each
  side's runs, whatever other note the group had. Test in `test/acceptance/comparison.test.ts`.
- **`cost-components`.** Reads a held-out run's transcripts from the private copy only; a step it cannot read stays
  unattributed; the file holds no workspace path. Tests: `test/acceptance/held-out-cost.test.ts` (3).
- **Card-only loading.** `loadScenario(..., { read: 'card' })` loads a full hold-out version without the hold-out path;
  `HeldOut.root` and `dir` are then absent (read through `heldOutPaths`, which throws for a card-only load). `campaign
  estimate`, `campaign compare`, `run show`'s step count and the site model use it. `campaign estimate` left the refused
  row (preflight, README table). `campaign validate` still refuses without the path, naming the version.
- **Review round 5 nit (presets).** The check that `campaign presets` and `campaign estimate` run without the path is
  restored in `test/unit/cli/requirement-rows.test.ts`, replacing the `it.todo`.
- **Layering fix.** AC1's `results` import of `scenario/held-out.ts` broke REQ-ARC-02 (lint caught it now). `privatePath` and
  `privateRunDir` moved to `src/core/private-copy.ts`, re-exported by `scenario/held-out.ts`.
- **Red first, honestly.** The reader, pack, compare and cost tests were each seen red before their code. The card-only
  tests in `requirement-rows.test.ts` were written after the loader change and were not seen red.
- **Checks run.** `npm run -s lint`: green. `npm run -s typecheck`: red only on `scripts/exec-bits.mjs` (bug-058, on
  `main`). Targeted suites (`test/unit/{cli,results,scoring,scenario,architecture,docs}` and the held-out acceptance
  tests): green after the README fix, except none known. A second batch (`test/unit/{scenario,runner,site}`, acceptance
  `results`, `scenarios`, `runner`, `campaign`, `s7-holdout`): green. `comparison` and `scoring` acceptance ran green
  before the layering move and were not rerun after it. The full suites are the runner's.
- **Size.** `git diff --shortstat main...HEAD` in the worktree: 30 files changed, 876 insertions(+), 153 deletions(-).
- **Not done, left for further steps:** AC3 (pages), AC4 (requirement rows), and review round 5 nits 1 to 3 (`refuseUnsynced`
  remedy, `listOf` non-array `held_out`, the N11 scan or an eslint rule on `process.env`). The comparison page's own
  `not measured (held out)` rendering is AC3.

### Resume after review round 1 (developer)

Each point of the park, against the branch (`<worktree>`):

- **Build incomplete (blocker).** All four acceptance criteria are built: AC1 `b4fff098`, AC2 `3c1560b4` to `aa30d49f`, AC3
  `55f923cc` (the pages show M-F1 by kind and M-R across as held out), AC4 `ad90584c` (requirements rows name their
  feature scenarios, traceability F6.4 and F6.7 agree). The review round 5 nits 1 to 3 are in `eb12fd3e` (the resume's
  remedy, a `held_out` that is no list, `process.env` in one place).
- **Should-fix 1 and 2 (the run's marker).** `294f4290`: `heldOutMark` (`src/core/private-copy.ts`) says a run is held out
  from `holdout: full` or a present `held_out`, never from a well-formed list. The pack refuses a held-out run whose list
  is unreadable or not a list; `detail`, `runs`, the aggregate and the cost components ask the same function. The aggregate
  reads a held-out run's private score from the copy, and says `not_measured` when it cannot.
- **Should-fix 3 (hold-out root).** `checkHoldoutRoot(path, repoRoot)` refuses the repository itself or a directory holding
  it; `readerHoldout` (`src/cli/preflight.ts`) validates the root for `run show`, `run compare`, `transcripts pack` and
  `cost-components`.
- **Nits.** (a) entries that leave the run are filtered by `isRunPath` and refused by name; (c) `run compare` says held out
  when only a transcript could not be read. (b) the tests added in `294f4290` cover the missing private score and the
  hold-out without `scenarios/`.
- **Gate.** The docker suite's missing summary is the runner's to rerun; this step did not start the full suites.
- **Checks run.** prettier and `npm run -s lint`: green. Targeted acceptance and unit suites (held-out readers, pack,
  cost, scoring, comparison, `test/unit/{cli,scenario,results,docs}`): see the answer's evidence.

**The approver's ruling after review round 2 (N-122, 2026-12-15).** Given in chat to the approver's session, which
wrote it here. It holds for round 3 and after.

- **Should-fix A stays.** For a run whose `run.json` holds `holdout: full`, `transcripts pack` keeps nothing from the
  run's directory but REQ-RES-06's closed committed list: every transcript it would collect is left out, whatever
  `held_out` says. Red tests first: `held_out: []`, and a list that omits a step transcript.
- **Should-fix B stays.** `checkHoldoutRoot`'s repository root becomes required, so no caller can skip it; the
  preflight of `campaign run` and `scenario dry-run` refuses a hold-out path equal to or containing the repository.
  Red test first on that preflight; REQ-CLI-10's 1.72 text lists the run and score rows too.
- **Nits 2 and 4 are fixed** (the stale comments; the amendment's count of behaviours and REQ-RES-03's 1.72 marker).
- **Nits 1, 3 and 5 only if small** (the `process.env` rule's other forms; a test that `site build` never reads
  `score.private.json`; the title check in `held-out-rows.test.ts`). One left out is named in these notes, not filed.
- **Nit 6 is accepted.** The diff's size follows N-120's ruling to continue in steps.
- **Review scope.** Round 3 reviews the fix diff of these points only. A new finding of another class goes to a
  follow-up element, not to a should-fix of this task.

### Resume after review round 2 (developer)

Each point of the park and of N-122, against the branch (`<worktree>`):

- **Should-fix A (the pack).** The pack's `packExecution` (`src/results/transcripts.ts`) collects no step, attempt or
  review transcript of a held run, whatever its `held_out` lists; `heldOutCheck` still checks the listed files against the
  private copy. Tests in `test/acceptance/held-out-pack.test.ts`: `held_out: []` and a list that omits the step
  transcript, each packing only the other run's transcript.
- **Should-fix B (the root).** `checkHoldoutRoot(path, repoRoot)` takes the root as a required argument;
  `campaignRequirements(campaign, root, env)` takes the campaign's repository root, so the run and score rows check the
  hold-out against it (`campaign validate`, `campaign run` and its dry run). Test in `test/unit/cli/preflight.test.ts`.
  REQ-CLI-10's 1.72 text lists these commands and `scenario dry-run`.
- **Nit 1.** The `process.env` rule also refuses `const { env } = process`, an alias of `process`, and any import of
  `node:process` outside the files it exempts; four forms added to `process-env-rule.test.ts`.
- **Nits 2 and 4.** The three stale comments; "Three behaviours"; REQ-RES-03's 1.72 marker.
- **Nit 3.** `held-out-site.test.ts`: the pages are the same after every `score.private.json` of `results/` is removed.
- **Nit 5.** `held-out-rows.test.ts`: every title cited after a `<name>.feature` exists in that file.
- **Nit 6.** `git diff --shortstat main...HEAD` is 48 files before this step, over code-review's 1 200 lines; kept as
  N-120 ruled, to continue in steps.
- **Checks run.** `npm run -s lint` and the typecheck of `src` and `test`: green (the only red is
  `scripts/exec-bits.mjs`, bug-058, on main). Targeted suites (docs, cli, scenario, results, held-out pack, site,
  readers, cost, campaign): green. The full suites are the runner's.

### Review round 3 (reviewer, 2026-12-15)

Scope per N-122: the fix diff `ad90584c..2dfc7d44` (should-fix A and B, nits 1 to 5), read by a fresh reviewer session
that edited no code.

- **Should-fix A: closed.** `packExecution` collects no step, attempt or review transcript of a held run (`keep`), and
  the two red tests (`held_out: []`, a list omitting the step transcript) pack only the other run's transcript.
  REQ-RES-06's 1.72 text says the same.
- **Should-fix B: closed.** `checkHoldoutRoot(path, repoRoot)` takes the root as required (the type system holds every
  caller: `configure`, `scenario`, `score`, `readerHoldout`, `campaignRequirements`); `campaign validate` and `campaign
  run` pass the campaign's `repoRoot`; `scenario dry-run` already passed its root. Red test in `preflight.test.ts`
  for the run and the score rows. REQ-CLI-10's 1.72 text lists the commands.
- **Nits 1 to 5: closed.** The eslint rule covers destructuring and aliasing of `process` and imports of
  `node:process` (`process-env-rule.test.ts`, four forms); stale comments updated; "Three behaviours"; REQ-RES-03's
  1.72 marker; the site test removes every `score.private.json` from `results/` and compares pages; the row-title
  check resolves every cited title.
- **New findings (nits, none blocking):**
  - nit (class N12, a message that does not match its cause): after should-fix A the pack's "held-out files left out"
    count still adds the length of `held_out`, so a held run with an empty or short list prints 0 or a short count while
    its transcripts are left out. Recorded as bug-069 (a follow-up per N-122), with the related "no step transcript on
    this machine" message for a held run.
  - nit, not filed: the site test does not assert that it removed at least one `score.private.json`; it does remove
    them today (`bench score` writes one in each run's directory), so the check is not vacuous. A `const { env } =
    globalThis.process` form is not caught by the eslint rule; no such read exists (N-122: nit 1 only if small).
- **Checks run (worktree, niced).** `npm run -s lint`: green. `npm run -s typecheck`: red only on
  `scripts/exec-bits.mjs` (bug-058, on main). `npm run test` of the seven touched test files, 2 workers: 7 files, 64
  tests, green. The full suites: passed (the runner's check).
- **Outcome.** No blocker and no should-fix: the review closes; the round's nits are listed above and the one that
  changes behaviour is bug-069.
