---
id: task-208-fix-bug-058-and-bug-071-tsc-clean-on-main-and-a-headless-step-may-run-pre-review.sh
type: task
title: "Fix bug-058 and bug-071: tsc clean on main, and a headless step may run pre-review.sh"
status: in-progress
release: v0.4
wave: W23
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-04]
fixes: [bug-058-tsc-is-red-on-main-scripts-exec-bits.mjs-from-task-167-leaves-its-split-results-possibly-undefined-so-pre-review-fails-on-every-branch, bug-071-a-headless-step-is-refused-bash-scripts-pre-review.sh-the-runner-s-permissions-lack-the-form-agents.md-names-before-a-review-round]
tags: ["bug","review-practice","runner","v0.4"]
---

## Context

Two bugs that leave the check AGENTS.md asks for before a review round useless on the runner's line, both seen on
task-207 (three review rounds lost to a markdown line over 120 characters, 2026-12-22):

- [bug-058](../bug/bug-058-tsc-is-red-on-main-scripts-exec-bits.mjs-from-task-167-leaves-its-split-results-possibly-undefined-so-pre-review-fails-on-every-branch.md): `npx tsc --noEmit -p .` is red on `main` since task-167, in `scripts/exec-bits.mjs`
  only, so `scripts/pre-review.sh` exits 1 on every branch and its exit code tells an agent nothing.
- [bug-071](../bug/bug-071-a-headless-step-is-refused-bash-scripts-pre-review.sh-the-runner-s-permissions-lack-the-form-agents.md-names-before-a-review-round.md): a headless step is refused `bash scripts/pre-review.sh main`, the form AGENTS.md names;
  `config/runner.yaml`'s `permissions.extra` does not list it.

W23, before S5's tasks, so that their review rounds start from a check that can be green. **Done** means:
`pre-review.sh main` exits 0 on a branch with nothing of its own wrong, and a headless step may run it as AGENTS.md
writes it.

## Acceptance criteria

1. Red first: `scripts/exec-bits.mjs`'s parsing of `git ls-files -s -z` output, exported (e.g. `parseLsFiles(out)`),
   skips a row with no tab and returns entries typed `{ mode: string, path: string, head: string }`; a unit test in
   `test/unit/scripts/exec-bits.test.ts` on a malformed row fails before the change.
2. Characterization: `npx tsc --noEmit -p .` exits 0 on the task's branch; `node scripts/exec-bits.mjs` still reports
   a tracked `*.sh` with a shebang and mode 100644 (the existing tests keep their outcomes).
3. Red first: `test/unit/docs/runner-config.test.ts` pins `Bash(bash scripts/pre-review.sh:*)` in
   `permissions.extra`, and fails before `config/runner.yaml` gains it.
4. Characterization: `bash scripts/pre-review.sh main` exits 0 on the task's branch (every stage green, `tsc`
   included), and its output is in the notes.
5. Checks: the docs and scripts tests, the full suites (the CI's live check before the review); an independent review
   (dl-020). The notes say in one line why task-167's own pre-review did not catch bug-058.

## Design

`tracked()` splits its rows through a small exported parser that narrows each field (a row with no tab or no mode is
skipped), so `modeProblems(tracked())` type-checks under `checkJs` and `strict` with no cast and no `// @ts-` comment.
`permissions.extra` gains one line after `node scripts/checks/:*`, with the comment naming bug-071. Out of scope: the
`npm run pre-review` and `npm run -s pre-review` forms (already allowed), and `.claude/settings.json` (task-206's
base, unchanged). After the merge, the approver closes both bugs: `fixed_by` set by hand, then `approved → fixed`.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- Red first, committed before the fix: `parseLsFiles` test (`test/unit/scripts/exec-bits.test.ts`) and the
  `Bash(bash scripts/pre-review.sh:*)` pin (`test/unit/docs/runner-config.test.ts`) both failed
  (`npm run test -- <the two files>`: 2 failed, 25 passed).
- Fix: `scripts/exec-bits.mjs` gains the exported `parseLsFiles` (skips a row with no tab, mode or path); `tracked()`
  uses it, and the first-line read gets `?? ''` (the second tsc error source under `noUncheckedIndexedAccess`).
  `config/runner.yaml` `permissions.extra` gains the pre-review line.
- After: `npm run test -- test/unit/scripts test/unit/docs`: 27 files, 219 tests passed. `npm run -s typecheck`: exit 0.
- `npm run -s pre-review -- main` on the branch: every stage green, `tsc` included, final line `pre-review: green`.
  The form `bash scripts/pre-review.sh main` was itself refused in this headless step (bug-071, until the runner
  reloads `config/runner.yaml`), so the equivalent npm form was run.
- Why task-167's own pre-review did not catch bug-058: not established; the evidence available in this step does not
  show it (the file was added in task-167's commit, and the red was only seen by later full-suites runs).
- Not run here: the full suites (the CI runs them before the review). Prettier was run only as pre-review's check
  (green), `npx prettier --write` being refused.

**Review (2026-12-22, reviewer, a fresh headless session, read-only on the code).** Checked against the Design, the
acceptance criteria and REQ-NFR-04. On the branch head 366ed383: `npm run -s typecheck` exit 0;
`npm run test -- test/unit/scripts test/unit/docs --maxWorkers=2`: 27 files, 219 tests passed (the coverage threshold
error of a targeted run is not a test result); the runner's live check full-suites: passed. `parseLsFiles` narrows
with no cast and no `// @ts-` comment, `tracked()` keeps its outcomes (the repository check in `exec-bits.test.ts`
passes), and the `permissions.extra` line sits after `node scripts/checks/:*` with its comment, as the Design says.
Findings:

- nit (AC5, fixed here): the notes left "why task-167's pre-review missed bug-058" open. Why: task-167's last
  `pre-review` run (green, tsc included) came before `scripts/exec-bits.mjs` was added in a later fix round
  (dc623b22, 8ec025cf), and that round ran only targeted tests and the full suites, which do not run the typecheck.
- should-fix, outside this change (the class of bug-058, a type error that reaches `main` unseen): neither the CI nor
  `scripts/full-suites.sh` runs `npm run typecheck`, and `npm run build` compiles `src/` only. Recorded as bug-072,
  with the structural fix (a typecheck stage in both). No other instance: `tsc` is clean on the whole project now.
- `wingfoil` commands, declared vs observed: `wingfoil memory add --type bug …`: declared a draft from the template
  with one commit; observed the draft bug-072 and its `wf(bug): add …` commit, the body filled after it.
