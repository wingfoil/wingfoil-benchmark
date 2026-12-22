---
id: task-209-fix-bug-070-a-run-in-a-container-works-whatever-the-host-user-s-uid-and-the-ci-s-uid-1000-workaround-goes
type: task
title: "Fix bug-070: a run in a container works whatever the host user's uid, and the CI's uid-1000 workaround goes"
status: pending
release: v0.4
wave: W23
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-02]
fixes: [bug-070-a-run-in-a-container-fails-on-a-host-whose-user-is-not-uid-1000-the-agent-writes-the-mounted-workspace-as-node]
tags: ["bug","docker","portability","v0.4"]
---

## Context

[bug-070](../bug/bug-070-a-run-in-a-container-fails-on-a-host-whose-user-is-not-uid-1000-the-agent-writes-the-mounted-workspace-as-node.md), approved on 2026-12-21: the run's container is created with `--user node` (uid 1000,
`CONTAINER_USER` in `src/runner/run.ts`), and the workspace is a bind mount the host user made. On a host whose user is
not uid 1000 the agent cannot write it, so the docker suite fails on GitHub's runners (uid 1001: 17 tests in task-205's
first CI run) and the bench runs on one kind of machine only. task-205's `ci.yml` runs the docker job as a uid-1000
user meanwhile. No published result is affected: every run so far was made on a uid-1000 host.

W23, beside S5's tasks. **Done** means: a run in a container writes its workspace on a host of any uid, what it writes
stays the host's, and the CI's docker job runs as the runner's own user.

## Acceptance criteria

1. Red first: a unit test on the run container's creation options fails on `main` because the user is the fixed
   `node`, and passes when the run takes the host's ids (or whatever the start step chooses, recorded in Design).
2. Red first: `test/unit/docs/ci-workflow.test.ts` asserts that the `docker` job has no step that adds a uid-1000 user
   and no custom `shell:`, and fails before `ci.yml` drops the workaround.
3. Characterization: the docker suite (`npm run test:docker`) is green on this machine (uid 1000) and in the CI as the
   runner's user (uid 1001); a run's files in the workspace belong to the host user after the run.
4. Characterization: the agent's home in the container (`/home/node`: the arm, the harness artefacts, the scenario,
   the MCP configuration, the agents' own settings) stays readable and writable to the run's user; REQ-RUN-02's
   "unprivileged user" holds, amended only if the user's name or ids change in its text.
5. Checks: `scripts/pre-review.sh main`, the docs and docker tests, the full suites (the CI's live check before the
   review); an independent review (dl-020). A real-agent check at the wave's last task, since the run's environment
   changes (the gate runs at the wave's last task, as in W20 to W22).

## Design

To be chosen by the start step, with the reason in this section; two candidates from the bug:

- **The host's ids:** `--user` takes `hostUser()` (as `src/runner/harness.ts` and `src/runner/project-rules.ts` already
  do), with `HOME=/home/node` and the image's `/home/node` writable to any uid, so the copied arm and artefacts stay
  where they are.
- **The image's user takes the host's ids at start:** an entrypoint that changes `node`'s uid and gid to the host's
  and drops to it; heavier (it starts as root) and it changes the run image's digest.

The first is preferred unless the agents' CLIs refuse a uid with no passwd entry. Either way the run image's change, if
any, is recorded with its new digest, and the CI's `docker` job loses the step "a uid-1000 user for the docker suite
(bug-070)", its wrapper and the chown back. After the merge, the approver closes bug-070: `fixed_by` set by hand, then
`approved → fixed`.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
