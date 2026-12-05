---
id: task-189-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired-dl-044
type: task
title: "Runner-1.2.13, the Claude adapters on stream-json, the context files, the runner's full suites and the real-agent check retired (dl-044)"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of [plan-010](../../plans/plan-010-governance-evolution-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired.md), which carries
[dl-044](../decision-log/dl-044-runner-1.2.13-the-claude-adapters-on-stream-json-the-context-files-the-runner-s-full-suites-and-the-real-agent-check-retired-through-one-task.md). The approver chose its six items on 2026-12-03, from the runner coordination
session's analysis of the 1.2.11 journal.

Every file it changes is outside every runner role's allowlist, so it is built in a session, like task-183 and
task-188. The line is stopped between two steps for the merge and the home's update.

**Done** means:
- the home runs runner-1.2.13;
- its doctor answers `ok`;
- the first review step after the restart has its live check in the journal;
- the first Claude step shows its tools;
- no real-agent-check gate is open.

## Acceptance criteria

1. **stream-json.**
   - `claude-opus.yaml` and `claude-sonnet.yaml` launch `launch.headless` with `--output-format stream-json
     --verbose`, `output: none` and `usage.from: none`. The interactive profile is unchanged.
   - `npx --no-install wingfoil agent list` accepts both adapters.
   - The config test pins the headless form (red first).
2. **The context files.** `AGENTS.md`, `CLAUDE.md` (which imports `AGENTS.md`) and `.mcp.json` at the root.
   - `AGENTS.md` is short and points to the rules rather than restating them: the directives, `.wingfoil/dna.yaml`,
     `docs/memory/`.
   - It names the pinned CLI (`npx --no-install wingfoil`), the checks before a commit, and what an agent never does.
   - `.mcp.json` launches `node node_modules/wingfoil/dist/cli.js mcp`.
   - The three files name no private project and no machine path.
   - A test checks that they exist and that `.mcp.json` names only the pinned package (red first).
3. **live_checks.** `config/runner.yaml` has one `live_checks` entry:
   - steps `[work-item.review]`;
   - command `scripts/full-suites.sh` on the worktree's own branch;
   - nothing machine-specific.

   The config test pins it (red first). The review phase's description in `.wingfoil/workflows/custom/work-item.yaml`
   and the code-review directive's rule 5 say that the runner runs the suites before each round, and that the reviewer
   reads the outcome and names the log. The trunk checkout's git-ignored `config/siblings.local.yaml` is written
   (outside the branch; recorded in the notes).
4. **The runner's submit after review.** No change. The Execution notes cite `lib.runnerSubmits` and the two submits
   of 2026-12-03 (task-173, task-185).
5. **runner-1.2.13.**
   - `patches/from-1.2.11-to-1.2.13.patch` (runner commit 57a4c1d) is applied to `scripts/runner/`.
   - `node scripts/runner/manifest.mjs --check --digest sha256:b0b14038b148f9649201f1c5226bd6bfbfaa2e54375a5cb3136dbc72c42a90ec`
     answers ok.
   - `node --test scripts/runner/runner.test.mjs` is green.
   - The config test's version mentions follow.
6. **real-agent-check retired.**
   - `work-item.real-agent-check` keeps its name, role and `optional: true`, and loses `approval`. Its description
     says it is retired by dl-044 and never launched.
   - The done phase drops its "real-agent half" sentence.
   - `config/runner.yaml` drops `launch.manual`'s entry and `real-agent-check@` from `loop.ignore_notices`, with their
     comments.
   - The config test's `MANUAL_ONLY` and `ignore_notices` pins follow (red first).
   - `node scripts/checks/governance-valid.mjs` is ok.
7. **The full suites are green on the branch at its final HEAD,** and the log is named in the Review notes.
8. **After the merge and the push** (observation, recorded in the notes; the home's update is the approver's):
   - the home's runner doctor answers `ok` at 1.2.13;
   - the dry run proposes no real-agent-check step;
   - the open real-agent-check gates close on the first run;
   - the first review step's journal entry has its live check;
   - the first Claude step shows its tools.

## Design

- **Order of the commits.** Each item has its red test first, then the change. The runner patch comes first, so that
  the later steps run on 1.2.13.
- **The live check's command.** `[bash, -c, 'exec scripts/full-suites.sh "$(git branch --show-current)"']`. The runner
  runs it with the task's worktree as its directory, and the script finds the worktree by its branch. The command
  has no machine path. The WingFoil clone comes from the main checkout's git-ignored `config/siblings.local.yaml`
  (task-179).
- **The adapters.** Only `launch.headless` changes. The comment says why: the journal counts events only from a
  stream (runner-1.2.13, `lib.EVENT_STREAMS`).
- **real-agent-check.** The phase stays the last of `work-item.yaml`, so that plan-006's records keep naming a declared
  step.
- **The context files.** They summarize and point. A rule stated in them is the directive's, cited by name, so that
  the two do not drift apart.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
