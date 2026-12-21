---
id: task-206-runner-1.2.30-for-line-trunk-the-patch-its-digest-the-continuous-loop-the-shared-permissions-and-one-commit-signature-dl-048
type: task
title: "Runner-1.2.30 for line trunk: the patch, its digest, the continuous loop, the shared permissions and one commit signature (dl-048)"
status: in-progress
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
