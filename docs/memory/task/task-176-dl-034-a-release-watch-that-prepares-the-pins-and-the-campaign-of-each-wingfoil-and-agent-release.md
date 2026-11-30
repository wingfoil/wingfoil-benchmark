---
id: task-176-dl-034-a-release-watch-that-prepares-the-pins-and-the-campaign-of-each-wingfoil-and-agent-release
type: task
title: "dl-034: a release watch that prepares the pins and the campaign of each WingFoil and agent release"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-02, REQ-RUN-16]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["pins","release-watch","dl-034","v0.4"]
---

## Context

[dl-034](../decision-log/dl-034-a-release-watch-wingfoil-s-and-the-agents-releases-update-the-pins-and-prepare-a-campaign-per-release.md), approved (option 3); placed in v0.4's W21 by the approver (2026-11-23), next to G:
a scheduled check, at most daily, of `wingfoil` (npm and the clone's tags), `@anthropic-ai/claude-code` and
`@openai/codex`, which opens a branch (never main) moving the managing CLI and preparing the measured pins and the
campaign the release calls for. Its open points (a partial campaign's scenarios; an agent's minor release; where the
watch runs) are put to the approver first.

**Done** means: a new release of a watched tool yields a branch with what dl-034 lists, and nothing is spent.

## Acceptance criteria

1. The approver's answers to dl-034's open points, recorded before the Design.
2. Red first: given a registry fixture with a newer release, the watch prepares the branch with the managing CLI's
   move, the measured pins for the next release, the drafted campaign (full for a major, partial for a minor) and its
   dry runs' upper bounds; with no newer release it writes nothing.
3. The watch never writes to main and never starts a real-agent session.
4. The requirements gain the watch; the `wingfoil-cli` directive's rule 8 names it.
5. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

### The approver's answers (N-054), recorded first (criterion 1)

dl-034's open points, answered as proposed:

1. **A partial campaign runs S1 and S2.**
2. **An agent's minor release yields dry runs and their upper bounds only, no campaign;** an agent's major gets the
   full campaign. A WingFoil minor stays a partial campaign on the arms it touches (dl-034 point 4).
3. **The watch runs as a scheduled local job on the runner's host,** installed disabled until the approver enables
   it, writing nothing to main and spending nothing.

### What the watch is

`scripts/release-watch.mjs`, a script with its logic in `src/release-watch/` (pure functions, tested), run by a
scheduled local job (a systemd user timer or cron entry whose unit file is committed under `scripts/release-watch/`
and **not enabled** by any command of this repository; the approver enables it).

**Inputs, all injected** (so tests run on fixtures, with no network): a registry reader (`npm view <pkg> versions
--json` for `wingfoil`, `@anthropic-ai/claude-code`, `@openai/codex`), the WingFoil clone's tags (located by the
local setting task-179 added, never by a folder name), the current pins (`package.json`, the arms' and profiles'
pins, the `v0-N-reference` campaign files), and a state file (`.release-watch/state.json`, git-ignored: the last
version seen per tool and the last run's time, so that it runs at most daily).

**Classification** (a pure function, `classify(pinned, latest)` → `none | patch | minor | major`): WingFoil's `X.Y`
changing is a major, `X.Y.Z` a patch (dl-034 point 4's "minor"); an agent's major is a major, any other newer
release an agent minor. Pre-releases are ignored. With no newer release the watch exits 0 and writes nothing (no
branch, no state change other than the check's time).

**Output, per newer release, one branch** `release-watch/<tool>-<version>` cut from main (never main itself; the
watch refuses when it finds itself on main with a write pending, and its git calls name no ref on main to move):

- *WingFoil, any release:* the managing CLI's move (`package.json`, lockfile), the `--version` and `--dry-run`
  checks' output, the directive's re-check list and the sync's output (task-152's criterion 1), as a record file
  `docs/release-watch/<tool>-<version>.md` naming the release, the changelog read (the tag range's log), and what was
  **not** moved and why (dl-034 point 5).
- *WingFoil major or minor, the measured pins for the next release:* profiles and campaign files with the new pin,
  the admission entry's draft, the arm's manual diff, the configurations to re-run (REQ-RUN-20), the agent image.
  Drafted, not landed: they sit on the branch for the next release's start.
- *The drafted campaign:* a WingFoil major or an agent major, **full** (extending the reference preset, dl-022:
  every arm on S1, S2, S3, S8); a WingFoil patch, **partial** (`wingfoil`, `wingfoil-configured`, their docs
  controls, `baseline` as reference, on **S1 and S2**); an agent minor, **none**, only dry-run profiles.
- *Dry runs' upper bounds:* the dry-run profile and campaign files for each draft, with the upper bound read by the
  existing estimate path (`dry-run-reading.mjs`'s reading); the watch never runs a dry run that starts a real
  agent: it **prepares** the files and prints the command the approver's consent will run.

**Never spends, never touches main:** the watch has no `--allow-spending` path, imports no agent runner and refuses
to start when a credential variable of an agent is in its environment (REQ-NFR-01); a test asserts that no module of
`src/release-watch/` imports the runner's session code, and another that main's ref is unchanged after a run.

### Tests, red first (criterion 2 and 3)

`test/release-watch/`: (1) classification table; (2) a registry fixture with a newer WingFoil patch → a branch
with the CLI move, the pins' draft, a partial campaign on S1 and S2, the upper bounds; (3) a WingFoil major → full
campaign; (4) an agent minor → dry runs and bounds, no campaign; an agent major → full; (5) no newer release → no
branch, no file written; (6) main's ref unchanged, no spending flag, no credential accepted; (7) at-most-daily via
the state file; (8) the record file names the release, the changelog and what was not moved.

### Requirements and directive (criterion 4)

A new REQ (REQ-RUN-… the next free one, or REQ-NFR-… as the requirements file's numbering asks) states the watch,
with a row in the traceability matrix; `wingfoil-cli` directive's rule 8 names it. Both through a requirements
amendment (version bump per doc-versioning) in the commit that adds the watch.

### Order of work

Red tests and fixtures → classify and state → branch preparation (CLI move, record) → pins and campaign drafts →
timer unit (disabled) → requirement, traceability and directive → `scripts/pre-review.sh main`, docs and traceability
tests; the full suites on the approver's go; independent review (dl-020).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- **Build (branch commits):** red tests `test/release-watch/release-watch.test.ts` first (a separate commit), then
  `src/release-watch/` (`version.ts` classify and latestStable, `plan.ts` the drafts and bounds, `run.ts` the watch with
  every input injected), `scripts/release-watch.mjs` (wires the registry, git and state; imports `dist/`), the unit files
  `scripts/release-watch/release-watch.{service,timer}` (committed, enabled by nothing), `.release-watch/` git-ignored,
  REQ-RUN-23 (requirements 1.62), traceability 1.10, `wingfoil-cli` directive 1.4 (rule 8). `eslint/module-boundaries.js`
  gains the module `release-watch` with no allowed import, which is what the "never reaches the runner" test relies on.
  `scripts/pre-review.sh main` green (markdown, prettier, eslint, tsc, tests, related tests); 60 tests in
  `test/release-watch` and `test/unit/architecture` pass.
- **Deviations, stated plainly:** (1) the upper bounds are computed from the caps (arms x scenarios x repetitions x
  `run_cost_eur`, plus the review loop's cap for a full campaign), not by `dry-run-reading.mjs`, which reads dry runs
  that exist only after the approver's consent; the record says so and names `bench campaign estimate` as the pricing.
  (2) The record lists `package-lock.json`, the `--version` and `--dry-run` checks, the sync, the arm digests, the
  admission entry, the arm manual diff, the REQ-RUN-20 configurations and the agent image as **not moved**, with why:
  each needs the installed release, the registry or a build. (3) The partial draft extends `presets/harness-vs-docs.yaml`
  and overrides its lists; whether the campaign loader accepts it as written is checked by `bench campaign estimate` on
  the approver's side, not here (no real-registry run was made). (4) The script itself (`release-watch.mjs`, git and npm
  wiring) has no automated test: its logic is the tested `runWatch`.
- **Review round 1 (park of 2026-11-30), four classes fixed:** (1) *wrong base:* `TOOLS` gives each tool its base
  campaign (WingFoil and Claude Code: `presets/reference.yaml`; Codex: `presets/baseline-across-agents.yaml` with
  `codex-baseline.yaml`'s agent and models); pins, models, effort, digests and the review loop are read from it, and a
  test asserts the Codex drafts name no Claude model (the red amendment: the test that expected a Codex draft to extend
  the Claude reference now expects the cross-agent preset). (2) *drafts never loaded:* the tests lay every draft in a
  clone of the repository and run `loadCampaign` and `checkCampaign`. They found two more defects, now fixed: drafts in
  `campaigns/drafts/` (the loader wants the file directly in `campaigns/`; now `campaigns/release-watch-*`) and a
  partial draft that could not narrow the scenarios (it extends `presets/repetitions.yaml`, which sets none). A
  WingFoil draft is still refused for the register's assessment of the new pin and the configured arms' records: both
  are what the record lists as drafted at the next release's start, and the test allows exactly those two. The
  acceptance test over `campaigns/*.yaml` skips `release-watch-*` drafts. (3) *one selection:* `selectionFor` gives one
  `{arms, scenarios}` per shape; the profile, the upper bounds, the campaign and the commands read it, and a test
  asserts they agree (an agent minor is one dry run, `baseline` on S1; the bound includes the review loop and the model
  slices where the base has them). (4) *inputs from the working tree:* the pins, presets and `package.json` come
  through `readMain` (`git show main:<path>`), and `isClean` makes the watch refuse a checkout with uncommitted
  changes, which `git switch -c` would carry; tested with a main whose pin differs from the fixture's default.
  REQ-RUN-23's text says so.
- **Review round 2 (park of 2026-11-30), two classes fixed:** (1) *version and date hand-typed on a branch behind
  main:* rebased onto main; the amendment is now requirements 1.63 (main holds 1.62, task-175), REQ-RUN-23 "added in
  1.63", traceability 1.10's text follows, and the three documents (requirements, traceability 1.10, `wingfoil-cli`
  1.4) are dated 2026-11-30, the edit's day. Structural: `scripts/doc-versions.mjs`, run by `scripts/pre-review.sh`,
  refused a branch that is not on its base (dropped in round 3), a bumped Version not above the base's, and a Date after today (tested in
  `test/unit/scripts/doc-versions.test.ts`; it failed on this branch's own directive date before the fix). (2) *state
  saved only after the loop:* `runWatch` writes the state after each prepared branch (the check's time stays the
  previous one until the loop ends, so a failed run is retried at the next run), and a `release-watch/<tool>-<version>`
  branch that already exists is treated as prepared (`branchExists`, wired in the script by `rev-parse --verify`),
  never cut again. Tests: a registry that throws on the second tool (first stays seen, next run does not cut it
  again) and an existing branch with no state (nothing cut, state written, the next tool still prepared).
  `scripts/pre-review.sh main` green; 117 tests over `test/release-watch`, architecture and the campaign acceptance.
- **Review round 3 (park of 2026-11-30), two classes fixed:** (1) *gate broader than its defect:*
  `doc-versions.mjs` no longer refuses a branch that is not on its base (the runner's own memory commits on main made
  every `pre-review -- main` red); the collision it guarded is the bumped Version against the base's text, which
  `documentProblems` already checks. `test/unit/scripts/doc-versions.test.ts` runs `main()` in a temporary repository:
  a branch behind main by an unrelated commit passes, one behind by a commit that bumped the same document to the same
  number is refused. No other ancestry gate of this kind exists. (2) *a job that switches a shared checkout:* the
  watch no longer runs `git switch` in its working checkout. `commitOnNewBranch` (one injected step, replacing
  `isClean`, `currentBranch`, `createBranch`, `writeFile`, `commit`) does `git worktree add <tmp> -b <branch> main`,
  writes and commits there, removes the worktree and, on any error, deletes the half-made branch; the checkout's HEAD,
  index and files never move, so `isClean` is gone (round 1's uncommitted-changes refusal is superseded: nothing is
  carried). A test makes the second tool's cut fail: the first stays seen. The never-on-main guard is now the branch
  name's `release-watch/` prefix. `scripts/pre-review.sh main` green.
- **Review round 4 (park of 2026-11-30), one class fixed** (commit e0b28ade; recorded here by the round-5 reviewer):
  *the watch's output not held to the repository's gates.* The record's prose is wrapped at 120 (`wrapProse`, fences
  and tables verbatim), the YAML drafts are written in Prettier's form (single quotes, no folding), and pre-review's
  Markdown rule moved out of the awk into `scripts/markdown-gate.mjs` (`markdownProblems`), which `pre-review.sh` and
  the tests both call. A test runs every file of every plan (WingFoil patch and major, Claude Code minor and major,
  Codex major) through that rule and `prettier --check` with the repository's config.
- **Review round 5 (2026-11-30), accepted:** the round-4 fix matches the park's structural solution; the new gate
  keeps the awk's rules (front matter, fences, tables, links and URLs apart; width only on added lines; final
  newline) and counts code points instead of relying on gawk's locale. `npm run pre-review -- main` green (markdown,
  prettier, eslint, tsc, doc-versions, 92 + 35 tests, 96 related tests). Residual, not blocking: a changelog subject
  that begins with a code fence would toggle the fence in both `wrapProse` and the gate.
- **Still open for this task:** the full suites on the approver's go, and the independent review (dl-020).
- **Start, answered (N-054):** the approver answered the three points as recommended; recorded at the head of the
  Design. The note below is the earlier blocked start, kept for the record.
- **Start, blocked on criterion 1.** No record of the approver's answers to dl-034's three open points exists
  (searched `docs/` for dl-034 and task-176: only the plan, the release and task-179's mention). Criterion 1 asks for
  them before the Design, so the task is not moved to in-progress yet. Questions, with the developer's
  recommendation:
  1. *Scenarios of a partial campaign:* recommend S1 and S2 (the cheapest that still separate the arms).
  2. *An agent's minor release:* recommend dry runs and their upper bounds only, no campaign; majors get the full one.
  3. *Where the watch runs:* recommend a scheduled local job (the runner's host), since the repository's CI has no
     agent credentials and the watch spends nothing.
