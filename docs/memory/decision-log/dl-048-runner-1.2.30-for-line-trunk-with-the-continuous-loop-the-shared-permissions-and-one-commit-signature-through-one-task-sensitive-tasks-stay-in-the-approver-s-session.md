---
id: dl-048-runner-1.2.30-for-line-trunk-with-the-continuous-loop-the-shared-permissions-and-one-commit-signature-through-one-task-sensitive-tasks-stay-in-the-approver-s-session
type: decision-log
title: "Runner-1.2.30 for line trunk with the continuous loop, the shared permissions and one commit signature, through one task; sensitive tasks stay in the approver's session"
status: approved
tags: ["governance","runner","permissions","v0.4"]
---

## Context

The external workflow runner runs this repository's work items on line `trunk`, at runner-1.2.26 since task-204
(dl-047). The runner's coordination relayed four changes the approver decided for every software project on the runner,
to be adopted together: runner-1.2.30 (announced on 2026-12-21; it replaces 1.2.28 and 1.2.29), the execution model
with the runner (2026-12-18), the agents' shared permissions (2026-12-18, extended on 2026-12-21) and one commit
signature (2026-12-18). The approver chose this line's keys and extras on 2026-12-18 and 2026-12-21.

[plan-014](../../plans/plan-014-governance-evolution-runner-1.2.30-the-continuous-loop-the-agents-shared-permissions-and-one-commit-signature.md) assesses runner-1.2.27 to 1.2.30 for this line, records a probe on a disposable clone at
`5a942330` with `from-1.2.26-to-1.2.30.patch` (patch, digest, runner tests 235 passed and 1 skipped, `--check-config`
ok, also with every key below), and lists what the permissions and the signature change.

## Options

1. **All four through one task, built in the approver's session; sensitive tasks stay in session as a declared
   exception.** One stop of the line, one run of the full suites, one review for the four, as the coordination asks.
2. **Runner-1.2.30 alone, the rest later.** Smaller, but the coordination asks for one package, and the permissions and
   the signature would need a second stop and a second review.
3. **Stay at runner-1.2.26.** The line keeps a loop that ends on halts, the full suites stopped by the runner's limit
   read as a red, and a push sequence of five commands; it falls behind the model every other project adopts.

## Proposal

Option 1, through [task-206](../task/task-206-runner-1.2.30-for-line-trunk-the-patch-its-digest-the-continuous-loop-the-shared-permissions-and-one-commit-signature-dl-048.md), built in a session, since it changes the runner's own files and the agents'
permissions.

**A. Runner-1.2.30.**
1. **The patch.** `patches/from-1.2.26-to-1.2.30.patch` of the runner package (file sha256 `0c8aaf18…`), through the
   approver's `run.mjs --update` from the home or applied in the task's worktree. It changes 8 files under
   `scripts/runner/`.
2. **The digest.** `sha256:771c425b95483dabce44bb4d8d86c7268219d91366d97623cfeb339120dcd18a`, checked on the update's
   branch or after the merge.
3. **Tracked keys** in `config/runner.yaml`:
   - `loop.stop_on: line` and `loop.on_halt: wait`, in place of `stop_on: none` and `ignore_notices`;
   - `loop.on_failure: wait`;
   - `limits.environment_retries: 3` and `limits.environment_retry_minutes: 10`;
   - `launch.allow: [work-item, governance-evolution]`.

**B. The execution model.** One continuous loop for the project (`run.mjs --line trunk --watch`, with
`loop.max_hours: 8` in `config/runner.yaml` as the other projects on runner-1.2.30), which opens a notice and goes on
when something blocks; agents launched by the runner only; the approver acts through
`gate.mjs`, `--resume`, `sync.mjs` and the loop's daily restart. **The exception:** a task that touches the hold-out
repository or a credential stays `pending` and is built in the approver's session, never by the runner (task-199,
task-200, task-205, and this decision's task-206, which changes the runner itself).

**C. The shared permissions.** A tracked `.claude/settings.json` with the common base for software projects as it is
(100 rules on 2026-12-21) and this repository's extras:
- deny `git push`, `git -C * push`, `git -C * push *`;
- allow `npx --no-install prettier *`, `npx --no-install tsc *`, `npm run -s pre-review*`, `npm run -s test:runner*`,
  `nice -n 19 npx --no-install vitest run *`, `bash scripts/pre-review.sh *`;
- ask `npm run -s test:docker*`, and `Read` and `git -C` on the hold-out repository;
- `.claude/settings.local.json` keeps only machine paths.

**D. One commit signature**, from the adoption date (the merge of task-206):
- `.wingfoil/dna.yaml`: the `Claude Code` agent on the machine account's address, `approval_authority: false`; the
  `WingFoil Benchmark Runner` entry removed;
- `config/runner.yaml`: `lines.trunk.agent: Claude Code`, `co_author.mode: agent`, `co_author.runner_commits: true`, no
  `co_author.emails`;
- a session with an agent: the approver authors, and the last paragraph holds one `Co-Authored-By: Claude Code <the
  address in dna.yaml>` and one `AI-Model: <model id>`; approval acts carry no agent; history is not rewritten;
- AGENTS.md states the rule and moves its commands to `npx --no-install`.

**E. The checks.** The runner's tests green, `--check-config` ok, the config test pins the version, the digest and the
keys (red first), `docs/pack-deviations.md` names runner-1.2.30, the full suites green on the task's branch, an
independent review, and the coordination's signature check silent on the commits after the merge.

dl-047's dated exception and [task-205](../task/task-205-a-ci-for-the-task-branches-ci.yml-runs-the-full-suites-stages-and-the-review-waits-for-its-run-instead-of-the-local-suites-dl-047-due-2027-01-15.md) are unchanged: task-205 follows task-206 on 1.2.30's `ci:`
check, still due by 2027-01-15.

## Consequences

- **The loop.** A halt pauses the line and `--watch` stays on; the line goes again after `--resume`. A runner failure
  makes it sleep one round. It ends (exit 13) on a notice that holds the whole line (origin, branch, diverged, security,
  budget, lock, uncommitted, amend), after `loop.max_hours` (8), at `--max-steps` or on the stop file, and the approver
  starts it again.
- **The full suites under load.** A run stopped by the machine is retried three times, ten minutes apart, then halts
  the line; it never reaches the reviewer as a red.
- **The push.** The approver runs `sync.mjs --line trunk` from the home: it shows what would go, asks yes or no, pushes,
  and brings the home level.
- **Governance runs.** The runner launches `governance-evolution`'s `assess`, `propose` and `apply`; `approve` is the
  approver's gate. A run whose apply touches the runner or the permissions is built in session under the exception.
- **Permissions.** The project's `.claude/settings.json` reaches the runner's headless launches too, where an `ask` is
  a refusal; the task checks that no runner role needs one.
- **Commits.** From the merge, the runner's commits are `Claude Code`'s on the machine account, with the model in
  `AI-Model:`; sessions add the same pair.
- **Later updates** still go through `governance-evolution` and one task. The wingfoil-runner arm's own pin is not part
  of this decision.
