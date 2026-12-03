---
id: dl-042-task-185-s-diff-above-the-review-guideline-of-about-1200-lines-is-reviewed-whole-rather-than-split
type: decision-log
title: "task-185's diff, above the review guideline of about 1200 lines, is reviewed whole rather than split"
status: approved
tags: ["process","review","v0.4"]
---

## Context

task-185's review round 1 raised a nit (F6): the branch's diff is above the guideline of about 1200 lines (directive
code-review). After the fixes of that round, `git diff --shortstat main...HEAD` at `48b7531a` prints 30 files changed,
1956 insertions, 153 deletions; with `-- src arms`, 16 files, 898 insertions, 139 deletions; with `-- test docs`,
14 files, 1058 insertions, 14 deletions.

## Decision proposed

The task is reviewed whole. Its parts (the harness, the run loop, the records) are each unused without the others, and
splitting the branch now would rewrite commits a review has already read.

## Consequences

The reviewer reads the fix's commits (those after `af0da3e4`) as the re-review's diff (dl-020). The guideline is
unchanged for later tasks.
