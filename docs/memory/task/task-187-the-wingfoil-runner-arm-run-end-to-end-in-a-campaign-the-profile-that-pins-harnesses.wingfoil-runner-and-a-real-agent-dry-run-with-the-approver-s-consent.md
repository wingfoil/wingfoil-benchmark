---
id: task-187-the-wingfoil-runner-arm-run-end-to-end-in-a-campaign-the-profile-that-pins-harnesses.wingfoil-runner-and-a-real-agent-dry-run-with-the-approver-s-consent
type: task
title: "The wingfoil-runner arm run end to end in a campaign: the profile that pins harnesses.wingfoil-runner and a real-agent dry run with the approver's consent"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-22, REQ-FMT-01]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","dry-run","v0.4"]
needs: [task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup]
---

## Context

Filed by task-185's review round 1 (F4).
[task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md) built the
arm's harness, run and records, and showed them with doubles and with the scripted fake agent in a container. No
campaign file or dry-run profile pins `harnesses.wingfoil-runner`, so "the arm runs in a campaign" is not shown end to
end. **Done** means: a profile pins the arm, and one real-agent dry run of it is recorded, with the approver's consent
and its ledger line.

## Acceptance criteria

1. A dry-run profile pins `harnesses.wingfoil` and `harnesses.wingfoil-runner`, the latter at a commit of this
   repository holding the runner's files at `runner-1.2.11` (red first: the profile's check).
2. The approver's consent to the spending is recorded before the run (dl-006).
3. The run's records are read and noted: the transcripts read from Claude Code's session files, usage with real
   subagents, auto-memory off between launches, and the observed model. None of these was observed with a real agent in
   task-185 (observation).
4. The harness archive of the execution holds the runner's files (characterization: tested with doubles in task-185).

## Design

### Classification of the acceptance criteria

| AC | Class | What is new, and what already holds |
|----|-------|-------------------------------------|
| 1 | red-first | No file under `campaigns/` pins `harnesses.wingfoil-runner`. The test comes first and fails because the profile is missing. Characterization: `checkDryRun`, the pin's schema and the harness builder are task-185's, unchanged. |
| 2 | observation (a record, no test) | The consent, its model and its ceiling are written here before any run. The Context states none, so the task's backlog approval is not that consent. |
| 3 | observation | One real-agent run, its records read and noted. A defect it shows gets a red test before its fix, or is filed. |
| 4 | characterization, then observation | The pack is pinned by `test/unit/results/runner-harness-pack.test.ts` (task-185). On the real run only what a dry run allows is read (below). |

`fixes`: none. No filed bug is fixed by this task as planned.

### Plan

1. **Test, red.** `test/unit/campaign/wingfoil-runner-dry-run.test.ts`: the profile loads; `checkDryRun` accepts
   `S1@1.1` in `wingfoil-runner` on it; it pins both entries; `scripts/runner/VERSION` at the pinned commit reads
   `1.2.11`; it holds no review loop (the loop is untried on this arm, bug-059).
2. **Profile, green.** `campaigns/wingfoil-runner.dry-run.yaml`:
   - `harnesses.wingfoil: { tool: wingfoil, version: v0.3.2 }` (task-171's pin);
   - `harnesses.wingfoil-runner: { tool: wingfoil-runner, version: 1.2.11, commit:
     54ec82bfc6507f035e28c027bed5d1402288d1a8 }`. It is the commit that brought the runner's files to 1.2.11. A full
     SHA keeps the pin now that the repository's runner is 1.2.13 ("After task-189", below);
   - agent `claude-code` 2.1.300, `claude-sonnet-5-5` at effort `medium`, approver policy `v5`, `currency` as
     `campaigns/claude-step-a.dry-run.yaml`;
   - `caps: { step_time_s: 1800, step_tokens: 10000000, run_cost_eur: <the consented ceiling> }`.
3. **Consent, before the run** (AC2). Asked of the approver once the profile is committed.
4. **The run** (AC3): `bench scenario dry-run S1@1.1 --arm wingfoil-runner --profile
   campaigns/wingfoil-runner.dry-run.yaml --allow-spending`, once. A headless session may run tests only through
   `npm run` and no script runs `bench`, so the run is expected to be the approver's session's.
5. **Records and ledger.** Read `run.json`, each step's `usage.json`, `transcript.jsonl` and `launches.json`; note the
   four observations of AC3 and any that the records cannot show. One line in `docs/calibration/v0.4-ledger.md`, from
   `scripts/ledger-lines.mjs dry-runs`, with the consent and ceiling.

### Proposed for the consent (not given yet)

- Model `claude-sonnet-5-5` (the runner's adapter launches no other, task-185). **One** run, no review loop.
- **Ceiling: 8 EUR.** An estimate, not a measure: step A's `S1` cost 0.556–0.601 EUR per run of five sessions
  (task-172's notes, campaign-009), about 0.12 EUR a session; step B was put at about four launches a request there,
  and task-185 added inception and specification, so about six: 5 requests × 6 × 0.12 ≈ 3.6 EUR. The ceiling is about
  twice that.
- What the ceiling does not hold: `run_cost_eur` is checked between `run.mjs` calls, so one call can pass it; no
  launch has a budget of its own, effort and `step_tokens` are not enforced inside a launch (task-185). The run's time
  is bounded at `step_time_s` × 5 steps.

### Open, for the build and the approver

- **AC4 against "dry run".** A dry run is never aggregated (REQ-RES-01, `src/cli/score.ts`), and
  `bench transcripts pack` reads an execution's `aggregate.json` (`src/results/transcripts.ts`), so by the code a dry
  run gets no harness archive; not run. Proposed: AC4 is met by the characterization test and, on the real run, by
  `run.json`'s `workflow_runner` digests matching the cached artifact, whose files are listed and noted. An archive of
  a real execution needs a campaign with its own element and spending gate: outside this task unless the approver rules
  otherwise, with the consent.
- **AC3, auto-memory.** What in the session files shows that memory was off between launches is not known before
  reading them. If they cannot show it, the note says so.
- `features` and `acceptance` are empty in the frontmatter, left as filed.

### After task-189 (read again on 2026-12-05)

The park of 2026-12-04 put task-189 first. What it changes here:

- **The arm stays on runner-1.2.11.** task-189 moved this repository's runner to 1.2.13 and left the arm's pin
  (`arms/wingfoil-runner/setup.sh`, `RUNNER_TAG=runner-1.2.11`). Its Review notes say, for this task, that the profile
  names a commit with 1.2.11, or the arm moves to 1.2.13 by a decision of its own. AC1 says 1.2.11, and no
  decision-log's title (dl-001 to dl-044) is such a decision. This task does not move the arm.
- **The pin of the Plan's step 2 holds.** Since `54ec82bf`, the harness build's inputs changed in two commits,
  `6f050ae4` (the runner's files) and `b6e8053a` (the Claude adapters), both task-189's
  (`git log 54ec82bf..HEAD -- scripts/{runner,checks,lib,setup} .wingfoil/agents/custom package.json`). At `54ec82bf`
  those paths equal those at `01c41c6d`, the parent of `6f050ae4` (`git diff --stat 54ec82bf 6f050ae4~1 -- …` is
  empty), which task-189's docker test builds from.
- **So a newer commit must not be pinned.** `workflowRunnerBuild` (`src/runner/harness.ts`) takes the runner's files
  and the adapters from the pinned commit, and `setup.sh` checks 1.2.11's manifest digest.
- **The task branch is behind `main`** (it is at `0b803882`, with no commit of its own). The build brings `main` in
  before its red test.
- **No real-agent-check gate follows** (dl-044 item 6): the run and its records (AC3) are done before the review.
- **To say when the consent is asked.** dl-044 item 6 calls a real-agent run during delivery a dl-022 campaign that
  the release's plan decides. plan-006 names the spike's dry run in W21 and not this one; its Constraints ask for the
  approver's consent and a ledger line, as AC2 does. The consent question names this, so that the approver's answer
  covers it.
- **Where the run is made** (directive `multi-session`): from the main checkout, so that the records and transcripts
  outlive the task's worktree. Before the merge, `--profile` takes the profile's path in the worktree (`checkDryRun`
  resolves it from the root; not run).
- `docs/calibration/v0.4-ledger.md` does not exist yet: the Plan's step 5 creates it.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Start step, 2026-12-04 (headless developer session).** Criteria classified and Design written from reading the
repository; no test, build or run, no code changed, nothing spent. Branch and worktree existed already. Commands:
`wingfoil workflow next plan-006-release-v0.4`, as declared (it listed this step with `memory.submit`, evidence
`state`); `memory submit`, run after this note to move the task to in-progress.

**Start step resumed, 2026-12-05 (headless developer session), after the park of 2026-12-04.** The park's point, resume
after task-189 on runner-1.2.13: the Design was read again against `main` after task-189, and "After task-189" added;
the Plan's step 2 changed in its reason only. The four classes are unchanged. No test, build or run, no code changed,
nothing spent. Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared (this step, `memory.submit`,
evidence `state`); this note committed on its own (W-01), then `memory submit`.

**Build step, 2026-12-05 (headless developer session): AC1 done; stopped for AC2. Nothing spent, no real agent run.**

- The task branch was fast-forwarded to `main` (`e929276f`) before the red test.
- Red, `d0244be8`: `test/unit/campaign/wingfoil-runner-dry-run.test.ts`, 5 of 5 failing, the profile missing.
- Green, `0653bc27`: `campaigns/wingfoil-runner.dry-run.yaml`, 5 of 5 passing. Its `run_cost_eur: 8` is the ceiling
  **proposed**, not consented; the test pins it, so another ceiling changes both.
- Beyond the Design's step 1, the test also checks that the manifest at `54ec82bf` has the digest `setup.sh` pins, and
  that `checkDryRun` takes a profile given by a path outside the repository's root (refused there for the missing
  runner pin). `54ec82bf` is on `main` (`git merge-base --is-ancestor`), and the harness build's inputs there equal
  those at `01c41c6d` (`git diff --stat`, empty).
- Checks on `0653bc27`: `npm test -- --maxWorkers=2`, 192 files, 2981 passed, 10 skipped, coverage 96.94 % statements
  and 98.36 % lines; `npm run lint` clean; `npm run typecheck` fails with 4 errors, all in `scripts/exec-bits.mjs`,
  filed already as bug-058. `test:docker` not run: the harness was not built from `54ec82bf` in a container.
- Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared (this step, `agent.execute`, evidence
  `record`). No `memory` transition.

**Consent asked (AC2), not given yet.** One real-agent dry run of `S1@1.1` in `wingfoil-runner` on the profile above:
Claude Code 2.1.300, `claude-sonnet-5-5` at effort `medium`, no review loop, ceiling 8 EUR (the estimate and what the
ceiling does not hold are under "Proposed for the consent"). The answer is to cover also:

- dl-044 item 6: plan-006 does not name this run in W21;
- AC4: a dry run gets no harness archive (by the code, not run), so AC4 is met by
  `test/unit/results/runner-harness-pack.test.ts` and, on the real run, by `run.json`'s `workflow_runner` digests
  matching the cached artefact, whose files are listed and noted;
- who runs it: the approver's session, since a headless one runs only `npm run` scripts and none runs `bench`.

**The run, once consented** (not run), from the main checkout:

```bash
cd <main checkout>
npm ci
npm run build
BENCH_AGENT_TOKEN_FILE=<token file> BENCH_WINGFOIL_REPO=<WingFoil clone> \
  node dist/cli/main.js scenario dry-run S1@1.1 --arm wingfoil-runner \
  --profile <worktree>/campaigns/wingfoil-runner.dry-run.yaml --allow-spending
```

**Left for the build after the run:** the consent recorded with the approver's name, date and words; AC3's records read
and noted; AC4's listing; the line in `docs/calibration/v0.4-ledger.md` (the file is still to be created).

**Consent given (AC2), 2026-12-05T13:22:44Z.** Approver: Roberto Pompermaier, answering notice N-093
(`docs/notices.md`), before any run. The words:

> Consent: one real-agent dry run of S1@1.1 in the wingfoil-runner arm from campaigns/wingfoil-runner.dry-run.yaml,
> ceiling 8 EUR, run by the approver from the main checkout. A dl-022 campaign under dl-044 item 6, so not named in W21.
> AC4 accepted as met by task-185's characterization test and run.json's runner digests.

It settles the three points above and the ceiling "Proposed for the consent" (the Design's heading there still says not
given: this note is later). AC4 needs no harness archive.

**Build step resumed, 2026-12-05 (headless developer session): consent recorded; the run is not recorded yet.**

- No `results/dry-runs/*/runs/*/wingfoil-runner/` in <trunk checkout> or in the other checkout of this repository on
  this machine (file search); the highest dry run seen in both is 263. This session ran no agent and spent nothing: the
  consent names the approver as the one who runs it. AC3, AC4's listing and the ledger line wait for the records.
- **Which checkout.** Run it in <trunk checkout>, this clone's main worktree (`git worktree list`), which holds
  `arms/wingfoil-runner/`. The other checkout has no `arms/wingfoil-runner/` (file search), so as it stands it cannot
  run this arm.
- The command is the one under "The run, once consented", with <trunk checkout> as `<main checkout>`.
- The profile's comment now says the ceiling is consented, for that one run (it said proposed).
- Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared (this step, `agent.execute`, evidence
  `record`). No `memory` transition.

**Build step resumed again, 2026-12-05 (headless developer session): the run is made, its records are out of reach.**

- **Reported, not read here.** N-094 (the approver): the consented run is `results/dry-runs/264` in <main checkout>,
  outcome `failed` at request 1, 0.40 EUR within the 8 EUR ceiling. bug-062, bug-063 and bug-064 are filed from it.
  This session read none of its records.
- **Why.** No `results/dry-runs/264` in <trunk checkout> or <worktree> (file search). A headless session reads only
  those two folders; a listing of a folder outside them was refused. So the earlier note's "Which checkout" did not
  hold for the run, and AC3, AC4's listing and the ledger line are still to do.
- **What brings them into reach.** A copy under `<worktree>/.cache/task-187/`, which git ignores (`.gitignore`,
  `.cache/`): the checkout stays clean, and the runner's start of a step has nothing uncommitted to stash. Run by the
  approver (not run):

```bash
cd <main checkout>
H=.cache/harnesses/wingfoil-runner/54ec82bfc6507f035e28c027bed5d1402288d1a8
OUT=<worktree>/.cache/task-187
mkdir -p "$OUT/root/results/dry-runs" "$OUT/harness"
cp -r results/dry-runs/264 "$OUT/root/results/dry-runs/"
cp -r "$H/." "$OUT/harness/"
tar -tzf "$H/installed.tgz" | grep -v node_modules > "$OUT/harness-files.txt"
sha256sum "$H"/*.tgz > "$OUT/harness-sha256.txt"
node scripts/ledger-lines.mjs dry-runs . --after 263 --token-file <token file> \
  --element "[task-187](../memory/task/task-187-the-wingfoil-runner-arm-run-end-to-end-in-a-campaign-the-profile-that-pins-harnesses.wingfoil-runner-and-a-real-agent-dry-run-with-the-approver-s-consent.md)" \
  --consent "the approver, N-093, 2026-12-05" --ceiling "8 EUR (\`run_cost_eur\`)" > "$OUT/ledger-line.md"
```

- **Then, in the next build step:** read the copy and note AC3's four observations and AC4's listing; commit the
  records git does not ignore under `results/dry-runs/264/`, as earlier dry runs are tracked, only if the ledger line
  says the secret scan is clean; create `docs/calibration/v0.4-ledger.md` with that line.
- **For the review.** The Context's "Done" asks for the run recorded, not for a passing run. The failure's causes are
  bug-062 and bug-063 (pending); what the run could not exercise because it ended at request 1 is to be said in AC3's
  note.
- Commands: `wingfoil workflow next plan-006-release-v0.4`, which showed this step as `agent.execute`, evidence
  `record`, as declared (listed among the other ready steps). No `memory` transition. Nothing spent.

**Build step resumed a third time, 2026-12-05 (headless developer session): dry run 264's records read and committed.**
Source: the approver's copy under `<worktree>/.cache/task-187/` (N-095). This session ran no agent and spent nothing.

- Task branch, `bfc7be86`: the 8 record files of `results/dry-runs/264/` that git does not ignore (the ledger line
  says the secret scan is clean; this session did not run the scan, and a search of those files for home paths, an
  e-mail domain and a key prefix found only the container's `/home/node`), and `docs/calibration/v0.4-ledger.md`,
  new, with the approver's line unchanged. `transcript.jsonl` stays git-ignored.
- The run: `S1@1.1`, `wingfoil-runner`, outcome `failed` at request 1 of 5 ("a decision notice: the fixed approver
  rules gates only"), 1 intervention, 60 turns, 168957 ms, 0.4489 USD (0.4002 €) of the 8 EUR ceiling. Five launches:
  inception, specification, plan and build `completed`, deliver `blocked`. `run.json` pins runner 1.2.11 at
  `54ec82bf` and WingFoil v0.3.2 at `6de2e13c`; the setup log reports the 17 common files matching the manifest,
  digest `ac88e8c1…`.

**AC3, the four observations** (read from `run.json`, `usage.json`, `launches.json`, `transcript.jsonl`):

1. **Transcripts from Claude Code's session files: observed.** `transcript.jsonl` (495 lines) holds the session-file
   records of all five launches' sessions (`bacdae60`, `eab119c7`, `2e1303e6`, `e530f217`, `e8cf46c3`), in launch
   order, each followed by its launch's result line.
2. **Usage with real subagents: not observed.** No subagent started: each of the five result lines says
   `subagent_stats.spawned: 0`, no record is a sidechain and no `Agent` tool call appears. So the reading of
   subagents' session files and their usage is still untried with a real agent. The totals without them agree: the
   five launches sum to `usage.json` and to `run.json`'s step (96 input, 14781 output, 78217 cache-write, 1053118
   cache-read tokens, 0.4488563 USD).
3. **Auto-memory off between launches: nothing of it seen; not shown directly.** The transcript records the sessions'
   system prompts, and a search of the whole file for a memory directory, `MEMORY.md`, `.claude/projects` or an
   auto-memory instruction finds nothing. The container gets `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`
   (`src/agents/profile.ts`, `src/runner/run.ts`). The records do not hold the container's `~/.claude`, and no run
   with memory on was made to compare.
4. **Observed model: `claude-sonnet-5-5` only**, in the session records and in the results' `modelUsage`; effort
   `medium`, Claude Code 2.1.300, as pinned.

Not exercised, the run having ended at request 1: requests 2 to 5, the cut of the workspace's history between two
requests' steps, and a run that completes. Defects the run showed are filed: bug-062 (the build phase prompted as a
checkpoint, nothing implemented), bug-063 (the wrapper fails the run at a decision notice) and bug-064 (`wingfoil
memory show` not allowed), all `approved` when read. No other fix is made here.

**AC4** (as the approver accepted it, N-093):

- `test/unit/results/runner-harness-pack.test.ts` passes, run with the profile's test: 2 files, 8 tests.
- `run.json`'s `workflow_runner` digests match the copied artefact, hashed by this session: `wingfoil-runner.tgz`
  `d9f28f4b…a4eb` (`tarball_sha256`), `installed.tgz` `9c542cd3…b146` (`installed_sha256`, `artifact_sha256`); the
  artefact's `harness.json` names `54ec82bf…`.
- Listing of `installed.tgz` (the approver's, `node_modules` left out), under `wingfoil-runner/1.2.11/`: 20 files.
  `common/scripts/`: `checks/` (5), `lib/` (2), `runner/` (11, with `run.mjs`, `gate.mjs`, `VERSION`,
  `MANIFEST.sha256`, two under `systemd/`); `adapters/`: `claude-sonnet.yaml`, `claude-opus.yaml`. The names are those
  of `git ls-tree 54ec82bf -- scripts/{runner,checks,lib} .wingfoil/agents/custom`; contents were not compared.
- No harness archive of an execution exists: a dry run gets none.

**Checks on `bfc7be86`'s files:** `test/unit/docs`, `test/unit/results` and the profile's test, 26 files, 329 passed
(coverage off). `npm run -s typecheck` fails with the 4 errors of `scripts/exec-bits.mjs` (bug-058). The full suites
were not run here.

**For the merge.** <main checkout> holds the same `results/dry-runs/264/` as untracked files, as far as the reports
say (not read here). Git can refuse a merge or pull there that would overwrite untracked files: if it does, move that
folder aside first, and keep its `transcript.jsonl`, which exists in no commit.

Commands: `wingfoil workflow next plan-006-release-v0.4`, as declared (this step, `agent.execute`, evidence
`record`). No `memory` transition.
