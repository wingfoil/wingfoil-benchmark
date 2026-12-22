---
id: bug-058-tsc-is-red-on-main-scripts-exec-bits.mjs-from-task-167-leaves-its-split-results-possibly-undefined-so-pre-review-fails-on-every-branch
type: bug
title: "tsc is red on main: scripts/exec-bits.mjs from task-167 leaves its split results possibly undefined, so pre-review fails on every branch"
status: approved
fixed_by: task-208-fix-bug-058-and-bug-071-tsc-clean-on-main-and-a-headless-step-may-run-pre-review.sh
tags: ["v0.4","review-practice"]
---

## Context

Found on 2026-12-01 by `scripts/pre-review.sh main` on task-184's branch after it merged `main` (`db418150`), for
N-073. `npx tsc --noEmit -p .` on `main` at `cdbf60cb` reports the same four errors, all in `scripts/exec-bits.mjs`
(task-167, `dc623b22`, formatted in `bc7c345a`). The full suites stay green (their BUILD stage compiles `src/` only),
so `full-suites-gate.sh` passes while `pre-review.sh` fails its `tsc` stage on every branch that contains the file.

## Expected

`npx tsc --noEmit -p .` exits 0 on `main`, and `pre-review.sh` fails a branch only for its own change.

## Actual

`tracked()` destructures `row.split('	')` and `meta.split(' ')[0]`, which `checkJs` under `strict` types as
`string | undefined`: TS2322 and TS2769 at line 29 (`readFileSync(path)`), TS18048 at line 33 (`meta`), TS2345 at
line 38 (`modeProblems(tracked())`).

## Fix (proposed, for the approver's choice)

Narrow the parsed fields in `tracked()` (skip a row with no tab, default the mode), so the returned entries are
`{ mode: string, path: string, head: string }`; a red-first unit test on a malformed `ls-files` row; `tsc` clean on
`main`. Why task-167's own pre-review missed it is worth one line in the fixing task's notes.

## Seen again (2026-12-22, task-207)

Still red on `main` at `c9d4374d`, three weeks later. On the runner's line it costs review rounds: `pre-review.sh`
exits 1 on every branch, so an agent cannot read its exit code as the gate AGENTS.md asks for before a review round.
task-207 was handed to review three times with a markdown line over 120 characters (rounds 1, 3 and 5, each a
blocker); the start steps' transcripts show `npm run pre-review -- main` run and red, with the markdown stage's line
lost among `tsc`'s errors or checked before the last commit. Severity raised to should-fix: the fix is small and every
task of the line pays for it.
