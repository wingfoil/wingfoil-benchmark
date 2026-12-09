# WingFoil feedback inbox

Notes about WingFoil — defects, gaps and requests — found while working in this repository. WingFoil
reads this inbox at its retrospective and answers in its own repository (WingFoil dl-163); this
repository pulls the answer at its own sync.

## Rules

- One file per note, `F-<nnn>-<slug>.md`, never deleted and never renumbered; the format is WingFoil
  dl-163 R4: the frontmatter fields `id`, `title`, `kind` (`defect | gap | request`), `status`
  (`open | needs-info | captured | resolved | declined | duplicate`), `wingfoil_version` and
  `answered_by`, and a body stating what was observed and what was expected, reproducible with
  WingFoil alone (command, output, version).
- A note's first body line is `Formerly N<n>.` for a note migrated from the old inbox, or
  `New note (task-<n>).` for a note written since, naming the task that wrote it.
- This repository writes `open`; `answered_by` and every other status are set only by the sync, from
  what WingFoil published.
- How notes are written, when the sync runs and what WingFoil cites are the rules of the
  `wingfoil-cli` directive (`.wingfoil/directives/custom/wingfoil-cli.md`).
- If WingFoil's `COLLABORATION.md` refines the format, the next sync follows it.

**Source key:** `svc-020` — the id WingFoil assigned when it registered this repository as a
feedback source (`svc-020-github-repository-wingfoil-benchmark-the-benchmark-consumer-project-and-its-feedback-inbox`,
`active` since WingFoil `30b268a3`). WingFoil cites a note of this inbox as `<service id>/F-<nnn>@<sha>`, with the
service's full id and the full sha of the commit it read (WingFoil `COLLABORATION.md`, `## Credit`), for example
`svc-020-github-repository-wingfoil-benchmark-the-benchmark-consumer-project-and-its-feedback-inbox/F-001@<full sha>`.

**Last sync:** 2026-11-27, task-170, run read-only by the approver's session (`node scripts/wingfoil-sync.mjs
~/Workspaces/WingFoil2 v0.3.2`, read at `v0.3.2` `6de2e13c004b`, grep-ref `origin/main`; N-034). The approver filed
F-040 to F-047 in WingFoil: `origin/main` (`ffad37db869e`) reads all eight in
`docs/09_retrospectives/rl-v1/rel-v0.4-planning-feedback-triage.md` (since 2026-11-05), and bug-477, 478, 488, 489,
492 and dl-214, 215, 218 cite them. Output: 25 resolved, 6 captured, 4 needs-info, 15 open; every note's status
unchanged (F-040 to F-050: not read by retro-v0.3: unchanged). Warnings: F-046 cited by dl-215, F-009 and F-030 by
dl-219, F-023 by dl-225, F-035 by dl-226, none named by a row. **No change**: F-040 to F-050 wait for WingFoil's
retro-v0.4, which is where a retrospective row sets their status (rule 6). The earlier sync follows.

Previous sync: 2026-11-16, task-152, at the pin bump to `wingfoil@0.3.2` (`scripts/wingfoil-sync.mjs`, by
`COLLABORATION.md`'s mapping only). Read at WingFoil `v0.3.2` (`6de2e13c004bbf419acfa7dc4d98d5a7468cd693`):
`retro-v0.3`'s `## Consumer feedback` and `rel-v0.3-feedback-triage.md`, which read this inbox at
`2ff5116fd249b5591d6e110e49feb0ba21c703d2` (F-001 to F-039); `patch-v0.3.1`'s and `patch-v0.3.2`'s scope changes,
which take up no note; the citations at WingFoil's `origin/main` (`69b7d0e26ca303939fea1441448ff0752a90e398`). One
change: F-036 `captured` → `resolved` (bug-409 shipped in v0.3.2). Outcome: 25 `resolved`, 6 `captured`, 4
`needs-info`, 12 `open` (F-030, F-031, F-035 and F-037 restated with no element; F-040 to F-047 not yet read by a
retrospective). The sync warned that twelve notes are cited at `origin/main` by elements their row does not name
(F-009, F-023, F-030, F-031, F-033, F-035, F-037, F-042, F-043, F-044, F-045, F-046): by rule 6 their status waits
for a retrospective's row.

Before it: 2026-10-27, task-109, at the pin bump to `wingfoil@0.3.1`, read at `v0.3.1` (`870bd440`).

**The four `needs-info` answers** (2026-11-05, task-112): F-007, F-009, F-023 and F-034 each carry, at the end of
their `## Observed`, an answer reproduced on `wingfoil@0.3.1` in a scratch project with WingFoil alone; their status
stays `needs-info` until the next sync reads them.

## Ledger

| Note | Title | Kind | Status | Answered by |
|---|---|---|---|---|
| [F-001](F-001-init-kanban-scaffolds-a-life-cycle-that-cannot-run.md) | init's Kanban template scaffolds a life cycle with empty phases, no plan type and ingest workflows with no actions | gap | resolved | bug-400 |
| [F-002](F-002-dna-scaffold-does-not-show-that-a-technology-needs-a-category.md) | The scaffolded dna.yaml does not show that a technology needs a category | defect | resolved | |
| [F-003](F-003-default-console-format-prints-json.md) | The default console output format prints JSON | defect | captured | dl-043 |
| [F-004](F-004-no-documented-way-to-use-an-unpublished-build.md) | No documented way to use an unpublished build pinned to a commit | gap | resolved | dl-095 |
| [F-005](F-005-package-version-not-bumped-on-later-verbs.md) | The package version is not bumped: a 0.1.0 build ships later verbs | defect | resolved | |
| [F-006](F-006-memory-history-follows-the-template-copy.md) | memory history follows the template copy into unrelated commits | defect | resolved | |
| [F-007](F-007-hand-written-finalize-commit-is-not-a-history-operation.md) | A hand-written finalize commit is not a recognized history operation | gap | needs-info | |
| [F-008](F-008-submit-commit-subjects-carry-no-transition.md) | submit commit subjects carry no transition | request | resolved | dl-054 |
| [F-009](F-009-no-verb-closes-a-plan-with-an-approval-record.md) | No verb closes a plan with an approval record | gap | needs-info | |
| [F-010](F-010-slugs-drop-dots-and-id-pattern-has-no-version-token.md) | Slugs drop dots, and id_pattern has no {version} token | request | resolved | dl-107 |
| [F-011](F-011-illegal-transition-names-a-target-the-verb-never-reaches.md) | "illegal transition" names a target the verb would never reach | defect | resolved | |
| [F-012](F-012-submit-commits-uncommitted-edits-under-a-state-only-subject.md) | submit commits uncommitted edits under a state-only subject | defect | resolved | bug-182 |
| [F-013](F-013-dna-set-writes-scalars-only.md) | dna set writes scalars only, so lists (modules, paths, members) are hand edits | gap | resolved | |
| [F-014](F-014-templates-say-submit-fills-the-placeholders.md) | Scaffolded templates say submit fills the placeholders; it does not | defect | resolved | |
| [F-015](F-015-no-verb-amends-an-approved-element.md) | No verb amends an approved element | gap | resolved | |
| [F-016](F-016-a-required-field-cannot-be-empty-or-not-applicable.md) | A required field cannot be empty or say "not applicable" | gap | resolved | |
| [F-017](F-017-phase-include-is-never-resolved.md) | A phase include is never resolved: a path where a name belongs passes in silence | defect | resolved | |
| [F-018](F-018-directive-global-scope-declared-in-two-places.md) | A directive's global scope is declared in two places nothing reconciles | gap | resolved | |
| [F-019](F-019-kind-decides-both-startable-and-includable.md) | kind decides both startable and includable | request | resolved | |
| [F-020](F-020-no-verb-parks-a-started-task.md) | No verb parks a started task | gap | resolved | |
| [F-021](F-021-a-transition-records-a-git-identity-not-the-actor.md) | A transition records a git identity, not who performed it | gap | resolved | dl-134 |
| [F-022](F-022-workflow-list-accepts-unknown-types-and-roles.md) | workflow list accepts actions on unknown types and roles nobody has | defect | resolved | |
| [F-023](F-023-elements-cannot-be-linked-and-a-bug-never-closes.md) | Elements cannot be linked, and a bug's machine never closes | gap | needs-info | |
| [F-024](F-024-init-help-does-not-list-the-templates.md) | init --help and the missing-template error do not list the templates | defect | resolved | |
| [F-025](F-025-mcp-tools-list-answers-method-not-found.md) | The MCP server answers tools/list with "Method not found" | defect | resolved | |
| [F-026](F-026-identity-check-reads-git-config-not-the-environment.md) | The identity check reads git config, while git takes the author from the environment | defect | resolved | |
| [F-027](F-027-a-gate-reason-is-committed-with-no-echo.md) | A gate's --reason is committed with no echo and cannot be corrected | request | resolved | task-210 |
| [F-028](F-028-no-verb-validates-an-element-before-submit.md) | No verb validates an element before submit | gap | captured | dl-200 |
| [F-029](F-029-memory-add-takes-no-field-values.md) | memory add takes no field values | gap | captured | dl-197 |
| [F-030](F-030-an-approver-decision-without-a-transition-has-no-record.md) | An approver's decision that moves no element has no record | gap | open | |
| [F-031](F-031-a-gate-commits-on-whatever-branch-is-checked-out.md) | A gate commits on whatever branch is checked out | gap | open | |
| [F-032](F-032-role-context-not-delivered-at-session-start.md) | A role's context is not delivered when an agent's session starts | request | captured | dl-192 |
| [F-033](F-033-agents-guide-sets-no-level-of-process.md) | The agents' guide sets rules but no level of process, and no place for an automated approver | request | resolved | dl-103 |
| [F-034](F-034-packed-tarball-installs-without-bin-or-lockfile.md) | The packed tarball installs with no executable bin and no lockfile | defect | needs-info | |
| [F-035](F-035-copied-records-lose-their-approval-provenance.md) | Records copied into a repository lose their approval provenance | gap | open | |
| [F-036](F-036-init-commit-subject-carries-an-internal-plan-id.md) | init's commit subject carries an internal plan id | defect | resolved | bug-409 |
| [F-037](F-037-approve-accepts-a-placeholder-reason.md) | approve --reason accepts a placeholder as the recorded reason | request | open | |
| [F-038](F-038-submit-takes-no-reason.md) | submit takes no --reason | request | captured | dl-201 |
| [F-039](F-039-directive-assign-cannot-bind-a-directive-globally.md) | directive assign cannot bind a directive globally | gap | captured | bug-410 |
| [F-040](F-040-review-rounds-follow-the-re-review-rule-and-no-guide-sets-one.md) | Review rounds follow each project's re-review rule, and neither the guide nor the templates set one | request | open | |
| [F-041](F-041-agent-execute-cannot-be-driven-by-an-unattended-runner.md) | agent execute cannot be driven by an unattended runner that must meter the agent | request | open | |
| [F-042](F-042-directive-create-writes-no-body-and-takes-no-title.md) | directive create writes no body and takes no title | gap | open | |
| [F-043](F-043-a-new-instance-s-step-evidence-is-read-from-the-whole-repository.md) | A new workflow instance's step evidence is read from the whole repository, so its gate can be skipped | defect | open | |
| [F-044](F-044-kanban-s-delivery-runs-once-per-instance.md) | Kanban's delivery runs once per instance, though the scaffold says work flows continuously | gap | open | |
| [F-045](F-045-the-0-3-upgrade-list-omits-two-changes-that-break-a-0-2-configuration.md) | The 0.3 upgrade list omits two changes that break a 0.2 configuration | defect | open | |
| [F-046](F-046-listings-print-each-record-in-full-which-an-agent-re-reads-at-every-later-call.md) | Listings print each record in full, which an agent re-reads at every later call | request | open | |
| [F-047](F-047-an-agent-that-carries-the-process-by-hand-pays-for-it-in-its-own-context.md) | An agent that carries the process by hand pays for it in its own context | request | open | |
| [F-048](F-048-the-frontier-lists-starts-the-wip-limit-refuses.md) | The frontier lists starts that the WIP limit refuses | gap | open | |
| [F-049](F-049-a-workflow-that-names-a-state-its-element-lacks-loads-with-no-diagnostic.md) | A workflow that names a state its element lacks loads with no diagnostic | gap | open | |
| [F-050](F-050-a-task-moved-to-done-by-memory-verbs-stays-on-the-frontier-at-its-build-step.md) | A task moved to done by Memory verbs stays on the frontier at its build step | gap | open | |
| [F-051](F-051-workflow-start-adds-a-plan-it-cannot-submit.md) | workflow start adds a plan it cannot submit | defect | open | |
| [F-052](F-052-workflow-start-set-phase-is-refused-for-a-plan.md) | workflow start --set phase is refused for a plan, as its help offers it | defect | open | |
| [F-053](F-053-no-verb-steps-a-bug-back-from-fixed-when-the-submit-was-wrong.md) | No verb steps a bug back from fixed when the submit was wrong | gap | open | |

## Context

These notes were first kept in one file, `X_wingfoil-usage-notes.md`, untracked until task-076
versioned it unchanged and split here in task-077. Its notes N1–N51 are F-001–F-038 and the positive
observations below: each note's first line names the N it comes from, and notes that said the same
thing were merged (N12, N48 and N49; N14 and N33; N17 and N21; N32 and N47; N44 with N34's flip
side). Earlier elements of this repository that cite "usage notes N<n>" resolve through those first
lines. The old file's content stays at the commit task-076 made.

**Origin.** This repository was bootstrapped on 2026-09-22 with WingFoil 0.1.0 built from WingFoil
commit `7a65580` (`init --template Kanban`): the first use of WingFoil on a project other than
WingFoil itself. It then pinned a build of `3df305e` (the same sources; its tarball is named
`0.2-pre-3df305e`), and runs `0.2.2` where it measures WingFoil. Each note's `wingfoil_version` is
the build it was first observed on. Every note was re-run on 2026-10-10 on `0.2-pre-3df305e` and on
`0.2.2` where WingFoil alone could reproduce it; its body says what each build did.

The old inbox was meant to be read at WingFoil's next `retrospective` (`additional-points` phase) or
`release-planning`, and each note deleted once it had an official counterpart. dl-163 replaces that:
notes are never deleted, and their status changes only at a sync.

### Positive observations

dl-163 gives positives no kind, so they are not notes. They are kept here, for WingFoil's docs and
retrospective.

- **N5 — `memory add` works on a foreign project.** A custom type declared only in the project's
  `memory.yaml`, with its own template, was created and committed by `memory add`
  (`wf(plan): add plan-001-…`); custom types, templates, roles and `team.agents` validated with no
  change to WingFoil.
- **N24 — a gate leaves an audit record usable both ways.** `memory history` returns operation,
  from, to, approver and reason as JSON, and `git log --oneline` reads as a process log thanks to the
  `[from → to]` in the tool's subjects. A hand-edited `status:` shows as `operation: null`, so the
  record tells a transition through the tool from one around it.
- **N25 — process state is plain files in git, and it survives history surgery.** A rewound `main`
  and a branch rebased with `--onto` kept every element's state with no reconciliation: an element
  moves with the branch that holds it.
- **N26 — per-type state machines expressed the project's own process**, and a declared WIP limit
  could not be fudged: two sessions with conflicting instructions both stopped and asked the
  approver, instead of acting on a stale picture.
- **N27 — `.wingfoil/` is declarative and readable from outside.** An external reader found a
  configuration defect the CLI did not report, because the configuration is plain YAML and Markdown.
- **N34 — the build is reproducible byte for byte.** `npm ci` and `npm pack` on a clean
  `git archive` of `3df305e` gave the same SHA-256 in a container and on the host, so a commit
  identifies its package. Worth stating as a property (a CI check). Its flip side, the missing
  lockfile, is in F-034.
- **N35 — `0.2.2` answers the team-member verb** (`dna add team.members`, F-013), and its write guard
  refuses `approve`, `reject` and `deprecate` on a dirty element while leaving `submit` alone; that
  asymmetry deserves a line in the CLI docs (F-012).
- **N39 — a custom machine's reject-back absorbed a failed execution.** A reject from `scored` back
  to `running` recorded why a run had to be repeated, and the same element went on to its final
  state with no hand edit: custom machines carried a real incident, not only the happy path.
