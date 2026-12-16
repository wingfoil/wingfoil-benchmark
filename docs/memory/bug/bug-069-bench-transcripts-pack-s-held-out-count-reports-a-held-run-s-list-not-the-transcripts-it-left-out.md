---
id: bug-069-bench-transcripts-pack-s-held-out-count-reports-a-held-run-s-list-not-the-transcripts-it-left-out
type: bug
title: "bench transcripts pack's held-out count reports a held run's list, not the transcripts it left out"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["held-out","transcripts","v0.4"]
---

## Context

Found by review round 3 of task-201
(trunk:task-201-the-held-out-mechanism-s-readers-and-pages-run-show-run-compare-transcripts-pack-campaign-compare-and-the-site-for-a-holdout-full-version-requirements-1.70)
on 2026-12-15, a nit of the fix for round 2's should-fix A (commit dc44c9c8). Severity: nit. Nothing is published that
should not be: the defect is in what the command says, in the safe direction. Under the approver's ruling N-122 a
finding of another class goes to a follow-up element, so it is filed here rather than fixed on task-201's branch.

## Expected

REQ-CLI-11 as amended in 1.70: for a run of a `holdout: full` version, `bench transcripts pack` "packs no held-out file
… and prints how many files it left out of the asset". After should-fix A (REQ-RES-06 as amended in 1.72), a held run's
directory gives the pack none of its step, attempt or review transcripts, whatever its `held_out` lists; the count
printed should be the files the pack actually left out.

## Actual

`packExecution` (`src/results/transcripts.ts`) adds `record.listed.length` to `leftOut`, the length of the run's
`held_out` list, and drops every transcript of the held run whatever the list says. For a run marked `holdout: full`
whose `held_out` is `[]`, or omits a step transcript that is on disk, the transcript is left out (correct) but the count
is 0 or short, and `src/cli/transcripts.ts` prints no "held-out files left out" line at all when the count is 0. The
tests of `test/acceptance/held-out-pack.test.ts` ("a held run whose `held_out` is an empty list / a list that omits the
step transcript …") check the archive's listing only, not the printed count.

A related message of the same class: a held run with a configuring session's transcript but no own step transcript
lands in `runsWithoutSteps`, so the pack prints "no step transcript on this machine" for a run whose step transcripts
were left out on purpose.

## Suggested fix

Class N12 (a message that does not match its cause): the count is taken from the input (the list) rather than from what
the command did. Count the transcripts the held run's directory had and the pack did not collect (the union of the
listed entries and the step, attempt and review transcripts found on disk), and leave a held run out of
`runsWithoutSteps`. Extend the two tests above to assert the printed count. Structurally, the pack's summary counts
should be derived from the same filtered set the pack collects or drops, never from a parallel source.
