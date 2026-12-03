---
id: plan-010-governance-evolution-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired
type: plan
title: "governance-evolution — runner-1.2.13, the Claude adapters on stream-json, the context files, the runner's full suites and the real-agent check retired"
status: active
workflow: governance-evolution
phase: assess
tags: ["governance","runner","v0.4"]
---

## Context

This is the fourth `governance-evolution` run of this repository, after
[plan-007](plan-007-governance-evolution-runner-1.2.6.md), [plan-008](plan-008-governance-evolution-runner-1.2.11.md) and
[plan-009](plan-009-runner-weekly-token-budget-30m.md). It changes how the external workflow runner works on this
repository, in one round.

On 2026-12-03 the runner's coordination session sent the findings of its analysis of runner-1.2.11's journal, for UI
and this repository, 2 and 3 December. The approver chose on the same day what this run carries:
- the Claude adapters on `stream-json`;
- the context files at the checkout's root;
- the full suites run by the runner, through `live_checks`;
- the element submitted by the runner after an accepted review;
- the move to runner-1.2.13, the last version announced;
- the removal of the real-agent check.

### Assessment

**1. The Claude adapters on `stream-json`.**
- **Today.** `.wingfoil/agents/custom/claude-opus.yaml` and `claude-sonnet.yaml` launch `launch.headless` with
  `--output-format json`, `output: json` and `usage.from: output`. That output carries only the final result.
- **What it costs.** For every Claude step, the journal (`journal.mjs`) has no tools, MCP calls or commands. Of the
  denials, only the tool's name shows. A halted or denied step has no evidence of what it ran.
- **Deferred, never filed.** [plan-008](plan-008-governance-evolution-runner-1.2.11.md) and dl-041 leave the move "for
  a later task". That task was never filed.
- **The model.** UI's `governance-evolution-18` plan (2026-12-02) and the runner's example adapters since 1.2.10 use:
  - `--output-format stream-json --verbose`;
  - `launch.headless.output: none`;
  - `usage.from: none`.
- **What the runner reads.** `parseOutput` reads the final `result` event for one JSON object and for JSON lines
  alike. So the RESULT line and the weighted tokens counted against `weekly_token_budget` do not change.
  `streamSummary` then counts the tools from the events (`claude-stream`, `lib.EVENT_STREAMS` in 1.2.13).
- **What WingFoil reads.** WingFoil 0.3.2's schema allows `output: json | none` and `usage.from: output | lookup |
  none`. `agent execute` never runs the headless profile on this repository, so nothing WingFoil records is lost.
- **Security.** Nothing is added to an agent's reach, and `--verbose` grants no permission. The journal keeps more.
  This repository runs the default `journal.stream: full`, so a step's `stream.jsonl` now holds every event: tool
  inputs and results, not only the final object. Its `run.json` gains the tool and MCP names, the command lines and
  the tool errors. The files stay 0600 in the 0700 state folder outside every repository. dl-041 accepted that
  `full` "holds whatever an agent read or printed", and the transcript already held it.

**2. The context files at the root.**
- **Today.** The trunk checkout has no `CLAUDE.md`, `AGENTS.md` or `.mcp.json` at its root, and never had (git log).
  dl-038 and dl-041 say "nothing in `AGENTS.md`" in a generic sense.
- **In the journal.** `context.files` is empty in every step. The project's rules reach an agent only through the
  prompt, and MCP only through `--mcp-config`. UI has all three files.
- **The change.**
  - `AGENTS.md`: the entry point for any agent CLI. It says what the repository is and where the rules are
    (`.wingfoil/dna.yaml`, the directives, `docs/memory/`). It also gives the pinned CLI
    (`npx --no-install wingfoil`), the checks before a commit (prettier on every changed file, `tsc`, targeted tests,
    niced) and what an agent never does (push, approve, reject, amend).
  - `CLAUDE.md`: imports `AGENTS.md` and adds only what is Claude Code's.
  - `.mcp.json`: the `wingfoil` server from the pinned package (`node node_modules/wingfoil/dist/cli.js mcp`), as UI
    has it.
- **The arms do not see them.** A campaign's agent runs in a container whose only bind mount is that run's workspace
  (`src/runner/run.ts`). The leak scan (`src/scenario/leak-scan.ts`) refuses `CLAUDE.md`, `AGENTS.md` and `.mcp.json`
  in a scenario's seed and prompts. The root files of this repository reach the runner's agents and the sessions
  that work here, not the benchmark's subjects.
- **Public text.** The files are public. They name no private project and no machine path: the anonymity check runs
  before the push.

**3. The full suites run by the runner (`live_checks`).**
- **Today.** Four of the fourteen decisions in the journal exist only to say "run `scripts/full-suites.sh`" (N-088 is
  the latest). Rule 5 of the code-review directive wants a green line at the commit the suites ran on
  (`scripts/full-suites-gate.sh`), and no runner role may run the suites.
- **What runner-1.2.11 offers.** `live_checks` in `config/runner.yaml` names commands the runner runs outside every
  sandbox, in the task's worktree, just before the steps named:
  - it runs each command once, with a time limit of `limits.step_timeout_minutes` (45);
  - the outcome (passed, or failed with the last 20 lines) is written in the step's prompt;
  - it does not hold the step back.
- **The change.** One live check, before every `work-item.review` step:
  - the command: `scripts/full-suites.sh` on the worktree's own branch, niced, as the script already is (vitest with
    2 workers, idle I/O priority);
  - the reviewer reads the outcome in its prompt and names the log in the Review notes;
  - a red stage is a finding;
  - `full-suites-gate.sh`, run by the check after the suites, is green on the commit the review reads; the round's
    notes commit comes after it and changes no code.
- **What it needs on the machine.** `scripts/full-suites.sh` takes the WingFoil clone from `BENCH_WINGFOIL_REPO` or
  from the git-ignored `config/siblings.local.yaml` of the main checkout. For a runner worktree, that is the trunk
  checkout, which has none today. The apply writes it there. It is git-ignored and names a machine path, so it is
  never committed.
- **What it costs.** A green run took 9 to 12 minutes on an idle machine in W49. It now runs before every review round,
  at any hour the loop runs. This is the approver's choice over the earlier rule "full suites on demand only".
  The script's lock makes a second run wait for nothing: a hand run at the same time leaves the live check without a
  line, and the reviewer then reports it.

**4. The element submitted by the runner after an accepted review.**
- **Already in place.** Since runner-1.2.4 (`lib.runnerSubmits`), the runner submits the element after a reviewer
  step completes, when the step declares `memory.submit` and the element is where the step found it. On 2026-12-03 it
  did so for task-173 (09:07) and task-185 (15:53).
- **The hand submit of 2026-11-24** happened on runner-1.2.2, before that rule.
- **Nothing changes.** The task only records this in the decision-log.

**5. runner-1.2.13.**
- **What it fixes over 1.2.11.**
  - The journal counts tools and MCP only from an event stream (`lib.EVENT_STREAMS`).
  - The `--stop-on-notice` warning, with a test.
  - `--doctor` says what it refuses in a remote URL.
  - The time order of `journal.mjs`.
  - A loop that stops as soon as a notice opens, not one step later.
- **What it does not change.** No configuration key and no adapter changed over 1.2.11.
- **Tried here on 2026-12-03,** on a disposable clone of the runner home, from tag `runner-1.2.13` with
  `patches/from-1.2.11-to-1.2.13.patch` (57a4c1d):
  - the patch applies;
  - the digest `sha256:b0b14038…90ec` matches, and the manifest equals the tag's;
  - 144 runner tests pass, 1 skipped;
  - `--doctor` is ok, and the dry run is correct.
- **The change.** The patch in `scripts/runner/`, as for task-183, and the config test's mentions of the version.

**6. The removal of the real-agent check.**
- **Today.** `work-item.real-agent-check` is the last, optional phase of `.wingfoil/workflows/custom/work-item.yaml`,
  with `approval: { by_role: approver }`. The runner opens one gate for it after every done task. There are nine open
  today (N-042 … N-087). They are kept out of the loop's stop by `loop.ignore_notices: [real-agent-check@]`, and they
  are closed in bulk at a wave's end. `launch.manual` guards it a second time.
- **Why the phase cannot simply be deleted.** A probe on a clone: with the phase removed, the 16 records plan-006
  already holds for it name a step the registry does not declare (`W_PROVENANCE_ORPHAN`), and
  `scripts/checks/governance-valid.mjs` refuses.
- **What removes it in practice.** The phase stays declared, so those records stay evidence. It loses its `approval`,
  its description says it is retired by the decision-log, and nothing launches it. With the same probe,
  `governance-valid` is ok. The runner then:
  - passes it over: it is optional and not named in `launch.optional`;
  - opens no gate for it;
  - closes the open real-agent-check gates itself, since they no longer wait for the approver.
- **Also removed.**
  - its `launch.manual` entry;
  - `real-agent-check@` from `loop.ignore_notices`;
  - the "real-agent half" sentence in the done phase.

  The config test follows.
- **What stays.** Real-agent campaigns stay what dl-022 made them: runs outside the release cycle, composed from
  presets, with the approver's consent and ceiling. Only the per-task phase goes. dl-006 (2026-09-25) declared the
  check to close four gaps of delivery's real-agent runs: not deducible, taken for calibration, consent with no
  fixed place, no ledger. They stay closed: a real-agent run during delivery is a dl-022 campaign that the
  release's plan decides, with the approver's consent and ceiling first and a line in the release's ledger
  (`docs/calibration/<version>-ledger.md`).

**Who carries it.** Every file above is outside every runner role's allowlist (`config/runner.yaml`, `.wingfoil/`,
`scripts/runner/`, the root). So one task is built in a session, as task-183 and task-188 were. The line is stopped
between two steps for the apply.

## Steps

| # | Phase | Role | Produces |
| --- | --- | --- | --- |
| 1 | assess | facilitator | this assessment |
| 2 | propose | facilitator | a decision-log carrying items 1 to 6 through one task |
| 3 | approve | approver | the ruling on the decision-log; a reject goes back to step 2 |
| 4 | apply | facilitator | the task, built in a session: the six items, the config test, the full suites, the home's update and doctor |

## Handoff

- **The approver:**
  - the decision-log's ruling;
  - the task's triage, review and approve gates;
  - stopping the line between two steps for the apply;
  - the push, and the home's update after the merge;
  - the loop's restart.
- **The agent alone:**
  - the assessment and the decision-log;
  - the task's build on a task branch;
  - the trunk's git-ignored `config/siblings.local.yaml`.
- **Done when:**
  - `origin/main` has the six items;
  - the full suites are green;
  - from the home, the runner's doctor answers `ok` at 1.2.13;
  - the first review step after the restart shows its live check in the journal, and the first Claude step shows its
    tools.
