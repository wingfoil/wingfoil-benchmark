---
id: task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup
type: task
title: "The wingfoil-runner arm in the campaign: the runner's harness archive, the wrapper loop over run.mjs --container --requests, the records through the writers, and the dry run of its setup"
status: in-review
release: v0.4
wave: W21
features: [F2.8]
acceptance: [runner.feature]
requirements: [REQ-RUN-22, REQ-RUN-17, REQ-FMT-01, REQ-FMT-05, REQ-FMT-06, REQ-FMT-12, REQ-FMT-13]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","step-b","dl-037","v0.4"]
needs: [task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first]
---

## Context

The campaign half of [task-173](task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first.md)'s acceptance
criterion 3, filed by its review round 1 (F1): `arms/wingfoil-runner/` is admitted (pins, hypothesis, manual, setup,
S1 runner configuration, gate wrapper, the base arm's files reused through `step_of`), but the Benchmark's campaign
runner cannot run it. **Done** means: the arm runs in a campaign and its records are measured as every arm's.

## Acceptance criteria

1. A harness archive of the tool `wingfoil-runner`, the runner's files at `runner-1.2.11` (`common/`, `adapters/`),
   built, hashed and pinned by the campaign (T12), copied to `~/runner-harness.tgz` before the arm's setup, which
   reads it (red first).
2. The run of a step-of arm that runs the runner: `run.mjs --container --requests <the scenario's requests>
   --until-idle`, each exit 12 answered by `gate-wrapper.mjs`, the loop ending at the runner's idle or a stop, with
   no Benchmark-side feeder (dl-021's option A stays rejected) (red first).
3. Records measured as every arm's: transcripts, usage including subagents, the observed model, the exit status, the
   request index of each launch, written through the existing record writers (red first).
4. **A dry run of the arm's setup and the runner in a container, before the arm is called ready (review F3).** The
   runner opens one instance per request, which starts at `sw-life-cycle`'s inception, outside `launch.allow`
   (`kanban-delivery`); step A records inception and specification complete in its setup. Observe whether the run
   waits there; then either the setup records them (a red test pins it), or `requests.workflow` and `launch.allow`
   are set so that the instance starts where the runner launches. The observation is recorded in the notes.

## Design

The order is the criteria's. The base arm's directory is already copied beside the arm's (`src/runner/run.ts`,
`executeSetup`), and the setup sources `arms/wingfoil/prelude.sh` from it.

### Classification of the acceptance criteria

| AC | Class | What is new, and what already holds |
|----|-------|-------------------------------------|
| 1 | red-first | No builder or pin exists for the tool `wingfoil-runner`: `BUILDERS` in `src/runner/harness.ts` holds `wingfoil` and `speckit`, and `executeSetup` copies one artefact, to `~/harness.tgz`. Characterization: every other arm's harness keeps its path, cache and record. |
| 2 | red-first | `executeRun` drives every arm step by step through `executeStep`; nothing calls `run.mjs`. Characterization: the gate wrapper's own rulings (`planRulings`, `arms/wingfoil-runner/gate-wrapper.mjs`) and every other arm's loop. |
| 3 | red-first | Records of a launch the Benchmark did not make, and the request index, have no writer. Characterization: the existing writers' files for the other arms do not change. |
| 4 | observation, then red-first | The dry run is an observation, not a test. Each change it leads to (setup, `requests.workflow`, `launch.allow`) gets its red test first. |

### Plan

1. **Archive and pin.** A builder for `wingfoil-runner`, from `spikes/task-172/pack.sh`'s layout
   (`wingfoil-runner/<version>/{common,adapters}`): the files `scripts/runner/MANIFEST.sha256` lists, taken by
   `git archive` from a pinned commit of this repository (`git tag --list "runner*"` prints nothing here), checked in
   the build with `manifest.mjs --digest`, the adapters added, cached and hashed like every harness (REQ-FMT-12). It is
   built with directories that can be entered, unlike the release pack of bug-057. The campaign pins it as
   `harnesses.wingfoil-runner: {tool: wingfoil-runner, version, commit}`; the arm declares that second tool in a new
   `arm.yaml` field, and its WingFoil pin stays the base arm's. This changes two rules of task-173 (a step-of arm
   declares four fields only, and has no `harnesses` entry of its own), so REQ-FMT-01 and REQ-FMT-05 are amended. The
   runner's copy goes to `~/runner-harness.tgz` before the setup.
2. **Run.** A launcher of its own beside `executeStep`, chosen by that field, never by the arm's name. The scenario's
   step prompts are written, in order, to a request folder outside the workspace. It loops `run.mjs --container
   --line trunk --record-dir <dir> --requests <folder> --until-idle`: exit 12 runs `gate-wrapper.mjs` and loops again;
   the runner's idle with all requests served ends the run; a wrapper exit 3, a runner halt (11) or any other exit
   stops it, named in the run's record. No Benchmark code chooses a step or writes a prompt (dl-021 A stays
   rejected). Each ruled gate is recorded as an `approval` intervention with its ruling.
3. **Records.** One scenario step is one request. For each: `usage.json`, `transcript.jsonl`, `diff.patch`,
   `commits.json` as every arm's, plus the list of its launches (request index, instance, step, role, session, exit
   status, tokens, models), written by a writer tested together with its reader (the lesson of bug-052). Usage and
   observed models come from each launch's record, subagents included (`modelUsage`). The adapter asks for
   `--output-format json`, so a launch's `stdout` is its result, not its transcript: the transcripts are read from the
   agent's session files in the container, by session id. REQ-FMT-06 is amended.
4. **Dry run (AC4).** The arm's setup and the runner in the run's image with the scripted fake agent, offline, as
   task-172's stage 2: no real agent, nothing spent. The observation (does the first instance wait before
   `kanban-delivery`) goes in the notes before either remedy is written. It needs Docker, which task-173's headless
   sessions were refused; if the build step is refused too, it is handed to the approver's session.

### To settle in the build, none of it observed yet

- **The setup as admitted may not start the runner.** `run.mjs` reads `package.json` and `.wingfoil/dna.yaml`
  (`team`) from its home and imports `js-yaml`; `setup.sh` puts none of the three there. The spike's home was a clone
  of the workspace's origin with `node_modules` linked in.
- **Git identity.** `executeSetup` writes the identity into the workspace's own git config; task-172 saw the runner
  refuse a checkout holding `user.*` there (exit 11).
- **Container mode's environment:** `WINGFOIL_RUNNER_CONTAINER=1`, a state folder of its own, and the record folder
  outside the workspace. The Docker port has `copyTo` and no copy out.
- **Per-request snapshot.** With `--until-idle` the runner may pass from one request to the next without returning.
  The plan is to cut at the commit that opens request i+1's instance (`run.mjs` titles it "request <i> of <n>");
  whether that commit can be found by that title is not checked.
- **Pins the Benchmark no longer passes per invocation:** the model (the adapter names `claude-sonnet-5-5`, so a run
  with another model is refused), effort, the credential, auto-memory off (bug-006), and the caps (step time, run
  cost, step tokens, quota). What cannot be enforced inside a launch is named here and on the method page's task
  (task-186), not silently dropped.
- **Scenarios with a separate approver** (scripted verdicts, policy v3): the wrapper approves every gate, so the
  campaign check refuses this arm on them.

`fixes`: none. No filed bug is fixed by this task as planned.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Start step, 2026-12-03 (headless developer session).** Criteria classified and Design written, from reading the task
branch at `c82e5551`; nothing was run but `git` reads, so every statement above about behaviour is from the code or
from task-172's and task-173's notes. Branch and worktree existed already. No code changed, nothing spent.
Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared; `memory submit`, which moves the task to
in-progress.

**Build step, 2026-12-03 (headless developer session).** The four criteria are built on the task branch, red tests
committed first for the archive, the loop, the loop's end, the refusal of a separate approver and `launch.allow`. All
runs used the scripted fake agent: no model called, nothing spent. Docker was usable (`npm run test:docker`).

*AC4, observed in the run's image* (`test/docker/wingfoil-runner.test.ts`, WingFoil 0.3.2 from the registry):

- The setup as admitted completed, and `run.mjs` then failed three times in turn: WingFoil not installed in the
  runner home's `node_modules`; `user.*` in the checkout's git config (exit 11); no `origin` to fetch. `setup.sh` now
  gives all three.
- With `launch.allow: [kanban-delivery]` the first instance **waits** at `sw-life-cycle.inception` ("1 step(s) outside
  launch.allow"), with no launch; the next call exits 10, requests started 1, not done.
- The setup cannot record those steps (the runner opens each instance after it), and `kanban-delivery` cannot be
  started alone ("cannot start a sub workflow directly"). So `launch.allow` is `[sw-life-cycle, kanban-delivery]`.
- **Consequence the approver should know:** step B launches inception and specification for every request, which step
  A records in its setup with no launch, so step B carries that cost; the wrapper also rules `sunset` once per request.
  The arm's hypothesis (cost not above step A's by more than the variance) is read with this in it.
- With the loop as built, S1@1.1's 5 requests are all served, each with its launches, approvals, usage with a second
  model, its own `diff.patch` and `launches.json`.
- A call with `--until-idle` exits 0, not 10, once all requests are served. The loop reads `waiting.json`'s
  `requests.done`, and stops after two calls in a row that bring nothing.

*Design settled while building:*

- Per-request cut: the commit before `wf(plan): add <instance of request i+1>`.
- Usage: each launch's result, folded per session and added across sessions, cost included.
- **Not enforced inside a launch, for task-186's method page:** effort, a per-launch cost budget, `step_tokens`, and
  the clearing of the agent's memory between launches (auto-memory stays off by the container's environment, which the
  runner passes on; read in `scripts/runner/lib.mjs`, not observed with a real agent). `step_time_s` times the number
  of steps bounds the whole run; `run_cost_eur` is checked between `run.mjs` calls, so a call can pass it. A usage
  limit ends the run at `quota exhausted` from the launch record's `limit=1`.
- A model other than `claude-sonnet-5-5` is refused with Claude Code; a scenario with a separate approver is refused.
- Requirements 1.67 amends REQ-FMT-01, REQ-FMT-05 and REQ-FMT-06.

*Open, not done by this task (none filed as an element here, since this step adds none):*

- No run with a real agent: the transcripts' read from Claude Code's session files, a quota stop and a usage with
  real subagents are tested with doubles or the fake only.
- No campaign file or dry-run profile pins `harnesses.wingfoil-runner` yet; the first one that runs the arm needs it,
  with a commit of this repository holding the runner's files at `runner-1.2.11`.
- The review loop on this arm is untried.
- For task-186: the method page lists `harnesses.wingfoil-runner` as an arm's entry and would say "no run recorded a
  commit" (`src/site/method.ts`); `pinnedVersions` (`src/site/model.ts`) keys by entry name, so the `wingfoil-runner`
  entry's `1.2.11` could label the arm of that name when a run records no harness version. Read in the code, not run.
- REQ-RUN-22 asks the arm's tasks for `runner.feature` and `results.feature` scenarios: none written here, and the
  acceptance criteria of this task name none.
- `npm run typecheck` fails on `scripts/exec-bits.mjs` (4 errors), a file this task does not change.
- `test/docker/wingfoil-runner.test.ts` fetches WingFoil 0.3.2 from the npm registry.

Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared (this step listed with `agent.execute`, evidence
`record`).

**Build step, second run, 2026-12-03 (headless developer session).** The first run is recorded `error`,
`timed_out_after_45_minutes` (exit 124), after its commits and the notes above. This run built nothing again; it checked
the committed branch at `e7ff7f07`:

- `npm test -- --maxWorkers=2`: 185 files passed; 2945 tests passed, 10 skipped.
- `npm run test:docker -- test/docker/wingfoil-runner.test.ts`: 1 passed (scripted fake, nothing spent).
- `npm run lint`: clean. `npm run typecheck`: the same 4 errors in `scripts/exec-bits.mjs`, and no other.
- One comment-only commit after it: the header of `src/runner/workflow-run.ts` cited "REQ-RUN-17 as amended", while 1.67
  amends REQ-FMT-05 and REQ-FMT-06 and applies REQ-RUN-17. Then `npm run lint`, clean, and
  `test/unit/runner/workflow-run.test.ts`, 12 passed.

Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared.

**Resumed start step after review round 1, 2026-12-03 (headless developer session).** Round 1's points are addressed
below. Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared (it listed this step with
`memory.submit`, evidence `state`); `memory add` for three types, each creating a `draft`, as declared; `memory
submit`, which moves the task to in-progress.

### Review

Round 1, a headless reviewer, on `af0da3e4`: **rejected** (park of 2026-12-03T11:20:05+01:00). Fixes are the commits
after `af0da3e4` on the task branch, read by round 2.

- **F1, blocker, fixed** (red `bf9cc262`, fix `766959b6`): `workflow_runner` was written with no digests and no reader.
  `src/results/harness-records.ts` now writes and reads every harness of a `run.json`; the writer's argument is typed
  by the reader's key list, so a new kind cannot be recorded and left out of the pack. REQ-FMT-06's 1.67 text says
  so. The test packs the records a campaign run wrote, and refuses a tampered runner cache.
- **F1, the other case of the class:** a step's `launches.json` is read by `readStepLaunches`, which only tests call. No
  metric or page measures it: accepted for this task, recorded in bug-060.
- **F2, should-fix, fixed** (`dfa43c28`): `test/unit/runner/workflow-arm-run.test.ts` runs the campaign with the arm:
  the runner harness passed, completed, failed, interrupted, and the review loop's input tree (characterization).
- **F3, should-fix, fixed** (`48b7531a` and this element's frontmatter): `runner.feature` 1.3 has the arm's `@F2.8`
  scenario with its test, `test/acceptance/workflow-runner.test.ts`. `acceptance` names the file without a scenario,
  so that main, which does not hold the scenario until the merge, names none that is missing.
- **F4, should-fix, filed** (drafts): task-187 (a profile pinning `harnesses.wingfoil-runner`, a real-agent dry run),
  bug-059 (the review loop's fixer is launched by the Benchmark), bug-060 (method page, `pinnedVersions`, `run show`,
  `results.feature`, for task-186). task-186's own text is unchanged.
- **F5, should-fix, partly:** see Review notes.
- **F6, nit, filed:** dl-042 (draft) proposes reviewing the diff whole.
- **Found while fixing, fixed** (`e9689c8f`): `npm run test:docker` was red, 1 test failed, because this task's docker
  test named its container with the `bench-` prefix `run.test.ts` checks is gone.

Round 2, a headless reviewer, on the fix diff `af0da3e4..e9689c8f`: **rejected** (park of
2026-12-03T11:53:57+01:00). No round has read `a9c794ff` yet.

- **R2-F1, should-fix, fixed** (`a9c794ff`): REQ-FMT-05's 1.67 text gave `workflow_runner` an older list of fields than
  REQ-FMT-06's. The fields are now listed once, in REQ-FMT-06, and REQ-FMT-05 points to it. Requirements stay at 1.67,
  this task's own amendment.
- **R2-F2, should-fix, open:** no `scripts/full-suites.sh` line for this branch. As the approver ruled on N-085 (Review
  notes), the approver's session runs it after this start step; the move to in-review waits for it.
- Checked clean by the round: `harness-records.ts`, the new tests, the F2.8 acceptance test, the docker rename.

Round 3, the final review of the last diff `e9689c8f..a9c794ff`, a headless reviewer: **clean**, not accepted yet, as
blocked. REQ-FMT-05's 1.67 text now points to REQ-FMT-06 for `workflow_runner`'s fields. REQ-FMT-06 lists them as
`harness`'s, and that matches `src/results/harness-records.ts` (`HARNESS_KEYS`) and `src/runner/run.ts`
(`harnessRecords`). REQ-FMT-01's `harnesses.wingfoil-runner: {tool, version, commit}` is the campaign's pin, not
`run.json`'s record, so no other field list is left. The round is blocked on R2-F2: `.cache/full-suites/*/summary.txt`
has no line for this branch, so `full-suites-gate.sh` refuses the move to in-review. The headless run has no permitted
form for `scripts/full-suites.sh` (no `npm run` script).

**Resumed start step after review round 2, 2026-12-03 (headless developer session).** R2-F1 is fixed on the task
branch (`a9c794ff`); R2-F2 waits for the approver's session, see Review notes. Commands: `wingfoil workflow next
plan-006-release-v0.4`, as declared (it listed this step with `memory.submit`, evidence `state`); `memory submit`, which
moves the task to in-progress.

## Review notes

- **No `scripts/full-suites.sh` run, so no summary line: `full-suites-gate.sh` will refuse the move to in-review.** The
  headless run refused `bash scripts/full-suites.sh`. Before in-review, the approver's session runs
  `scripts/full-suites.sh` on the task's branch at its final HEAD (`a9c794ff` now) and names the log here. Then a short
  final review of the diff `e9689c8f..a9c794ff`.
- Its stages, each run through `npm run` (they are not the gate's evidence):
  - at `48b7531a`: `npm test -- --maxWorkers=2`, 188 files passed, 2954 tests passed, 10 skipped; `npm run build`
    clean; `npm run test:bin -- --maxWorkers=2`, 22 passed;
  - at `e9689c8f`, which changes one docker test only: `npm run lint` clean; `npm run test:docker`, 18 passed, 7
    skipped; `npm run test:runner`, 140 passed, 1 skipped, 0 failed.
- `npm run pre-review -- main`, at `48b7531a`: red at `tsc` on `scripts/exec-bits.mjs` only (bug-058, outside this
  task). It stops there, so its later stages (doc-versions, exec-bits, related tests) did not run as stages.
- At `a9c794ff`, which changes one line of `requirements.md` (not the gate's evidence either):
  `npm test -- --maxWorkers=2`, 188 files passed, 2954 tests passed, 10 skipped; `npm run lint` clean;
  `npm run pre-review -- main`, red at `tsc` on `scripts/exec-bits.mjs` only (bug-058).
- **The approver's ruling on N-085, 2026-12-03** (halt after two review rejections; round 2's points read in the park
  reason of `2a8a4eaa`). Resume:
  - The next start step fixes R2-F1 as the reviewer proposes: `run.json`'s `workflow_runner` fields are listed once, in
    REQ-FMT-06, and REQ-FMT-05's 1.67 text points to it (today it still says `{tool, version, commit,
    artifact_sha256}`). It records round 2 in `### Review`.
  - R2-F2: the headless run cannot run `scripts/full-suites.sh`. When the start step ends, the approver's session runs
    it on the branch at its final HEAD, on an idle machine, and names the log here. A decision notice asking for that
    go, as for task-173, is expected.
  - Then a short final review of the last diff only. Round 2 found the code clean (`harness-records.ts`, the new
    tests, the F2.8 acceptance test, the docker rename).
  - The four drafts filed by round 1 (bug-059, bug-060, task-187, dl-042) are triaged by the approver apart from
    this task.
- **R2-F2 closed by the approver's ruling on N-088, 2026-12-03:** `scripts/full-suites.sh` ran on the task's branch at
  `a9c794ff`, every stage 0 (LINT TEST BUILD BIN DOCKER RUNNER; log `task_task-185-…-a9c794ff-153909.txt`), and
  `full-suites-gate.sh` is green there. With round 3 clean on `e9689c8f..a9c794ff`, the review accepts: the worktree
  is clean at `a9c794ff`, and the runner's `memory submit` moves the task to in-review.
