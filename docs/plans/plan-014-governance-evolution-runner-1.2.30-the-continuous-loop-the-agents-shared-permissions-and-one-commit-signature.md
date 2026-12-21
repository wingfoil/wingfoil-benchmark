---
id: plan-014-governance-evolution-runner-1.2.30-the-continuous-loop-the-agents-shared-permissions-and-one-commit-signature
type: plan
title: "governance-evolution — runner-1.2.30, the continuous loop, the agents' shared permissions and one commit signature"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","permissions","v0.4"]
---

## Context

This is the eighth `governance-evolution` run of this repository, after
[plan-013](plan-013-governance-evolution-runner-1.2.26-the-loop-that-waits-longer-build-steps-environment-halts-and-the-dated-exception-for-the-checks-the-ci-will-take.md).
The runner's coordination relayed, on 2026-12-18 and 2026-12-21, four changes the approver decided for every software
project on the runner, to be adopted together in one run:

1. **Runner-1.2.30** for line `trunk`, from runner-1.2.26 (dl-047). It replaces runner-1.2.28 and 1.2.29, announced
   before it; plan-013's last note waited for 1.2.28, and the approver chose (2026-12-17) one plan for the runner and
   the CI.
2. **The execution model with the runner** (approver, 2026-12-18): one continuous loop per project that opens a notice
   and goes on with other work when something blocks; agents launched by the runner only; the approver acts only
   through gates (`gate.mjs`); one runner per project.
3. **The agents' shared permissions** (approver, 2026-12-18 and 2026-12-21): every software project keeps in
   `.claude/settings.json` (tracked) the group's common base and its own extras, and in `.claude/settings.local.json`
   only this machine's paths.
4. **One commit signature** for every WingFoil project (approver, 2026-12-18), from the adoption date; history is not
   rewritten.

It also settles **task-205** (the CI, dl-047's exception due 2027-01-15), which waited for this run.

### Assessment

**1. What 1.2.27 to 1.2.30 change for line `trunk`** (the runner package's ADOPTION.md, one section per version).
- **Behaviour this line gets with the version alone:**
  - every commit the runner writes carries `Written by the runner (directive runner).` (1.2.27);
  - a launch may run `memory submit` only on its own element and only when its phase moves it (1.2.28, 1.2.29); a
    reviewer never does, the runner submits for it. work-item's `start` and `done` declare `memory.submit`, `build`
    moves nothing (evidence `record`), `review` is the reviewer's: nothing here loses a move. On a disposable clone
    the runner lists no phase that cannot move its element;
  - a `package.json` script that runs the CLI (`npm run -s wingfoil -- …`) no longer opens `memory submit` or the
    approver's verbs to a launch (1.2.29);
  - a live check that exits 75 or prints `environment: …` halts the line before the step (1.2.28), and a check stopped
    by a time limit or a signal is an environment fault too (1.2.29). These close the two requests this line sent on
    1.2.28 (the full suites stopped by the runner's own limit reached the reviewer as a red);
  - `sync.mjs` replaces the approver's push sequence (1.2.28): it pushes the line from the home after a yes in the
    approver's own terminal, then brings the home level and runs `npm ci --ignore-scripts` (this project has no
    install script). It pushes from the home, which has no push guard; the line's checkout keeps its own;
  - a `--watch` stopped by its stop file settles the line first (1.2.28); `--resume` and `--close` wait up to 90 s for
    a loop round's lock and exit 3 if still held (1.2.30).
- **Opt-in keys the approver chose (2026-12-21):**
  - `loop.stop_on: line` with `loop.on_halt: wait` (1.2.30), in place of `stop_on: none` and `ignore_notices`: a halt
    pauses the line, `--watch` stays on and the line goes again after `--resume` from another shell. `failure-`
    notices do not hold a line (`LINE_NOTICE_KINDS`), so `ignore_notices` has nothing left to do;
  - `loop.on_failure: wait` (1.2.30): a runner failure makes the loop sleep one round and try again, instead of ending
    it; the notice closes itself at the first clean round;
  - `limits.environment_retries: 3` and `limits.environment_retry_minutes: 10` (1.2.29): a live check that blames the
    machine is tried again three times, ten minutes apart, before `halt-trunk-environment`. Thirty minutes cover a run
    of the full suites (about 25) that holds their lock;
  - `--max-hours` stays the loop's safety limit, with one restart a day by the approver (`--watch --max-hours 24`).
- **Opt-in keys left out:** `manual_checks.reask` (this line has no manual check), `review.reject_route: fallback`
  (work-item's `review` declares no `fallback:`; the approve phase's fallback to `build` is the approver's),
  `limits.check_timeout_minutes` (the full suites' own `timeout 40m` stays under the step's 45; task-205 replaces the
  check), `hand_records`, `fallback_adapters`, `sync_checks`, `runner_line_amend`. `ci_push` belongs to task-205.

**2. The execution model.**
- `launch.allow` gains `governance-evolution`, as the model asks: its `assess`, `propose` and `apply` phases become the
  runner's; `approve` stays the approver's gate.
- **The declared exception** (the coordination's answer of 2026-12-18): a task that touches the hold-out repository or a
  credential (as task-199, task-200 and task-205) stays `pending` and is built in the approver's session, never by the
  runner. It is recorded as a decision, so that the runner's line and its sessions read the same rule.

**3. The shared permissions.** The common base for software projects (100 rules) goes as it is into a new tracked
`.claude/settings.json`, with this repository's extras (the approver's choices of 2026-12-18):
- deny `git push`, `git -C * push` and `git -C * push *` (the push is the approver's, through `sync.mjs`);
- allow `npx --no-install prettier *`, `npx --no-install tsc *`, `npm run -s pre-review*`, `npm run -s test:runner*`,
  `nice -n 19 npx --no-install vitest run *` and `bash scripts/pre-review.sh *`;
- ask `npm run -s test:docker*` (it starts containers) and, for `Read` and `git -C`, the hold-out repository: the
  approver's sessions build hidden scenarios there;
- `.claude/settings.local.json` loses its four rules of today (the base covers them).
- **What to check while building it:** the headless launches load the project's `.claude/settings.json` too (the
  adapters pass no `--setting-sources`), where an `ask` is a refusal. No runner role is known to need one of the base's
  asks (`git commit --amend`, `git rebase`, `git stash`, `git push`, `npm audit fix`, `workflow end`): the runner
  amends and stashes itself. AGENTS.md's commands move to `npx --no-install`, which the base allows.

**4. The commit signature.**
- `.wingfoil/dna.yaml`: the `Claude Code` agent's address becomes the machine account's (the one the coordination
  names), and the `WingFoil Benchmark Runner` entry goes (approver, 2026-12-21).
- `config/runner.yaml`: `lines.trunk.agent: Claude Code`, `co_author.mode: agent`, no `co_author.emails`,
  `co_author.runner_commits: true`.
- Sessions with an agent: the approver authors, and the last paragraph holds one `Co-Authored-By: Claude Code <the
  address in dna.yaml>` and one `AI-Model: <model id>`. Approval acts carry no agent. AGENTS.md states the rule.
- From the adoption date, the coordination's check (a `git log` over `origin/main` with an `awk` filter) prints every
  commit that does not conform; it is run once the task is merged.

**5. A probe on a disposable clone of the trunk, 2026-12-21, at `5a942330`.**
- `git apply --check <runner package>/patches/from-1.2.26-to-1.2.30.patch` (file sha256 `0c8aaf18…`): clean; it changes
  the 8 files `scripts/runner/{MANIFEST.sha256,VERSION,gate.mjs,lib.mjs,manifest.mjs,run.mjs,runner.test.mjs,sync.mjs}`.
- The update's tree check (`lib.updateTreeProblems`) with digest
  `sha256:771c425b95483dabce44bb4d8d86c7268219d91366d97623cfeb339120dcd18a`: no problem; `VERSION` reads 1.2.30.
- `node --test scripts/runner/runner.test.mjs`: 235 passed, 0 failed, 1 skipped (236).
- `node scripts/runner/run.mjs --check-config`, with the home's git-ignored local config copied in: ok at 1.2.30 as is,
  and ok again with every key of points 1, 2 and 4.
- This repository's tests that read the runner: only `runner-config.test.ts`'s pin of 1.2.26 and dl-047's digest fails,
  as at every adoption (probe of 1.2.28, 2026-12-17).

**6. When.** v0.4's W22 has only task-205 left; the loop is off and the line idle since 2026-12-17. The apply runs
before any other work, and the loop starts again on the new model once the task is merged and the home is level.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | dl-048: runner-1.2.30 with the continuous loop, the shared permissions and one commit signature, through one task; the exception for sensitive tasks |
| 3 | approve | approver | the ruling on dl-048; a reject goes back to step 2 |
| 4 | apply | facilitator | task-206, built in a session (it changes the runner and the permissions): the patch, the digest, the keys, `.claude/settings.json`, the signature, AGENTS.md; then task-205 (the CI) on 1.2.30's `ci:` check |

## Handoff

- **The approver:**
  - dl-048's ruling;
  - `run.mjs --update` from the home (an agent cannot run it), task-206's gates, and task-205's;
  - the push with `sync.mjs`, and the loop's restart: `--watch`, with `loop.max_hours: 8` in the file (dl-048 as
    amended after task-206's review round 1).
- **The agent alone:** the assessment, dl-048, task-206's text and build on a task branch; the signature check after
  the merge; the report to the runner's coordination and to the permissions' coordination.
- **Done when:**
  - `origin/main` has runner-1.2.30 under `scripts/runner/`, the keys in `config/runner.yaml`, `.claude/settings.json`
    and the signature in `.wingfoil/dna.yaml`;
  - from the home, `--doctor` and `--check-config` answer `ok` at 1.2.30;
  - the signature check prints nothing for the commits after the adoption date.

## Outcome

- 2026-12-21: task-206 merged on main (54eb871b) and pushed; the home is at runner-1.2.30, and its `--check-config`
  answers ok. dl-048 amended (e3ba1025): `stop_on: line` kept, `loop.max_hours: 8` in the file, as the other projects on
  runner-1.2.30.
- The coordination's signature check, over the commits after the merge: nothing to report.
- task-205 (the CI) follows on 1.2.30's `ci:` check, still due by 2027-01-15.
