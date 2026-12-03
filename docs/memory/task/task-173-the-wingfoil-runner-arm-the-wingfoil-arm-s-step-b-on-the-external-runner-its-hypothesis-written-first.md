---
id: task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first
type: task
title: "The wingfoil-runner arm: the wingfoil arm's step B on the external runner, its hypothesis written first"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-FMT-05, REQ-FMT-13, REQ-RUN-17]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","step-b","dl-037","v0.4"]
needs: [task-183-the-external-workflow-runner-moved-to-runner-1.2.9-the-patch-its-digest-and-the-requests-input-the-wingfoil-runner-arm-waits-for]
---

## Context

[dl-037](../decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md)'s arm, after the spike: the result of WingFoil driven by the external runner, reported
apart, never the wingfoil arm's headline, never replacing step A; on WingFoil 0.4 read against D (WingFoil's own
headless launch). Its hypothesis is written before its first run (T1: the runner and WingFoil come from the
Benchmark's maintainer). WingFoil dl-203's `coordinator` role is weighed in its design (triage row 8).
[dl-021](../decision-log/dl-021-the-wingfoil-arm-follows-wingfoil-s-workflow-model-in-three-steps-each-on-the-wingfoil-release-that-enables-it.md)'s table gains the row for step B on the runner, in
[task-186](task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages.md).

**Done** means (re-scoped by the approver's ruling on N-079): the arm's files are admitted, with its hypothesis, its
manual and its pins public. Admitted is not ready for calibration: the arm is not ready until
[task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md)
has observed it.

## Acceptance criteria

1. The hypothesis, before any run: "per-role launches with a distinct reviewer catch more of the scenario's
   checks than step A's single session, at a cost not above step A's by more than the variance"; a failure is
   published as a finding.
2. `arms/wingfoil-runner/`: `arm.yaml` with the runner's tag and manifest digest and the arm's WingFoil pin, its
   manual, its wrapper; the same isolation, approver policy, hidden tests and hold-out rules as every arm.
3. Moved to
   [task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md)
   (ruling N-079), not a criterion of this task: the campaign integration, the records measured as every arm's, and the
   F3 dry run of the setup.
4. Moved to
   [task-186](task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages.md)
   (ruling N-079), not a criterion of this task: dl-021's table row, written by the approver's session, and the method
   and results pages that report the arm apart.
5. Red first for every runner or wrapper code path the Benchmark writes.
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

Plan (order of work, each code path red first):

1. Hypothesis first, committed before any run: the sentence of acceptance criterion 1, stated in the arm's manual and
   in the method page, with its failure rule (a failure is published as a finding).
2. `arms/wingfoil-runner/`: `arm.yaml` (runner tag and manifest digest from the spike, task-172; WingFoil pin from
   task-171), manual, wrapper. Isolation, approver policy, hidden tests and hold-out rules are those of every arm,
   reused and not copied.
3. Records through the existing record writers: moved to task-185 (ruling N-079).
4. dl-021's row and the method and results pages: moved to task-186 (ruling N-079). WingFoil dl-203's `coordinator`
   role is weighed in the wrapper design.
5. Checks: `scripts/pre-review.sh main`, docs and traceability tests, independent review (dl-020).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Build step, 2026-11-28 (headless developer session): stopped before any arm file, on a ruling only the approver can
give.**

- **Plan item 1 (hypothesis first) already holds.** The hypothesis and its failure rule are written in
  `docs/01_vision/09_experiment-design.md` §2, "The wingfoil arm, step B" (1.14), committed long before any run of this
  arm; no run exists. Its copy in the arm's manual comes with the manual.
- **Why `arms/wingfoil-runner/` is not built.** The arm's wrapper design is what task-172 left open: the runner
  drives a workflow, not a scenario (its plan prompt names the step, never S1's request; a run ends at
  `sw-life-cycle.sunset`, outside `launch.allow`, with nothing waiting), and S1 is five prompts in sequence. Whoever
  feeds each request and opens the next instance is a driver; a Benchmark-side feeder is dl-021's rejected option A
  (T1, T12). Task-172 put this to the approver (ask the runner's maintainers for that input, with R1–R6, or weigh
  dl-037's fallback E or the following campaign); no ruling is on file. Writing `arm.yaml`, manual and wrapper now would
  fix that design by default. The arm's pin also waits: WingFoil 0.4 is not released (the read against D is for 0.4),
  and the runner's tag and digest are those of task-172's spike (runner-1.2.6, `sha256:0c22a39e…c0157`), re-checked when
  the campaign is prepared.
- **Nothing spent, no code written, no `wingfoil` command with surprising behaviour** (only `workflow next`, as declared).
- **Asked of the approver:** which way S1's requests reach the runner: (a) the runner's maintainers add an input naming
  each request and a new instance per request (the arm waits for that release), or (b) a thin Benchmark wrapper that
  only commits each request in the workspace before the run, published with the arm (T12), the deviation from dl-021
  stated on the method page, or (c) dl-037's fallback (E, or the following campaign) and this task deferred.

**Ruling N-047, 2026-11-28: option (a) approved.** The request for a per-request input (an ordered list of requests,
one instance each, in container mode, R1–R6 kept, the request index recorded per launch) was sent to the runner's
maintainers on 2026-11-28. Until a runner release carries that input, no `arm.yaml` is written, manual or wrapper.
**task-173 waits for that runner release** (no version number is known yet; the release that carries the per-request
input). Nothing was built in this step. If the input cannot land in time for the campaign, dl-037's fallback E is
weighed then, not now.

**Start step, 2026-12-02 (resumed after the approver's park, 2026-11-30).** The park's reason: the build waits for the
runner's per-request input (N-047, N-048), which `runner-1.2.9` carries, and the runner holds task-173 until task-183 is
done. What decided since replaces it where they differ: task-183 (done) moved the runner to `runner-1.2.11`, not 1.2.9
(the approver skipped 1.2.9 and 1.2.10): its `run.mjs --requests <dir | list>` with `requests: { workflow: <name> }`
is the input of ruling N-047 (option a), `permissions.extra_by_role` carries the per-role tools, and `requests.workflow`
is left unset for this task's arm to set. So the wait is over: this step only moves the element to in-progress; the
build (`arms/wingfoil-runner/`, pinned to runner-1.2.11 and its digest `sha256:ac88e8c1…18be`, not task-172's 1.2.6)
follows in its own step. Two things carried to the build from task-183: on an adapter fragment that declares
`launch.headless.permissions` (WingFoil 0.4) neither `permissions.extra` nor `extra_by_role` applies, so the grants go
into the fragment; and the arm's WingFoil pin still depends on task-171. Nothing built here, no code written.

**Build step, 2026-12-02 (headless developer session): `arms/wingfoil-runner/` built on the task branch; the rest
named below.** Branch merged with `main` first (the worktree was at runner 1.2.6; now `scripts/runner/VERSION` 1.2.11).

- **Built, red first** (`test/unit/arms/wingfoil-runner-arm.test.ts`: 5 failing at the first commit, 6 passing after):
  `arm.yaml` (pins `runner-1.2.11` and `sha256:ac88e8c1…18be` in the file and in `setup.sh`; same capabilities,
  telemetry, places as the wingfoil arm on WingFoil 0.3.2, plus `docs/notices.md` as state), `manual.md` (the
  hypothesis and its failure rule, per-step role manual), `setup.sh` (the wingfoil arm's steps 1–4, the runner's agent
  and notices file, the runner's files checked against the digest by its own `manifest.mjs`, no instance opened:
  the runner opens one per request), `runner.yaml` (S1 config, `requests: { workflow: sw-life-cycle }`, one adapter for
  every tier, `push: false`, `launch.allow: [kanban-delivery]`), `gate-wrapper.mjs` (task-172's wrapper: rules only
  gates the runner signed, 46 lines), `verdict.sh` and `mcp.json` (identical to the wingfoil arm's, pinned by test).
  The contest form lists the arm (`.github/ISSUE_TEMPLATE/contest-setup.yml`).
- **Hypothesis first (AC1):** already committed in the experiment design §2 (1.14); the test pins its text in both.
- **Checks run:** `test/unit/arms`, `site`, `docs`, `scenario`, `runner`: 1135 passed, 10 skipped; `npm run lint`
  green after `npm run format`. `scripts/pre-review.sh` and the full suites are not run here.
- **Not done, and why:**
  - **AC4, dl-021's table row and the method and results pages.** dl-021 is an approved decision: a body edit is a
    memory write and the `wingfoil memory` verbs were refused to this headless session ("requires approval"). The site
    code does not yet name step B or report an arm apart: a campaign-integration change, not written here.
  - **AC3, records through the existing writers, and the campaign runner's driving of the arm.** The Benchmark's
    campaign runner launches an agent per request; it has no path yet that runs `run.mjs --container --requests` with
    the wrapper loop, nor a second harness archive (`wingfoil-runner`, read by `setup.sh` as `~/runner-harness.tgz`).
    Without it the arm cannot run and is not "ready for calibration".
  - **Open for the first dry run:** with one instance per request, the runner's instances start at `sw-life-cycle`'s
    inception (outside `launch.allow`); whether the scaffold needs those steps recorded first is unobserved (task-172
    finalized them in setup). The grants for `extra_by_role` on a WingFoil 0.4 fragment are not needed on 0.3.2.
- **Commands:** `workflow next` only, as declared; `wingfoil memory --help` refused again ("requires approval").

**Build step, 2026-12-02, after the review's rejection (round 1: F1, F2, F3), headless developer session.**

- **F2 (class: an arm's files copied instead of reused), fixed for the class.** A loader-level reuse, red first
  (`test/unit/arms/step-arm.test.ts`, a case in `test/unit/runner/run.test.ts`): an `arm.yaml` with `step_of: <harness
  arm>` declares only `name`, `step_of`, `setup` and `manual` (any other field is refused by name); the loader takes
  the MCP file, tool, capabilities, telemetry settings and places from the base arm, and the verdict hook as
  `<base>/<hook>`; the Benchmark's runner copies the base arm's directory to `~/arm/<base>/` beside the arm's own; the
  digest, the history reader and the recorded-arm reader cover the base's files (`reusedArmIn`, as for `configured_of`).
  `arms/wingfoil-runner/` lost its `verdict.sh` and `mcp.json` copies; steps 1 to 4 of the setup (the other copy, which
  had started to drift) moved, with their rationale comments, to `arms/wingfoil/prelude.sh`, sourced by the wingfoil
  arm's setup and by the runner arm's. `docs/notices.md` is no longer a declared state place of the arm (places are the
  base's; it is written by the setup, and no configuring run reads this arm). **Consequence for the campaign:** the
  wingfoil arm's digest changes (setup.sh, prelude.sh): a campaign pinning it is prepared again at its next preparation;
  past ones read the arm from history.
- **F3 (a setup that differs from step A with no observation): not resolved, and said so.** The setup's header now
  states the difference (no inception or specification recorded, instances opened by the runner outside
  `launch.allow`). No observation was possible in this session: a WingFoil on a Kanban scaffold and the runner's dry
  run need a container and `wingfoil` commands that headless sessions are refused. It is criterion 4 of
  [task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md): the arm is not
  called ready until it is observed.
- **F1 (acceptance criteria left open with no tracked follow-up): filed, not closed.** AC3 (campaign integration:
  the runner's harness archive, the wrapper loop over `run.mjs --container --requests`, the records through the
  writers) is [task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md); AC4 (dl-021's
  row, the method and results pages) is [task-186](task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages.md), whose dl-021 edit is the approver's session's. Whether this task is re-scoped to "arm files
  admitted" with those two cited is the approver's ruling; the Done line and ACs 3 and 4 above are unchanged until
  it is made.
- **AC6 (checks):** `npm run pre-review -- main` was run: markdown and prettier and eslint pass, then `tsc` is red
  on `scripts/exec-bits.mjs` (type errors in a file this branch does not touch; `git diff main` shows none), so the
  checks after it did not run. Run directly: `test/unit/arms` and `test/unit/runner/run.test.ts` (green), `npm run
  lint` (green). The full suites and the independent review (dl-020) are not run here. A bug for the `exec-bits.mjs`
  type errors is not filed here (it is outside this task).
- **Commands:** `wingfoil memory add` twice (the two tasks above), as declared; `memory submit` below.

**The approver's session, 2026-12-02, after review round 2 (halt N-080).**

- **R1 is settled by the ruling on N-079** (`593adc43`, approved). task-173 is re-scoped to the arm's files admitted
  and keeps AC1, AC2, AC5 and AC6. AC3 moves to
  [task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md),
  with the F3 dry run of the setup; AC4 moves to
  [task-186](task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages.md),
  whose dl-021 row the approver's session writes. The next build rewrites the Done line and ACs 3 and 4 to cite
  them. The arm is admitted, but not ready for calibration until task-185 observes it.
- **R2.**
  - The bug for `pre-review`'s tsc red exists: bug-058, filed 2026-12-01. `scripts/exec-bits.mjs` comes from `main`,
    and `tsc` is red on `main` too.
  - The full suites ran on the approver's go, at the branch head `25ac2bca`, with `BENCH_WINGFOIL_REPO` set (log
    `.cache/full-suites/2026-12-02/task_task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first-25ac2bca-161524.txt`):
    - LINT 0;
    - TEST 0: 2917 passed, 10 skipped;
    - BUILD 0;
    - BIN 0: 22 tests;
    - DOCKER 0: 22 passed, 2 skipped;
    - RUNNER 0: 140 of 141.
  - `scripts/full-suites-gate.sh` is green at `25ac2bca`. A rewrite of this task's text on `main` does not move the
    branch. A new commit on the branch needs the suites again before the review.

**Start step, 2026-12-02, after the park for review round 2 (headless developer session).** No code changed; the task
branch stays at `25ac2bca`.

- **R1 (criteria open while the re-scope was pending).** N-079 is approved. Rewritten above for the whole class of text
  that still claimed the moved work: the Context's dl-021 sentence, the Done line, acceptance criteria 3 and 4 (numbers
  kept, because task-185 and task-186 cite them) and Design plan items 3 and 4. Where an earlier note says the Done
  line and ACs 3 and 4 are unchanged, this replaces it. task-185 and task-186 stay `draft` for the approver's triage.
  A search of `arms/` on the branch for "calibration" finds no claim that the arm is ready for it.
- **R2 (checks).**
  - `tsc`'s red is bug-058 (`draft`), from `main`: `git diff main...HEAD -- scripts` on the branch is empty. Not fixed
    here.
  - `npm run pre-review -- main`, run again: markdown, prettier and eslint pass; `tsc` is red with errors in
    `scripts/exec-bits.mjs` only. **pre-review is not green** and cannot be on this branch until bug-058's fix is on
    `main`. Its `doc-versions` and `exec-bits` stages were not run in this session.
  - `npm run test -- test/unit/arms test/unit/runner/run.test.ts test/unit/docs test/acceptance/traceability.test.ts`
    (coverage off): 22 files, 338 tests passed.
  - Full suites: not run again. The day's `summary.txt` has the line for `25ac2bca` with every stage 0, and the
    branch's tree is clean at that commit. `full-suites-gate.sh` itself was not run in this session; the approver's
    session reports it green above.
- **dl-203's `coordinator` role (Context, triage row 8), not recorded before.** The arm as built declares and launches
  no coordinator: the external runner is the driver, and `runner.yaml` maps no such role. WingFoil's maintainer
  reported on 2026-10-24 that dl-203 D2 makes the agent optional and brings the role in WingFoil 0.4
  ([input](../../retrospective-inputs/v0.3/2026-10-24-wingfoil-maintainer-the-arm-and-the-workflow-model.md)), later
  than the arm's current WingFoil pin. To weigh again when the pin moves to 0.4.
- **Left for the review:** AC6's independent review (dl-020).
- **Commands:** `workflow next` and `memory submit`.

**Start step, 2026-12-02, after review round 3 (F4), headless developer session.** No code changed in this session; the
task branch head is `33fe9270`.

- **F4 (class: code keying by the base arm did not see `step_of`).** Fixed by two commits already on the branch:
  `72aca668` (red first; its message reports 13 tests failing there) and `33fe9270` (the fix, left uncommitted by the
  previous run of this step on an API error and committed by the approver's session, N-081).
  - The one helper is `baseArmOf` (`stepOf ?? configuredOf ?? name`); `Arm` and `ArmRequirement` carry `stepOf`; the
    inline copies the review listed now call it.
  - `harnessCoverage` refuses an own `harnesses` entry for a step-of arm.
  - The tests name the step arm differently from its base (`test/unit/arms/step-arm-keys.test.ts`, `run.test.ts`).
  - Same class, also changed: configure's refusal, the docs-control snapshot, the join pins, the release watch, and the
    method, setup and configuring pages. Readers that hold only names rely on a step-of arm being named `<base>-<step>`,
    which the loader now requires. REQ-FMT-05 amended (requirements 1.66).
- **Checked again here** (searches of `src/` for lookups by arm name). Left as they are:
  - `baseArmIn` in `src/site/method.ts` finds the manual's owner (the review: right to stay).
  - `pinnedVersions` in `src/site/model.ts` reads the pin by arm name only for a run that recorded no harness version
    (v0.1's records, by its comment); no step-of arm existed then.
- **Checks at `33fe9270`, run here:**
  - `nice -n 19 npm test -- --maxWorkers=2`: 183 files, 2928 tests passed, 10 skipped.
  - `npm run test:bin -- --maxWorkers=2`: 22 passed. `npm run lint`: green.
  - `npm run pre-review -- main`: markdown, prettier and eslint pass; `tsc` red with errors in `scripts/exec-bits.mjs`
    only (bug-058). **pre-review is not green**; its `doc-versions` and `exec-bits` stages did not run.
  - Task diff (`git diff --shortstat main...HEAD`): 36 files, 1007 insertions, 106 deletions.
- **Not run, needed before in-review:** `scripts/full-suites.sh` at `33fe9270`, on the approver's go (the day's
  `summary.txt` has no line for this commit: its last for this branch is `25ac2bca`), then AC6's independent review.
- **Commands:** `workflow next` and `memory submit`.

### Review

**Round 4 (reviewer, dl-020), 2026-12-02, at branch head `33fe9270`: the code is accepted, the move to in-review is
held.**

- **F4 is fixed for its class.** Read: `git diff 25ac2bca..33fe9270 -- src/` (21 files, +386/-72 with tests).
  - `baseArmOf` is `stepOf ?? configuredOf ?? name`, and the inline copies round 3 listed now call it: campaign,
    eligibility, dry-runs, runner campaign, harness, run, project-rules and configuring.
  - `harnessCoverage` refuses an own entry for a step-of arm. Configure and `loadConfiguredArm` refuse a step-of arm.
    The loader requires the name `<base>-<step>`.
  - The tests name the step arm differently from its base (`test/unit/arms/step-arm-keys.test.ts`).
  - Search: `grep -n "configuredOf ??" src` finds only `run.ts:1078` (the configuration a configured arm reads; a
    step-of arm reads none) and `method.ts:355` (the setup script's own directory). Both are right to stay.
- **Targeted tests, run here** (`npm run test -- test/unit/arms test/unit/runner/run.test.ts
  test/release-watch/release-watch.test.ts test/unit/results/repetitions.test.ts test/unit/site/configured-site.test.ts
  --coverage.enabled=false`): 335 passed.
- **Nits, not blocking.**
  - N1, class: an arm relation read from a name prefix. `readsHarnessEntryByName` and the release watch's
    `harnessesOf` match every `<key>-…` name, docs-of arms included (`openspec-docs` "reads" `harnesses.openspec`).
    This is harmless today. `checkCampaign` checks by definitions, and no release-watch selection picks a docs arm
    without its harness arm. Structural solution: have the name-only readers match the `-configured` suffix and the
    step-of arms' declared names, not any prefix.
  - N2: `entryOf` in `src/site/method.ts` falls back to `baseArmIn`, which knows `configured_of` but not `step_of`.
    It is reached only for an arm absent from the setups' arms.
- **Held: code-review rule 5.** `.cache/full-suites/2026-12-02/summary.txt` has no line for `33fe9270`. Its last line
  for this branch is `25ac2bca`. `scripts/full-suites.sh` runs only on the approver's go (work-item, approve), so the
  move to in-review waits for that run at `33fe9270` with every stage 0.

**Round 5 (reviewer, N-082), 2026-12-03, at branch head `33fe9270`: accepted, the task moves to in-review.**

- **Rule 5 is met.** On the approver's go (N-082), `scripts/full-suites.sh` ran at `33fe9270` with
  `BENCH_WINGFOIL_REPO` set. Every stage is 0: `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0` (log
  `.cache/full-suites/2026-12-02/task_task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first-33fe9270-222910.txt`,
  its line in that day's `summary.txt` read here). The approver reports `full-suites-gate.sh` green.
- An earlier run under heavy load (log `…-33fe9270-200027.txt`, `TEST 1`) timed out 12 tests. The approver reports
  they passed when rerun alone. That run is superseded by the 222910 run.
- Branch head read here: `git rev-parse --short HEAD` is `33fe9270`, and the tree is clean. Round 4's nits N1 and N2
  stand as not blocking.
