---
id: plan-008-governance-evolution-runner-1.2.11
type: plan
title: "governance-evolution — runner-1.2.11"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","v0.4"]
---

## Context

This is the second `governance-evolution` run of this repository. The first was
[plan-007](plan-007-governance-evolution-runner-1.2.6.md), which moved the external workflow runner to
`runner-1.2.6` through
[dl-038](../memory/decision-log/dl-038-the-external-workflow-runner-moved-to-runner-1.2.6-through-one-adoption-task-built-in-a-session.md).
dl-038's consequences route every runner update through this workflow and one task.

The approver asked for this run on 2026-12-02, while
[task-183](../memory/task/task-183-the-external-workflow-runner-moved-to-runner-1.2.9-the-patch-its-digest-and-the-requests-input-the-wingfoil-runner-arm-waits-for.md)
was being built. task-183 is the move, retargeted to 1.2.11 on 2026-12-01. The console loop is stopped: task-184
reached done at `b9a5e860`, and the approver chose to adopt 1.2.11 in that slot.

### Assessment

**The change asked for.** Move the runner's common files from `runner-1.2.6` (task-180) to `runner-1.2.11`, skipping
1.2.7 to 1.2.10:
- tag commit `2752d2b`;
- patches commit `7d053d1`;
- manifest digest `sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be`.

The package ships `patches/from-1.2.6-to-1.2.11.patch`, which brings in all four skipped versions.

**Why now.** Three needs of this repository are answered only from 1.2.9 on:
- **task-173.** Its ruling (N-047, option (a)) waits for `run.mjs --requests`, which came in 1.2.9, and task-173
  `needs` task-183.
- **N-066.** A developer step could not run `chmod +x`, so the approver's session set the exec bits of task-167's
  scripts by hand. `permissions.extra_by_role` (1.2.11) grants a tool to one role.
- **N-069.** A developer step could not re-read a source at its origin, because it had no WebFetch, so the approver's
  session re-read it. The same key answers it.

There is also a replacement for the bash console loop: `--watch`, from 1.2.10. Only 1.2.11 makes it usable here.
In 1.2.10, `loop.ignore_notices` matched only the start of a key, and every gate key starts with
`gate-<line>-<plan>-`. So `real-agent-check@` never matched, and the loop would have stopped on this line's open gates.

**What 1.2.11 brings, from 1.2.6.** From the package's CHANGELOG, entries 1.2.7 to 1.2.11:

| Item | What changes | What it means here |
| --- | --- | --- |
| 1.2.7 | `--update <patch> --digest`; gate windows; read and write rules anchored at the worktree root | the next update can run from the home; no gate window is set |
| 1.2.8 | the rules also apply in the line's checkout by absolute path; `sources-read-only` is checked after the step; the installed runner checks an update's digest; an optional red step holds its green | reviewer and qa (the default `sources_read_only`) fail a step that edits `src/`; no optional step is launched |
| 1.2.9 | `--requests <dir \| list>` with `requests: { workflow }`, one instance per request | the input of task-173's arm; set by task-173, not here |
| 1.2.10 | `--watch` with `loop:`; `launch.stop_before`; the run journal (`journal.mjs`, a new common file); `agents: team`; one process per step | `--watch` replaces the console loop (the approver, 2026-12-02); the journal is written to the state folder, outside every repository |
| 1.2.11 | `ignore_notices` matches anywhere in a key; the loop counts open notices from the signed ledger; `--trust=` is refused; `permissions.extra_by_role` | the `loop:` section can ignore the real-agent-check gates; N-066 and N-069 get their grants |

**The patch.** `git apply --check` of `from-1.2.6-to-1.2.11.patch` on `main` (VERSION `1.2.6`) applies. The patch
touches seven files under `scripts/runner/` and adds `scripts/runner/journal.mjs`. No configuration key has to
change: every new key is optional.

**What changes in the configuration.** These are the approver's choices of 2026-12-02:
- `permissions.extra_by_role` grants `developer: [Bash(chmod +x:*), WebFetch]` and `reviewer: [WebFetch]`. The
  runner's denials still apply after these grants: push, `git config`, the approver's verbs, the runner's scripts.
- A `loop:` section with `stop_on: line` and `ignore_notices: [failure-, real-agent-check@]`.
- `test/unit/docs/runner-config.test.ts` guards the keys that can launch, skip or widen work.

**Who carries it.** The same as for 1.2.6:
- the runner's agents cannot read the runner package;
- `git apply` and `node scripts/runner/…` are outside their allowlist;
- the anonymity check of the copied files is the approver's.

So task-183 is built in a session, with the loop stopped until it is merged and pushed.

**Not part of this change.**
- **The Claude adapters' move to `--output-format stream-json --verbose`.** It would give the journal the tools and
  turns, but it is an adapter change, left for a later task. With `json`, the journal keeps the final result and the
  transcript.
- **`agents: team` and `launch.stop_before`:** nothing here needs them.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | a decision-log, submitted for discussion: adopt runner-1.2.11 through task-183, with the grants and the `--watch` loop |
| 3 | approve | approver | the ruling on the decision-log; a reject goes back to step 2 |
| 4 | apply | facilitator | task-183 (already filed and in progress), built in a session and run through delivery: the patch, the manifest check, the runner's tests, the configuration and its guard, the home's doctor and dry run, one `--watch --max-steps 1` |

## Handoff

- **The approver:**
  - the decision-log's ruling;
  - task-183's review and approve gates;
  - the push;
  - the home's update after the merge;
  - the first `--watch` start.
- **The agent alone:** the assessment, the decision-log, and task-183's build on a task branch.
- **Done when:**
  - `scripts/runner/VERSION` reads `1.2.11` on `origin/main`;
  - `manifest.mjs --check --digest` answers `ok`;
  - the full suites are green;
  - from the home, the runner's doctor answers `ok` and its dry run proposes the next step with no security notice.
