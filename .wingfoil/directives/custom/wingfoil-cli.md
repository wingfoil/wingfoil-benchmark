---
id: wingfoil-cli
name: "Using the pinned WingFoil CLI"
type: directive
kind: custom
title: "Using the pinned WingFoil CLI"
tags: [custom, wingfoil, cli, governance]
---

# Directive — Using the pinned WingFoil CLI

**Version:** 1.4 · **Date:** 2026-12-01 (1.4: rule 8 names the release watch — task-176, dl-034;
1.3: pin bumped to 0.3.2, every entry re-checked and none fixed by its changelog, W-03, W-07, W-08, W-13, W-14
and W-15 also re-run with `--dry-run` — task-152; 1.2: W-19's retrospective evidence dropped, `release-cycle` 7
ending that phase at the approver's approval — dl-030, task-113; 1.1: rule 8 for a published pin;
entries re-checked, W-04, W-05, W-06, W-10, W-11 and W-12 removed as fixed, W-18 and W-19 added — task-109) · **Checked against:** `wingfoil@0.3.2` (`6de2e13c`)

Global. Applies to every role, human or agent, that runs the WingFoil CLI in this repository.

## Rules
1. Run the pinned CLI (`npm run -s wingfoil -- …`); never a global `wingfoil` of another version.
2. Every governance change goes through a CLI verb when one exists; hand edits only where an entry says so.
3. A wrong, missing or surprising behaviour gets an entry below. If it is a WingFoil defect or gap,
   also write a note in `docs/wingfoil-feedback/` (evidence: command, output, version, commit).
4. Do not work around silently: a workaround goes in the entry and in the Execution Notes of the
   element being worked on.
5. When the pin advances: re-check every entry, remove the fixed ones, bump this directive's version
   and *Checked against*. A note whose answer has shipped stays `resolved`; there is no `verified`
   status (WingFoil dl-163).
6. `answered_by` and the statuses `needs-info`, `captured`, `resolved`, `declined` and `duplicate`
   are set only by the sync, from what WingFoil published, never by judgement. WingFoil cites a note
   as `<service id>/F-<nnn>@<sha>`.
7. Run `wingfoil-sync` at every `release-planning` and at every pin bump, and record the sync in
   `docs/wingfoil-feedback/README.md`.
8. The pinned build is a published version, `package.json`'s devDependency `"wingfoil": "npm:wingfoil@<version>"`
   (WingFoil `COLLABORATION.md`, "Contributor setup"); `--version` prints `<version> (<sha>)`, which names the build.
   The pin moves forward only, to a published version, one commit per switch, through a task that runs `npm ci`,
   re-checks this directive (rule 5) and runs the sync (rule 7, `scripts/wingfoil-sync.mjs`). The release watch
   (`scripts/release-watch.mjs`, REQ-RUN-23) prepares that move on a branch `release-watch/wingfoil-<version>` when the
   registry has a newer release; it never writes on main, and the task above still lands it.
9. The WingFoil builds the benchmark's arms run inside their containers are measured, not used to govern this
   repository. Friction they show is still a note, with that build as `wingfoil_version`; a note never carries a
   run's results, which stay in the benchmark's own records.

## Known behaviours (0.3.2)

| # | Behaviour | How to work with it | Note | WingFoil element |
|---|-----------|---------------------|------|------------------|
| W-01 | `memory submit` commits uncommitted edits of the element with the transition, naming them in a `Carries content:` body line; `approve`, `reject` and `deprecate` refuse an element with uncommitted edits. | Commit the content by hand, with its own `docs(…)` message, before any transition. | F-012 | bug-076, bug-182 |
| W-02 | `memory add` sets only `title`, `tags`, the initial `status` and, with `--set`, the fields of `id_pattern` and `path` tokens; the other required fields come out empty. | Fill the frontmatter in a `docs(…)` commit before `submit`. | F-029 | dl-197 |
| W-03 | `approve` and `reject` require `--reason`; `submit` refuses one (`unknown option '--reason'`). | Never pass `--reason` to `submit`; every approval command handed over carries a drafted reason, never a placeholder. | F-038, F-037 | dl-201 |
| W-07 | `memory amend` records an uncommitted correction to an element, its state unchanged; it needs the approver role and `--reason`, and refuses a type not declared `amendable` (`type '<t>' is not amendable`). | Since task-127 every type is amendable except `release-line` and `campaign`: the agent edits, the approver runs `memory amend <id> --reason "…"` (handed over like an approval). A hand edit carrying `Approver:` and `Reason:` is left for the two types that refuse. | F-015 | dl-108, task-127 |
| W-08 | `memory park` takes an element along its type's `returns:` edge and refuses any other (`not a returns state`). | Since task-127 the `task` machine returns in-progress → backlog, so a WIP slot is freed by `memory park`; whether to free it stays a question for the approver, framed in the machine's terms. | F-020 | dl-110, task-127 |
| W-09 | A gate commits on the branch checked out. | Every approval command starts with the `cd` to the checkout of the branch that should receive it (`multi-session` directive). | F-031 | |
| W-13 | No `memory validate`. | `memory submit <id> --dry-run` checks the required fields and writes nothing. | F-028 | dl-200 |
| W-14 | `submit` subjects carry no `[from → to]`. | Read the state from the frontmatter or `git log -p`, not from the subject. | F-008 | dl-054 |
| W-15 | `directive assign` binds a directive to one role only; `--role global` is refused. | Add the directive to `roles.yaml`'s `global:` list by hand, commit it, and check `directives list --role <r>` for every role. | F-039, F-018 | bug-410 |
| W-16 | The default `bug` machine ends at `approved`, and no field links a bug to the task that fixes it. | The `bug` type adds a `fixed` state, reached by `submit` once the fixing task is done; the bug's `fixed_by` and the task's `fixes` name each other, and the traceability test holds them together. | F-023 | |
| W-17 | A `waiting` state's forward edge fires only through a workflow action; `submit` refuses it. | Since task-127 `plan` waits at `active` (the pack's): a plan is closed by `wingfoil workflow end <plan>` once its workflow is complete and the approver has said so, never by `submit`. Before task-127 a plan closed by `submit` (the first by a hand-written commit carrying `Approver:` and `Reason:`). | F-009 | task-127 |
| W-18 | A required field holding a list is missing unless the type lists it in `template.frontmatter.lists`; there `[]` is filled. | Every required list field goes in its type's `lists` (`task.requirements`; `release.waves`, `features`). | F-045 | bug-147 |
| W-19 | A phase's `produces` must be a path pattern; prose fails `workflow list` and `workflow show` for every workflow. | Name the file that holds the evidence; a phase with no file to name has no `produces` and ends at an approval (`release-cycle`'s retrospective since version 7, dl-030). | F-045 | |
