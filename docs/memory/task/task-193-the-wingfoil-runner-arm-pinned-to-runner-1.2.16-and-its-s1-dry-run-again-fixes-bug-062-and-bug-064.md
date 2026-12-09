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
