---
id: dl-044-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired-through-one-task
type: decision-log
title: "Runner-1.2.13, the Claude adapters on stream-json, the context files, the runner's full suites and the real-agent check retired, through one task"
status: approved
tags: ["governance","runner","v0.4"]
---

## Context

The external workflow runner runs this repository's work items on line `trunk`, at runner-1.2.11 since task-183.
On 2026-12-03 the runner's coordination session sent the findings of its analysis of the 1.2.11 journal (2 and 3
December, UI and this repository). The approver chose on the same day what changes here.
[plan-010](../../plans/plan-010-governance-evolution-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired.md) assesses each item.

In short:
- The Claude adapters launch `--output-format json`. So the journal has no tools, MCP calls or commands for any Claude
  step. plan-008 and dl-041 deferred the move "to a later task" that was never filed.
- The checkout has no `CLAUDE.md`, `AGENTS.md` or `.mcp.json`. The project's rules reach an agent only through the
  prompt.
- Four of fourteen decisions exist only to ask for `scripts/full-suites.sh`, which no runner role may run (N-088).
- The approver once submitted an element by hand after a review (2026-11-24, runner-1.2.2).
- runner-1.2.13 is tagged and was tried here on a disposable clone: patch, digest, manifest, tests and doctor are all
  ok.
- The real-agent check opens one gate after every done task. Nine are open, each closed in bulk at a wave's end.

## Options

1. **One task, built in a session, carrying the six items below.** This is the approver's choice of 2026-12-03.
2. **One task per item.** Each would go through review, the full suites and the gates on its own, with the line
   stopped six times for files no runner role may write.
3. **Only the adapters and the runner's version now, the rest later.** The decisions that only ask for the full
   suites, and the real-agent-check gates, would go on for another wave.

## Proposal

Option 1, one task, with six items:

1. **The Claude adapters on `stream-json`.** In `.wingfoil/agents/custom/claude-opus.yaml` and `claude-sonnet.yaml`,
   `launch.headless` takes:
   - `--output-format stream-json --verbose`;
   - `output: none`;
   - `usage.from: none`.

   This is the form of the runner's example adapters and of UI's `governance-evolution-18`. The runner's RESULT line
   and the weighted tokens are read from the final `result` event as before.
2. **The context files at the root.**
   - `AGENTS.md`: the entry point for any agent CLI. It names the repository, where the rules are, the pinned CLI,
     the checks before a commit and what an agent never does.
   - `CLAUDE.md`: imports it.
   - `.mcp.json`: the pinned `wingfoil` MCP server.

   None of them reaches a campaign's agent, whose container mounts only its run's workspace.
3. **The full suites run by the runner.** One `live_checks` entry in `config/runner.yaml`, before every
   `work-item.review` step: `scripts/full-suites.sh` on the worktree's own branch, niced as the script is.
   - The reviewer reads the outcome in its prompt and names the log in the Review notes. A red stage is a finding.
   - `full-suites-gate.sh` stays as it is.
   - The review phase's description and the code-review directive say who runs the suites.
   - The trunk checkout gets the git-ignored `config/siblings.local.yaml` the script reads, never committed.
4. **The element submitted by the runner after an accepted review: already in place.** runner-1.2.4 added it
   (`lib.runnerSubmits`), and it did so twice on 2026-12-03. Nothing changes; this item records it.
5. **runner-1.2.13.** `patches/from-1.2.11-to-1.2.13.patch` applied to `scripts/runner/`. The digest is
   `sha256:b0b14038b148f9649201f1c5226bd6bfbfaa2e54375a5cb3136dbc72c42a90ec`. No configuration key changes.
6. **The real-agent check retired.**
   - `work-item.real-agent-check` stays declared, so that plan-006's 16 records for it stay evidence: deleting it
     makes `governance-valid` refuse (`W_PROVENANCE_ORPHAN`).
   - It loses `approval: { by_role: approver }`, its description says it is retired by this decision, and nothing
     launches it.
   - Its `launch.manual` entry and `real-agent-check@` in `loop.ignore_notices` go.
   - The runner then passes it over, as an optional step `launch.optional` does not name. It also closes the open
     real-agent-check gates.
   - Real-agent campaigns stay as dl-022 made them, outside the release cycle.
   - **A real-agent run during delivery** is a dl-022 campaign. The release's plan decides it, the approver
     consents with a model and a ceiling first, and it is a line of the release's ledger
     (`docs/calibration/<version>-ledger.md`). So dl-006's four gaps stay closed: the run is declared, it is
     told apart from calibration, its consent has a fixed place, and its spend has one ledger.

`test/unit/docs/runner-config.test.ts` pins the new keys and drops the old ones (red first). The full suites run on
the task's branch. After the push, the home is updated, and `--doctor` and a dry run are checked.

## Consequences

- **The journal.**
  - It shows every Claude step's tools, MCP calls and commands.
  - `stream.jsonl` holds every event (`journal.stream: full`, 0600, outside every repository).
- **The reviewer.** It works with the full suites' outcome in hand. The decisions that only asked for them stop.
- **The machine.**
  - The full suites run before every review round, at any hour the loop runs: about 10 minutes each on an idle
    machine.
  - This replaces, for the runner's line, the earlier rule that they run on demand only.
- **The notices.** No more real-agent-check gates. The nine open ones close without a ruling. A wave's end needs no
  bulk close.
- **The agents' context.** The runner's agents and the sessions that work in this repository read `AGENTS.md` and
  `CLAUDE.md`. The rules they state must be kept in step with the directives: they summarize the rules and point to
  them, they do not replace them.
- **Later updates.** A later runner update still goes through `governance-evolution` and one task.
