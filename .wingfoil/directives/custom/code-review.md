---
id: code-review
name: code-review
type: directive
kind: custom
title: "Code review"
tags: [code-review, dl-020]
ref: [P3.8]
---

# Code review

This repository's version of WingFoil's built-in `code-review` directive, which it overrides (same id). It keeps the
built-in rules and adds the review rule of dl-020 (task-098). Applies to reviewers and to whoever holds approval
authority.

- Check every change for correctness, tests that are present and passing, adherence to the other directives, and the
  absence of secrets.
- Verify the change satisfies the acceptance criteria of the task it implements.
- Verify claims by running the command that settles them; do not accept a statement about a file, a figure or a test
  without checking it.
- **Every finding carries a severity:**
  - **blocker:** the change is wrong or unsafe, or a criterion fails;
  - **should-fix:** a defect, a missing or vacuous test, a false or unverified claim, a document the change left
    stale;
  - **nit:** wording, wrapping, a comment, a style point that changes no behaviour and no claim.
- Every finding is either fixed in the change or recorded as a tracked element (a bug or a decision-log). A fixed nit
  is listed in the review notes with its fix; it is not reviewed again.
- **Re-review:** after a round with a blocker or a should-fix, a fresh reviewer reviews the fix's diff only, and looks
  for what the fix changed: a regression, a new edge case, a text it left untrue. A round with nits only closes the
  review, unless a nit's fix changes code, a test or a script, which gets a quick check of that diff.
- **A review without a severity on every finding is incomplete**, and so is a round the author offered without the
  post-fix checklist and `scripts/pre-review.sh <base>` (both in `work-item`'s review step). The reviewer
  checks that figures in the notes are generated, not typed, and that the task's diff stays under about 1 200 lines.
- Approve or reject with a recorded reason; a rejection states what must change before resubmitting.
- Approval authority belongs to a role, not to a person; AI agents never approve their own work.

## The review practice (task-167)

Five rules, in force for every round of every task; `work-item`'s review step states the same.

1. **A temporary directory of its own.** A review or helper agent works only in a temporary directory of its own (a
   clone or export of the branch under review), never in the main checkout: it does not check out, reset or commit
   there.
2. **The reflog after every round.** The author runs `bash scripts/review-guard.sh start` before a round and
   `bash scripts/review-guard.sh check` after it (its record belongs to the author's own worktree, so concurrent
   sessions do not share one); the main checkout's HEAD, reflog and current branch must be unchanged. The guard lists
   the reflog entries written since start: the author repairs only a move the round caused (a reset or checkout by a
   reviewer or helper) before the next round, and reports any other (another session's commit on `main`, a `note:`
   line about a branch checked out in another worktree) without touching it (directive multi-session).
3. **Figures from a script.** Figures in notes come from a script whose command is quoted next to them; a typed
   figure is a should-fix.
4. **A final review.** After the last fix, a short final review reads the final diff (the last commit's, or the
   task's whole diff when nothing else was read since), even when the last round had nits only.
5. **The full suites before in-review.** `scripts/full-suites.sh` runs on the task's branch before every move to
   in-review, and its log is named in the Review notes. `bash scripts/full-suites-gate.sh` checks the commit they ran
   on: it exits 1 unless the summary has a line for the branch's HEAD commit, tree clean, with every stage 0 (a line
   from an earlier run at the same commit counts). So a change of code, tests or configuration after the suites ran
   needs them again; the commit that only records the round's notes, the log's name among them, does not, and the
   gate is run before it. On the runner's line the CI runs the suites' stages (`.github/workflows/ci.yml`, task-205)
   and the runner waits for its run of the review step's head before every review step (`live_checks` in
   `config/runner.yaml`, dl-044, dl-047) and writes the outcome in the step's prompt: passed means the CI was green
   at that commit, and the CI run's address in the prompt takes the log's place in the Review notes; a failed check is
   a finding, and the reviewer names the failed jobs the prompt gives. In a session
   the author runs both, before the notes commit.

## The reviewer's brief

The brief of every round is the file `review/round-brief.md`, the task's paths and commits filled in by whoever
launches the round. It is the only copy: this directive does not repeat it.
