---
id: task-168-dl-037-f-campaigns-wait-out-the-quota-send-notices-and-check-the-machine-before-they-start
type: task
title: "dl-037 F: campaigns wait out the quota, send notices and check the machine before they start"
status: in-progress
release: v0.4
wave: W20
features: []          # e.g. [F1.1, F3.1]
acceptance: [campaign.feature, runner.feature]
requirements: [REQ-RUN-13, REQ-RUN-19, REQ-NFR-03, REQ-NFR-07, REQ-NFR-08]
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
- Review fixes (branch commit 787556c7), the four reasons of the park: (1) `mayStart(next)` (interrupt, ceiling) runs
  before every `executeRun`, a rerun included, and before a quota wait, so a quota-hit attempt that reached the ceiling
  is not waited for nor rerun, and an interrupt during the wait stops the campaign as `interrupt`, the quota-hit run
  kept in the results; (2) the reset is read from `StepOutcome.limitMessage` (the usage-limit result the Claude adapter
  classified, carried on `StepResult`), never the transcript; no message means the campaign file's
  `quota_reset_hours`; `resetOf` skips a past reset instead of letting it mask a later one; the Codex adapter sets no
  `limitMessage` yet, so Codex campaigns use the fallback; (3) REQ-NFR-07/08 are in the element's requirements, the
  scenarios of REQ-RUN-13 (1.61), REQ-NFR-07 and REQ-NFR-08 are written in `runner.feature` / `campaign.feature`
  (tagged `@F1.3`), and the tests are titled after them (`test/acceptance/quota-wait.test.ts`, moved from unit);
  (4) `interruptibleWait` in `run.ts` serves the step's rate limit, the review loop and the quota wait. Full suite 163
  files / 2644 tests green, typecheck and lint green; no real-agent session: 0 EUR.
- Round-2 fix (branch commit abb1e871): the park's should-fix (a vacuous test whose decoys were past resets) is fixed;
  the decoys in `@F1.3 A quota wait reads the reset only from the limit message, else from the campaign file` are an
  epoch and ISO times at NOW+1h, sooner than the real NOW+2h reset and the 4 h fallback, so a transcript read waits
  1 h and fails both expectations.
- Review round 3 (fix diff abb1e871 only, code-review): clean, no blocker, no should-fix. `npm run test --
  test/acceptance/quota-wait.test.ts`: 1 file, 16 tests passed; `resetOf` (`src/runner/machine.ts:28`) returns the
  decoy's 1 h on a joined transcript, so the test pins the read source. Nit, fixed here: these notes did not name the
  round-2 fix. Task diff main...HEAD 756+/53-, under 1 200 lines. No real-agent session: 0 EUR.
- Not done, by design: a review loop that stops at the quota still stops the campaign (acceptance criterion 1 names
  the run's quota only). The independent review (dl-020) and the full suites on the approver's go are the next steps.
