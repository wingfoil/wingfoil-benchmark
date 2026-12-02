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

<!-- Modules, interfaces, data formats touched; decisions taken and their reasons. -->

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
