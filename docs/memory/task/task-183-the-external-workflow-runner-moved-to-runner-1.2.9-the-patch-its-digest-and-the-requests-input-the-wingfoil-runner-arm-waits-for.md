---
id: task-183-the-external-workflow-runner-moved-to-runner-1.2.9-the-patch-its-digest-and-the-requests-input-the-wingfoil-runner-arm-waits-for
type: task
title: "The external workflow runner moved to runner-1.2.11: the patch, its digest, the requests input the wingfoil-runner arm waits for, and the per-role tools"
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

The external workflow runner governs this repository at `runner-1.2.6` (task-180; `docs/pack-deviations.md` D8). Its
maintainers tagged `runner-1.2.11` on 2026-12-01 (tag commit `2752d2b`, patches commit `7d053d1`, manifest digest
`sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be`). The approver chose to skip 1.2.9 and
1.2.10 and adopt 1.2.11 directly (2026-12-01): the package ships `patches/from-1.2.6-to-1.2.11.patch`, which brings in
1.2.7-1.2.10 (CHANGELOG.md). This task's id still names 1.2.9, the version it was filed for; task-173's `needs:` points
to it.

What the move brings that this repository uses:
- 1.2.9: `run.mjs --requests <dir | list>` with `requests: { workflow: <name> }`, one instance per request, the request
  index signed in the ledger; it is the input task-173's ruling (N-047, option (a)) asked for.
- 1.2.8: `permissions.sources_read_only`, optional steps that hold their later steps.
- 1.2.10: `--watch` (the runner's own loop, with `loop:`), `launch.stop_before`, a run journal (`journal.mjs`, a new
  common file), `agents: team`, the Claude adapters on `--output-format stream-json --verbose`, codex-cli 0.171.0.
- 1.2.11: `loop.ignore_notices` matching anywhere in a key (type `@` as ASCII), `--watch` counting open notices from
  the signed ledger, `--trust=` refused, and `permissions.extra_by_role`: tools for one role only, after which the
  runner's denials still apply. It answers N-066 (a developer step refused `chmod +x`) and N-069 (WebFetch refused,
  so a source could not be re-read at its origin).

task-173 needs this task. The move is by hand, as task-180's was: the runner's agents cannot read the runner package
or run `git apply`.

**Done** means: the trunk runs `runner-1.2.11`, its doctor and dry run are clean with no security notice, and
task-173 can resume. The approver decides whether the move goes through a governance-evolution run first (dl-038's
path for 1.2.6), and whether the console loop becomes `--watch`.

## Acceptance criteria

1. The runner's common files at `runner-1.2.11`: `patches/from-1.2.6-to-1.2.11.patch` applied with `git apply` (or
   the approver's `--update <patch> --digest`), `manifest.mjs --check --digest sha256:ac88e8c1…18be` answering `ok`,
   `journal.mjs` present, and the anonymity check on the changed files, counts only. (characterization)
2. `npm run test:runner` passes on this repository's configuration; `docs/pack-deviations.md` D8 names 1.2.11 and its
   digest. (characterization)
3. `test/unit/docs/runner-config.test.ts` and `config/runner.yaml` hold on 1.2.11: the new keys
   (`permissions.sources_read_only`, the optional-step hold, `requests`, `loop`, `launch.stop_before`, `journal`,
   `agents`, `permissions.extra_by_role`) are read against the test, and any key that can launch, skip or widen work
   is guarded by it, red first. `requests.workflow` is set only by task-173's arm, not here. (red-first where a guard
   is added)
4. `permissions.extra_by_role` grants the narrowest tools N-066 and N-069 needed: `developer: [Bash(chmod +x:*)]`, and
   `WebFetch` for the roles that re-read a source (developer and reviewer, unless the approver narrows it); the test
   pins the list. A step with the grant is observed once, or "not observed yet" is written. (red-first)
5. Before the merge, from the home on the task branch: `--doctor` answers `ok` (and in container mode, its full
   output kept for the maintainers), and `--dry-run` opens no security notice for the open gates. If the approver
   moves the console loop to `--watch`, the `loop:` section is set with `ignore_notices: [failure-,
   real-agent-check@]` (ASCII `@`) and one `--watch --max-steps 1` is observed. (characterization)
6. The home and the line after the merge and the approver's push: `--doctor` `ok`, `--dry-run` proposing the next
   step. The maintainers get the container-mode doctor output and, after the first real steps, the "is behind" line,
   any sources-read-only firing, and how `extra_by_role` and `--watch` behaved with real agents, or "none seen".
   (characterization)
7. Every runner and `wingfoil` command declared against observed behaviour in the notes; friction as feedback notes;
   `scripts/pre-review.sh main`, the docs tests, the full suites on the approver's go, an independent review
   (dl-020). (process)

## Design

The move goes through `governance-evolution`, as the approver chose on 2026-12-02:
[plan-008](../../plans/plan-008-governance-evolution-runner-1.2.11.md) and
[dl-041](../decision-log/dl-041-the-external-workflow-runner-moved-to-runner-1.2.11-through-task-183-with-per-role-tools-and-the-runner-s-own-loop.md).
This task is plan-008's apply step.

- **The patch.** `patches/from-1.2.6-to-1.2.11.patch` changes seven files and adds `scripts/runner/journal.mjs`.
  The seven are `scripts/runner/{MANIFEST.sha256,VERSION,gate.mjs,lib.mjs,manifest.mjs,run.mjs,runner.test.mjs}`.
  No file under `scripts/checks/` or `scripts/lib/` changes, and no machine file. The Codex adapters stay left out
  (D8).
- **The configuration** (the approver's choices, 2026-12-02):
  - `permissions.extra_by_role`: the developer gets `Bash(chmod +x:*)` and `WebFetch`, the reviewer `WebFetch`.
  - A `loop:` section with `stop_on: line` and `ignore_notices: [failure-, real-agent-check@]`. With `stop_on: line`
    only a notice that holds the line stops the loop (`lib.noticeHoldsLine`: origin, branch, diverged, security,
    budget, halt, lock, uncommitted), which a gate or a failure never is. So `ignore_notices` changes nothing today.
    It is kept so that a later `stop_on: open` still passes these notices.
- **The guards**, red first in `runner-config.test.ts`:
  - the shared `permissions.extra` list and the per-role list are pinned exactly;
  - `loop.stop_on` and `loop.ignore_notices` are pinned;
  - the keys that would launch or reroute work stay unset: `requests` (task-173 sets it), `agents`,
    `launch.stop_before`, `gate_windows` and `loop.max_parallel`.
- **Left as they are:**
  - the `journal:` defaults (30 days, `stream: full`), whose files go to the state folder outside the repository;
  - the Claude adapters on `--output-format json` (dl-041: their move to `stream-json` is a later task).

## Execution notes

Built by hand in a session (dl-038, dl-041), on `task/task-183-runner-1.2.11` in a worktree of the trunk checkout.
The console loop was stopped from task-184's done (`b9a5e860`).

**The patch (AC1).**
- `git apply --check` on `main` (VERSION `1.2.6`): applies.
- After the apply, each of the eight files equals the tag's `common/` copy (`cmp` against
  `git show runner-1.2.11:common/<file>`).
- `node scripts/runner/manifest.mjs --check --digest sha256:ac88e8c1…18be` answers "ok: runner 1.2.11, the 17 common
  files match the manifest, 1 machine file(s) left out: scripts/setup/codex-apparmor.sh" and "ok: manifest sha256
  …", exit 0.
- `journal.mjs` is present.
- The anonymity check on the branch's added lines, with the names of the local folders as candidates and counts
  only: 41 candidates, 14 words hit, all generic (runner terms, and an example sentence in the upstream tests). No
  absolute path appears.

**The tests (AC2, AC3, AC4).**
- `npm run test:runner` on 1.2.11: 141 tests, 140 passed, 0 failed, 1 skipped. The skip is test 36, "this project
  has no .wingfoil/workflows/bindings.yaml", as on 1.2.6.
- `runner-config.test.ts`:
  - red first at `25cac1db`, 2 failed and 11 passed: no `extra_by_role`, no `loop:`;
  - green at `439c8698`, 13 of 13.
- The docs tests (`test/unit/docs`): 7 files, 50 tests passed.
- A step that uses a grant has not been observed yet: no step has run on 1.2.11.

**From the home on the task branch (AC5).**
- The branch was fetched into the home as a local branch `task-183-pilot`, and the home was switched to it.
- `paths.trusted_ref: task-183-pilot` was set in the home's git-ignored local file only.
- Afterwards the home went back to `main`, the local file to its saved copy, and the branch was deleted.

| Command (from the home) | Declared | Observed |
|---|---|---|
| `run.mjs --line trunk --doctor` | the project's problems | "runner 1.2.11 · wingfoil 0.3.2", "ok: the project can run under the runner" |
| `run.mjs --line trunk --dry-run` | the next step, nothing written | `work-item.build@task:task-183-…`, developer; N-042, N-046, N-051, N-056, N-060 listed as open gates; N-077 (task-184's real-agent check) would be opened; dl-041's approve outside `launch.allow`; task-173's start waits for task-183; no security notice; exit 0 |

**`--watch --max-steps 1` is not observed before the merge** (a deviation from AC5). The dry run shows its one
launch would be this task's own build step, headless, on work this session has already built. The observation moves
to after the merge and the push (AC6): the approver's first `--watch`, whose first launch is task-173's start.
dl-041's Proposal and plan-008's step 4 put it before the merge; dl-041 was approved (`5710e85c`) before this was
found, so the deviation is put to the approver at this task's approve gate.

**Not applied with an adapter fragment.** On the path where an adapter declares `launch.headless.permissions`
(WingFoil 0.4), the runner passes only its denials (`run.mjs`), so neither `permissions.extra` nor
`extra_by_role` applies. Today no adapter in `.wingfoil/agents/custom/` declares one, and the config test keeps it
so; the move to WingFoil 0.4 has to carry the grants into the fragment.

**Feedback notes.** The two `workflow start` frictions below are filed as F-051 (the plan added and not submitted,
as for plan-007) and F-052 (`--set phase` refused for a plan).

**Checks (AC7).** `scripts/pre-review.sh main` on the branch:
- green: markdown, prettier, eslint;
- red: tsc, only on `scripts/exec-bits.mjs`, which comes from `main` (bug-058, filed 2026-12-01: four errors at lines
  29, 33 and 38). This task changes no TypeScript and no file that tsc checks.

**`wingfoil` commands, declared vs observed.**

| Command | Declared | Observed |
|---|---|---|
| `memory submit task-183-…` | backlog → in-progress | backlog → in-progress (`013742b9`) |
| `workflow start governance-evolution --title …` | record the plan, print the first step | added `plan-008-…` as a draft, then "error: … added but not submitted", since `workflow` and `phase` are required on submit, as for plan-007; filled by hand, then `memory submit`: draft → active |
| `workflow start … --set phase=runner-1.2.11` | override the plan's phase token | refused: "memory type 'plan' has no token {phase} in its id_pattern or path"; nothing written |
| `workflow finalize plan-008-… --step governance-evolution.assess` | record the step | an empty commit with the phase record (`84b1985b`) |
| `memory add --type decision-log … --workflow plan-008-… --step governance-evolution.propose` | a draft decision-log | `dl-041-…` as a draft (`0bad5d8f`) |
| `memory submit dl-041` | draft → its next state | draft → pending (`7f74b7e6`): the run's next step is the approver's `approve` |

### Review

Round 1, by an independent read-only agent in a temporary clone (dl-020), on `ed6ae894`: **accept with nits**, no
must-fix. The reflogs of the trunk checkout, the home and the main clone were unchanged by the review.

**What it confirmed:**
- the 19 files of the tag's `common/`: 18 equal, and the machine file left out;
- the manifest check `ok`;
- `test:runner` 140 of 141, with the one expected skip;
- the docs tests 50 of 50;
- the red first at `25cac1db`, against a 1.2.11 baseline;
- `extra_by_role` applied after `extra` and before the runner's denials;
- D8 accurate, and no private path in the added lines.

**Its findings and what was done:**
- **should-fix, the Design's reason for `ignore_notices`.** Under `stop_on: line` the key changes nothing. Done: the
  Design, the `config/runner.yaml` comment and the test comment say it matters only under `stop_on: open`.
- **should-fix, the `--watch --max-steps 1` deviation from dl-041.** Done: recorded above and put to the approver at
  the approve gate.
- **nit, `launch.optional` and `loop.max_hours` not pinned.** Done: both pinned as unset in `runner-config.test.ts`.
- **nit, the grants on an adapter fragment.** Done: recorded above, for the move to WingFoil 0.4.
- **nit, AC7's feedback notes.** Done: F-051 and F-052 filed.

**The full suites (AC7),** on the approver's go: `scripts/full-suites.sh task/task-183-runner-1.2.11` at `3fc12a9e`,
with `BENCH_WINGFOIL_REPO` set (log `.cache/full-suites/2026-12-02/task_task-183-runner-1.2.11-3fc12a9e-141117.txt`).
- LINT 0;
- TEST 0: 2905 passed, 10 skipped, which is main's 2903 plus the two new config tests;
- BUILD 0;
- BIN 0: 22 tests;
- DOCKER 0: 22 passed, 2 skipped, as on 2026-12-01;
- RUNNER 0: 140 of 141, with the one expected skip.

`scripts/full-suites-gate.sh` is green. A first run at `ed6ae894` was stopped during TEST, because the review's
fixes were being written into the same worktree.
