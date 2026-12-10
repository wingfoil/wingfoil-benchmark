---
id: bug-068-the-v0.3-1.1-dry-run-profile-test-times-out-at-60-s-under-the-low-priority-full-suites
type: bug
title: "The v0.3 1.1 dry-run profile test times out at 60 s under the low-priority full suites"
status: draft
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["test","flaky","timeout"]
---

## Context

Found by the review of task-194 (trunk:task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed)
on 2026-12-10: the runner's full suites (`scripts/full-suites.sh`, niced, vitest with 2 workers) at branch commit
6da316a7 reported `TEST 1`. That branch changes documents only (no file under `src/`, `test/`, `scripts/`,
`campaigns/` or `scenarios/`), and the same suites were green at its earlier commits b9a401ab and 539f93e9 the same
morning.

## Expected

The full suites are green on a branch whose code is right, also at the lowest priority with 2 workers (dl-016). A
test's limit leaves room for that, as bug-008 and bug-018 already asked of other tests.

## Actual

`test/unit/campaign/v0-3-reference.test.ts` › `v0.3's 1.1 dry-run profile (task-144, characterization)` › `is accepted
for every arm on S1, S2, S3 and S8 at 1.1` runs `checkDryRun` for 4 scenarios × 13 arms (52 checks, each computing arm
digests) inside vitest's 60 s limit. In the full suites at 6da316a7 it took 72.6 s and timed out ("Test timed out in
60000ms", line 107). Run alone with the docs tests (13 files, `--maxWorkers=2`, niced) the same file passed.

## Suggested fix

Same class as bug-008 and bug-018 (a test's time limit sized for an idle machine): give the test an explicit limit
with room for the low-priority full suites, or split it per scenario so that each `it` checks 13 arms; a structural
fix for the class is a check that any test running more than one dry-run check or digest per arm declares its own
limit.
