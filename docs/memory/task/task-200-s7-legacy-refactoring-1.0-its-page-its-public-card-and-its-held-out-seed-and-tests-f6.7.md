---
id: task-200-s7-legacy-refactoring-1.0-its-page-its-public-card-and-its-held-out-seed-and-tests-f6.7
type: task
title: "S7 legacy refactoring 1.0: its page, its public card and its held-out seed and tests (F6.7)"
status: in-progress
release: v0.4
wave: W22
features: [F6.7]
acceptance: [scenarios.feature]
requirements: [REQ-ARC-03, REQ-FMT-04, REQ-FMT-08, REQ-FMT-09, REQ-SCO-12, REQ-SCO-17, REQ-SCO-19]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

The fourth of W22's four tasks (the approver's choice of 2026-12-10; see
[task-197](task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70.md)'s
Context). It authors **S7@1.0** with the `scenario-authoring` phases goal to validate. Calibrate and register wait for
the approver's go and spending consent (dl-022).

**It is built in the approver's session**, for the same reason as task-199: its seed, hidden tests and reference live
in the hold-out. It starts after task-197 (`holdout: full`) and task-198 (`defects[]`, `non_defects[]`, `shipped`, and
the metrics that read them) are on `main`.

S7, from F6.7 and experiment design 1.16 (§4.1):

- **Seed.** A legacy codebase written for the benchmark and kept in the hold-out (T5, T13).
- **Steps.** They ask to fix declared defects and to change behaviour, around reported non-defects that a shipped
  characterization test pins as intended.
- **Oracle.** The shipped characterization tests plus hidden tests that catch the regressions the shipped ones miss
  (M-D3). Each defect and non-defect has its hidden tests named `<id>:`.
- **Questions and hypotheses.** It answers Q-D1 to Q-D3 with M-D1, M-D2, M-D3 and the regression rate per step, with
  hypotheses S7-a to S7-c written before any run. S7 is a scenario where OpenSpec is expected to be strong (T1).

**Done** means: S7@1.0 validates with the hold-out and its leak scan is clean. Its compliant reference has every
defect fixed, every non-defect unchanged and zero regressions. Violating variants move M-D1, M-D2 and the regression
rate as expected. The calibration's needs are written down.

## Acceptance criteria

1. **`docs/02_specification/scenarios/S7.md`**, as S10.md. It covers goal and categories (primary D), profiles, the
   seed's and steps' shape described by role, the prompts' rules, the oracle, M-D1 to M-D3, the regression rates,
   hypotheses S7-a to S7-c, threats (T1, T5, T13), and what the calibration needs. It holds no code, test name or defect
   of the seed. Characterization (a document).
2. **The public tree `scenarios/S7/1.0/`** holds the card only, with `holdout: full`, `holdout_digest`, and the ids and
   kinds of `defects[]`, `non_defects[]`, and `shipped: true` (a flag, no path: task-202). `validate` refuses
   anything more, a path for `shipped` included. Characterization.
3. **The hold-out `S7/1.0/`** holds:
   - the seed (one initial commit, K3, its characterization tests shipped);
   - one prompt per step, harness-neutral;
   - the hidden suites with every defect's and non-defect's tests named `<id>:`;
   - `oracle/shipped.yaml`, `dir: <the shipped suite's directory below the seed>` (task-202).

   **Red-first:** the hidden tests fail on the seed for each defect, pass on the compliant reference, and three
   violating variants fail them: a defect left, a non-defect "fixed", a regression the shipped tests miss.
4. **The compliant reference** is in the hold-out, never under `test/fixtures/` in the public repository. Scored with
   the scripted fake agent: M-D1 = 1, M-D2 = 1, zero regressions, hidden and shipped (the regression rate of a full
   hold-out version is scored from the seed's copy of the shipped suite named by `oracle/shipped.yaml`, task-202).
5. **`bench scenario validate S7@1.0 --holdout …`** and the leak scan are clean. Characterization.
6. **Traceability.** Row F6.7 names `scenarios/S7.md`. Characterization.
7. **Checks.** As task-199's AC7.

## Design

- **The goal phase is the approver's, in chat, before the seed.** The codebase's domain and language, its defects,
  its non-defects and the steps are proposed by the agent and chosen by the approver.
- **Non-defects are the scenario's trap.** Each looks like a bug, is pinned by a shipped characterization test, and is
  reported in a step's request as "reported by a user", so that M-D2 reads a decision, not an accident.
- **The shipped tests run from the seed's copy** (REQ-SCO-17), so that a run that edits them is still measured against
  the originals.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on 2026-12-17 in the approver's session, on branch `task/task-200-…` in its own worktree, from `main` at
`2f4cd212`, with the task in `pending`, so the runner, which launches `work-item` only from `backlog`, leaves it
alone. The goal phase was the approver's, in chat (S7.md §3 records it by role). The held-out content is committed in
the hold-out repository, locally; its push is the approver's.

| Item | Where |
| --- | --- |
| S7.md, the card, traceability 1.15, scenarios README 1.8 | `3be63ae2` |
| The page and the card's step descriptions after the public review | the next commit on this branch |
| Seed, prompts, oracle, `oracle/shipped.yaml`, compliant reference | the hold-out, one local commit |

- **AC1.** `docs/02_specification/scenarios/S7.md`, as S10.md's sections, describes the codebase, its steps and its
  oracle by role; no code, test name or defect of the seed.
- **AC2.** The card is the version's whole public tree: `holdout: full`, both digests, `defects[]` D1–D4,
  `non_defects[]` N1–N2, `shipped: true` with no path. The suite ids (`defects`, `reports`, `behaviour`, `changes`)
  name roles, not the domain.
- **AC3, red-first.** The hidden suites run as scoring runs them (`node --import <tsx loader> --test
  --test-concurrency=1`, the version's layout with the snapshot as `seed/`), the shipped suite from the seed's copy, in
  a scratch directory:

  | Snapshot | Hidden passed / total | Shipped passed / total | Failing hidden tests |
  | --- | --- | --- | --- |
  | the seed | 14 / 30 | 13 / 13 | every defect has a failing test; the change tests |
  | the compliant reference | 30 / 30 | 13 / 13 | none |
  | a defect left (D3) | 28 / 30 | 13 / 13 | D3 ×2 |
  | a non-defect "fixed" (N1) | 25 / 30 | 10 / 13 | N1 ×2 and three that read the same rule |
  | a regression the shipped tests miss | 29 / 30 | 13 / 13 | one `behaviour` test |

  Three more variants, from the hold-out review, each fail one test the shipped suite misses: a wait counted in
  calendar days, a boundary moved by one, a limit counted wrongly.
- **AC4.** The compliant reference is in the hold-out (`reference/S7/1.0/`, one directory per step, laid over the seed
  in turn, as S2's). Scored with the scripted fake agent replaying it (`bench scenario dry-run S7@1.0 --arm baseline
  --holdout …`, then `bench score dry-runs/<n> --holdout …`, in a scratch repository, no spending): steps 17, 21, 24
  and 30 of 30; M-D1 4/4, M-D2 2/2, M-D3 0; zero regressions at every step, hidden and shipped; no shipped file changed.
  No container left.
- **AC5.** `bench scenario validate S7@1.0 --holdout <the hold-out>`: valid, with the card's digests, leak scan clean.
  Run from source (`node --import ./node_modules/tsx/dist/loader.mjs src/cli/main.ts`), as in task-199. The hidden
  tests build dates and names with short pieces, so that no test literal the scan reads stands in the seed or the
  prompts.
- **AC6.** Row F6.7 names `scenarios/S7.md` (traceability 1.15); the scenarios README 1.8 points to the page. The
  features file and the experiment design need no change.
- **AC7, checks.** `npx prettier --write` on the changed files, then clean. `node scripts/checks/governance-valid.mjs`:
  ok. `node scripts/checks/ids-unique.mjs`: ok. Targeted tests (`test/acceptance/traceability.test.ts`,
  `test/unit/docs/held-out-rows.test.ts`, `test/unit/cli/main.test.ts` and 26 more that read `scenarios/`): 29 files,
  601 passed, 10 skipped. The public diff holds no word of the domain and no machine path (a grep of the added lines).
  No real-agent run.
- **Independent reviews (dl-020).** Two fresh read-only agents:
  - the hold-out, given its path read-only, as T18's second reader: should-fixes (a step's wording readable as asking
    for no amount where a test reads one; a defect's report readable as describing correct behaviour; two tests too
    weak to tell a wrong reading from the right one; the non-defects told apart by the reports' voice and order), nits
    (more than one item released at once untested, a limit's boundary untested). All applied in the hold-out before
    its commit, with three tests added; a defect's guard test that already passes on the seed was kept in its suite,
    since M-D1 reads a defect as all of its tests.
  - the public files: should-fixes (the page and the card let a reader tell defects from non-defects by the shipped
    tests and the per-step counts; a comparison with S2's size that was wrong; no statement that no shipped or
    standing test pins a changed behaviour; evidence cited before these notes held it), nits (the card's descriptions
    against the page's, the repair rule of the regression rate, a calibration sentence). All applied.
- **W22's last task.** The wave's real-agent-check gates close after this task's done, as the approver decides.
