---
id: task-193-the-wingfoil-runner-arm-pinned-to-runner-1.2.16-and-its-s1-dry-run-again-fixes-bug-062-and-bug-064
type: task
title: "The wingfoil-runner arm pinned to runner-1.2.16, and its S1 dry run again (fixes bug-062 and bug-064)"
status: in-progress
release: v0.4
wave: W21
features: [F2.8]
acceptance: []
requirements: [REQ-RUN-22, REQ-FMT-01]
fixes: [bug-062-the-wingfoil-runner-arm-s-build-step-implements-nothing-the-runner-prompts-a-phase-without-actions-as-a-checkpoint, bug-064-the-runner-s-read-allowlist-lacks-wingfoil-memory-show-a-step-cannot-read-the-element-it-works-on]
tags: ["wingfoil-runner-arm","runner","dry-run","v0.4"]
needs: [task-192-runner-1.2.16-for-line-trunk-the-patch-its-digest-and-the-checks-dl-045]
---

## Context

task-187's dry run of S1@1.1 on the wingfoil-runner arm (`results/dry-runs/264`, 0.40 EUR) failed at request 1. The
runner the arm pins, runner-1.2.11, wrote "Actions: none (a checkpoint)" for `kanban-delivery.build`, so the developer
implemented nothing ([bug-062](../bug/bug-062-the-wingfoil-runner-arm-s-build-step-implements-nothing-the-runner-prompts-a-phase-without-actions-as-a-checkpoint.md)), and it refused `memory show`
([bug-064](../bug/bug-064-the-runner-s-read-allowlist-lacks-wingfoil-memory-show-a-step-cannot-read-the-element-it-works-on.md)). Both are the runner's, fixed in runner-1.2.15 (items 5 and 6) and carried by 1.2.16.

This task moves the arm's pin from runner-1.2.11 to runner-1.2.16 and runs S1's dry run again. It is benchmark work,
apart from line `trunk`'s own runner ([dl-045](../decision-log/dl-045-runner-1.2.16-for-line-trunk-through-one-task-once-it-is-tagged.md), task-192), and builds on task-192 (done 2026-12-09): the arm's pin is the commit of this repository that brought the runner's files to its version, `e4545ea0` (task-192's patch commit), as task-187's profile pins `54ec82bf` (task-183's patch commit, 1.2.11).

W21 ends with "an S1 dry run driven by the runner in its container, measured like every arm". Run 264 was driven and
measured but implemented nothing; this task's run is the one W21's closing cites. Prepared on 2026-12-09; `runner-1.2.16` was tagged the same day (runner commit `816a970`, digest `sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`).

**The dry run spends.** It needs the approver's consent, with its model and its ceiling, written in the Execution notes
before the run. This task's backlog approval is not that consent (dl-022, as task-187's AC2).

## Acceptance criteria

1. **The pin** (red first). `test/unit/arms/wingfoil-runner-arm.test.ts` pins `runner-1.2.16` and the tag's manifest
   digest; then `arms/wingfoil-runner/setup.sh` (`RUNNER_TAG`, `RUNNER_DIGEST`), `arm.yaml` and `runner.yaml`'s header
   follow. The comments that say why 1.2.11 (task-183, task-189) are rewritten, not stacked.
2. **The campaign profile** (characterization). `campaigns/wingfoil-runner.dry-run.yaml` pins
   `harnesses.wingfoil-runner` at `{ tool: wingfoil-runner, version: 1.2.16, commit: e4545ea0… }` (the full 40-character id from `git rev-parse e4545ea0`), and
   its header comment says so. The ceiling line names the new consent, not task-187's.
3. **The arm's configuration under 1.2.16** (characterization). `node scripts/runner/run.mjs --check-config` from
   task-192's runner, run against a copy of `arms/wingfoil-runner/runner.yaml` as a home's `config/runner.yaml`,
   answers ok; the notes record its warnings. The `adapter_extra_args` `--add-dir '{checkout}'` is read against 1.2.15
   item 14 (the `--add-dir` rules reach Claude Code): kept, changed or dropped, with the reason in the notes.
4. **The harness archive** (characterization). The campaign's harness archive of the tool `wingfoil-runner` (T12) holds
   the runner's files at 1.2.16; `setup.sh` checks them against the digest with the runner's own `manifest.mjs`. The
   setup's dry run (no agent, as task-185's) passes.
5. **The dry run** (observation, after the consent). One run of S1@1.1 on this profile, as task-187's: records,
   transcript, `launches.json`. The notes say, from the records:
   - the build step's prompt carries "What the phase asks (kanban-delivery, build)" and no "a checkpoint";
   - the developer changed files in the project (the diff's stat);
   - no step was refused `memory show` (on WingFoil 0.3.2 it answers "unknown command");
   - how far the run got, its cost against the ceiling, and the wrapper's exit.
   A failure for another reason is a new bug, not a rerun (campaigns are preliminary).
6. **Records and ledger.** One line in `docs/calibration/v0.4-ledger.md` from `scripts/ledger-lines.mjs dry-runs`, with
   the consent and the ceiling (the approver runs it if it needs the token file).
7. **The bugs.** bug-062 and bug-064 get `fixed_by` this task after its done (they are fixed in the arm by the pin).
8. **Checks.** Prettier on every changed file, `npm run -s typecheck`, the arm and runner tests at low priority, the
   full suites green on the branch with the log named in the Review notes.

## Design

- **What changes.** Only the pin and what names it: `arms/wingfoil-runner/{setup.sh,arm.yaml,runner.yaml}`, the
  campaign profile and the arm's test. The runner tests' fixtures that use `1.2.11` as an example version
  (`test/unit/runner/runner-harness.test.ts`, `workflow-arm-run.test.ts`, `test/unit/arms/step-arm-keys.test.ts`)
  stay: they test the pin's shape, not the arm's pin. `test/docker/wingfoil-runner.test.ts` follows the arm: its
  `ARM_RUNNER` becomes `runner-1.2.16`, and its comment on `lastCommitAtRunner` names task-192 (task-192's review,
  finding 4); at 1.2.16 that function answers HEAD while the repository's own runner is the arm's.
- **The arm's digest changes** with its directory. No published campaign has this arm yet (it is reported apart, dl-021
  step B), so no comparison breaks.
- **The run.** Same scenario, model, effort, policy and no review loop as task-187's, so that the only difference is the
  runner's version (and task-191's wrapper fix, merged since run 264).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Build step (headless developer):

- AC1 done, red first: `test/unit/arms/wingfoil-runner-arm.test.ts` pinned `runner-1.2.16` and digest `sha256:8d5f579b…ccc7`
  and failed on `arm.yaml` (`nice -n 19 npm run test -- test/unit/arms/wingfoil-runner-arm.test.ts --maxWorkers=2`: 1
  failed, 5 passed); then `setup.sh`, `arm.yaml` and `runner.yaml`'s header were changed and the test passed.
- AC2 done: `campaigns/wingfoil-runner.dry-run.yaml` pins `{ tool: wingfoil-runner, version: 1.2.16, commit: e4545ea0b7ccc77c824f341026c3cc6bd15c3e00 }`
  (from `git rev-parse e4545ea0`); header and ceiling comment rewritten (the ceiling line names task-193's consent, whose
  words are not yet written). `test/unit/campaign/wingfoil-runner-dry-run.test.ts` now expects the 1.2.16 pin.
  `test/docker/wingfoil-runner.test.ts` follows (`ARM_RUNNER`, version, comment on `lastCommitAtRunner`); not run (docker).
- `nice -n 19 npm run test -- test/unit/arms test/unit/campaign/wingfoil-runner-dry-run.test.ts --maxWorkers=2`: 16 files,
  194 tests passed (the coverage threshold error comes from running a subset).
- Not done, for what the headless run may not run: AC3 (`node scripts/runner/run.mjs --check-config` is refused here and
  `package.json` has no npm script for it), AC4's setup dry run, `npx prettier --write` on the changed files (npx
  needs approval), `npm run -s typecheck` not run either. AC5 and AC6 (the dry run and its ledger line) wait for the
  approver's consent, model and ceiling (dl-022); `run_cost_eur: 8` in the profile is task-187's value and stays
  until the consent names one. AC7 follows the task's done.

Consent and checks (second build step, 2026-12-09):

- Consent (AC5, dl-022), the approver's ruling N-099: one real-agent dry run of S1@1.1 on `campaigns/wingfoil-runner.dry-run.yaml`
  (Sonnet 5.5, effort medium, runner-1.2.16 pin `e4545ea0`), ceiling 8 EUR (task-187's), covering that run only. The
  approver ran it from this task's worktree: `results/dry-runs/265`, 5/5 steps completed, about 2.70 EUR (the
  approver's figure; no `usage.json` is in this worktree's copy of the run, see below).
- AC3 and the formatting checks, run by the session that holds the approval: `node scripts/runner/run.mjs --check-config`
  on `arms/wingfoil-runner/runner.yaml` answered ok; prettier ran on the changed non-shell files. AC4's docker test is
  left to the full suites at review. Their warnings and the `--add-dir '{checkout}'` decision (AC3) are not in this
  step's evidence, so they are not restated here.

AC5, observations from the records of run 265. What this worktree holds of the run is the five
`steps/NN/transcript.jsonl` files (git-ignored); `run.json`, `usage.json`, `launches.json` and the diffs are not in it,
so the cost, the exit and the diff stat are not re-derived here (the approver's figures above stand). Counts below come
from `grep` over those transcripts (command quoted):

- The build step's prompt: `grep -o "What the phase asks (kanban-delivery, build)[^\\\\]*"` on a transcript reads
  "What the phase asks (kanban-delivery, build): Implement the work test-first (TDD)." and its Actions line reads
  "none declared as WingFoil commands: the work is what the phase asks (below). Do it, then commit it."
  `grep -c "a checkpoint"` is 0 in all five transcripts (run 264 had "Actions: none (a checkpoint)", bug-062). Each of
  the five requests ran sw-life-cycle inception and specification and kanban-delivery build (requests 1 and 2 also plan/deliver).
- The developer changed project files: in step 03 (request 3) the `Edit`/`Write` calls target `src/patch.ts` (4 edits),
  `test/patch.test.ts`, `README.md` and `docs/rfc6902-deviations.md` (plus the plan's Memory file and `/tmp` scratch).
  Step 01 has 24 `Edit` and 33 `Write` calls over its requests (`grep -o '"name":"\(Edit\|Write\)"'`). The diff stat itself
  needs `steps/NN/diff.patch`, which this copy lacks.
- `memory show`: it was run (3, 6 and 13 command lines in steps 01, 02 and 03: `grep -c "memory show"`) and answered
  `error: unknown command 'show'` (WingFoil 0.3.2's own answer, as expected), not a permission refusal. The refusals in
  the transcripts are of other kinds: compound Bash commands ("This Bash command contains multiple operations. The
  following part requires approval"), for instance `... ; wingfoil memory --help` and a `python3 -` heredoc.
  bug-064 (allowlist lacking `memory show`) did not recur.
- How far it got: 5/5 steps completed, about 2.70 EUR of the 8 EUR ceiling (the approver's figures); the wrapper's exit
  is in `run.json`, absent here.
- Observation for review: the developer's compound-command refusals cost it retries (steps 01-03); not a failure of
  this task's criteria, and not filed as a bug by this step.

Review round 1 follow-up (third build step, 2026-12-09), one point at a time:

- AC2: the ceiling line of `campaigns/wingfoil-runner.dry-run.yaml` now names N-099, 2026-12-09 and 8 EUR, as the old
  line named N-093 (commit `cf85bbb5`). Nits: `arm.yaml` cites items 5 and 6 of runner-1.2.15 for bug-062/bug-064;
  `test/docker/wingfoil-runner.test.ts` says HEAD and `e4545ea0` hold the same runner files. The 16 arm/campaign test
  files (194 tests) pass after it.
- AC3, the `--add-dir '{checkout}'` decision: **kept**. Reason, from `scripts/runner/lib.mjs` (`runnerDenies`,
  `addedDirsEnv`) at 1.2.16: 1.2.15 item 14 makes every `--add-dir` root get the same Edit/Write/Read deny rules by
  absolute path as the worktree, and sets `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` so the added folder's
  CLAUDE.md is read. The arm adds the line's checkout so a step reaches the S1 project's checkout; the rules now
  covering it are the intended ones, and nothing in the arm's `runner.yaml` needs another value. Task-192's review
  reached the same reading for the repository's own `config/runner.yaml`.
- AC3, the `--check-config` warnings: the session that ran it reported "ok" (above) but kept no output, and this
  headless step may not run `node scripts/runner/run.mjs` (no npm script wraps it). **The warnings are therefore not
  recorded**: the approver, or a session allowed `node`, must paste them here. This is the one open item of AC3.
- AC5, diff stat, wrapper exit and cost from `usage.json`: the worktree holds only the five `transcript.jsonl` of run
  265 (`find results/dry-runs/265`); `run.json`, `usage.json`, `launches.json` and `diff.patch` are not in it, nor in
  the trunk checkout. Only the approver can produce them: **to the approver:** paste the diff stat, the wrapper's
  exit and `usage.json`'s cost for run 265; the 2.70 EUR above stays the approver's figure until then.
- AC6: the ledger line comes from `node scripts/ledger-lines.mjs dry-runs`, refused to this step; the approver adds it
  with N-099 and the 8 EUR ceiling.
- AC8: the full suites run on the runner before the review step (AGENTS.md); an agent does not start them. Their log is
  named in the Review notes by the reviewer, who has it (round 1: passed). Typecheck red is bug-058 (scripts/exec-bits.mjs,
  on `main`, not this change). Finding 4 (dl-021 row B still names runner-1.2.11) is bug-065, an amend for the approver.

AC6 (the ledger line) is not done here: `scripts/ledger-lines.mjs dry-runs` has no npm script and `node` is refused to
this headless run; the approver runs it (it may need the token file) with the consent above. AC7 follows the task's done.

The approver's session, after review round 2 (2026-12-09), for the items a headless step may not run:

- AC3, `--check-config` warnings: none. `node scripts/runner/run.mjs --check-config --config arms/wingfoil-runner/runner.yaml`
  from this task's worktree prints one line, `runner: arms/wingfoil-runner/runner.yaml: ok`, and no warning.
- Why the run's records were missing: the runner's resume after N-099 (2026-12-09T11:23Z) set the worktree's untracked
  files aside with `git stash push -u` ("wingfoil-runner interrupted 2026-12-09T11:23:17.746Z"), so
  `results/dry-runs/265/` kept only its git-ignored transcripts. The records were restored from that stash's untracked
  tree (`git restore --source='stash@{0}^3' --worktree -- results/dry-runs/265`, nothing staged); the stash entry is
  left in place.
- AC5, from the restored records of run 265: `run.json` outcome `completed`, 5/5 steps; 21 launches across the five
  `launches.json`, every `exit_status` 0; cost 3.0274 USD (2.6995 EUR) API-equivalent against the 8 EUR ceiling.
  Diff stat of the run's project (`runs/dry-runs/265/…/r1/workspace`, `git diff --shortstat 1644b05 HEAD`): 26 files,
  2084 insertions; `src/` and `test/` alone: 9 files, 1131 insertions (pointer, patch, merge-patch, create-patch and
  their tests). Work commits: four `feat`, one `fix`, one `test` (red), over the five requests.
- AC6: the ledger line is generated by the approver with the token file (`scripts/ledger-lines.mjs dry-runs --after 264`)
  and added to `docs/calibration/v0.4-ledger.md` on this task's branch.

Review round 2 follow-up (fourth build step, 2026-12-09), one point at a time:

- Finding 1 (AC5, evidence I had declared absent): it was not absent. A run has two trees, `results/dry-runs/265/` and
  `runs/dry-runs/265/`; I had listed only the first. The project of the run is in
  `runs/dry-runs/265/S1@1.1/wingfoil-runner/claude-sonnet-5-5/r1/workspace` with its git history. From it:
  `git diff --shortstat 1644b05 HEAD`: 26 files, 2084 insertions; `git diff --stat 1644b05 HEAD -- src test`: 9 files,
  1131 insertions (`src/` pointer, patch, merge-patch, create-patch, index; `test/` the four matching test files).
  One feature commit per request: `4592adb` (pointer), `b038381` (patch, plus `8142022` fix and `0d1320c` red test),
  `e154c16` (merge-patch), `15d8c1a` (create-patch). `docs/runs/*.jsonl` (five files, 21 records): `exit_status` 0 and
  `result` completed in all 21, which is the wrapper's exit for every launch; the run's `run.json` outcome is
  `completed` (the approver's session above). Rule for the next time: list both trees of a run before writing that a
  record is absent.
- Finding 2 (AC3, AC6): both are produced above by the approver's session: the `--check-config` answer is `ok` with no
  warning, and the ledger line is in `docs/calibration/v0.4-ledger.md` (line for `dry-runs/265`, N-099, 8 EUR ceiling,
  3.0274 USD / 2.6995 EUR). Neither is open any more.
- Nits (a) and (b) fixed in the branch's commit "reflow the lastCommitAtRunner comment; state the consent's scope once".

Review round 3 (reviewer, 2026-12-09): a re-review of round 2's fix diff only (`1b255fc9`, `41c26f65` and the two notes
sections above), by an independent read-only agent, plus the reviewer's checks.

- Checks: lint green (Prettier: all matched files formatted). `nice -n 19 npm run test -- test/unit/arms
  test/unit/campaign/wingfoil-runner-dry-run.test.ts --maxWorkers=2`: 16 files, 194 tests passed (the coverage error
  comes from running a subset). `npm run -s typecheck`: 4 errors, all in `scripts/exec-bits.mjs` (bug-058, on `main`,
  not this change). The runner's full suites passed before this step (AC8's log for every round). Traceability: F2.8,
  REQ-RUN-22 and REQ-FMT-01 are in `docs/02_specification` (requirements, traceability, `acceptance/runner.feature`).
- Round 2's finding 1 (AC5) is resolved. The agent checked the committed records of run 265: `run.json` outcome
  `completed`, 5/5 steps, 6 interventions; 21 launches, every `exit_status` 0; the five `usage.json` add up to 3.0274021
  USD, which is 2.6995 EUR at 0.8917. Rebuilt from the steps' `diff.patch` hunks, the diff stat is 26 files, 2084
  insertions, and `src/` with `test/` is 9 files, 1131 insertions. The author's figures are right, and round 2's
  "10 files, 1241" was not (it counted lines that later steps replaced).
- Round 2's finding 2 (AC3, AC6) is resolved. `--check-config` answers ok with no warning (the approver's session). The
  ledger line for `dry-runs/265` matches the records and has the 264 line's shape.
- Secrets: the committed records are clean. The only `/home/` hit is the container's `/home/node/.local/bin/wingfoil`
  in `setup/log.txt`, the same line as in 264's committed log. The transcripts are not committed, as for 264.
  `results/dry-runs/265/dry-run.yaml` is the profile as it was when the run ran (its spending comment predates
  `cf85bbb5`), and 264 stores its profile the same way.
- One nit, recorded with no change: `test/docker/wingfoil-runner.test.ts:42` and `campaigns/wingfoil-runner.dry-run.yaml:9`
  are about 115 characters, over `printWidth` 110. Prettier does not rewrap comments, and both files' comment blocks
  already run to about 120 on lines this branch does not touch. Rewrapping only these two lines would make each block
  inconsistent, and rewrapping the whole blocks is outside this task's scope. Class: comment width is not enforced by a
  tool, and the structural fix (a lint rule for comment width) belongs to a separate decision.
- Nits only, so the review closes with this round.
