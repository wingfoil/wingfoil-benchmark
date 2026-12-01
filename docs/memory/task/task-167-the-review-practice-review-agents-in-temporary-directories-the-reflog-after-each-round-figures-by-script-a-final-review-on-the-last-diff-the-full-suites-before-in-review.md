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
needs: [bug-056-the-campaign-gate-refuses-every-campaign-of-test-bin-and-test-docker-whose-fixtures-name-no-campaign-element]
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
  unverified notes), fixed by this section; finding 4 nit, fixed.
- Round 2 (reviewer, 05270743; fix diff 20f9cad1..05270743): round-1 fixes hold; one blocker, the move to in-review
  without the full suites run (a gate written but not run), fixed in two parts: `scripts/full-suites-gate.sh` (below)
  is the structural check for the class, and the suites' log is named below once run; one nit, the unwrapped line in
  `work-item.yaml`'s review step, fixed (rewrapped).
- Final review (rule 4, an independent read-only agent, diff 05270743..HEAD of the gate script, its test and the two
  text lines): no blocker; one should-fix (the gate compared HEAD only, so an uncommitted edit after a green run
  passed), fixed in commit 85e69e44 (the gate exits 1 on a tree with uncommitted changes; tests for it, for the branch
  argument and for a lone missing stage); nits on further test cases, the two cheap ones taken.

**The class "a move to in-review without the full suites".** `scripts/full-suites-gate.sh [<branch>]` exits 0 only when
a `summary.txt` under `$WFB_OUT` (default `<main checkout>/.cache/full-suites/`) has a line for the branch's HEAD commit
with no DIRTY, CHANGED or GIT-ERROR mark and every stage 0 (RUNNER may be `-`), and the tree is clean; otherwise exit 1
naming what to run. `code-review.md` rule 5 and `work-item`'s review step name it. Tests:
`test/unit/scripts/full-suites-gate.test.ts`, 9 tests (`npm run test -- test/unit/scripts/full-suites-gate.test.ts`).
Limits: the file is committed with mode 644 (chmod and `git update-index --chmod` were refused in the headless run), so
it runs as `bash scripts/full-suites-gate.sh`; wiring the gate into the runner's bound check before in-review is the
runner's, not this repository's.

**Branch and pre-review.** The branch took `main` (merge commit) so the traceability "bug links" test reads bug-055 as
fixed. Before the merge, `npm run pre-review -- main` was green up to that one test. The review-guard record of this
round was not made (`bash scripts/review-guard.sh start` was refused in the headless run): the round-2 reviewer was
read-only and the main checkout was not touched by this session.

**Round 3 (park of 85e69e44).** Finding 2 (a gate that checks the caller's checkout instead of the subject it names),
fixed for the class: `scripts/full-suites-gate.sh` now finds the worktree that has `<branch>` checked out
(`git worktree list --porcelain`, as `full-suites.sh` does) and reads `HEAD` and `git status` there with `git -C`; no
worktree for the branch exits 1. The old test that passed only because the caller's HEAD matched is replaced by a test
that runs the gate from the main checkout (on `main`, another commit) for `task/x`: green for the named branch, red for
the caller's own, red on an uncommitted edit in the named worktree, red for an unknown branch (10 tests). Finding 3
(this paragraph) updated. `npm run pre-review -- main`: green (markdown, prettier, eslint, tsc, tests 28 + 35).

**Full suites (finding 1, not closed by this step).** Not run: `scripts/full-suites.sh` is heavy (lint, tests, build,
bin, docker, runner, niced, one branch at a time) and directive testing runs it only on the approver's go, which this
headless step does not have; running it before the final commit would also test a commit that the approver's
review may still change. They run on the branch at its final commit on the approver's go, before the move to
in-review (in-review is a later transition than this one, backlog → in-progress); the log and each stage's exit code
go here at that point, and `bash scripts/full-suites-gate.sh task/task-167-…` (any checkout) must then exit 0. Until
then the gate exits 1 at HEAD, as it should.

**Round 4 (park N-026, resumed).** (1) bug-056 is fixed (task-182, merged into the branch at e436dc1c). The full-suites
rerun could not be done by this headless step: `scripts/full-suites.sh` (directly and as `bash scripts/full-suites.sh`)
was refused as needing approval, so there is no green log yet and `bash scripts/full-suites-gate.sh task/task-167-…`
still exits 1 at HEAD, as it should; the run on the branch head stays for the approver's go before in-review. What ran
instead: `nice -n 19 npm test -- --maxWorkers=2` on the head did not finish within the step's 10 minutes (no result,
not green); `npm run test -- test/unit/scripts/exec-bits.test.ts test/unit/scripts/full-suites-gate.test.ts
test/unit/scripts/review-guard.test.ts test/unit/docs/review-practice.test.ts`: 4 files, 32 tests, all pass. (2) The class "an executable script
committed without the exec bit": the approver set `scripts/full-suites-gate.sh` and `arms/wingfoil/verdict.sh` to
100755 (2ad4e90f). The runner reads `verdict.sh` through `arm.yaml`'s `verdict_hook: verdict.sh` and runs it by
path, so the bit matters there. Structural check: `scripts/exec-bits.mjs` (every tracked `*.sh` whose first line is a
shebang is mode 100755; a sourced library is exempt), tests `test/unit/scripts/exec-bits.test.ts` (it also runs the
check on this repository), now a `pre-review.sh` stage (8ec025cf). Deviation: the ruling named `scripts/checks`, but
that folder holds the runner's pinned bound checks (`scripts/runner/manifest.mjs`, `MANIFEST.sha256`), so a file
there changes the runner's digest; the check sits in `scripts/` beside `doc-versions.mjs`, run by `pre-review.sh` and
the unit tests. Moving it into the bound checks is the runner's release to make.

**Full suites, green (review, ruling N-067).** On the approver's go, `scripts/full-suites.sh` ran on the branch head
bc7c345a with `BENCH_WINGFOIL_REPO` set. Every stage exited 0: LINT 0 TEST 0 BUILD 0 BIN 0 DOCKER 0 RUNNER 0. The log is
`.cache/full-suites/2026-12-01/task_task-167-the-review-practice-review-agents-in-temporary-directories-the-reflog-after-each-round-figures-by-script-a-final-review-on-the-last-diff-the-full-suites-before-in-review-bc7c345a-133508.txt`,
and its line in `.cache/full-suites/2026-12-01/summary.txt` was read back by the reviewer. The earlier run at 8ec025cf
(log `…-8ec025cf-130415.txt`) had LINT 1 on `scripts/exec-bits.mjs`. The approver session fixed that with prettier in
bc7c345a. `scripts/full-suites-gate.sh` passes at bc7c345a, as stated in ruling N-067. The reviewer's own headless call
of the gate was refused as needing approval, so the reviewer did not run it again. The review accepts.

**`wingfoil` commands, declared vs observed.** `npx --no-install wingfoil workflow next plan-006-release-v0.4`: declared
the step's next actions; observed the ready list with this step, `work-item.start@task-167`, action `memory.submit`,
evidence missing `state`. `wingfoil memory submit`: declared backlog → in-progress; observed after the run (see the
transition commit).
