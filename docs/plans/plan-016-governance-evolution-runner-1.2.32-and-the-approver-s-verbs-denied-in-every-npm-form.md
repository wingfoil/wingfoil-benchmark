---
id: plan-016-governance-evolution-runner-1.2.32-and-the-approver-s-verbs-denied-in-every-npm-form
type: plan
title: "governance-evolution — runner-1.2.32 and the approver's verbs denied in every npm form"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","permissions","v0.4"]
---

## Context

The tenth `governance-evolution` run of this repository, after
[plan-015](plan-015-governance-evolution-runner-1.2.31-the-loop-that-waits-and-the-denies-of-a-launched-agent.md).
The runner's coordination announced runner-1.2.32 on 2026-12-29 (tag of 2026-12-23). The approver chose to adopt it
after task-221 and before the loop starts again. The loop has been off since task-221 began.

### Assessment

**1. What the version changes for line `trunk` by itself** (the runner package's ADOPTION.md, its 1.2.32 section):
- a red amendment is launched even when the frontier step lacks its `state` evidence; before, it never was;
- `--watch` goes on after a step closed by records written by hand, as this session writes them;
- `memory amend`, `memory deprecate` and `workflow rekey` are refused to a launched agent as `approve` and `reject` are;
- no launched role reads `runner.local.yaml` or uses `--no-index`, whatever the project says, nor edits
  `scripts/runner/` unless `permissions.runner_files` is true;
- a `*` inside a Bash rule of `permissions.deny` counts at any point, in the audit after a run too;
- a check that runs longer than 30 seconds says so in the log; a decision already in the register is not asked again.

Three changes have no effect here: a check with both `ci:` and `run:` waits for the CI (no check has a `run:`); a
`start` phase with `element.set_state` launches and submits (no workflow has one); npm scripts that run the runner are
denied (`package.json` has none).

**2. What stays open.** Whether a rule of the launch denies a command to a developer and to a reviewer, computed from
the runner's own `permissionArgs` on 1.2.31 and on 1.2.32, by matching the rules' text (not in a real Claude Code):

| Command | 1.2.31 | 1.2.32 | 1.2.32 with dl-050's rules |
| --- | --- | --- | --- |
| `npx --no-install wingfoil memory amend x`, `workflow rekey x` | not denied, on no allow list | denied | denied |
| `npm run -s wingfoil -- memory amend x`, `workflow rekey x` | not denied | denied | denied |
| `npm run wingfoil memory approve x` (no `--`) | not denied | not denied | denied |
| `npm run wingfoil memory amend x`, `workflow finalize x` (no `--`) | not denied | not denied | denied |
| `git commit --amend` | denied | denied | denied |
| `git commit -q --amend`, `git commit --am` (git takes a unique prefix) | not denied | not denied | denied |
| `memory show`, `workflow status`, `git commit -m x` | not denied | not denied | not denied |

`npm run` and `git commit` are on both roles' allow lists, so there "not denied" means open. The approver's user
settings, which a launch still reads, may deny some of these forms on this machine. npm passes the arguments on
without `--`. The runner's audit after a run does not find a forbidden verb of a Claude Code launch: it reads the
commands of Codex and opencode only (corrected on 2026-12-29, from task-223's review). Its
maintainers know the form without `--` and plan it for 1.2.33. The same form escapes the runner's own per-step denies
of `memory submit`: a step that may not submit is not caught. No rule of ours closes this, since a
developer's step needs the verb.

**3. A known defect, in 1.2.31 as well.** A signal to the loop (Ctrl-C, a `kill`, probably a closed terminal) drops its
lock while the launched agent may live on. The fix is planned for 1.2.33; until then the loop is stopped with `run.mjs
--line trunk --stop`.

**4. A probe on a disposable clone, 2026-12-29, at `fe317560`.**
- `from-1.2.31-to-1.2.32.patch` applies cleanly: 5 files under `scripts/runner/`. There is no machine patch: the machine
  files are 1.2.31's.
- `manifest.mjs --check` with the digest: ok, 19 common files.
- `node --test scripts/runner/runner.test.mjs`: 253 passed, 0 failed, 1 skipped.
- This repository's tests on the runner and the permissions: 43 of 44 pass; only the pin of 1.2.31 fails, as at every
  adoption.
- Not tried: `--check-config` (it is `run.mjs`, the approver's), `run.mjs --update`, and the denies inside a real Claude
  Code.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | dl-050 |
| 3 | approve | approver | the ruling on dl-050; a reject goes back to step 2 |
| 4 | apply | facilitator | task-223, built in the approver's session |

## Handoff

- **The approver:** dl-050's ruling and task-223's gates; `run.mjs --update`; `--check-config`; the push with
  `sync.mjs`; the loop's restart.
- **The agent:** the assessment, dl-050, task-223's text and build, the reports to the runner's coordination, each sent
  only with the approver's OK on its text.
- **Done when** `origin/main` has runner-1.2.32 with dl-050's rules, and from the home `--doctor` and `--check-config`
  answer `ok`.
