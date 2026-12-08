---
id: task-190-fix-bug-061-no-test-reaches-the-real-notify-send
type: task
title: "Fix bug-061: no test reaches the real notify-send"
status: in-review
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

**Classification of the criteria** (start step; the code read on the task's branch at `1fb4b2db`):

| AC | Class | Evidence in the build |
|----|-------|-----------------------|
| 1 | red-first | the guard: `campaign run` through `main()` with injected ports and no `notify` |
| 2 | red-first | `desktopNotice` with its default spawner and the variable set |
| 3 | characterization | the default spawner with the variable unset; `quota-wait.test.ts` unchanged |
| 4 | characterization | the existing checks stay green; no test of its own |

**The change.**

- `src/runner/machine.ts`: export the variable's name as a constant beside `SLEEP_INHIBITED_VARIABLE`
  (`WINGFOIL_BENCHMARK_NOTIFY`), with its comment. The default spawner (`spawnReal`) returns false without spawning
  when the variable is exactly `off`, read at each call; `desktopNotice` then writes its `notice:` line. An injected
  spawner is not affected. `src/cli/run.ts` and `src/runner/run.ts` do not change.
- The three vitest configurations set `test.env` to that value. The processes `test/bin/bench.test.ts` starts through
  `npx bench` pass `process.env` on, and its two direct `dist/cli/main.js` calls pass no `env`, so they inherit it.
- `README.md`, where it describes the notices: one sentence on the variable.

**The tests**, in a new file `test/unit/runner/notify.test.ts`:

- Every case that can reach the default spawner first puts a recording `notify-send` on `PATH`, so that neither the red
  run nor a regression sends a real notice.
- AC1: a campaign run through `main()` with the test doubles and no `ports.notify` records zero calls. On `main` it
  records at least one.
- AC2: with the variable `off`, zero calls and the log line.
- AC3: with the variable unset, one call with "wingfoil benchmark" and the text; a recorder that exits 1 gives the log
  line.
- Each of the three configurations sets the variable: `npm test` does not run `test:bin` or `test:docker`, so this is
  what guards them. It is red on `main` too.

**Out of scope:** `scripts/runner/run.mjs`'s own notices and `test:runner` (`node --test`, not one of the three suites
in the Context's "Done").

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Build** (2026-12-05, developer), on the task's branch:

- `4c35c2d4`: the red tests, `test/unit/runner/notify.test.ts`.
- `83cbe673`: the change in `src/runner/machine.ts`, the three vitest configurations and `README.md`.

**The variable** is `WINGFOIL_BENCHMARK_NOTIFY`, exported as `NOTIFY_VARIABLE` by `src/runner/machine.ts`; only the
exact value `off` turns `notify-send` off.

**Deviation from the Design:** `spawnReal` is unchanged. A second function, `spawnNotice`, reads the variable and calls
it, and is `desktopNotice`'s default. The behaviour is the Design's.

**Red, then green** (`npm run test -- test/unit/runner/notify.test.ts`):

- At `4c35c2d4`: `Tests 5 failed | 4 passed (9)`. The campaign case recorded one call of the fake `notify-send`,
  titled "wingfoil benchmark", with `7e5258490b34 ended: completed, 1 run`. The four that passed are the
  characterization cases of AC3.
- With the change, together with `test/acceptance/quota-wait.test.ts`: `Test Files 2 passed (2)`,
  `Tests 25 passed (25)`. The command exits 1 there on the coverage thresholds only, as a run of two files does.

**Checks at `83cbe673`:**

- `npm run lint`: `All matched files use Prettier code style!`, no eslint finding.
- `npm run pre-review -- main`: markdown, prettier and eslint pass; `tsc` is **red** with errors in
  `scripts/exec-bits.mjs` only. `npm run -s typecheck` gives errors in the same file on `main` at `8f2dae47`, and the
  branch does not change it: this is bug-058. The script stops there, so its `doc-versions`, `exec-bits`, tests and
  `tests-related` stages did **not** run.
- In place of the test stages:
  `npm run test -- test/unit/runner test/unit/cli test/unit/docs test/unit/architecture test/acceptance
  --maxWorkers=2 --coverage.enabled=false --reporter=dot`: `Test Files 58 passed (58)`, `Tests 959 passed (959)`.
  The docs and traceability tests are among them. This is a choice of folders, not `vitest related`.
- `npm run test:bin -- --maxWorkers=2 --reporter=dot`: `Test Files 4 passed (4)`, `Tests 22 passed (22)`.

**Not checked here:**

- `test:docker` was not run: its configuration is covered only by the guard that reads `test.env`.
- The full suites were not run (AGENTS.md: the runner runs them before the review), so no count of `notify-send` calls
  over a whole run of the suite was taken.
- The independent review (AC4, dl-020) is the review step's.
- No real desktop notice was sent to check a real campaign; AC3's cases use the fake `notify-send`.

**Commands:**

- `npx prettier --write` was refused by the headless run's permissions. `npm run -s format` was run instead, after
  `npm run lint` listed the new test file as the only one to format; `git status` then showed that file only.
- `wingfoil workflow next plan-006-release-v0.4` was first run in the worktree, not in the trunk checkout as the step
  asks. It only reads, and showed the branch's older state (this task in `backlog`). Run again in the trunk checkout,
  it showed `work-item.build` for this task, as expected.

**Review** (2026-12-08, reviewer, independent review for AC4 and dl-020), of `main...83cbe673`: **accepted**.

- The diff follows the Design. Only `desktopNotice`'s default spawner (`spawnNotice`) reads `NOTIFY_VARIABLE`, at
  each call, and only the exact value `off` turns `notify-send` off. Injected spawners and `ports.notify` are not
  affected, and `quota-wait.test.ts` is unchanged (AC3).
- Other cases of the class (a test reaching a real desktop side effect through a default port): a search of `src/`
  for `notify-send` and `desktopNotice(` finds one real spawner (`machine.ts`), reached only through
  `src/cli/run.ts:454`'s fallback. Both go through the guarded default, so the code has no other path.
- The child processes: the `npx bench` calls in `test/bin/bench.test.ts` pass `{ ...process.env, … }`, and the direct
  calls inherit the environment, so the `test.env` of `vitest.bin.config.ts` reaches them.
- The guards are real: the campaign case was red at `4c35c2d4` with one recorded call (Execution notes). The
  configuration case checks all three configs, and the default suite runs none of the other two.
- The runner's live check `full-suites` passed before this review. The `tsc` red in `pre-review` is bug-058's
  (`scripts/exec-bits.mjs`), which was already there on `main`.
- The changed files do not overlap the 16 commits `main` has gained since the branch point.
- Left out on purpose and accepted: `test:runner` and the notices of `scripts/runner/run.mjs` (Design, Out of scope).
