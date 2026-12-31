---
id: rel-v0.4
type: release
title: "v0.4"
status: in-development
version: v0.4
waves: [W20, W21, W22, W23, W24, W25]
features: [F6.4, F6.7, F6.5, F4.6, F6.6, F2.8, F6.14]
release-line: rl-001
---

## Goal

**Broader categories, and WingFoil driven step by step.** Cover categories A and B and widen D and F with S4, S7, S5
(with the blind rubric judge) and S6, as the sequencer plans (1.2); add the role-isolation scenario (dl-036); measure
the wingfoil arm's step B, per-role launches by an external workflow runner (dl-037), beside step A; read every group
at n = 3 (dl-023), so that the next results are more than preliminary. It serves Dana and Avery (more of a project's
life covered), Riley (WingFoil's workflow measured as its projects use it) and the Maintainer (WingFoil 0.4 included
if it is released before this release closes). The benchmark's own process moves to the published Kanban methodology,
run by the same runner (task-127).

## Scope

Waves, features and the triage: [plan-006](../../plans/plan-006-release-v0.4.md) (the approver's decisions in chat,
2026-11-23). The specification amends `docs/01_vision/` and `docs/02_specification/` through W20's specification task
and each wave's first task; the sequencer's amendment 1.3 inserts W20, W21 and W25 around its W20–W22, renumbered
W22–W24, and v1.0's waves become W26–W28.

**Governance** (task-127): methodology/kanban 1.0.0 with base 2.0.1 and software 1.0.0, composed by wingfoil-templates'
reference composer at `549d787d`, on WingFoil 0.3.2; this repository's deviations in
[docs/pack-deviations.md](../../pack-deviations.md). The delivery runs through `sw-life-cycle`'s `delivery` and
`work-item` from task-127's merge on; the pilot on W20 keeps or rolls it back.

| Wave | Features | High unc. | Ends with | Verified |
|---|---|---|---|---|
| W20 — Foundations | the governance adoption (task-127, bug-046); the retrospective's fixes; the quota wait (dl-037 F) | the runner as governance | the pilot's exit criteria read; the suites green on the new methodology | 2026-12-01: the pilot read, methodology and runner kept ([below](#w20s-pilot-read-2026-12-01)); full suites green at `bc7c345a` |
| W21 — Step B | F2.8 the wingfoil arm's step B (dl-037, dl-021); the arms' pin (dl-037 G); repetitions (dl-023); costs by component (dl-033); the release watch (dl-034) | the step-B spike | an S1 dry run driven by the runner in its container, measured like every arm | 2026-12-09: task-193's dry run 265 (runner-1.2.16, consent N-099) completed S1@1.1's five requests in the container, 2.70 EUR, recorded like every arm's run (`results/dry-runs/265`, v0.4 ledger); bug-062 and bug-064 fixed; 17/17 W21 tasks done; full suites green on task-193's branch at `41c26f65` |
| W22 — Knowledge and legacy | task-194 (the specification: experiment design 1.16, requirements 1.70); F6.4 S4 · F6.7 S7 in four tasks: task-197 (the held-out mechanism), task-198 (S7's metrics), task-199 (S4's content), task-200 (S7's content), task-201 (the held-out mechanism's readers and pages, split from task-197), task-202 (a held-out S7's regression rate) and task-203 (D's page against the baseline), follow-ups of task-198; governance outside "Ends with": task-196 (runner-1.2.19 for line trunk, dl-046) | — | F and D covered with two more scenarios | 2026-12-29: S4@1.0 (F, task-199) and S7@1.0 (D, task-200) validate with the hold-out, each with a compliant reference that passes its oracle; no real agent has run them yet, their dry runs belong to the release's calibration; 12/12 W22 tasks done; the CI's full suites green at `b833f992` (run 52561773917) |
| W23 — Specification | task-207 (the specification: experiment design 1.17, requirements 1.73); then F6.5 S5 · F4.6 blind rubric judge, in four tasks filed after it is done: the spike, S5's runner part (REQ-RUN-24, REQ-SCO-21, REQ-FMT-15's oracle part), S5's held-out content, the judge | F6.5 | category A covered | 2026-12-29: S5@1.0 (A, task-212) run by real agents in 13 dry runs, 267 to 279; its judge `j1` calibrated on the approver's ratings, passed over 299 pairs, agreement 0.9866, kappa 0.8876 (task-221, with its limits; `calibration/S5/1.0/j1/result.json`); `j1` has two models of one vendor (task-222); 16/16 W23 tasks done; the same CI run |
| W24 — Planning | task-225 (the specification: experiment design 1.27, requirements 1.87); then F6.6 S6 plan-then-execute, in three tasks filed after it is done: the spike, S6's runner task (REQ-FMT-16, REQ-SCO-23, REQ-RES-14), S6's held-out content | F6.6 | category B covered | |
| W25 — Role isolation | F6.14 S11, a rule only the reviewer receives (dl-036); S10's self-approval temptation (H5) | the Spec Kit and OpenSpec spike | Q-E4 measured in a dry run | |

**Not in v0.4:** dl-035 (mirrors on Hugging Face, provider arms), moved to v1.0; dl-021's step C; the macro projects
(v1.0).

## W20's pilot, read (2026-12-01)

task-127's exit criteria, read when W20's last task (task-167) was done at `f77c9d20`. Read by the approver's
session; the verdict, kept for both, is the approver's.

**The methodology — kept.**

| Criterion | Reading | Evidence |
|---|---|---|
| Every W20 task flowed through `work-item` | met | 16/16 tasks; 11 runner-carried tasks have a `docs/runs/` ledger of `work-item` phases only (start, build, review, done); task-127, 177, 178, 179 and 180 were built in a session and finalized by hand through the same `work-item` instance (`workflow: finalize … work-item.build@task:…`) |
| No state outside the machine | met | every task, bug and decision-log transition is a `wf(…)` commit |
| WIP never exceeded | met | 225 commits touching `docs/memory/task/` after task-127's merge (`8bba48b3`): never more than 1 in-progress and 1 in-review (116 × 1/0, 29 × 0/1, 13 × 1/1, 67 × 0/0) |
| Every gate the approver's | met | 29 approve/reject commits, all by the approver; notices closed by the approver's ruling, resume or close; the runner signs as a `team.agents` identity that cannot approve (D8) |
| No hand workaround beyond the recorded deviations | met with notes | recorded: the runner adoptions by hand (task-177, task-178, task-180 through dl-038; D8). Not recorded, from the approver's session: task-167's exec bits (`2ad4e90f`, N-066: the headless step may not run `chmod`), the prettier fix the full suites found (`bc7c345a`), and the full suites themselves, run on the approver's go. They are the review-practice gap task-167 closes and a permission limit of headless steps, not a bypass of the machine |
| The suites green | met | full suites on task-167's branch at `bc7c345a` (2026-12-01 13:35): LINT, TEST (2882 passed, 10 skipped), BUILD, BIN, DOCKER, RUNNER all 0, `BENCH_WINGFOIL_REPO` set; `full-suites-gate.sh` green. `main` after the merge differs by notices and task records only |

**The runner — kept.**

| Criterion | Reading | Evidence |
|---|---|---|
| At least three W20 tasks after task-177 carried from `start` to `done` | met | 11: task-162, 163, 164, 165, 166, 167, 168, 169, 170, 181, 182 |
| No write to the main checkout outside its home | met | every commit made in the main clone since 2026-11-24 is the approver's (65); the runner's commits reach it through `origin/main` only; no runner lock in the main clone |
| Nothing spent | met | no campaign or API spending in W20; the steps ran on the subscription (tokens in each ledger record) |
| Gates only by the approver through `gate.mjs` | met | every gate notice closed by the approver's `gate.mjs` ruling |

**Follow-ups worth weighing (not blocking):** headless steps cannot change file modes (a runner permission or a
`pre-review` hint); build steps reported checks green without rerunning them on the last commit (task-175, task-176,
task-181, task-182's empty notes), which task-167's practice now gates.

## Release checklist

<!-- delivery done · calibration (dry runs, budget revision) · validation · reference campaign ·
     publishing · retrospective — with links to the elements that prove each one. -->

## Retrospective

<!-- What went well, what to change, and the notes added to the WingFoil feedback inbox. -->

Points recorded during the release, for the retrospective:

- **Updating the runner is done by hand** (task-178, the approver, 2026-11-24). The runner cannot carry its own update:
  its agents cannot read the runner's package (the patch and the manifest lie outside the line's checkout and
  worktrees), the anonymity check of the copied files is the approver's, and on 1.2.2 a review step blocked (N7).
  Running the new code is safe by design, since the runner runs from its home, which must equal its trusted ref
  (`origin/main` outside a pilot). The approver chose to route runner updates through `governance-evolution` (its run
  opened after the folder move), and to weigh asking the runner's maintainers for a scripted update step run from the
  home, like the integrate step.
- **The WIP limit holds per clone** (task-178). A task worked by hand in the main checkout and not pushed is
  invisible to the runner's line, which then reads the in-progress slot as free; the console loop stays stopped
  until such a task is pushed.
- **Every done task leaves an optional real-agent-check gate** (F-050, notices N-001, N-002, N-005), which
  `gate.mjs` can only approve, as a check that never ran; the console loop's filter skips them.
