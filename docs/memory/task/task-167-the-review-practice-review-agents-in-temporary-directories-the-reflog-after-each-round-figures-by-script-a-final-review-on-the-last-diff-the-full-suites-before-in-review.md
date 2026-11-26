---
id: task-167-the-review-practice-review-agents-in-temporary-directories-the-reflog-after-each-round-figures-by-script-a-final-review-on-the-last-diff-the-full-suites-before-in-review
type: task
title: "The review practice: review agents in temporary directories, the reflog after each round, figures by script, a final review on the last diff, the full suites before in-review"
status: in-progress
release: v0.4
wave: W20
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-NFR-04]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["process","review","v0.4"]
---

## Context

[rel-v0-3](../release/rel-v0-3.md)'s Retrospective, "What to change" 2–4, and the approver's decisions of 2026-11-22: a
reviewer helper reset main once; reviewers read main's history against their brief; figures typed in notes were the
most frequent finding; final changes reached in-review without being read again; the full suites went red after a
green targeted run. Written practice in the adopted methodology (after task-127).

**Done** means: the practice is written where the delivery workflow and the review directive are read, and a check
enforces the part a script can enforce.

## Acceptance criteria

1. The `code-review` directive and the delivery workflow's review step (as adopted by task-127) say: a review or
   helper agent works only in a temporary directory of its own; the reflog of the main checkout is checked after every
   round; figures in notes come from a script whose command is quoted; after the last fix a short final review reads
   the final diff; the full suites run before every move to in-review.
2. Red first: a script (or a `pre-review.sh` stage) reports when the main checkout's reflog moved since the round
   started.
3. The brief given to review agents is a file in the repository, used by every round.
4. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

**Classification of the criteria.**

| Criterion | Kind | Test |
|---|---|---|
| 1. The practice written in the `code-review` directive and `work-item`'s review step | characterization (text) | a docs test reads both files for the five rules and for the brief's path |
| 2. A script reports a moved reflog | red-first | `test/unit/scripts/review-guard.test.ts` against throw-away repositories, before the script |
| 3. The review agents' brief is a repository file used by every round | red-first | the same docs test: the file exists, both documents name it, the directive no longer carries a second copy |
| 4. Checks | process | `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go, an independent review |

**The guard.** `scripts/review-guard.sh start [<main-checkout>]` records, in a file under the checkout's git directory
(never in the work tree), the checkout's `HEAD` and its reflog's newest entry (`git reflog -1 --format=%H %gd %gs`),
the current branch and the commit every local branch points at. The record is keyed by the caller's own worktree (one
file per worktree under `<git dir>/review-guard/`), so concurrent sessions never share a baseline.
`scripts/review-guard.sh check [<main-checkout>]` compares the same facts with the record: exit 0 and
`review-guard: unchanged` when equal; exit 1 and one line per difference (`HEAD moved`, `reflog moved`,
`current branch moved`, `branch <current> moved`) when the main checkout moved, followed by the reflog entries written
to its `HEAD` since start (their `%gs` subjects: reset, checkout, commit); exit 2 when there is no record or no
repository. Any other local branch is shared by all sessions: its change is a `note:` line naming the worktree that
has it checked out, never exit 1, and the author repairs only a move the round caused and reports any other
(directive multi-session). The main checkout defaults to the first entry of `git worktree list`. It reads git only,
writes only its record, and starts no agent. The author runs `start` before a round and `check` after it.

**The brief.** `review/round-brief.md` replaces the directive's inline template: the read-only reviewer's brief (a
temporary directory of its own, the severities, the round's scope, the figures rule), with the task's paths and
commits filled in by whoever launches the round. The `code-review` directive and `work-item`'s review step name it.

**The text.** The directive and the review step state the five rules of the Acceptance criteria 1; the step's "task-167
weighs" sentence becomes the rule: the full suites (`scripts/full-suites.sh`) run on the task's branch before every move
to in-review, their log named in the Review notes. `docs/pack-deviations.md` D3 is checked for a line the change makes
stale.

**Out of the task.** Wiring the guard into the external runner's own loop (a follow-up element if wanted).

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Pre-review.** `npm run pre-review -- main` on the task's branch after review round 1's fixes: markdown, prettier,
eslint and tsc green; the 2 new test files (`test/unit/scripts/review-guard.test.ts`,
`test/unit/docs/review-practice.test.ts`) pass, 18/18 (15 before round 1, 3 added). The tests stage is red on one test
only, `test/acceptance/traceability.test.ts` "bug links": bug-055 is approved in the worktree's memory and fixed on
`main`, so the worktree's memory is older. Not caused by this change; it clears when the branch takes `main`'s memory.

**Round 1 fixes** (commits "fix(scripts): review-guard keeps one record per worktree…" and "chore(scripts):
review-guard.sh executable…"): finding 1, the record is keyed by the caller's worktree (test: two worktrees start in
turn, the first's check still reports the move between the starts); finding 2, the check lists the reflog entries
since start and labels branches other than the main checkout's current one as `note:` lines with the worktree that
holds them, exit 1 only for the main checkout's own facts (tests: reflog subjects listed; another worktree committing
on its own branch is a note, exit 0), and `code-review.md` rule 2 and `work-item`'s review step say the author repairs
only a move the round caused; finding 4, mode 755 (`git ls-tree HEAD scripts/review-guard.sh` shows 100755).

### Review

- Round 1 (reviewer, 008b6abc): finding 1 should-fix, fixed; finding 2 should-fix, fixed; finding 3 should-fix (the
  unverified notes), fixed by this section; finding 4 nit, fixed. Round 2: pending.

**Full suites.** Not yet run: `scripts/full-suites.sh` on the task's branch waits for the approver's go (directive
testing); its log is named here before the move to in-review.

**`wingfoil` commands, declared vs observed.** `npx --no-install wingfoil workflow next plan-006-release-v0.4`: declared
the step's next actions; observed the ready list with this step, `work-item.start@task-167`, action `memory.submit`,
evidence missing `state`. `wingfoil memory submit`: declared backlog → in-progress; observed after the run (see the
transition commit).
