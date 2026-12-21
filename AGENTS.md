# AGENTS.md — working in this repository

This file is for an agent that **works on** the WingFoil Benchmark: its code, its documents, its Memory. An agent that
only **reads** the benchmark's results starts from [llms.txt](llms.txt) instead.

The benchmark measures where a harness for AI coding agents makes a difference ([README.md](README.md)). The
repository is itself governed by WingFoil (`.wingfoil/`). This file points to the rules and does not restate them:
where it and a directive differ, the directive holds (dl-044).

## Where the rules are

- **The project's DNA:** `.wingfoil/dna.yaml` (team, roles, paths) and `.wingfoil/workflows.yaml` (the workflows).
- **The directives:** `.wingfoil/directives/` — `built-in/` from the published packs, `custom/` this repository's own
  (`code-review`, `multi-session`, `wingfoil-cli`). Read the ones your step names.
- **The Memory:** `docs/memory/` (tasks, bugs, decision-logs, releases) and `docs/plans/`. A task's Context, Acceptance
  criteria and Design say what to build; its notes say what happened.
- **The differences from the packs:** [docs/pack-deviations.md](docs/pack-deviations.md).
- **The experiment's rules:** [docs/01_vision/09_experiment-design.md](docs/01_vision/09_experiment-design.md) and
  `docs/02_specification/`.

## The pinned WingFoil CLI

Run the version `package.json` pins, never a global `wingfoil`: `npm run -s wingfoil -- <command>` or
`npx --no-install wingfoil <command>` (directive `wingfoil-cli`). Every governance change goes through a CLI verb when
one exists. `.mcp.json` starts the same pinned build as an MCP server.

## Before a commit

- `npx --no-install prettier --write` on every file you changed, then `npm run -s typecheck`. A red you did not cause (on `main`
  before your change) goes in the task's notes, not around it.
- The tests your change touches, at the lowest priority: `nice -n 19 npx --no-install vitest run <files> --maxWorkers=2`.
- `bash scripts/pre-review.sh main` before a review round.
- The full suites (`scripts/full-suites.sh`) are heavy. On the runner's line the CI runs them (`.github/workflows/ci.yml`)
  and the runner waits for it before each review step, so an agent does not start them.
- **The signature** (dl-048): in a session the approver is the author, and the message's last paragraph holds one pair,
  `Co-Authored-By: Claude Code <the address of the Claude Code entry in .wingfoil/dna.yaml>` and
  `AI-Model: <the model id you report>`. Read the address from `dna.yaml`, never from memory. An approval (approve,
  reject, amend, a `workflow:` record, a gate's decision) carries no pair. Never amend a commit to add a pair, and never
  set `git config user.*` or a `GIT_AUTHOR_*` prefix.
- What a session may run is in `.claude/settings.json` (tracked: the common base of the software projects and this
  repository's extras); `.claude/settings.local.json` holds only this machine's paths.

## What an agent never does

- Never pushes, and never approves, rejects or amends an element: those are the approver's.
- Never edits a file outside its role's scope, or a test that the red step wrote (the check
  `scripts/checks/red-tests-untouched.mjs` refuses it).
- Never writes a machine path, a home folder or a credential into a tracked file.
- Never runs a real-agent campaign or anything that spends without the approver's consent and ceiling (dl-022).
- Never works around a WingFoil behaviour silently: it goes in the task's notes and in directive `wingfoil-cli`.
