---
id: task-190-fix-bug-061-no-test-reaches-the-real-notify-send
type: task
title: "Fix bug-061: no test reaches the real notify-send"
status: pending
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-08]
fixes: [bug-061-the-test-suite-reaches-the-real-notify-send-tests-that-run-a-campaign-through-the-cli-send-desktop-notices]
tags: ["bug","tests","v0.4"]
---

## Context

[bug-061](../bug/bug-061-the-test-suite-reaches-the-real-notify-send-tests-that-run-a-campaign-through-the-cli-send-desktop-notices.md):
the tests that run a campaign through the CLI without `ports.notify` reach `desktopNotice`'s real spawner
(`src/cli/run.ts`, `src/runner/machine.ts`), so every run of the suite sends desktop notifications through
`notify-send` (43 after part of the suite, counted by the runner's maintainer at `e929276f`). Under the runner's
`--watch` every step that runs the tests sends a batch, and the approver's real notices (REQ-NFR-08) are lost among
them. Approved by the approver on 2026-12-05. W21, beside the runner's work.

**Done** means: no run of `test`, `test:bin` or `test:docker` spawns `notify-send`, a guard proves it, and a real
campaign still notifies the approver.

## Acceptance criteria

1. Red first: a guard test fails on `main` today because the suite would spawn `notify-send` (for example, a fake
   `notify-send` first on `PATH` for the tests that run a campaign through the CLI records at least one call), and
   passes after the change with zero calls.
2. Red first: `desktopNotice` with its default spawner does not spawn `notify-send` when the test default is set, and
   writes its log line instead.
3. Characterization: with the default unset, `desktopNotice` still calls `notify-send` with the title
   "wingfoil benchmark" and falls back to the log (the existing notice tests and `test/acceptance/quota-wait.test.ts`
   keep their outcomes); REQ-NFR-08 is unchanged.
4. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites (the runner's live check
   before the review); an independent review (dl-020).

## Design

A default that the suite sets once, rather than a change to every test: `desktopNotice`'s default spawner skips
`notify-send` when an environment variable says so (proposed `WINGFOIL_BENCHMARK_NOTIFY=off`; its name is recorded
in the notes and in the variable's comment), and the three vitest configurations (`vitest.config.ts`,
`vitest.bin.config.ts`, `vitest.docker.config.ts`) set it under `test.env`, so the CLI processes that the bin and
docker tests spawn inherit it. A test that wants to see the notices keeps injecting `ports.notify` or a spawner, as
`quota-wait.test.ts` does. The guard runs the CLI with a recording `notify-send` on `PATH`. `src/cli/run.ts`'s
fallback stays: a real campaign, with the variable unset, notifies as before.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
