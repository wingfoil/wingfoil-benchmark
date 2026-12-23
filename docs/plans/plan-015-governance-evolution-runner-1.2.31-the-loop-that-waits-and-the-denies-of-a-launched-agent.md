---
id: plan-015-governance-evolution-runner-1.2.31-the-loop-that-waits-and-the-denies-of-a-launched-agent
type: plan
title: "governance-evolution — runner-1.2.31, the loop that waits and the denies of a launched agent"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","permissions","v0.4"]
---

## Context

The ninth `governance-evolution` run of this repository, after
[plan-014](plan-014-governance-evolution-runner-1.2.30-the-continuous-loop-the-agents-shared-permissions-and-one-commit-signature.md).
The runner's coordination announced runner-1.2.31 on 2026-12-23, with an addition on the permissions the same day. The
approver chose to adopt it before task-214.

### Assessment

**1. What the version changes for line `trunk` by itself** (the runner package's ADOPTION.md, its 1.2.31 section):
- a Claude Code launch passes `--setting-sources user`: the project's allows, asks and denies no longer reach it;
- `git stash`, refused to launched agents since dl-048's shared permissions, works again;
- a lock left by a dead process is taken over, and an interrupted `--watch` removes its stop files;
- an agent that refuses a step for safety is not launched on it again (`refusal-…` notice);
- `--doctor` and `--check-config` name the files they read; a run's record carries the tests passed.

**2. The keys.** `loop.on_approver: wait` and `loop.on_line_notice: wait` complete the continuous loop of dl-048:
today the loop ends on a notice that holds the line, and the approver starts it again. The others stay off (dl-049,
point 6).

**3. The denies that would be lost.** `.claude/settings.json` denies 48 rules. For a launched agent most are still
covered: by the runner's own denials (`git push`, `git -C`, `npm publish`, the approver's verbs, the runner's
scripts), by the user's settings on this machine, or because the command is not in the runner's allowlist. Not
covered, since the runner allows `Edit`, `Write`, `Read`, `npm run`, `git diff` and `git grep`: the edits under
`scripts/runner/`, the read of `runner.local.yaml`, `npm run publish`, `--no-index`. Of the `ask` rules, which were
refusals in a launch, `git commit
--amend`, `git rebase` and the docker suite become allowed.

**4. The allows in use.** The transcripts of 2026-12-21 to 12-23 show launched agents using, beyond the runner's list,
`nice -n 19 npx --no-install vitest run` (88 times), `npx --no-install prettier` (21) and `gh run view` (9).

**5. A probe on a disposable clone, 2026-12-23, at `a010d0ba`.**
- Both patches apply cleanly: 9 files under `scripts/runner/`, `systemd/runner-watch@.service` new.
- `manifest.mjs --check` with the digest: ok, 19 common files.
- `node --test scripts/runner/runner.test.mjs`: 244 passed, 0 failed, 1 skipped.
- This repository's tests on the runner: only the pin of 1.2.30 and its digest fails, as at every adoption.
- With dl-049's lists, the runner's `permissionArgs` puts the 17 denies in the arguments of a developer and a reviewer.
- `--check-config` not run: it is `run.mjs`, the approver's. The coordination ran it on a clone at `22683908`: ok.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | dl-049 |
| 3 | approve | approver | the ruling on dl-049; a reject goes back to step 2 |
| 4 | apply | facilitator | task-216, built in the approver's session |

## Handoff

- **The approver:** dl-049's ruling and task-216's gates; `run.mjs --update` and the machine patch; `--check-config`;
  the loop's stop and restart; the push with `sync.mjs`.
- **The agent:** the assessment, dl-049, task-216's text and build, the report to the runner's coordination.
- **Done when** `origin/main` has runner-1.2.31 with dl-049's keys and lists, and from the home `--doctor` and
  `--check-config` answer `ok`.
