---
id: bug-057-the-release-archives-of-bench-transcripts-pack-give-every-directory-mode-0644-so-an-extracted-harnesses.tar.gz-or-transcripts.tar.gz-cannot-be-entered
type: bug
title: "The release archives of bench transcripts pack give every directory mode 0644, so an extracted harnesses.tar.gz or transcripts.tar.gz cannot be entered"
status: draft
origin: task-172-step-b-spike-the-external-runner-runner-1.2.0-drives-s1-in-the-run-s-container
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["v0.4","release-assets","REQ-FMT-12","REQ-NFR-05"]
---

## Context

Found by task-172's stage 1 (2026-11-28), which packed the external runner's files with the Benchmark's own
reproducible tar flags (`REPRODUCIBLE` in `src/results/transcripts.ts`), as a campaign's `harnesses.tar.gz` would hold
them, then extracted the archive into a fresh folder to check the runner's digest there. The same flags make both
release assets of `bench transcripts pack`: `transcripts.tar.gz` and `harnesses.tar.gz` (REQ-CLI-11 as amended,
REQ-FMT-12). The pack's own tests check the archive's bytes and its listing; none extracts it and reads a file back.
This is a defect outside task-172's change: the spike works around it, the fix belongs to a task of its own.

## Expected

An asset extracted by its reader (`tar -xzf <asset> -C <dir>`, as a non-root user) can be entered and read: its
directories keep their search (x) bit, its files stay read-only for group and others, and the archive's bytes still
depend only on the files' content and paths (REQ-NFR-05). For example `--mode=u=rwX,go=rX` in place of
`--mode=u=rw,go=r`: `X` adds the x bit to directories only, so regular files are unchanged and the archive stays
reproducible.

## Actual

`--mode=u=rw,go=r` is applied to every member, directories included: `tar -tvzf` lists each directory as
`drw-r--r-- 0/0`. Extracted as a non-root user, the top directory is created with mode 0644, and nothing below it can
be entered:

```
$ tar -xzf harnesses.tar.gz -C "$check"
$ ls -ld "$check/wingfoil-runner" "$check/wingfoil-runner/1.2.6"
ls: cannot access '…/wingfoil-runner/1.2.6': Permission denied
drw-r--r-- 3 … gen  1  1970 …/wingfoil-runner
$ node "$check/wingfoil-runner/1.2.6/common/scripts/runner/manifest.mjs" --digest sha256:0c22a39e…
Error: Cannot find module '…/wingfoil-runner/1.2.6/common/scripts/runner/manifest.mjs'
```

The reader's workaround, `chmod -R u+X,go+X <dir>` after extracting, is what task-172's `spikes/task-172/pack.sh`
and `stage2/in-container.sh` do. Every published `transcripts.tar.gz` and `harnesses.tar.gz` has the same modes, so a
reader of the published campaigns' assets meets the same refusal.
