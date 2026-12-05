---
id: task-189-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired-dl-044
type: task
title: "Runner-1.2.13, the Claude adapters on stream-json, the context files, the runner's full suites and the real-agent check retired (dl-044)"
status: approved
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of [plan-010](../../plans/plan-010-governance-evolution-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired.md), which carries
[dl-044](../decision-log/dl-044-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired-through-one-task.md). The approver chose its six items on 2026-12-03, from the runner coordination
session's analysis of the 1.2.11 journal.

Every file it changes is outside every runner role's allowlist, so it is built in a session, like task-183 and
task-188. The line is stopped between two steps for the merge and the home's update.

**Done** means:
- the home runs runner-1.2.13;
- its doctor answers `ok`;
- the first review step after the restart has its live check in the journal;
- the first Claude step shows its tools;
- no real-agent-check gate is open.

## Acceptance criteria

1. **stream-json.**
   - `claude-opus.yaml` and `claude-sonnet.yaml` launch `launch.headless` with `--output-format stream-json
     --verbose`, `output: none` and `usage.from: none`. The interactive profile is unchanged.
   - `npx --no-install wingfoil agent list` accepts both adapters.
   - The config test pins the headless form (red first).
2. **The context files.** `AGENTS.md`, `CLAUDE.md` (which imports `AGENTS.md`) and `.mcp.json` at the root.
   - `AGENTS.md` is short and points to the rules rather than restating them: the directives, `.wingfoil/dna.yaml`,
     `docs/memory/`.
   - It names the pinned CLI (`npx --no-install wingfoil`), the checks before a commit, and what an agent never does.
   - `.mcp.json` launches `node node_modules/wingfoil/dist/cli.js mcp`.
   - The three files name no private project and no machine path.
   - A test checks that they exist and that `.mcp.json` names only the pinned package (red first).
3. **live_checks.** `config/runner.yaml` has one `live_checks` entry:
   - steps `[work-item.review]`;
   - command `scripts/full-suites.sh` on the worktree's own branch;
   - nothing machine-specific.

   The config test pins it (red first). The review phase's description in `.wingfoil/workflows/custom/work-item.yaml`
   and the code-review directive's rule 5 say that the runner runs the suites before each round, and that the reviewer
   reads the outcome and names the log. The trunk checkout's git-ignored `config/siblings.local.yaml` is written
   (outside the branch; recorded in the notes).
4. **The runner's submit after review.** No change. The Execution notes cite `lib.runnerSubmits` and the two submits
   of 2026-12-03 (task-173, task-185).
5. **runner-1.2.13.**
   - `patches/from-1.2.11-to-1.2.13.patch` (runner commit 57a4c1d) is applied to `scripts/runner/`.
   - `node scripts/runner/manifest.mjs --check --digest sha256:b0b14038b148f9649201f1c5226bd6bfbfaa2e54375a5cb3136dbc72c42a90ec`
     answers ok.
   - `node --test scripts/runner/runner.test.mjs` is green.
   - The config test's version mentions follow.
6. **real-agent-check retired.**
   - `work-item.real-agent-check` keeps its name, role and `optional: true`, and loses `approval`. Its description
     says it is retired by dl-044 and never launched.
   - The done phase drops its "real-agent half" sentence.
   - `config/runner.yaml` drops `launch.manual`'s entry and `real-agent-check@` from `loop.ignore_notices`, with their
     comments.
   - The config test's `MANUAL_ONLY` and `ignore_notices` pins follow (red first).
   - `node scripts/checks/governance-valid.mjs` is ok.
7. **The full suites are green on the branch at its final HEAD,** and the log is named in the Review notes.
8. **After the merge and the push** (observation, recorded in the notes; the home's update is the approver's):
   - the home's runner doctor answers `ok` at 1.2.13;
   - the dry run proposes no real-agent-check step;
   - the open real-agent-check gates close on the first run;
   - the first review step's journal entry has its live check;
   - the first Claude step shows its tools.

## Design

- **Order of the commits.** Each item has its red test first, then the change. The runner patch comes first, so that
  the later steps run on 1.2.13.
- **The live check's command.** `[bash, -c, 'exec scripts/full-suites.sh "$(git branch --show-current)"']`. The runner
  runs it with the task's worktree as its directory, and the script finds the worktree by its branch. The command
  has no machine path. The WingFoil clone comes from the main checkout's git-ignored `config/siblings.local.yaml`
  (task-179).
- **The adapters.** Only `launch.headless` changes. The comment says why: the journal counts events only from a
  stream (runner-1.2.13, `lib.EVENT_STREAMS`).
- **real-agent-check.** The phase stays the last of `work-item.yaml`, so that plan-006's records keep naming a declared
  step.
- **The context files.** They summarize and point. A rule stated in them is the directive's, cited by name, so that
  the two do not drift apart.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on 2026-12-03 in the approver's session, on branch `task/task-189-runner-1.2.13` from `main` at `ab89e4ea`
(dl-044 approved). The task stayed `pending` during the build, so the runner, which launches `work-item` only from
`backlog`, left it alone while its loop ran task-185's done. Each item has its red test first:

| Item | Red | Change |
| --- | --- | --- |
| 5, runner-1.2.13 | `01c41c6d` | `6f050ae4` |
| 6, real-agent check retired | `f8aa9368` | `4b3422d1`, `734b2033` (pack-deviations) |
| 1, stream-json | `dc681ed8` | `b6e8053a` |
| 3, live_checks | `ee218d69` | `fa0de5b9` |
| 2, context files | `5db5c6ed` | `7afafbf7` |

- **Item 5.** `patches/from-1.2.11-to-1.2.13.patch` from runner commit 57a4c1d (the tag commit d171597 does not hold
  it): `git apply --check` clean, 7 files under `scripts/runner/`.
  `node scripts/runner/manifest.mjs --check --digest sha256:b0b14038…90ec` answers ok (17 common files, the machine
  file `scripts/setup/codex-apparmor.sh` left out). `node --test scripts/runner/runner.test.mjs` gives 144 pass,
  1 skipped. `test/unit/arms/wingfoil-runner-arm.test.ts` pins `runner-1.2.11` for the wingfoil-runner arm
  (task-185). That is the arm's harness pin, not this repository's runner, so it is left as it is.
- **Item 6.**
  - A probe on a disposable clone of the trunk before the decision-log: with the phase deleted,
    `node scripts/checks/governance-valid.mjs` refuses with 16 `W_PROVENANCE_ORPHAN` warnings, one per plan-006
    record naming `work-item.real-agent-check@task:…`. Those records are commits, not files:
    `git log --format=%B main | grep -c '^WingFoil-Phase: work-item.real-agent-check completed'` counts them: 16 at
    `ab89e4ea`. With only `approval` removed, it is ok.
  - The phase keeps its name, role and `optional: true`. Its description starts "This step is retired by dl-044".
    The first wording, "Retired by dl-044", did not match the red test's case-sensitive pattern. The description was
    changed, not the red test (`red-tests-untouched`).
  - The done phase's sentence now says where a real-agent run during delivery goes (dl-022 campaigns, the release's
    ledger).
- **Item 1.**
  - Only `launch.headless` changes, in the form of the runner's example adapters: `stream-json --verbose`,
    `output: none` and `usage` reduced to `from: none` (its `fields` dropped, since nothing reads them).
  - AC1 named `wingfoil agent list` as the adapters' check. On 0.3.2, `agent list` lists the recorded runs, not the
    adapters, and `agent show` takes a run id. The adapters' schema check is the agents loader that
    `node scripts/checks/governance-valid.mjs` runs: ok.
- **Item 3.**
  - `live_checks: [{name: full-suites, steps: [work-item.review], run: [bash, -c, 'exec scripts/full-suites.sh
    "$(git branch --show-current)"']}]`.
  - The runner runs it with the worktree as its directory and `toolEnv` (no SSH agent, no tokens, git without
    hooks). It records each outcome in the step's `run.json` (`live`).
  - The review phase's description and code-review rule 5 say that the runner runs the suites on its line, and the
    author in a session.
  - The trunk checkout's git-ignored `config/siblings.local.yaml` was copied from the main checkout's (2 lines; never
    committed; `cmp` of the two files is silent): the script reads the WingFoil clone from the main checkout of a
    runner worktree, which is the trunk.
- **Item 2.**
  - `AGENTS.md` points to the DNA, the directives, the Memory, the pack deviations and the experiment's rules. It
    names both forms of the pinned CLI (`npm run -s wingfoil --`, as directive `wingfoil-cli` writes it, and
    `npx --no-install wingfoil`) and lists what an agent never does.
  - `CLAUDE.md` imports it with `@AGENTS.md`.
  - `.mcp.json` launches `node node_modules/wingfoil/dist/cli.js mcp`, the command `wingfoil --help` lists as
    `mcp`.
- **Item 4.** No change. `lib.runnerSubmits` (runner-1.2.4) submits after a completed reviewer step that declares
  `memory.submit`. The loop's journal records it twice on 2026-12-03:
  `grep -h 'after the accepted review' ~/.local/state/dfd-runner/wingfoil-benchmark/journal/trunk/2026-12-03/loop-*.jsonl`
  gives task-173 at 09:07:44 and task-185 at 15:53:18.
- **Checks.**
  - `prettier --check` is clean on every changed file. `governance-valid` and `ids-unique` are ok.
  - `nice -n 19 npx vitest run test/unit/docs --maxWorkers=2`: 8 files, 59 tests, green.
  - `nice -n 19 npx vitest run test/unit/arms test/unit/scenario/leak-scan.test.ts test/unit/results/runs.test.ts
    test/unit/scoring/snapshot.test.ts test/unit/agents/claude-code.test.ts test/unit/runner --maxWorkers=2`:
    41 files, 626 tests, green.
- **Found, not this task's.** `npm run typecheck` (and so `scripts/pre-review.sh`, which stops on it) is red on `main`
  since 2026-12-01. It shows 4 errors in `scripts/exec-bits.mjs`, which `checkJs` reaches through task-167's exec-bits
  test. The full suites do not see it: their LINT is eslint and prettier, and their BUILD compiles
  `tsconfig.build.json`. It is reported to the approver for a bug.

### Review

- **Round 1, 2026-12-03, at `9ea746a8`, the whole diff against `main`.** The reviewer was a fresh, read-only
  subagent, in a clone under a temporary directory. `bash scripts/review-guard.sh check` listed five reflog entries of
  the trunk checkout, all `commit:` entries of the runner's loop on task-186: none was the round's. Ten findings:
  - **Blocker 1.** The live check said "passed" for red suites. `scripts/full-suites.sh` exits 0 whatever its stages
    gave, when another run holds its lock, and for a branch no worktree has, so `runLiveChecks` saw exit 0. **Fixed:**
    the check now ends in `exec scripts/full-suites-gate.sh "$b"`, which exits 1 without a line for the branch's
    HEAD with every stage 0. The config test pins the command (red `9f5f8b4a`, fix `b79ac4c5`).
  - **Should-fix 2.** `config/runner.yaml` and the test claimed the review "cannot move a task" without a green line.
    The runner's submit after the review does not run the gate. **Fixed:** the texts say that the check's exit is the
    gate's, and that a review round commits only notes, after the check.
  - **Should-fix 3.** On the runner's 45-minute timeout, the suites' children outlived the check. **Fixed:**
    `timeout --kill-after=2m 40m` signals the whole process group. A probe,
    `timeout 2 bash -c 'nice sleep 301 & nice sleep 302; wait'; pgrep -x sleep -a`, left no sleep running (round 2:
    the first form, `pgrep -af 'sleep 30[12]'`, also matched its own shell's command line).
    The config test also pins `limits.step_timeout_minutes` above 42.
    - **The durations,** read from each log's start time (in its name) and its last change
      (`date -r <log> +%H%M%S`) under the trunk's `.cache/full-suites/`:
      - on an idle machine: 7.7 minutes (task-188, 2026-12-03) and 9.5 minutes (task-185, 2026-12-03);
      - under load: 21, 24 and 74 minutes (task-173, 2026-12-02).
    - So under heavy load the check fails at 40 minutes, and the reviewer reports it.
  - **Should-fix 4.** `docs/pack-deviations.md` D8 still named runner-1.2.11 and its digest. **Fixed.**
  - **Should-fix 5.** The stream-json test could pass with no Claude adapter checked. **Fixed:** it asserts that it
    checked `claude-opus` and `claude-sonnet`.
  - **Should-fix 6.** The retired phase's `role` was not pinned. **Fixed.**
  - **Should-fix 7.** Figures in these notes had no command. **Fixed:** each now quotes the command that gives it.
  - **Nits 8–10, fixed.**
    - `AGENTS.md` says what to do with a red the agent did not cause.
    - `AGENTS.md` names `scripts/checks/red-tests-untouched.mjs` as the check.
    - The review phase's last line is rewrapped.

- **Round 2, 2026-12-03, at `d7950dd3`, the fix's diff `9ea746a8..d7950dd3`.** A fresh read-only subagent, in a new
  clone. It confirmed the fixes of findings 1, 3 to 6 and 8 to 10 by probes: the gate exits 1 for a red stage, a
  lock-only summary, a CHANGED line and a branch no worktree has, and 0 for a green line at HEAD; 40 + 2 minutes stay
  under the runner's 45. Three findings:
  - **Should-fix A.** The review phase and code-review rule 5 still said the gate refuses the move. But the round's
    notes commit moves HEAD, the gate compares HEAD exactly, and nothing runs it at the move. The same false premise
    was in plan-010 ("a review round commits no code"). The sessions' practice was already this: task-188's gate ran
    at `28f4b14a`, before its notes commit. **Fixed:** the texts say that the gate is green on the commit the suites
    ran on, run before the notes commit, and that a commit changing only the round's notes needs no new run.
  - **Nit B.** A green line from an earlier run at the same commit passes the check, even when this run was refused
    by the lock. **Fixed:** said in the config comment, the review phase and rule 5.
  - **Nit C.** The timeout probe's `pgrep -af 'sleep 30[12]'` matched its own shell. **Fixed:** `pgrep -x sleep`,
    rerun: no sleep left.
- **Round 3, 2026-12-03, at `c5c6ec88`, the fix's diff.** A fresh read-only subagent, in a new clone: **clean**, no
  blocker or should-fix. The four reworded texts agree with each other, with `scripts/full-suites-gate.sh` and with
  `run.mjs` (`runLiveChecks` before the review step; the submit after it runs no gate). `review-guard.sh check`:
  unchanged. Its nits were fixed with no new round, since they changed comments and documents only:
  - the config comment's 148-character line is rewrapped;
  - "a green line for the branch's HEAD before in-review" now reads "a green line at the commit the suites ran on" in
    the config comment, the config test's comment and plan-010's "Today".

  Left as they are: `scripts/full-suites-gate.sh`'s header, "the gate before a task's move to in-review", is still
  true of when it runs; and task-185's notes are a closed task's record.

- **The full suites, first run, 2026-12-04, at `e82052e0`.** Run with the live check's own command from the task's
  worktree, so the run was also the check's probe: `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 1 RUNNER 0` (log
  `task_task-189-runner-1.2.13-e82052e0-122741.txt`). The gate then exited 1, so the check reported the red as it
  should.
  - **The red.** `test/docker/wingfoil-runner.test.ts` (task-185) built the wingfoil-runner arm's runner harness from
    this repository at HEAD, which item 5 moved to 1.2.13. The arm still pins runner-1.2.11 (`setup.sh`, `arm.yaml`),
    so its setup failed: `cp: cannot stat '/home/node/wingfoil-runner/1.2.11/common/.'`.
  - **Fixed (`fa49f280`).** The test builds the harness at the newest commit whose `scripts/runner/VERSION` is the
    arm's 1.2.11, the parent of the move (`01c41c6d`), and asserts that `setup.sh` still pins `runner-1.2.11`. Alone:
    `nice -n 19 npx vitest run --config vitest.docker.config.ts test/docker/wingfoil-runner.test.ts`, 1 passed.
  - **Quick check of `fa49f280`.** A fresh read-only subagent, in a new clone: clean. It extracted `01c41c6d`'s
    `scripts/` and ran `manifest.mjs --digest`: `ac88e8c1…18be`, the digest `setup.sh` pins. Three cosmetic nits are
    left, since fixing them would need the suites again: "newest" is by commit date, git's stderr shows on a probe
    that misses, and the variable is still named `head`.
  - **For task-187.** The campaign profile that pins the arm's harness commit must name a commit with
    runner-1.2.11, or the arm moves to 1.2.13 by a decision of its own.
- **The full suites, at the final HEAD `fa49f280`, 2026-12-04 12:54–13:09.** The same command:
  `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0` (log `task_task-189-runner-1.2.13-fa49f280-125454.txt`), and
  `full-suites-gate: green for task/task-189-runner-1.2.13 at fa49f280a291`. The commit adding these notes changes this
  file only. The gate was run before it, at `fa49f280` (rule 5).
