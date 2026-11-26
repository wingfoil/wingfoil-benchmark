---
id: task-168-dl-037-f-campaigns-wait-out-the-quota-send-notices-and-check-the-machine-before-they-start
type: task
title: "dl-037 F: campaigns wait out the quota, send notices and check the machine before they start"
status: in-progress
release: v0.4
wave: W20
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-13, REQ-RUN-19, REQ-NFR-03]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["campaign","runner","dl-037","v0.4"]
---

## Context

[dl-037](../decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md)'s option F, approved, and the retrospective's decision on the machine ([rel-v0-3](../release/rel-v0-3.md),
"What to change" 5: reboots, a full disk, sleep during a dry run, systemd-oomd killing the session inside
campaign-009). Today a run at the subscription's quota ends `quota exhausted`, the campaign stops (REQ-RUN-13) and
nothing tells the approver.

**Done** means: a campaign with `quota_wait: true` waits until the reset and goes on, the approver is told when a
campaign stops, fails a run or ends, and a campaign does not start on a machine that cannot hold it.

## Acceptance criteria

1. Red first: with the fake agent replaying a quota message, a campaign with `quota_wait: true` waits until
   the reset read from the message (else from the campaign file), reruns the run as `--resume` does, keeps the earlier
   attempt under `attempts/<k>/`, and records the wait's start and end in its log; past `quota_wait_max_hours` it
   stops as today.
2. Red first: a notice (`notify-send` when present, else a log line) when a campaign stops (quota past its wait,
   ceiling, `fail_fast`, interrupt), when a run fails, and when it ends.
3. Red first: a preflight refuses to start a campaign, with the reason, when sleep is not inhibited, free memory or
   free disk is below the campaign's stated minimum; `--dry-run` prints the same checks.
4. The agent's time is unchanged by a wait; the wall time shows it.
5. No real-agent session: 0 €.
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

- Campaign fields (`src/core/campaign.ts`): `quota_wait`, `quota_wait_max_hours` (24 when unset, the campaign's total
  wait), `quota_reset_hours` (the fallback when the message states no reset), `machine: {sleep_inhibited,
  min_free_memory_mb, min_free_disk_gb}`.
- `src/runner/machine.ts`: `quotaWaitMs` reads the reset (epoch after a `|`, ISO time, `in N hours|minutes`), a reset
  in the past is no reset; `desktopNotice` (`notify-send`, else a `notice:` log line, never throws); `checkMachine`
  with injectable probes (sleep is inhibited when `WINGFOIL_SLEEP_INHIBITED=1`).
- `src/runner/run.ts`: a run that ends `quota exhausted` in a `quota_wait` campaign is waited for (the wait goes
  through `options.sleep`, so tests run it at once), then run again; `nextAttempt` moves the earlier attempt to
  `attempts/<k>/`. Notices through `options.notify`, for campaigns only.
- `src/cli/run.ts`: the machine check runs after the gates and before the estimate; `--dry-run` prints it.

## Execution notes

- Evidence (branch commit 9f51580f): `test/unit/runner/quota-wait.test.ts` (13 tests, red before `machine.ts`
  existed), a CLI case in `test/acceptance/campaign.test.ts`; full suite 163 files / 2640 tests green;
  typecheck and lint green. No real-agent session: 0 EUR.
- `scripts/pre-review.sh main`: everything green except `test:bin` "W5's Ends with: a campaign refuses to start above
  the ceiling", which fails on task-166's gate (no campaign element for the fixture): bug-056 (task-182), not this
  task.
- Not done, by design: a review loop that stops at the quota still stops the campaign (acceptance criterion 1 names
  the run's quota only). The independent review (dl-020) and the full suites on the approver's go are the next steps.
