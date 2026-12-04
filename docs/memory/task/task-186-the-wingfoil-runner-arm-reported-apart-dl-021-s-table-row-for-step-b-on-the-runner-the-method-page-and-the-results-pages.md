---
id: task-186-the-wingfoil-runner-arm-reported-apart-dl-021-s-table-row-for-step-b-on-the-runner-the-method-page-and-the-results-pages
type: task
title: "The wingfoil-runner arm reported apart: dl-021's table row for step B on the runner, the method page and the results pages"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-FMT-05, REQ-RUN-17]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["arm","runner","step-b","dl-037","site","v0.4"]
needs: [task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first]
---

## Context

The reporting half of [task-173](task-173-the-wingfoil-runner-arm-the-wingfoil-arm-s-step-b-on-the-external-runner-its-hypothesis-written-first.md)'s acceptance
criterion 4, filed by its review round 1 (F1). **Done** means: dl-021 carries the row for step B on the runner and the
site reports the arm apart, never as the wingfoil arm's headline.

## Acceptance criteria

1. [dl-021](../decision-log/dl-021-the-wingfoil-arm-follows-wingfoil-s-workflow-model-in-three-steps-each-on-the-wingfoil-release-that-enables-it.md)'s table gains the row for step B on the runner. A body edit of an approved
   decision is a memory write refused to a headless session: **the approver's session makes it** (the row's text is
   dl-037 B: the runner, its tag and digest, reported apart, read against D on WingFoil 0.4).
2. The method page names the arm, its hypothesis and its failure rule, and says it is reported apart (red first: the
   site tests).
3. The results pages report the arm apart from the wingfoil arm's headline and step A (red first).

## Design

The site reads arms through `loadArm` (a `step_of` arm loads with its base's fields): `src/site/method.ts` and the
results pages key on `arm.name`; the arm's manual is its own.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Developer, 2026-12-03. No real-agent session, so nothing was spent.

**Criterion 1 is not done: it is the approver's.** No decision was edited. The row proposed for dl-021's table, after
step B's (the runner's tag and digest read from `arms/wingfoil-runner/arm.yaml`):

```markdown
| **B on the runner** (dl-037 B) | the campaign's pin (0.3.2; on 0.4 read against D) | An external workflow runner (tag runner-1.2.11, manifest digest `sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be`) launches the steps one per role; a wrapper answers the gates as the fixed approver. Reported apart: never the wingfoil arm's headline, never a replacement for A; on WingFoil 0.4 it is read against D. | dl-037 approved; the spike (task-172) shows R1–R6 hold in the run's container |
```

After editing the table in <trunk checkout>:

```sh
cd <trunk checkout>
npm run -s wingfoil -- memory amend dl-021-the-wingfoil-arm-follows-wingfoil-s-workflow-model-in-three-steps-each-on-the-wingfoil-release-that-enables-it --reason "task-186 criterion 1: the table row for step B on the external runner, as dl-037 B amends step B"
```

**Criterion 2** (red first): the method page's paragraph `{#wingfoil-runner-arm}`, pointed to from the list of arms and
from the headline; its sources are in `test/unit/site/method-statements.test.ts`. Red in
`test/unit/site/method-wingfoil-runner.test.ts`: 5 of 5 failed before the text.

**Criterion 3** (red first): `test/unit/site/runner-arm-site.test.ts`. 4 of its first 5 tests failed before the code (the
fifth, no section without such an arm, is a characterization); the sixth (no section on a category the arm did not run)
failed before its fix. The two tests added to `render.test.ts` (slices and review loop of such an arm) were written
after the code: characterization.

- **How an arm is known to be apart:** its runs recorded `workflow_runner` in `run.json` (REQ-FMT-06), never its name
  and never the working tree's `arm.yaml`. This differs from the Design line (keyed on `arm.name`): the records are
  what ran.
- **Left as they were:** the parity, cost-by-component, comparison and run pages list every arm under its own name; none
  of them is the wingfoil arm's headline.
- **Also fixed:** the method page's pins read "no run recorded a commit" for `harnesses.wingfoil-runner`; they now name
  the commits the runs recorded of the runner (`runner-arm-site.test.ts` fails on that line with the fix removed, checked
  after it was written).
- **Requirements 1.68** amends REQ-RES-03.
- **Checks:** `npm test -- --maxWorkers=2`: 190 files, 2968 tests passed, 10 skipped; `npm run lint` clean.
- **`wingfoil` commands:** `workflow next` as declared; `memory submit` moves the task to in-progress.
- **Found, not this task's:** `npm run typecheck` fails on `scripts/exec-bits.mjs` (lines 29–38), a file this branch does
  not change (its last commit is `bc7c345a`).

**Build step, 2026-12-03 (developer).** No code changed: the branch's three commits (`d13b5e72`, `51e9e004`, `60269d62`)
were checked again at `60269d62`. `npm test -- --maxWorkers=2`: 190 files, 2968 tests passed, 10 skipped;
`npm run lint` clean; `typecheck` not run again. dl-021's table still has no row for step B on the runner, so
criterion 1 is open and the step stops on a question to the approver. `.wingfoil/memory.yaml` declares `decision-log`
`amendable: true`; `memory amend` was not run. `wingfoil workflow next` as declared.

**Build step, 2026-12-04 (developer). Criterion 1 is done.** The approver approved the row (N-091), and commit
`159a62a5` on main (`wf(decision-log): amend dl-021-…`, `Approver: Roberto Pompermaier`) adds it to dl-021's table:
`git show 159a62a5` shows one added line, the row proposed above. Its tag and manifest digest are those of the comment
in `arms/wingfoil-runner/arm.yaml` on the branch. This session did not run `memory amend` and did not edit dl-021. No
code changed: at `60269d62`, `npm test -- --maxWorkers=2`: 190 files, 2968 tests passed, 10 skipped (654 s);
`npm run lint` clean; `typecheck` not run again. `wingfoil workflow next` as declared (it lists this task's build
among its ready steps).
