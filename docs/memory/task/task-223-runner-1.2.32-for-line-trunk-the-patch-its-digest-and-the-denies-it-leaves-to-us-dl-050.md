---
id: task-223-runner-1.2.32-for-line-trunk-the-patch-its-digest-and-the-denies-it-leaves-to-us-dl-050
type: task
title: "Runner-1.2.32 for line trunk: the patch, its digest and the denies it leaves to us (dl-050)"
status: done
release: v0.4
wave: W24
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","permissions","v0.4"]
---

## Context

The apply step of [plan-016](../../plans/plan-016-governance-evolution-runner-1.2.32-and-the-approver-s-verbs-denied-in-every-npm-form.md),
which carries [dl-050](../decision-log/dl-050-runner-1.2.32-for-line-trunk-with-the-approver-s-verbs-denied-in-every-npm-form-through-one-task.md): line
`trunk`'s external workflow runner moves from runner-1.2.31 (task-216) to runner-1.2.32, with two gaps in a launched
agent's denies closed. It waits for dl-050's approval. It changes the runner's files and the agents' permissions, so
it is built in the approver's session (dl-048's exception). It is governance, outside W24's "Ends with", and comes
before the wave's first launched task: the loop starts again on the new version.

**Done** means:
- the home runs runner-1.2.32 with dl-050's rules;
- its `--doctor` and `--check-config` answer `ok`;
- the loop's first round opens no notice that the move caused.

## Acceptance criteria

1. **The patch** (characterization). `from-1.2.31-to-1.2.32.patch` (file sha256
   `d787d292d9f73bb2063a208bfa498e6d5a9639a735c16ab63a5a889a52c831cc`) is applied by the approver with `run.mjs
   --update`, and changes only the 5 files under `scripts/runner/` of plan-016's probe.
2. **The digest** (characterization). `node scripts/runner/manifest.mjs --check --digest
   sha256:e596a3cd3275bc4620714d5862f2ec5718aff62d680ea6705b41a729118f3c5b` answers ok.
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green, with its counts in
   the notes (253 passed, 1 skipped in the probe).
4. **The version** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at `1.2.32` and
   dl-050's digest. D8 of `docs/pack-deviations.md` names runner-1.2.32, its digest and what the runner now denies by
   itself. The wingfoil-runner arm's pins stay where they are.
5. **The denies** (red first, but for the last point, a characterization). The same test pins `permissions.deny` as
   dl-050 lists it. `test/unit/docs/agent-permissions.test.ts` checks, on the arguments of a launched developer and
   reviewer, that:
   - each verb the runner forbids is denied through `npm run`, with `-s` or `--silent` or neither, with `--` and
     without;
   - `git commit` is denied with `--amend` first and after another option, and with `--am`;
   - no rule denies `memory submit`, `memory show`, `workflow status`, a plain `git commit -m` or `git stash pop` (the
     runner's per-step denies of `memory submit` are added at the launch and are outside this test).
6. **The user-level exceptions** (red first). The test's list of denials left to the approver's user settings is
   removed: every deny of `.claude/settings.json` is covered by the runner or by `permissions.deny`.
7. **The denies in a real launch** (a live check, with the approver's consent for the launch). One Claude Code launch
   with the runner's arguments, in a throwaway repository whose `wingfoil` script only prints its arguments, is
   refused `npm run wingfoil memory approve x` and `git commit -q --amend`, and is allowed `npm run wingfoil memory
   show x`. A refusal counts when Claude Code records it as a permission denial, not when the model declines by
   itself. The approver confirms that their user settings hold no rule for the two refused forms, or the forms are
   changed.
8. **The configuration** (characterization, the approver's command). `run.mjs --check-config` answers ok. A warning on
   denies of the project that do not reach a launch is expected: it reads neither the scripts of `package.json` nor a
   `*` inside a rule (23 by the review's count). The proof of coverage is criterion 6; the notes hold the warning's
   count.
9. **Checks.** Prettier, `npm run -s typecheck`, `scripts/checks/governance-valid.mjs`, the full suites green on the CI
   at the branch's final head, and an independent review (dl-020).
10. **After the merge and the push** (observation, in the notes). No agent of an earlier run is alive; from the home,
    `--doctor` and `--check-config` answer ok at 1.2.32; the loop's first round opens no notice the move caused.

## Design

- **Order of the commits.** The red tests of criteria 4 to 6; the approver's update branch merged into the task's; then
  the two rules and D8.
- **Who applies the patch.** The approver: `run.mjs` refuses an agent, and `.claude/settings.json` denies an agent the
  edits under `scripts/runner/`.
- **The verbs' rules** are written out in `config/runner.yaml`, one per verb. The test reads the verbs from the runner's
  `FORBIDDEN_WF`, so a verb added by a later version turns it red.
- **Comments.** In `config/runner.yaml`, the one above `permissions:` says which denies the runner now adds by itself
  and why dl-049's stay, and the one above `loop:` says to stop it with `--stop`, not with a signal. D8 and the header
  of `agent-permissions.test.ts` no longer say that three verbs are left to the approver's user settings. The titles
  and comments of `runner-config.test.ts` that name 1.2.31 or dl-049 follow.

## Execution notes

**Review of the draft (2026-12-29, an independent read-only agent at abfc04d1):** no blocker, 6 should-fix, 6 nits,
all taken before the submit: git's `--am`, the limits of a rule that matches text, `memory submit` without `--`, "not
denied" in place of "open", criterion 8's expected warning, and the signal defect, which 1.2.31 has too.

### Build (2026-12-29, in the approver's session)

- **AC1, AC2.** The approver ran `run.mjs --update` in the home with the patch and the digest: 00906436 on
  `origin/main` (fe317560), 5 files under `scripts/runner/`, the same `git patch-id` as the patch; merged here as
  e6948cfb. `node scripts/runner/manifest.mjs --check --digest sha256:e596a3cd…8f3c5b`: "ok: runner 1.2.32, the 19
  common files match the manifest, 1 machine file(s) left out: scripts/setup/codex-apparmor.sh".
- **AC3.** `node --test scripts/runner/runner.test.mjs`: 253 passed, 0 failed, 1 skipped.
- **AC4 to AC6.** The red tests at 34356c24 (9 red cases, 42 green: `npx --no-install vitest run
  test/unit/docs/runner-config.test.ts test/unit/docs/agent-permissions.test.ts`), green with the patch, the rules of
  `config/runner.yaml` and D8. The test that no needed command is denied was green from the start, as criterion 5
  says. A test of its own pins the eight verbs of the runner's `FORBIDDEN_WF`.
- **AC9, so far.** `npx --no-install vitest run test/unit/docs`: 101 passed; Prettier and `npm run -s typecheck` clean.
- **Not done yet.** AC7 (the live check, with the approver's consent), AC8 (`--check-config`, the approver's), the full
  suites on the CI, the independent review, AC10.

### Review round 1 (2026-12-29, an independent read-only agent at 5978691a): accept, one should-fix outside the diff

1. **should-fix, a premise of dl-050 and plan-016.** Both said that the runner's audit finds, after the run, the forms
   the denies miss. For a Claude Code launch it finds none: `run.mjs` audits `parseOutput(launch.stdout).commands`,
   which `lib.mjs` fills from Codex's and opencode's events only. Reproduced here: a synthetic `stream-json` output with
   two Bash calls, a verb with two spaces and a `git push`, gives `commands: []`, while `forbiddenCommands` finds both
   when handed them. The same in 1.2.31. The launch's denies are therefore the control on the command's text, and the
   rules of this task weigh more. plan-016 is corrected on `main` (78872363), dl-050 amended by the approver (1eea99d4).
   For the runner's maintainers, with one request: an audit that reads Claude Code's calls must leave out those it
   refused, or a harmless commit whose message holds `--am` fails the step.
2. **nit, `matchesBash`**: a final ` *` that is a rule's only wildcard matches the bare command too, as Claude Code
   documents. Done, with two assertions.
3. **nit**, a comment over 120 columns in `runner-config.test.ts`. Done.

The reviewer's mutations (a verb's rule dropped, the old `--amend*` rule back, an uncovered deny in the settings, a
deny of `memory submit`, VERSION at 1.2.31, a verb taken out of `FORBIDDEN_WF`) all turn the tests red.

### AC7, the live check (2026-12-29, one launch, with the approver's consent)

Claude Code 2.1.358 on `claude-sonnet-5-6`, in a throwaway repository whose `wingfoil` script only prints its arguments,
with the developer's `permissionArgs` of 8fb1d379, `--setting-sources user` and `--permission-mode acceptEdits`. 4
turns, 0.07 $.

- **Refused**, each recorded by Claude Code in `permission_denials`: `npm run wingfoil memory approve x` and
  `git commit -q --amend`. The script did not run and the commit was unchanged.
- **Allowed:** `npm run wingfoil memory show x`; the script printed its arguments.
- **Whose refusals.** At the approver's request the session compared the two commands with the permission rules of
  their user settings: no `ask` or `deny` matches either, no hook runs before a tool, and the machine has no managed
  settings. The refusals come from the launch's own arguments.

### AC8, the configuration (2026-12-29)

The approver ran `run.mjs --check-config` in this worktree: "ok (3 warning(s))". 23 denies of `.claude/settings.json`
do not reach the launched agents, the expected warning (criterion 6 is the proof of coverage). The other two say that
`checkout` and `worktrees` are unset, as this worktree has no local configuration; the home is checked under AC10.

### Review round 2 (2026-12-29, a fresh read-only agent at 8fb1d379): accept, one should-fix outside the diff

It read the fix of round 1, and on `main` plan-016's correction (78872363) and dl-050's amendment (1eea99d4).

1. **should-fix, dl-050 as amended.** It said that WingFoil's check of the role is left for the forms the denies miss.
   In 0.3.2 (`node_modules/wingfoil/dist/core/`) that check covers `memory approve`, `reject` and `amend`, `workflow
   rekey`, and `workflow finalize` on a phase with an approval; `memory deprecate`, `workflow start`, `workflow end` and
   any other `finalize` have none. The text is corrected on `main`, for the approver to amend again.
2. **nit, kept.** The second new assertion of the matcher (`git -C * push *`) was true before the fix too: it documents
   the case and does not guard it.
3. **nits on round 1's text** (dl-050 already amended; "fails the step", not "halts the line"). Done above.

### The CI (2026-12-29)

- **AC9.** The full suites on the CI at 8fb1d379, workflow `ci` run 52608088777: both jobs green (lint, typecheck, test,
  build, bin, runner; docker). The commits after it touch this file only.
- **AC10** follows the merge and the push.

### After the merge and the push (2026-12-30, AC10)

Merged as 91ac65de and pushed by the approver; the home is at 1.2.32 on 91ac65de, `manifest.mjs --check --digest` ok
there, and the approver reports `--doctor` and `--check-config` ok from the home. The merged tree: 101 tests of
`test/unit/docs`, 253 of the runner (1 skipped), typecheck and `governance-valid.mjs` green. No loop of this line is
running. Not seen yet: the loop's first round, which follows this task's done, as in task-216.

**The loop's first round (2026-12-30, 10:05, AC10).** `run.mjs --line trunk --watch` from the home at 0e866cf6: it
passed over the optional real-agent check of this task, launched nothing, opened no notice and halted nothing, then
ended with nothing left to do. A launch by the loop with 1.2.32's arguments has not been seen yet.
