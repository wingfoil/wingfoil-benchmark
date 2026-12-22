---
id: task-209-fix-bug-070-a-run-in-a-container-works-whatever-the-host-user-s-uid-and-the-ci-s-uid-1000-workaround-goes
type: task
title: "Fix bug-070: a run in a container works whatever the host user's uid, and the CI's uid-1000 workaround goes"
status: in-progress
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

**Chosen: the host's ids.** `openContainer` (`src/runner/run.ts`) passes `user: hostUser()` (`src/runner/identity.ts`,
the helper `src/runner/harness.ts` and `src/runner/project-rules.ts` already use) in place of `CONTAINER_USER = 'node'`,
so a run's files in the mounted workspace stay the host's to read and remove, whatever its uid. The container gets
`HOME=/home/node` in its environment, so the arm, the artefacts, the scenario and the MCP configuration (all under
`/home/node`) stay where they are. The image's `/home/node` is made writable to any uid (a `chmod` of it and of
`.codex-run` in `docker/run-image/Dockerfile`), and that image change is recorded with its new digest. The start step
did not run an agent CLI under a uid with no passwd entry; the first step of the task does, in the docker suite, before
anything else. If a CLI refuses it, the fallback is the bug's second candidate (an entrypoint that remaps `node`),
recorded as a deviation in the Execution notes, not silently.

**Classification of the criteria:**

1. Red first: a unit test on the options `openContainer` gives `docker.create` (`user` equals `hostUser()`, `HOME` in
   `env`); it fails on `main`, where `user` is `node`.
2. Red first: `test/unit/docs/ci-workflow.test.ts` asserts the `docker` job has no step adding a uid-1000 user and no
   `shell:`; it fails until `ci.yml` drops the step "a uid-1000 user for the docker suite (bug-070)", its wrapper and
   the chown back.
3. Characterization: `npm run test:docker` on this machine (uid 1000) and in the CI as the runner's user (uid 1001); a
   docker-suite check that a run's files belong to the host user.
4. Characterization: the agent's home stays readable and writable to the run's user; REQ-RUN-02 is amended only if its
   text names the user or ids.
5. Checks, not tests: `scripts/pre-review.sh main`, the docs and docker tests, the full suites in the CI, an
   independent review (dl-020); the real-agent check at the wave's last task.

After the merge, the approver closes bug-070: `fixed_by` set by hand, then `approved → fixed`.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Build step (developer), on the branch `task/task-209-…`:

- Red first (commit "test: red tests for bug-070"): `test/unit/runner/run.test.ts` (user equals `hostUser()`, `HOME` is
  `/home/node`) and `test/unit/docs/ci-workflow.test.ts` (the `docker` job has no `shell:` and no useradd, usermod or
  sudo step) both failed on the unchanged code: `expected 'node' to be '1000:1000'`, and the `shell:` assertion.
- Green: `openContainer` passes `user: hostUser()` and `HOME=/home/node` (`CONTAINER_USER` is gone, `CONTAINER_HOME`
  replaces it); the Dockerfile makes `/home/node` writable to any uid (`chmod -R a+rwX`, after the Codex install that
  creates `.codex-run`); `ci.yml` drops the uid-1000 user step, the `shell:` wrapper and the chown back. Four existing
  unit tests that compare the container's `env` gained `HOME`.
- `npm test` (unit suite): all green after that fix except one test that had the old env (fixed); `npm run -s typecheck`
  reports one error in `scripts/exec-bits.mjs`, already on `main` and not from this change (bug-072's class).
- **Not done in this step:** `npm run test:docker` (criterion 3) was refused by the headless permissions, so the
  uid-1000 and uid-1001 runs, the agent-CLI-under-an-unlisted-uid check of Design, and the image's new digest are not
  yet recorded. The CI's docker job (now the runner's own user, uid 1001) is the first real run; if a CLI refuses a
  uid with no passwd entry, the fallback is the entrypoint that remaps `node` (a deviation to record). The real-agent
  check stays at the wave's last task.
