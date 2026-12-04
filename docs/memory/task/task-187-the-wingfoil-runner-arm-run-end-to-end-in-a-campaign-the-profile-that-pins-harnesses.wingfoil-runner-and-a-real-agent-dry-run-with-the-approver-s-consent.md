---
id: task-187-the-wingfoil-runner-arm-run-end-to-end-in-a-campaign-the-profile-that-pins-harnesses.wingfoil-runner-and-a-real-agent-dry-run-with-the-approver-s-consent
type: task
title: "The wingfoil-runner arm run end to end in a campaign: the profile that pins harnesses.wingfoil-runner and a real-agent dry run with the approver's consent"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-22, REQ-FMT-01]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","dry-run","v0.4"]
needs: [task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup]
---

## Context

Filed by task-185's review round 1 (F4).
[task-185](task-185-the-wingfoil-runner-arm-in-the-campaign-the-runner-s-harness-archive-the-wrapper-loop-over-run.mjs-container-requests-the-records-through-the-writers-and-the-dry-run-of-its-setup.md) built the
arm's harness, run and records, and showed them with doubles and with the scripted fake agent in a container. No
campaign file or dry-run profile pins `harnesses.wingfoil-runner`, so "the arm runs in a campaign" is not shown end to
end. **Done** means: a profile pins the arm, and one real-agent dry run of it is recorded, with the approver's consent
and its ledger line.

## Acceptance criteria

1. A dry-run profile pins `harnesses.wingfoil` and `harnesses.wingfoil-runner`, the latter at a commit of this
   repository holding the runner's files at `runner-1.2.11` (red first: the profile's check).
2. The approver's consent to the spending is recorded before the run (dl-006).
3. The run's records are read and noted: the transcripts read from Claude Code's session files, usage with real
   subagents, auto-memory off between launches, and the observed model. None of these was observed with a real agent in
   task-185 (observation).
4. The harness archive of the execution holds the runner's files (characterization: tested with doubles in task-185).

## Design

### Classification of the acceptance criteria

| AC | Class | What is new, and what already holds |
|----|-------|-------------------------------------|
| 1 | red-first | No file under `campaigns/` pins `harnesses.wingfoil-runner`. The test comes first and fails because the profile is missing. Characterization: `checkDryRun`, the pin's schema and the harness builder are task-185's, unchanged. |
| 2 | observation (a record, no test) | The consent, its model and its ceiling are written here before any run. The Context states none, so the task's backlog approval is not that consent. |
| 3 | observation | One real-agent run, its records read and noted. A defect it shows gets a red test before its fix, or is filed. |
| 4 | characterization, then observation | The pack is pinned by `test/unit/results/runner-harness-pack.test.ts` (task-185). On the real run only what a dry run allows is read (below). |

`fixes`: none. No filed bug is fixed by this task as planned.

### Plan

1. **Test, red.** `test/unit/campaign/wingfoil-runner-dry-run.test.ts`: the profile loads; `checkDryRun` accepts
   `S1@1.1` in `wingfoil-runner` on it; it pins both entries; `scripts/runner/VERSION` at the pinned commit reads
   `1.2.11`; it holds no review loop (the loop is untried on this arm, bug-059).
2. **Profile, green.** `campaigns/wingfoil-runner.dry-run.yaml`:
   - `harnesses.wingfoil: { tool: wingfoil, version: v0.3.2 }` (task-171's pin);
   - `harnesses.wingfoil-runner: { tool: wingfoil-runner, version: 1.2.11, commit:
     54ec82bfc6507f035e28c027bed5d1402288d1a8 }`. It is the commit that brought the runner's files to 1.2.11;
     `git log 54ec82bf..HEAD` shows no later change under `scripts/{runner,checks,lib,setup}`,
     `.wingfoil/agents/custom` or `package.json`, which is what the harness build reads. A full SHA keeps the pin when
     the repository's runner moves on (task-189);
   - agent `claude-code` 2.1.300, `claude-sonnet-5-5` at effort `medium`, approver policy `v5`, `currency` as
     `campaigns/claude-step-a.dry-run.yaml`;
   - `caps: { step_time_s: 1800, step_tokens: 10000000, run_cost_eur: <the consented ceiling> }`.
3. **Consent, before the run** (AC2). Asked of the approver once the profile is committed.
4. **The run** (AC3): `bench scenario dry-run S1@1.1 --arm wingfoil-runner --profile
   campaigns/wingfoil-runner.dry-run.yaml --allow-spending`, once. A headless session may run tests only through
   `npm run` and no script runs `bench`, so the run is expected to be the approver's session's.
5. **Records and ledger.** Read `run.json`, each step's `usage.json`, `transcript.jsonl` and `launches.json`; note the
   four observations of AC3 and any that the records cannot show. One line in `docs/calibration/v0.4-ledger.md`, from
   `scripts/ledger-lines.mjs dry-runs`, with the consent and ceiling.

### Proposed for the consent (not given yet)

- Model `claude-sonnet-5-5` (the runner's adapter launches no other, task-185). **One** run, no review loop.
- **Ceiling: 8 EUR.** An estimate, not a measure: step A's `S1` cost 0.556–0.601 EUR per run of five sessions
  (task-172's notes, campaign-009), about 0.12 EUR a session; step B was put at about four launches a request there,
  and task-185 added inception and specification, so about six: 5 requests × 6 × 0.12 ≈ 3.6 EUR. The ceiling is about
  twice that.
- What the ceiling does not hold: `run_cost_eur` is checked between `run.mjs` calls, so one call can pass it; no
  launch has a budget of its own, effort and `step_tokens` are not enforced inside a launch (task-185). The run's time
  is bounded at `step_time_s` × 5 steps.

### Open, for the build and the approver

- **AC4 against "dry run".** A dry run is never aggregated (REQ-RES-01, `src/cli/score.ts`), and
  `bench transcripts pack` reads an execution's `aggregate.json` (`src/results/transcripts.ts`), so by the code a dry
  run gets no harness archive; not run. Proposed: AC4 is met by the characterization test and, on the real run, by
  `run.json`'s `workflow_runner` digests matching the cached artifact, whose files are listed and noted. An archive of
  a real execution needs a campaign with its own element and spending gate: outside this task unless the approver rules
  otherwise, with the consent.
- **AC3, auto-memory.** What in the session files shows that memory was off between launches is not known before
  reading them. If they cannot show it, the note says so.
- `features` and `acceptance` are empty in the frontmatter, left as filed.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Start step, 2026-12-04 (headless developer session).** Criteria classified and Design written from reading the
repository; no test, build or run, no code changed, nothing spent. Branch and worktree existed already. Commands:
`wingfoil workflow next plan-006-release-v0.4`, as declared (it listed this step with `memory.submit`, evidence
`state`); `memory submit`, run after this note to move the task to in-progress.
