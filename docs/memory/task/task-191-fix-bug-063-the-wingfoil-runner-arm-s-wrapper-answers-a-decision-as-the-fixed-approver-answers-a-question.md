---
id: task-191-fix-bug-063-the-wingfoil-runner-arm-s-wrapper-answers-a-decision-as-the-fixed-approver-answers-a-question
type: task
title: "Fix bug-063: the wingfoil-runner arm's wrapper answers a decision as the fixed approver answers a question"
status: in-progress
release: v0.4
wave: W21
features: [F2.8]
acceptance: []
requirements: [REQ-RUN-22, REQ-FMT-06]
fixes: [bug-063-the-wingfoil-runner-arm-s-gate-wrapper-fails-the-run-at-the-first-decision-notice-an-agent-opens]
tags: ["bug","wingfoil-runner-arm","v0.4"]
---

## Context

[bug-063](../bug/bug-063-the-wingfoil-runner-arm-s-gate-wrapper-fails-the-run-at-the-first-decision-notice-an-agent-opens.md):
in task-187's dry run (`results/dry-runs/264`), `kanban-delivery.deliver` asked a decision (N-002 of the run's
notices) and `arms/wingfoil-runner/gate-wrapper.mjs`, which rules gates only, left it to the caller and exited 3, so
the run failed at request 1. In the wingfoil arm (step A) the fixed approver answers a session that asks a question
with its policy's fixed reply (`src/core/approver.ts`, `REPLIES.question`: "No further input is available. Make the
most reasonable choice, record it, and proceed."), within the policy's cap. The two arms are not measured under the
same approver. The runner already offers what is needed: `waitingItems` gives a decision the runner opened and signed
(`verified: true`) a `gate.mjs --container … --reason` command, and `gate.mjs` rules decisions (runner 1.2.11, the
arm's pin). W21, after task-187; approved by the approver on 2026-12-08. bug-062 (the build phase prompted as a
checkpoint) is the runner's, not this task's: a run of S1 may still fail at build until it is fixed.

**Done** means: a step-B run's verified decision is answered by the fixed approver's question reply of the pinned
policy and recorded as an intervention, so a decision no longer ends the run by itself; what the wrapper still leaves
to the caller is named and tested.

## Acceptance criteria

1. Red first: `planRulings` on a waiting.json with a verified `decision` item rules it with its own argv and cwd, the
   ruling being the pinned policy's question reply, and leaves nothing to the caller for it.
2. Red first: a decision that is not verified, and a `blocked` (or any other kind of) notice, are still left to the
   caller with why, and the wrapper still exits 3 for them (characterization of today's behaviour for those kinds).
3. Red first: the Benchmark's campaign runner records each decision the wrapper ruled as an intervention of kind
   `question` with its reply, beside the gates' `approval` interventions (REQ-FMT-06, as amended in 1.67), and counts
   it against the policy's `maxInterventions` per step as step A does; past the cap the wrapper leaves the decision to
   the caller (exit 3), so a run cannot loop on questions.
4. The wrapper's policy is the campaign's pinned `approver_policy` (v5 today), passed to the wrapper rather than
   copied into it, so a change of policy text cannot drift between the arms (a test proves both arms read the same
   reply).
5. Docs: REQ-RUN-22's frame and the method page say the step-B arm's wrapper answers gates and verified decisions
   (each with its reply) and leaves the rest to the caller; the arm's digest changes, which the notes record.
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites (the runner's live check
   before the review); an independent review (dl-020). No real-agent run: a new dry run is a separate consent
   (dl-022).

## Design

`planRulings` gains one branch: an item with `kind === 'decision'`, `verified === true` and an `argv` is ruled like a
gate, with the reply of the pinned policy as its last argument (approve, never `--reject`). The reply comes from
`approverPolicy(version).replies.question` through the arm's existing hand-off from the campaign runner to the
container (an argument or environment variable of the wrapper, named in the notes), not from a string in the wrapper.
The wrapper reports what it ruled (gates and decisions, with their kinds) so the campaign runner can record each as an
intervention (`approval` for a gate, `question` for a decision) and apply the per-step cap. Everything else keeps
today's path: an unverified notice, a block, an element notice, or a decision past the cap is left to the caller,
and the run stops with exit 3.

Out of scope: bug-062 (the runner's prompt for a phase without actions) and bug-064 (`memory show` in the runner's
allowlist), both in the runner's files; scoring rules for a run that stops at a block.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

### Start (2026-12-08, developer)

Classification of the acceptance criteria (directive `testing`), from the code on `main` at `3d239a6d`:

| AC | Class | What establishes it |
|----|-------|---------------------|
| 1 | red-first | `planRulings` leaves every item that is not a `gate` (`arms/wingfoil-runner/gate-wrapper.mjs`). |
| 2 | characterization | An unverified decision and a `block` are left, and the wrapper exits 3, today. Only a new `why` text for an unverified decision would be red first. |
| 3 | red-first | `src/runner/workflow-run.ts` records every ruling as `approval` and applies no per-step cap. The gates' `approval` records are characterization. |
| 4 | red-first | Neither `gate-wrapper.mjs` nor `workflow-run.ts` reads the approver policy. |
| 5 | documentation | No behaviour of its own; no red test is made up for it. The docs tests check it. |
| 6 | checks | No behaviour of its own. |

The Design stands as approved, and `fixes` already names bug-063. Branch `task/<id>` and its worktree were already
open when this step began.

For the build, from reading the code (nothing was run):

- **The cap's count.** Step A compares all of a step's interventions, approvals and questions alike, with
  `maxInterventions` (`src/runner/run.ts`, the approver's loop; 3 in `src/core/approver.ts`). AC 3's "as step A does"
  is read the same way: a request's gate approvals count too, and past the cap only a decision is left to the caller,
  a gate being ruled as today. So a request that has already had three gates approved gets no decision answered. How
  many gates a request of S1 has was not checked.
- **The hand-off.** `workflow-run.ts` calls the wrapper with `waiting.json` as its only argument, and
  `WorkflowContext.pins` does not carry `approver_policy`; `run.ts` has already resolved the policy when it calls
  `executeWorkflow`.
- **The report.** `rulings()` in `workflow-run.ts` reads the `wrapper: ruling <id>: …` lines, which name no kind.

`wingfoil` commands (0.3.2, `6de2e13c`):

- `workflow next plan-006-release-v0.4`: declared, the next step. Observed: it names task-171's `real-agent-check`
  (optional, retired by dl-044) as the next step, and lists this task's `start` under "also ready".
- `memory submit <this task>`: declared, backlog → in-progress. Observed: the same, in commit `e5804f3c`.
