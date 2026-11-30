---
id: task-183-the-external-workflow-runner-moved-to-runner-1.2.9-the-patch-its-digest-and-the-requests-input-the-wingfoil-runner-arm-waits-for
type: task
title: "The external workflow runner moved to runner-1.2.9: the patch, its digest, and the requests input the wingfoil-runner arm waits for"
status: draft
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
maintainers tagged `runner-1.2.9` on 2026-11-30 (tag commit `75cc00d`, patches commit `c73cbf0`, manifest digest
`sha256:af99f5fdf467019128c9a0d7fabd2df72a110b379b439de8beb5b458cb59632f`). It carries the input that task-173's ruling
(N-047, option (a)) asked the maintainers for: `run.mjs --requests <dir | list>` with `requests: { workflow: <name> }`
in `config/runner.yaml`, one instance per request in order, the request index signed in the ledger and recorded per
launch. It also carries the three container notes from task-172's spike, `sed -n`/`nl` as readers in the
forbidden-command check, and placeholders for local paths with `notices.paths: relative`. 1.2.8 (`sources-read-only`,
optional steps that hold their later steps) is skipped: the package ships `patches/from-1.2.6-to-1.2.9.patch`.

task-173 needs this task: its build stopped on N-048 until a runner release carries the requests input, and while it
stays in-progress it holds the only in-progress slot. The move is by hand, as task-180's was: the runner's agents
cannot read the runner package or run `git apply`.

**Done** means: the trunk runs `runner-1.2.9`, its doctor and dry run are clean with no security notice, and
task-173 can resume. The approver decides whether the move goes through a governance-evolution run first (dl-038's
path for 1.2.6).

## Acceptance criteria

1. The runner's common files at `runner-1.2.9`: `patches/from-1.2.6-to-1.2.9.patch` applied with `git apply`,
   `manifest.mjs --check --digest sha256:af99f5fd…632f` answering `ok`, and the anonymity check on the changed files,
   counts only. (characterization)
2. `npm run test:runner` passes on this repository's configuration; `docs/pack-deviations.md` D8 names 1.2.9 and its
   digest. (characterization)
3. `test/unit/docs/runner-config.test.ts` and `config/runner.yaml` hold on 1.2.9: 1.2.8's new keys
   (`permissions.sources_read_only` and the optional-step hold) and 1.2.9's `requests` are read against the test, and
   any key that can launch or skip work is guarded by it, red first. `requests.workflow` is set only by task-173's
   arm, not here. (red-first where a guard is added)
4. Before the merge, from the home on the task branch: `--doctor` answers `ok` (and in container mode, its full
   output kept for the maintainers), and `--dry-run` opens no security notice for the open gates. (characterization)
5. The home and the line after the merge and the approver's push; `--doctor` `ok`, `--dry-run` proposing the next
   step. The maintainers get the container-mode doctor output and, after the first push and real reviewer/qa steps,
   the "is behind" line and any sources-read-only firing, or "none seen". (characterization)
6. Every runner and `wingfoil` command declared against observed behaviour in the notes; friction as feedback notes;
   `scripts/pre-review.sh main`, the docs tests, the full suites on the approver's go, an independent review
   (dl-020). (process)

## Design

<!-- Modules, interfaces, data formats touched; decisions taken and their reasons. -->

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
