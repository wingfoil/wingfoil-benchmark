---
id: dl-041-the-external-workflow-runner-moved-to-runner-1.2.11-through-task-183-with-per-role-tools-and-the-runner-s-own-loop
type: decision-log
title: "The external workflow runner moved to runner-1.2.11 through task-183, with per-role tools and the runner's own loop"
status: approved
tags: ["governance","runner","v0.4"]
---

## Context

The external workflow runner governs this repository at `runner-1.2.6` (task-180, through dl-038;
`docs/pack-deviations.md` D8). dl-038 routes every runner update through `governance-evolution` and one task. This
is that run: [plan-008](../../plans/plan-008-governance-evolution-runner-1.2.11.md), and this decision-log follows
its assessment.

**The new version.** The maintainers tagged `runner-1.2.11` on 2026-12-01: tag commit `2752d2b`, manifest digest
`sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be`. On the same day the approver chose to skip
1.2.9 and 1.2.10 and to retarget
[task-183](../task/task-183-the-external-workflow-runner-moved-to-runner-1.2.9-the-patch-its-digest-and-the-requests-input-the-wingfoil-runner-arm-waits-for.md)
to 1.2.11. Its `patches/from-1.2.6-to-1.2.11.patch` changes seven files under `scripts/runner/`, adds
`scripts/runner/journal.mjs`, and applies on `main`.

**What the move answers:**
- task-173's input, `run.mjs --requests` (1.2.9);
- N-066, a developer step refused `chmod +x`;
- N-069, a developer step that could not re-read a source at its origin.

It also brings the runner's own loop, `--watch` (1.2.10). Only 1.2.11 matches `loop.ignore_notices` anywhere in a
key, so that a gate key can be ignored.

**What changes in the governance.** Nothing in `.wingfoil/`, `AGENTS.md`, the roles or the Memory types. The changes
are:
- the runner's common files move to 1.2.11;
- D8 names the new version and digest;
- `config/runner.yaml` gains two optional sections, the per-role tools and the loop, guarded by
  `test/unit/docs/runner-config.test.ts`.

## Options

1. **Adopt 1.2.11 through task-183, built in a session, with the per-role tools and the `--watch` loop.** This is
   what the approver chose on 2026-12-01 and 2026-12-02.
2. **Adopt 1.2.11 with no configuration change.** The bash console loop stays, and N-066 and N-069 keep going to the
   approver's session. That leaves two hand workarounds the runner now removes.
3. **Grant the tools to every role through `permissions.extra`.** This is wider than the two needs: a reviewer could
   change file modes, and qa and the planning roles could fetch pages.
4. **Adopt 1.2.9 first, then 1.2.11.** That means two tasks, and the 1.2.10 loop whose `ignore_notices` misses gate
   keys.

## Proposal

Option 1:

- **The patch and its checks.** task-183 applies the patch on a task branch. `manifest.mjs --check --digest
  sha256:ac88e8c1…18be` must answer `ok`. The task runs the anonymity check on the changed files, counts only, and
  `npm run test:runner` with only its one expected skip. It updates D8.
- **The per-role tools.** `permissions.extra_by_role` grants:
  - `developer: [Bash(chmod +x:*), WebFetch]`;
  - `reviewer: [WebFetch]`.

  The runner's denials still apply after these grants: push, `git -C`, `git config`, the approver's verbs, the
  runner's scripts. The config test pins this list: a wider one is red.
- **The loop.** A `loop:` section with:
  - `stop_on: line`;
  - `ignore_notices: [failure-, real-agent-check@]`, written with an ASCII `@`.

  Before the merge, one `--watch --max-steps 1` is observed from the home on the task branch. After the merge and the
  push, the approver starts `systemd-inhibit … run.mjs --line trunk --watch` in place of the bash loop.
- **Unchanged.**
  - The keys that launch or skip work stay as they are: `launch.allow`, `launch.manual`, no `launch.optional`, no
    `launch.stop_before`, no `requests`. task-173 sets `requests.workflow` for its arm.
  - `agents: team` stays unset.
  - The Claude adapters stay on `--output-format json`, so the journal keeps the final result and the transcript.
    Their move to `stream-json` is left for a later task.

## Consequences

- **Fewer hand workarounds.** A developer step can set an exec bit and re-read a source, and a reviewer step can
  check a source at its origin. Neither can push, change git settings or run the approver's commands.
- **A different loop.**
  - `--watch` carries on past the gates and the real-agent-check notices.
  - It stops on a notice that holds the whole line (exit 13), on a halt (exit 11), when no work is left, or after
    `loop.max_hours` (12).
  - It counts open notices from the signed ledger, so a notice removed by hand from `docs/notices.md` stays open
    until `run.mjs --close`.
- **A run journal.** The runner keeps one, private (0600), in its state folder outside every repository. With
  `stream: full`, the default, it holds whatever an agent read or printed.
- **The next update.** It can run from the home with `run.mjs --update <patch> --digest`, still through
  `governance-evolution` and one task.
