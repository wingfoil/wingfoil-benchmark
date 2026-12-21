---
id: task-206-runner-1.2.30-for-line-trunk-the-patch-its-digest-the-continuous-loop-the-shared-permissions-and-one-commit-signature-dl-048
type: task
title: "Runner-1.2.30 for line trunk: the patch, its digest, the continuous loop, the shared permissions and one commit signature (dl-048)"
status: in-review
release: v0.4
wave: W22
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","permissions","v0.4"]
---

## Context

The apply step of [plan-014](../../plans/plan-014-governance-evolution-runner-1.2.30-the-continuous-loop-the-agents-shared-permissions-and-one-commit-signature.md), which carries [dl-048](../decision-log/dl-048-runner-1.2.30-for-line-trunk-with-the-continuous-loop-the-shared-permissions-and-one-commit-signature-through-one-task-sensitive-tasks-stay-in-the-approver-s-session.md). It moves line `trunk`'s
external workflow runner from runner-1.2.26 (task-204) to runner-1.2.30, sets the keys of the continuous loop, adds the
agents' shared permissions and adopts one commit signature. Prepared on 2026-12-21, while the line had no work left. It
waits for dl-048's approval.

It changes the runner's own files and the agents' permissions, so it is built in the approver's session (dl-048's
exception). The loop stays off until the merge, the push and the home's update. It is filed under W22 because that is the
wave open when it runs; it is governance, not part of W22's "Ends with".

**Done** means:
- the home runs runner-1.2.30 with the keys of dl-048;
- its `--doctor` and `--check-config` answer `ok`;
- the loop runs on the new model (`--watch --max-hours 24`) and its first round opens no notice that the move caused;
- the signature check prints nothing for the commits after the merge.

## Acceptance criteria

1. **The patch** (characterization). `patches/from-1.2.26-to-1.2.30.patch` of the runner package (file sha256
   `0c8aaf18fc62c305a30342ce4165c4ef0e92b9558c824e7e5a6a2998bf3fb768`) applies cleanly to `main` and changes only the 8
   common files under `scripts/runner/` of plan-014's probe.
2. **The digest** (characterization). The update's tree check, or `node scripts/runner/manifest.mjs --check --digest
   sha256:771c425b95483dabce44bb4d8d86c7268219d91366d97623cfeb339120dcd18a`, answers ok.
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green; the notes give the
   counts (235 passed, 1 skipped in plan-014's probe).
4. **The version and the keys** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at
   `1.2.30`, the manifest digest at dl-048's, `loop` at `{ stop_on: line, on_halt: wait, on_failure: wait }` with no
   `ignore_notices`, `limits.environment_retries: 3`, `limits.environment_retry_minutes: 10`, `launch.allow` at
   `[work-item, governance-evolution]`, `lines.trunk.agent: Claude Code` and `co_author` at
   `{ mode: agent, runner_commits: true }` with no `emails`; then the patch and the keys make it pass.
   `docs/pack-deviations.md` names runner-1.2.30 and its digest. The wingfoil-runner arm's pins stay where they are.
5. **The shared permissions** (red first). A test reads the tracked `.claude/settings.json`: every rule of the common
   base (the file the approver's coordination keeps, as of the build) is there, plus dl-048's extras, and no allow rule
   opens `git push`, `memory approve`, `memory reject`, `memory amend`, `workflow rekey` or the runner's scripts. The
   test holds no machine path; the hold-out rule takes a path relative to the repository when one fits, otherwise it
   goes into the git-ignored `.claude/settings.local.json`. The headless launches load the file too: the notes say which
   base `ask` rules a runner role could meet, and the review confirms none blocks a work-item step.
6. **The signature** (red first). `.wingfoil/dna.yaml` has the `Claude Code` agent on the machine account's address with
   `approval_authority: false`, and no `WingFoil Benchmark Runner` entry (changed through the CLI's `dna update`); the
   config test pins the runner keys of item 4. AGENTS.md states the pair (`Co-Authored-By: Claude Code <the address in
   dna.yaml>` and `AI-Model: <model id>`, approval acts with none) and uses `npx --no-install` in its commands.
7. **The configuration** (characterization). `node scripts/runner/run.mjs --check-config` answers ok with the home's
   `config/runner.local.yaml` in place, and lists no phase that cannot move its element.
8. **Checks.** Prettier on every changed file, `npm run -s typecheck`, `node scripts/checks/governance-valid.mjs` ok, the
   full suites green on the branch at its final HEAD with the log named in the Review notes, and an independent review
   (dl-020).
9. **After the merge and the push** (observation, recorded in the notes; the home's update is the approver's, through
   `sync.mjs`): from the home, `run.mjs --line trunk --doctor` and `--check-config` answer ok at 1.2.30; the first
   `--watch` round opens no notice the move caused; the coordination's signature check prints nothing for the commits
   since the merge.

## Design

- **Order of the commits.** The red tests of items 4 to 6 first, then the patch as one commit (or the approver's
  `runner-update-1.2.30` branch, merged into the task's), then the keys, the permissions, the signature and the docs.
- **The patch or `run.mjs --update`.** `--update` is the approver's, from the home, and refuses an agent's shell; the
  digest is checked on its branch or after the merge (1.2.28).
- **`config/runner.yaml`.** The comment above `loop:` says what `line` with `on_halt: wait` and `on_failure: wait` do,
  and that `ignore_notices` went because `failure-` notices do not hold a line. The comment above `live_checks` drops
  "that halt is asked of the runner": 1.2.28 halts on it and 1.2.29 retries it. The line's `agent` comment names the
  signature rule instead of the runner's identity.
- **The permissions.** The base file is copied as it is on the build's day; the test names its rule count. The four
  local rules of today go.
- **The signature from the merge.** The task's own commits keep today's convention; the rule applies from the merge,
  and the check's `--since` is the merge's date.
- **The stop.** The loop is off; if one runs, the approver stops it from the home before the merge.

## Execution notes

### Build (2026-12-21, in the approver's session, dl-048's exception)

- **Red first.** `test/unit/docs/runner-config.test.ts` (version 1.2.30, dl-048's digest, `loop`, the environment
  retries, `launch.allow`, the line's agent, `co_author`, `team.agents`) and the new
  `test/unit/docs/agent-permissions.test.ts`: 5 and 6 tests red at 2097d90f.
- **AC1–AC2, the patch and the digest.** `patches/from-1.2.26-to-1.2.30.patch` (file sha256 `0c8aaf18fc62c305…`)
  applied with `git apply --index` in the task's worktree (the approver's `--update` refuses an agent's shell), 8 files
  under `scripts/runner/`; `node scripts/runner/manifest.mjs --check --digest
  sha256:771c425b95483dabce44bb4d8d86c7268219d91366d97623cfeb339120dcd18a`: "ok: runner 1.2.30, the 18 common files
  match the manifest, 1 machine file(s) left out: scripts/setup/codex-apparmor.sh" (d04ed9aa).
- **AC3.** `node --test scripts/runner/runner.test.mjs`: 235 passed, 0 failed, 1 skipped.
- **AC4, AC6, the keys and the signature.** `config/runner.yaml`: `loop: { stop_on: line, on_halt: wait, on_failure:
  wait }` without `ignore_notices`, `limits.environment_retries: 3`, `limits.environment_retry_minutes: 10`,
  `launch.allow: [work-item, governance-evolution]`, `co_author: { mode: agent, runner_commits: true }`,
  `lines.trunk.agent: Claude Code` (d6e56cb5). `.wingfoil/dna.yaml` through the CLI: `dna update "team.agents.Claude Code"
  --entry-email <the machine account's noreply address>` (f1740f45) and `dna remove "team.agents.WingFoil Benchmark
  Runner"` (466055aa); the comments above the entry rewritten by hand. AGENTS.md states the pair and moves its commands
  to `npx --no-install`; D8 of `docs/pack-deviations.md` names runner-1.2.30 and its digest (782c6f75).
- **AC5, the permissions.** `.claude/settings.json`: the coordination's common base as of 2026-12-21 (100 rules: 43
  allow, 13 ask, 44 deny) plus dl-048's extras, with `git push`, `git push *`, `git -C * push` and `git -C * push *`
  moved from the base's `ask` to `deny`: 49 allow, 10 ask, 48 deny. The hold-out rule names a path outside the
  repository, so it goes into the approver's git-ignored `.claude/settings.local.json`, not here. **The headless
  launches** load the file too (the adapters pass no `--setting-sources`): the base's asks (`git commit --amend`,
  `git rebase`, `git stash`, `npm audit fix`, `workflow end`, `test:docker`) become refusals there; no work-item role
  runs them (the runner amends and stashes itself). The base's allows add to the runner's list: `npm test*` and
  `npm run -s test*` let a launched agent start the full suites' stages, which AGENTS.md asks it not to; this is
  reported to the coordination as a request, not worked around.
- **AC7.** `node scripts/runner/run.mjs --check-config` with the home's local configuration copied in and removed after:
  ok, no phase listed that cannot move its element.
- **AC8, so far.** Prettier clean on the whole tree; `npm run -s typecheck` red only on `scripts/exec-bits.mjs`, the same
  four errors as `main` (bug-058); `node scripts/checks/governance-valid.mjs` ok; ESLint clean on the changed tests;
  `nice -n 19 npx --no-install vitest run test/unit/docs test/unit/scripts/full-suites.test.ts test/unit/runner
  test/unit/arms/wingfoil-runner-arm.test.ts --maxWorkers=2`: 38 files, 493 tests passed. The full suites and the
  independent review follow.
- **The signature during the build.** The task's own commits keep the convention of before dl-048; the rule applies
  from the merge.

### Review round 1 (2026-12-21, an independent read-only agent on a throwaway clone at 94326703): accept, no blocker

The full suites at 94326703: `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0`. The findings and what was done:

1. **should-fix, the loop's comments.** With `stop_on: line` the loop still ends (exit 13) on a notice that holds the
   whole line (origin, branch, diverged, security, budget, lock, uncommitted, amend: `noticeStop` and
   `LINE_NOTICE_KINDS` in `scripts/runner/lib.mjs`), where `stop_on: none` waited. The comments said it ended only at
   `--max-hours`. **The approver (2026-12-21), shown the projects already on 1.2.30 (three, all `stop_on: line`,
   `on_halt: wait`, `on_failure: wait`, `max_hours: 8`):** keep `stop_on: line` and write `loop.max_hours: 8` in the file,
   instead of dl-048's `--max-hours 24` on the command. Comments of `config/runner.yaml`, the config test and D8 fixed;
   dl-048 to be amended by the approver.
2. **should-fix, the stash.** After an interrupted run the runner's prompt tells the launched agent to run
   `git stash show -p` and `git stash pop` (`interruptedNote`), but the base's `ask` on `git stash` is a refusal in a
   headless launch. Not worked around: reported to the coordination with the base's other effects on headless launches.
3. **should-fix, test:docker.** `npm run test:docker` (without `-s`, a base allow) and `nice -n 19 npx --no-install
   vitest run --config vitest.docker.config.ts` (an extra) let the docker suite through: both now ask.
4. **should-fix, the permissions test.** It now pins the lists' sizes (49 allow, 12 ask, 48 deny), so that a dropped or
   added rule shows.
5. **nit:** `.claude/settings.local.json` is in the repository's `.gitignore`. **6. nit:** the live check's comment
   rewrapped. **7. nit:** the identity test's title no longer says "its own identity".

**Review notes.** The full suites at the final HEAD `509f8440`: `LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0`, log
`task_task-206-…-509f8440-155528.txt`; `scripts/full-suites-gate.sh` green. AC9 follows the merge, the push and the
home's update.
