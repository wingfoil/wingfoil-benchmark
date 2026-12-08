---
id: bug-061-the-test-suite-reaches-the-real-notify-send-tests-that-run-a-campaign-through-the-cli-send-desktop-notices
type: bug
title: "The test suite reaches the real notify-send: tests that run a campaign through the CLI send desktop notices"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["tests","runner","v0.4"]
---

## Observed

Reported to the approver by the session that maintains the runner, on 2026-12-05, and read again in the code at
`e929276f`.

- `npx vitest run` on a copy of the trunk at `e929276f`, with a fake `notify-send` on `PATH` that only counts its calls,
  had received 43 calls after part of the suite. All were titled "wingfoil benchmark", for example
  "<campaign> ended: completed, 1 run", "ended: completed, 21 runs", "stopped (quota)", "stopped (interrupt)" and
  "run T3@1.0/baseline/fake-model/r2 failed: …".
- The cause: `src/cli/run.ts` (line 454) passes
  `notify: ports?.notify ?? ((text) => desktopNotice(text, undefined, …))`, and `desktopNotice`
  (`src/runner/machine.ts`) defaults its spawner to the real `spawnSync('notify-send', …)`. A test that runs a campaign
  through the CLI without `ports.notify` reaches the machine's notification system. Only
  `test/acceptance/quota-wait.test.ts` injects a spawner; `vitest.config.ts` sets no default.
- Under the runner's `--watch`, every agent step that runs the tests (start, build, review, done) sends a batch of these
  notices, so a day of the loop sends hundreds of desktop notifications, among which the runner's own notices (16 in
  four days) are lost.

## Expected

No test reaches the real `notify-send`:

- a test that runs a campaign through the CLI injects a recording `notify`, or the suite gets a no-op default (for
  example an environment variable that `desktopNotice` honours, set by the vitest configurations);
- a guard test fails if the suite would spawn `notify-send`;
- a real campaign still notifies the approver as dl-037 F asks.
