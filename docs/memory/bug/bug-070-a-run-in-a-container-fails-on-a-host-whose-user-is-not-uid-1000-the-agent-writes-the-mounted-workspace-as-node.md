---
id: bug-070-a-run-in-a-container-fails-on-a-host-whose-user-is-not-uid-1000-the-agent-writes-the-mounted-workspace-as-node
type: bug
title: "A run in a container fails on a host whose user is not uid 1000: the agent writes the mounted workspace as node"
status: approved
fixed_by: task-209-fix-bug-070-a-run-in-a-container-works-whatever-the-host-user-s-uid-and-the-ci-s-uid-1000-workaround-goes
tags: ["docker","portability","v0.4"]
---

## Context

Found by task-205's first CI run (GitHub Actions run 50842222246, 2026-12-21, commit `e6faa230`): the job `docker`
failed 17 of its tests, while the same suite is green on this machine. GitHub's runners run as uid 1001; this machine's
user is uid 1000, the uid of the run image's `node`. Severity: should-fix. It makes the bench run on one kind of
machine only, and so the docker suite on GitHub's runners; no result published so far is wrong, since every run was
made on a uid-1000 host.

## Expected

A run in a container works on any host the requirements allow, whatever the host user's uid: the agent can write the
workspace the bench mounts, and what it writes stays the host's to read and remove (as `hostUser()` already gives the
one-off containers of `src/runner/harness.ts` and `src/runner/project-rules.ts`).

## Actual

The run's container is created with `--user` `CONTAINER_USER` (`node`, uid 1000; `src/runner/run.ts`), and the
workspace is a bind mount of a host directory made by the host user. On a uid-1001 host the agent cannot write it:
`Insufficient permissions to write to /workspace` (the OpenSpec arm's init), and the runs of `test/docker/run.test.ts`
and `test/docker/codex.test.ts` end with code 1 (13 of `run.test.ts`, the Codex, OpenSpec and Spec Kit arms' tests).

## Suggested fix

To be weighed by the fixing task: run the container as the host's uid and gid (with a home the image gives that user),
or make the image's user take the host's ids at start. task-205's `ci.yml` runs the docker job as a uid-1000 user in
the meantime, a workaround that names this bug and goes once it is fixed.
