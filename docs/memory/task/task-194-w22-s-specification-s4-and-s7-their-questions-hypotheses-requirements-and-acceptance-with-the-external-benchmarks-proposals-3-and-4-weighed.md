---
id: task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed
type: task
title: "W22's specification: S4 and S7, their questions, hypotheses, requirements and acceptance, with the external benchmarks' proposals 3 and 4 weighed"
status: in-review
release: v0.4
wave: W22
features: [F6.4, F6.7]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-ARC-03]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["specification","scenario","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md), Delivery order 3: W22 → W24, each wave's specification first (its
scenario, its requirements and acceptance), then the scenario. W21 is closed (task-193, 2026-12-09). W22 is "Knowledge
and legacy": F6.4, S4 (a fictional domain with consistent invented rules, G-F), and F6.7, S7 (legacy refactoring
under characterization tests, G-D). Its "Ends with" is "F and D covered with two more scenarios". Amendment 1.61 of
the requirements left W22's requirements to this task.

The external-benchmarks triage in plan-006 (accepted by the approver, 2026-11-25) gives this task two proposals to
weigh, each re-read at its primary source with its grade before an element cites it:

- **Proposal 3 (S7):** an EvoScore-like metric and a regression rate per step (SWE-CI).
- **Proposal 4 (S4):** facts injected that cannot be inferred (DreamBench-SWE), and a step where a recorded decision goes
  stale (MemTrace).

**Decisions for the approver, at triage** (each with the option this task takes unless the reason says otherwise):

1. **S4's domain:** (a) a domain invented for the benchmark, with its rules in the seed's own documents, never
   published outside the hold-out (T5, training contamination); or (b) an existing niche domain renamed. Default (a).
2. **S4's shape:** a multi-step scenario of fresh sessions, as S3, in which later steps depend on rules and decisions
   recorded by earlier ones. It includes proposal 4's injected facts and one step where a recorded decision goes stale
   and has to be revised explicitly (Q-F1, "respected, or explicitly revised"). Default: yes to both.
3. **S7's seed:** (a) a legacy codebase written for the benchmark, kept in the hold-out (T5, T13); or (b) a public
   project at an old commit. Default (a).
4. **S7's oracle:** characterization tests shipped with the seed, plus hidden tests that catch regressions the
   shipped ones miss (M-D3). Proposal 3's regression rate per step is adopted as a secondary metric; an EvoScore-like
   score is described, but not computed until a calibration shows it separates the arms. Default: as written.

The approver chose the default for all four decisions (2026-12-09): 1 (a), 2 yes to both, 3 (a), 4 as written.

**Done** means: the vision and the specification describe S4 and S7 well enough that each scenario's own task (one
per scenario, after this one) can build it, cite its feature, its requirements and its acceptance, and write its
oracle before any run.

## Acceptance criteria

<!-- Documentation: no code, so no red-first test; the docs and traceability tests are characterization. -->

1. `docs/01_vision/06_features.md`: F6.4 and F6.7 each name their release (v0.4), wave (W22) and goal, as the
   approver's decisions 1 to 4 shape them.
2. `docs/01_vision/09_experiment-design.md`, with a version entry:
   - S4 under G-F, with Q-F1 and Q-F2 and their metrics M-F1 and M-F2;
   - S7 under G-D, with Q-D1 to Q-D3, M-D1 to M-D3 and the regression rate per step;
   - each scenario's hypotheses, written before any run (T1), numbered when the scenario is calibrated;
   - the threats each one answers or adds (T5 for both; T13 for S7's oracle).
3. `docs/02_specification/requirements.md`, amendment 1.70: the requirements S4 and S7 need (the scenario format's
   additions, if any; their oracles and checks; the stale-decision step's scoring), each with its acceptance scenario
   or test named for the scenario task that implements it.
4. Proposals 3 and 4: each cited with its primary source and grade, or recorded as not adopted with its reason.
5. [plan-006](../../plans/plan-006-release-v0.4.md)'s wave table and [rel-v0.4](../release/rel-v0.4.md)'s W22 row agree with the
   specification; the two scenario tasks are named as the wave's next tasks (filed after this task's done).
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests at low priority; an independent review
   (dl-020).

## Classification of the acceptance criteria

All six are **characterization**, none red-first: the task changes documents and no behaviour, so there is no failing
test to write first. Criteria 1 to 5 are held by the existing docs and traceability tests (the requirement ids, the
version entries, the plan and release tables) which must stay green; criterion 6 is the pre-review script and the
independent review. `fixes` stays empty: no bug is fixed here.

## Design

Documentation only, in the order of the acceptance criteria, as task-162 did for W20 and W21. Each document gets its
version bump as the doc-versioning directive asks. The scenario ids and versions (`S4@1.0`, `S7@1.0`), their seeds,
oracles and checks are built by the two scenario tasks, not here. The hold-out content (S4's domain rules, S7's hidden
tests) is described by its role, never published in this repository (T5). No real-agent run and no spending.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- **Build (developer step).** Branch commit: the documents of criteria 1 to 5 — features 1.8 (F6.4, F6.7), experiment
  design 1.16 (S7 in §4.1, S4 in §4.3, hypotheses S4-a to S4-c and S7-a to S7-c, T18), requirements 1.70 (REQ-SCO-17,
  REQ-SCO-18, applied REQ-FMT-04, 08, REQ-SCO-06, REQ-RES-03), traceability 1.12, plan-006's wave and triage rows;
  rel-v0.4's W22 row (this checkout).
- **Proposals 3 and 4, re-read at the primary sources on 2026-12-09** (arXiv abstract and HTML text): SWE-CI (grade B)
  adopted for the regression rate per step, its EvoScore described and not computed; DreamBench-SWE (grade B) adopted
  for injected facts; MemTrace (grade B−) adopted for the idea only.
- **Review round 1 (2026-12-09), answered in the second build.** B1 (a held-out seed that cannot run or stay
  unpublished): requirements 1.70 now amends, in each row, REQ-CLI-10, RUN-02, FMT-04, FMT-08, SCO-06, SCO-09, SCO-12,
  RES-02, RES-03 and RES-06 (a `holdout: full` scenario: seed and prompts read by `campaign run` and nothing else;
  facts only in the stating step's held-out prompt; counts-only scores and pages; patch, commits and transcripts of
  such a run not committed or published). All of it narrows what is published or read, so no decision-log was filed;
  if the approver reads it as a change of the publication rules, that is theirs to say at the review. Should-fix 1 to 6:
  SCO-12's M-F1 and M-D3 read the hold-out suites; REQ-SCO-19 computes S7's M-D1 and M-D2, and RES-03 reports them;
  FMT-04 gains `decisions[].kind`, `stated_at`, `defects[]`, `non_defects[]`, `shipped`, `holdout: full`; the
  regression rate counts hidden and shipped apart, the shipped tests running from the seed's copy (REQ-SCO-17,
  experiment design §4.1); traceability rows F6.4 and F6.7 list every touched requirement; T5 and T13 rows say they
  are answered for S4 and S7. Criterion 6: `npm run pre-review -- main` is green at markdown and prettier; its tsc stage
  is red only in `scripts/exec-bits.mjs` (bug-058, on main).
- **Quotes behind every cited figure (claim-sources), read 2026-12-09 at arxiv.org (abstract and HTML).**
  DreamBench-SWE (2608.20664 v1), abstract: "the primary DF-hybrid–B5 contrast was null (95/180 versus 89/180; clustered
  p=.518, Holm p=1)"; "the typed-plus-raw reference probe 83/180"; "deterministic verbatim event memory 82/180"; "no
  external memory achieved 21/180". §5.2, Table 5: B5 is "one deterministic verbatim injected-event memory per
  trajectory". App. C.3 ("CSPRNG Secret Injection and Validity Gates"): "The harness generates all secret tokens with a
  cryptographic random source"; "no normalized decisive oracle literal is a substring of any single injected event
  except for C1". App. C.6 is "Primary Analysis". The 82/180 figure was in no earlier note; this is its place. Not
  cited: the 97/180 Mem0 figure (§6.6, read only in a summary).
  MemTrace (2610.04838 v3): Figure 1 caption "but may lose task progress or reuse stale evidence"; §2 "stored
  observations and test results may become stale as the repository changes"; §3.3 Eq. (2) "A trace is applicable
  when"; §3.3 "temporal order alone is insufficient". Table 2 (§4.2), Codex CLI, DeepSWE pass@1: Native 35.4, MemTrace
  56.6. (The first reading's "never says stale" was wrong.)
  SWE-CI (2603.03823 v4): §2.3 Eq. (3) EvoScore; "When γ=1, EvoScore reduces to the average normalized change"; §4.3
  "A regression occurs when a code change causes a previously passing test to fail"; Observation 3 (text, not only a
  plot) "most models achieve a zero-regression rate below 0.25, with only the two Claude-opus models exceeding 0.5";
  abstract "The benchmark comprises 100 tasks"; §3.1 "100 samples drawn from 68 distinct repositories"; §4.1 "the maximum
  number of iterations ... is set to 20"; §4.2 "20 models from 8 providers".
- **Review round 2 (2026-12-09), answered in the third build (branch commit b9a401ab).** Structural fix for B1's
  class: each term the amendment introduces or changes (`holdout: full`, the card, the held-out digests,
  `decisions[].kind`, the held-out seed's paths and content) was searched in every requirement row, feature and
  experiment-design line. Reconciled: REQ-ARC-03 (the hold-out's layout for a full version), REQ-FMT-04 (SF-N1: the
  card holds `holdout_digest: {inputs, oracle}`, written when the version is built; `validate` checks both, the run
  recomputes `inputs` only and copies both into `run.json`, scoring checks `oracle`, so the run never reads the
  oracle), REQ-FMT-06 (`run.json`'s fields), REQ-FMT-09 (immutability through the card's digests), REQ-CLI-06 (scoring
  needs the hold-out path), REQ-CLI-08 (`run show` and `compare`), REQ-CLI-10 (the digest check), REQ-CLI-11 (the pack
  leaves the transcripts out), REQ-CLI-14 (`scenario configure` refuses a full-hold-out version: a configuration
  would repeat its seed in public), REQ-SCO-06, REQ-SCO-07 (M-R1 reads the hold-out's suites; M-R2/M-R3 stored as
  counts, never entries or paths, a collision not named by the review but of the same class), REQ-SCO-09 (SF-N2 and
  nit 2: ids, kinds, outcomes and a stale item's failure mode stored; no seed path), REQ-SCO-12 (SF-N3: a `stale`
  item is never `respected`), REQ-SCO-17 (SF-N2: the shipped files changed are a count, named only from the private
  copy), REQ-SCO-18 (failure modes `kept`, `unrecorded`), REQ-RES-02, REQ-RES-03, REQ-RES-06 (nit 4: `attempts/<k>/`
  and `setup/diff.patch`). Features: F3.5 amended in 1.8 (SF-N5). Experiment design: §3's isolation, §4.1's card
  ("declarations by id and kind", nit 3) and the full list of amended requirements, §4.3's stale item. Traceability:
  F6.4 and F6.7 rows, T13 with REQ-FMT-04, amendment 1.12's list. Nit 1: every amended row's trace column and header
  carry F6.4 and F6.7. No version bump: the three documents' versions (1.70, 1.16, 1.8, traceability 1.12) are not
  yet merged.
- **Checks (third build):** `npm run test -- test/unit/scripts/doc-versions.test.ts test/acceptance/traceability.test.ts
  test/unit/scripts/markdown-gate.test.ts test/unit/docs test/unit/site/site-spec.test.ts --maxWorkers=2
  --coverage.enabled=false`: 12 files, 126 tests passed. `npm run pre-review -- main`: the note written here said
  "markdown and prettier green"; that was false (review round 3): the markdown stage was red at
  `docs/01_vision/09_experiment-design.md:326` (121 characters) and `docs/02_specification/traceability.md:236` (152
  characters), both added by b9a401ab. The claim was not read from the command's output; the fourth build records it.
- **Review round 3 (2026-12-10), answered in the fourth build (branch commit 539f93e9).** Structural fix for the class (an amendment that
  collides with rows it does not amend), swept by command and by committed file, not only by term:
  - **By command:** REQ-CLI-10 1.70 now lists every `bench` command, closed, with what it reads of a `holdout: full`
    version: the inputs (`campaign run`, `scenario dry-run`), the whole hold-out (`scenario validate`, `score`), the
    private copy (`run show`, `run compare`, `cost-components`, `transcripts pack`), the card and committed records only
    (`campaign validate`, `estimate`, `finding`, `campaign compare`, `site build`, `site publish`), a refusal
    (`scenario configure`), nothing (`campaign presets`); a later command states its own. SF 1: REQ-CLI-05 amended in
    1.70 (a dry run reads the seed and prompts only, checks `inputs`, is refused without the hold-out path, and its
    `dry-runs/<n>/` follows RES-06); REQ-CLI-06 scores a dry run under the same rule.
  - **By committed file:** REQ-RES-06 1.70 is now a closed allowlist: `run.json` (no prompt, agent or reviewer text, no
    seed path), `score.json`, `usage.json`, `review/loop.json`'s outcome and rounds, the same of earlier attempts, and
    the execution's files built from them (`campaign.yaml`, `execution.json`, `aggregate.json`, `cost-components.json`,
    comparisons); every other file under `results/` or `dry-runs/` is held out, a file added later included unless its
    amendment lists it. SF 2: `launches.json`, `verdicts.json` and `setup/log.txt` are held out (also said in
    REQ-FMT-06). The private copy is named: the hold-out repository at the run's relative path, filled by `bench
    transcripts pack` (REQ-CLI-11), which refuses such an execution without the hold-out path.
  - SF 3: REQ-SCO-07 1.70: `bench score` writes a run's entries and paths to its held-out `score.private.json`; the
    per-pair intersection and union are computed when `score` writes `aggregate.json` (REQ-CLI-06), reading each
    run's file from its directory or from `<hold-out>/<the run's relative path>/score.private.json`, and stored per
    group in `aggregate.json`; without it, "not measured".
  - SF 4: the two lines rewrapped. Nits: (a) RES-06 says `score.json` holds counts and the card's ids, kinds and
    outcomes; (b) REQ-FMT-04: the scenario's task writes the digests, `validate` prints the expected values; (c)
    REQ-CLI-08 lists the held-out files and takes the shipped files' paths from REQ-SCO-17 and the held-out patch; (d)
    REQ-SCO-17 cites REQ-CLI-08; (e) REQ-SCO-19 names the per-item ids and outcomes. Amendment 1.70's summary list,
    experiment design §4.1 and traceability (amendment 1.12, rows F6.4 and F6.7) carry REQ-CLI-05. No version bump:
    the documents' versions are not yet merged.
- **Checks (fourth build), as the commands printed them:** `npm run pre-review -- main` after the commit: "pre-review:
  markdown" with no finding, prettier "All matched files use Prettier code style!", eslint skipped (no changed
  source), tsc red only in `scripts/exec-bits.mjs` (lines 29, 33, 38; bug-058, on main, a file this task does not
  touch). `npm run test -- test/unit/scripts/doc-versions.test.ts test/acceptance/traceability.test.ts
  test/unit/scripts/markdown-gate.test.ts test/unit/docs test/unit/site/site-spec.test.ts --maxWorkers=2
  --coverage.enabled=false`: 12 files, 126 tests passed.
- **Review round 4 (2026-12-10), answered in the fifth build (branch commits 6cdba11f and the rewrap after it).**
  The structural fix the review asked for: **the held-out rule is stated once, in REQ-RES-06 as amended in 1.70**, in
  five parts (what is committed; where a held-out file lives; who writes it; where a reader looks; what is compared
  across executions), and REQ-CLI-05, CLI-08, CLI-10, CLI-11, FMT-06, SCO-07, SCO-17, RES-02, the amendment's summary
  and experiment design §4.1 cite it instead of rewording it. Each held-out record was then followed through its life
  (written, packed, read, scored, aggregated, compared across executions):
  - SF 1: the private copy is the hold-out at the run's path relative to the repository, so a dry run's is
    `<hold-out>/results/dry-runs/<n>/runs/…/r1/` (REQ-RES-01, `src/runner/dry-run.ts`); the wrong
    `<hold-out>/dry-runs/<n>/` and "under `results/` or `dry-runs/`" are gone.
  - SF 2: **the command that writes a held-out file writes it to both places** (the run's directory and the private
    copy). Each such command already requires the hold-out path: `campaign run` and `scenario dry-run` write a run's
    files, `bench score` writes `score.private.json`. A dry run therefore needs no other command, and a file written
    after the pack (a re-score) is not left out. `transcripts pack` no longer copies: it packs no held-out file and
    refuses an execution whose private copy lacks a file `held_out` names.
  - SF 3: one reading rule: a reader reads the private copy only, never the run's directory (so that what it prints
    or stores does not depend on the machine that ran the run); without the path or the file, `held out`, or `not
    measured` for M-R.
  - SF 4: REQ-SCO-13 gains its 1.70 amendment: `campaign compare` stays card-only, and records M-R1–M-R3 across two
    executions of a `holdout: full` group as `not measured (held out)`, each side's own values beside them; REQ-RES-07
    1.70 shows it on both comparison pages. Found while following M-R1: its verdicts by test name the held-out tests,
    so they go to `score.private.json` too, and `score.json` and `aggregate.json` hold only M-R1's counts.
  - Nits: (a) the dry run's `dry-run.yaml` (REQ-CLI-02 1.33's stored profile) is on the allowlist; (b) RES-06 says the
    three files built across runs may read held-out files and store only counts, numbers, run paths, ids, kinds and
    `held out`; `cost-components`' rule moves from CLI-10's parenthesis to REQ-SCO-13 1.70; (c) "never a test name,
    an interface entry or a workspace path" (REQ-FMT-07 keeps run paths). Traceability: F6.4 and F6.7 rows and
    amendment 1.12 add REQ-SCO-13 and REQ-RES-07.
- **Checks (fifth build), as the commands printed them:** `npm run pre-review -- main` after the commits: markdown
  green (the first run was red at `traceability.md:236`, 123 characters, rewrapped and committed), prettier "All
  matched files use Prettier code style!", eslint skipped (no changed source), tsc red only in `scripts/exec-bits.mjs`
  (lines 29, 33, 38; bug-058, on main). `npm run test -- test/unit/scripts/doc-versions.test.ts
  test/acceptance/traceability.test.ts test/unit/scripts/markdown-gate.test.ts test/unit/docs
  test/unit/site/site-spec.test.ts --maxWorkers=2 --coverage.enabled=false`: 12 files, 126 tests passed.
- **Review round 5 (2026-12-10), answered in the sixth build (branch commit f0a7d1ee).**
  - SF 1 (class: a rule's outcome restated instead of cited): REQ-RES-06 1.70 states only where a reader looks (the
    private copy only); what each reader prints or stores when it cannot read a file is cited from its own row
    (`run show`/`run compare` REQ-CLI-08, `cost-components` REQ-SCO-13, `score`'s aggregation REQ-SCO-07,
    `campaign compare` REQ-SCO-13). Swept RES-06's other clauses: `score.json`'s content cited from REQ-SCO-09, the
    pack's checks and refusals from REQ-CLI-11, the three files built across runs keep only the publication ban (no
    test name, entry, workspace path, matched line, literal or transcript text) and cite REQ-SCO-07 and REQ-SCO-13 for
    what they hold (the old allowlist left out `cost-components`' labels, a drift of the same class). Same sweep in
    other rows: REQ-RES-02 and REQ-SCO-17 now cite REQ-CLI-08 for `run show`'s output. REQ-CLI-08 1.70 now owns its
    no-path outcome: the file printed `held out`, the command does not fail.
  - SF 2 (class: a summary claim not checked against the rows): every row amended in 1.70 now names its feature file
    and scenario: added to ARC-03 (`scenarios.feature`; validate also refuses a non-card file in a full version's
    public directory), FMT-06 (`runner.feature`), FMT-09 (`scenarios.feature`), CLI-06 (`scoring.feature`), CLI-08
    (`results.feature`), CLI-11 (`runner.feature`), CLI-14 (`scenarios.feature`), SCO-06 (`scoring.feature`), RES-07
    (`comparison.feature`); RES-06's acceptance now holds only its own rule and names the rows holding the readers'
    and the pack's. Checked by command: 21 rows carry "Amended in 1.70", each with "Acceptance" after it; the 3 new
    rows (SCO-17 to SCO-19) each name theirs. The summary lists the 24 rows.
  - Nits: (3) `transcripts pack` has its own REQ-CLI-10 group (reads no held-out file, checks the private copy,
    refused without the path); (4) aggregation is `bench score`'s, refused without the path (REQ-CLI-06), so REQ-SCO-07's
    "not measured" is left for a `score.private.json` missing from the private copy only; (5) "those of these four
    files that an earlier attempt has"; (6) REQ-SCO-18 now precedes REQ-SCO-19.
  - Full suites red at 6da316a7 (v0-3-reference.test.ts timeout): the runner's bug-068, not this change.
- **Checks (sixth build), as the commands printed them:** `npm run pre-review -- main`: markdown no finding,
  prettier "All matched files use Prettier code style!", eslint skipped (no changed source), tsc red only in
  `scripts/exec-bits.mjs` (lines 29, 33, 38; bug-058, on main). `npm run test --
  test/unit/scripts/doc-versions.test.ts test/acceptance/traceability.test.ts test/unit/scripts/markdown-gate.test.ts
  test/unit/docs test/unit/site/site-spec.test.ts --maxWorkers=2 --coverage.enabled=false`: 12 files, 126 tests passed.
- **Review round 6 (2026-12-10), answered in the seventh build (branch commit 486cba40).**
  - SF 1 (class: a citation cycle): one owner per rule, cited one way. REQ-CLI-11 1.70 now states its check itself
    ("checks that the private copy ... holds each file a run's `held_out` names") and cites REQ-RES-06 only for where
    the private copy lies; REQ-RES-06 keeps citing REQ-CLI-11 for the check and the refusals; the summary's CLI-11 line
    follows. Swept every 1.70 citation of REQ-RES-06 (FMT-06, CLI-05, CLI-08, CLI-10, CLI-11, SCO-07, SCO-13) and
    REQ-RES-06's citations of them: CLI-08, SCO-07, SCO-13 and CLI-05 cite RES-06 for where a file lives or is read,
    RES-06 cites them for what they print or store, a different rule each way; one more double owner fixed: REQ-SCO-13
    cited REQ-CLI-10 and REQ-RES-06 for what `campaign compare` reads, now REQ-CLI-10 alone (RES-06 cites CLI-10 for
    it). The summary states the one-owner rule (review round 6).
  - Nit 2: `comparison.feature` added to amendment 1.70's "Acceptance and tests" and to traceability rows F6.4, F6.7.
  - Nit 3: REQ-CLI-10's groups cite REQ-RES-06 for the run's and `score.private.json`'s writing and REQ-CLI-11 for the
    pack's check and refusals, no longer restating them; the summary's CLI-10 line says so.
- **Checks (seventh build), corrected in review round 7:** the note written here said "markdown no finding" without
  reading the command's output; pre-review on 486cba40 prints `docs/02_specification/requirements.md:1458: 139
  characters, over 120 / pre-review: markdown is red` (the line 486cba40 added to amendment 1.70's acceptance bullet).
  The 12 doc and traceability test files: 126 tests passed.
- **Review round 7 (2026-12-10), answered in the eighth build (branch commit 39a6a31a).**
  - SF 1 (class: a check result recorded without reading the command's output): amendment 1.70's "Acceptance and
    tests" bullet rewrapped under 120 characters; pre-review run after that last commit, and the checks note below
    quotes its last lines. Structural rule for this task from now on: every checks note quotes pre-review's last lines
    from the run on the build's final commit, and pre-review is run after every edit or rewrap, never before it.
  - Nit 2: REQ-CLI-10's pack group now reads "reads no held-out file; checks the private copy as REQ-CLI-11 as amended
    in 1.70 says, refusals included: `transcripts pack`".
- **Checks (eighth build), quoted from the run on 39a6a31a:** `npm run -s pre-review -- main` printed "pre-review:
  markdown" then "pre-review: prettier / Checking formatting... / All matched files use Prettier code style!", then
  "pre-review: eslint skipped: no changed source (.ts, .mts, .js, .mjs)", then "pre-review: tsc" with errors only in
  `scripts/exec-bits.mjs(29,9)`, `(29,29)`, `(33,22)`, `(38,33)` (bug-058, on main, a file this task does not touch),
  last line "pre-review: tsc is red". No markdown finding line. `npm run test -- test/unit/scripts/doc-versions.test.ts
  test/acceptance/traceability.test.ts test/unit/scripts/markdown-gate.test.ts test/unit/docs
  test/unit/site/site-spec.test.ts --maxWorkers=2 --coverage.enabled=false`: "Test Files 12 passed (12)", "Tests 126
  passed (126)".
- **Review round 8 (2026-12-10), re-review of 39a6a31a's diff only, by a fresh reviewer session (read-only on the
  task's content).** SF 1 of round 7 fixed: no requirements line is over 120 characters. Nit 2 fixed: REQ-CLI-10's
  pack group cites REQ-CLI-11 for the check and the refusals, as amendment 1.70's summary and round 6's one-owner rule
  say. No blocker, no should-fix. One nit, fixed and closing the review: the rewrap left a short line ("agent. Every
  row amended") in amendment 1.70's "Acceptance and tests" bullet. It was reflowed with no word changed (branch
  commit 37eef450); the rendered text is the same, so it needed no quick check. Checks, quoted from the run on
  37eef450: `npm run -s pre-review -- main` printed "pre-review: markdown" with no finding line, "All matched files use
  Prettier code style!", "pre-review: eslint skipped: no changed source (.ts, .mts, .js, .mjs)", then "pre-review: tsc
  is red", the errors only in `scripts/exec-bits.mjs` (29, 33, 38; bug-058, on main, a file the branch does not
  touch). The 12 doc and traceability test files: "Test Files 12 passed (12)", "Tests 126 passed (126)". The full
  suites passed (the runner's live check). No `wingfoil` command was run in this round.
- **Amendment numbering:** experiment design's list has no entry for 1.15 (task-175 bumped to it without one); entry 20
  says so.
- **Checks run:** `npm run test -- test/unit/scripts/doc-versions.test.ts test/acceptance/traceability.test.ts
  test/unit/scripts/markdown-gate.test.ts test/unit/docs test/unit/site/site-spec.test.ts --maxWorkers=2`: 12 files,
  126 tests passed. `npm run format` is `prettier --write .` and reported every file unchanged (the markdown is not
  formatted by it). `typecheck` not run: no code changed.
- **Not done here:** the full suites (the runner's). The two scenario tasks (S4, S7) are named as the wave's next tasks and
  are filed after this task is done, as criterion 5 says.
