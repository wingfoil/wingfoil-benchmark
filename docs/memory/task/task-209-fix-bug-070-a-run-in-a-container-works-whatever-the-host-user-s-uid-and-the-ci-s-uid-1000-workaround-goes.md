---
id: task-209-fix-bug-070-a-run-in-a-container-works-whatever-the-host-user-s-uid-and-the-ci-s-uid-1000-workaround-goes
type: task
title: "Fix bug-070: a run in a container works whatever the host user's uid, and the CI's uid-1000 workaround goes"
status: in-review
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
`.codex-run` in `docker/run-image/Dockerfile`); the image is built per campaign and tagged with the campaign's identity,
so no digest is recorded for it (review round 1: the promise is dropped). A host running as root is refused with a clear
error (`runUser()`, REQ-RUN-02: a run is always unprivileged; the agent refuses its bypass mode as uid 0). `HOME` is
last in the container's environment, so no arm, profile or option moves it. The docker suite names no user: it reads
`hostUser()`, `CONTAINER_HOME` and `ARM_DIR` (exported from `src/runner/run.ts`). The scoring containers keep `node`:
they bind-mount nothing from the host (the snapshot is copied in) and write no host-owned file. The start step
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

Review round 1 (developer, resumed start step), on the branch, after merging `main` (task-208's fix of `scripts/exec-bits.mjs`;
`npm run -s typecheck` is now green):

- Blocker 1, class "a test or fixture that assumes the run's user is the named `node`": `test/fixtures/arms/baseline/setup.sh`
  prints `$(id -u):$(id -g)` and also touches and removes a file in `$HOME`; `test/docker/run.test.ts` expects
  `hostUser()` and `ARM_DIR` (no literal `node`) and checks that the workspace's `hello.txt` and `.git` belong to the host
  uid. Swept: the scoring containers' `user: 'node'` (`src/scoring/ast.ts`, `interface.ts`, `quality.ts`,
  `hidden-tests.ts`) are unchanged, because they mount nothing from the host (the snapshot is copied in); the Dockerfile
  comment about the home "owned by the container user" is rewritten.
- Blocker 2: `test/unit/runner/codex-home.test.ts` formatted with Prettier; `npm run pre-review -- main` run (prettier,
  eslint, tsc, doc-versions, exec-bits and the touched tests are green).
- Should-fix 3: `HOME` moved last in the env, unit test that an option's `HOME` does not win.
- Should-fix 4: `runUser()` refuses uid 0, with a unit test.
- Should-fix 5: the docker suite now checks workspace ownership and a writable home. **Not evidenced:** `npm run
  test:docker` (uid 1000 and 1001) and the agent-CLI-under-an-unlisted-uid check: Bash refused `npm run test:docker` in
  this headless step again, so the CI's docker job (runner's own user, uid 1001) is the first real run; the fallback
  stays the entrypoint that remaps `node`. The image digest promise is dropped from Design.
- `docker cp` of the arm creates root-owned files in `/home/node/arm` as before this change (the run's user only reads
  and executes them); the docker suite's setup run proves that.
- `pre-review.sh main` stops at `test/acceptance/traceability.test.ts`: task-208 is done but bug-058 and bug-071 are
  still `approved`, not `fixed`. Not this task's: the approver closes them. The stages after it did not run; the unit
  folders `test/unit/runner`, `test/unit/docs` and `test/unit/cli/main.test.ts` ran green (541 tests).

**The approver's ruling after review rounds 1 and 2 (N-133, 2026-12-22).** Given in chat to the approver's session,
which wrote it here. It holds for round 3 and after.

- **(A) Merge `main` first.** The fix starts by merging `main` into the branch (bug-058 and bug-071 are `fixed` there,
  `05ddb794..292339e3`). The review needs the CI's evidence: the `docker` job green as the runner's user (uid 1001).
- **(B) stays, narrowed.** A root host is refused before anything is built: a check at the start of `runCampaign`
  (before the image, the harnesses and the workspace), with unit tests that do not depend on the real process's uid.
  Moving the run user into the runner's options is not asked.
- **(C) stays.** `USER` and `LOGNAME` are set beside `HOME`, last in the container's environment, with a unit test. The
  real-agent check under a uid other than 1000 is recorded as pending at the gate of W23's last task.
- **The three nits are fixed:** the docker suite asserts the owner of a file the container writes, not `.git`; the
  Dockerfile's `USER node` comment says it applies to scoring and manual runs; the same comment says rootless Docker
  and Podman are not supported.
- **Criterion 3 on this machine.** A headless step is refused `npm run test:docker`; the approver's session runs the
  docker suite as uid 1000 on the branch before the gate and records it here.
- **Review scope.** Round 3 reviews the fix diff of these points only. A new finding of another class goes to a
  follow-up element, not to a should-fix of this task.

Round 3 fix (developer, resumed start step), on the branch:

- (A) `main` merged into the branch (bug-058 and bug-071 are `fixed` there); the CI's docker job as uid 1001 is the
  evidence for criterion 3 on the CI side.
- (B) `runUser()` is called at the start of `runPlan` (`src/runner/run.ts`, the one entry of `runCampaign` and of the
  resume), before the image, the harnesses and the workspace: a root host fails there and leaves nothing. Unit test
  with `process.getuid` mocked to 0: `runCampaign` rejects, no container created, no `runs/` or `results/` folder.
  `openContainer` keeps its own `runUser()`. The run options are unchanged, as the ruling said.
- (C) `USER` and `LOGNAME` (`CONTAINER_USER_NAME`, `node`) are set beside `HOME`, last in the env; unit test that an
  option's `USER`/`LOGNAME` does not win. Five existing env-equality tests gained the two variables.
- Nits: the docker suite asserts the owner of `.git/index` (written by the container's commit), not `.git`; the
  Dockerfile's `USER node` comment says it applies to scoring and manual runs and that rootless Docker and Podman are
  not supported.
- Checks run: `test/unit/runner`, `test/unit/docs` and `test/unit/cli/main.test.ts` (543 green), `npm run -s
  typecheck` green, Prettier applied to the touched files.
- **Pending:** `npm run test:docker` as uid 1000 (the approver's session, per the ruling) and the real-agent check under
  a uid other than 1000, at the gate of W23's last task.

Round 4 fix (developer): commit `e03252ff` answers round 3's park (should-fix 1, nits 2 and 3). The docker suite no
longer asserts `.git/index` (every commit goes through the host's git), only `hello.txt`, which the fake agent's step 01
writes inside the container; the root-host unit test asserts `recorded.builds` is empty; the Dockerfile comment names
the harness builds and the project-rules one-offs.

Review round 4 (reviewer, independent read-only agent, the fix diff `e03252ff` only, per N-133):

- Should-fix 1 resolved: `hello.txt` is written by `test/fixtures/fake-script.json`'s command, run in the container
  (`src/agents/fake.ts`); no ownership assertion on a host-written file remains.
- Nit A (class "a test title that promises more than it asserts"): the harness builds and the project-rules one-offs go
  through `docker.runOnce`, not `docker.build`, so `recorded.builds` covered the image only. Fixed by the reviewer
  (commit "bug-070 review 4 nits"): the test also asserts `recorded.runOnce` is empty and its title says what it checks.
  This campaign's arms need no harness, so the empty `runOnce` is a guard; the proof is that `runUser()` is `runPlan`'s
  first statement.
- Nit B: the Dockerfile comment said the harness builds write "the mounted workspace"; they bind-mount their build
  folder at `/build`. Fixed in the same commit.
- Nits only, so the review closes; the nits' diff got a quick check by another independent read-only agent: no
  findings.
- Checks (lowest priority, `nice -n 19`; `ionice` is refused in a headless step): `npm run -s typecheck` and `npm run
  -s lint` green; `test/unit/runner/run.test.ts` and `test/unit/docs/ci-workflow.test.ts` green before the nit fix (102
  tests), `run.test.ts` green again after it (97 tests). The CI's full suites passed (runner's live check). Traceability:
  REQ-RUN-02 and bug-070 named, criteria 1 to 5 as in Design; pending as above (docker suite as uid 1000 by the
  approver's session, real-agent check at W23's gate).
- `wingfoil` commands: none run in this step (declared vs observed: not applicable).

**Docker suite as uid 1000 (the approver's session, 2026-12-23, per N-133's ruling).** On the branch at `22efadbb`,
`nice -n 19 npm run test:docker -- --maxWorkers=2` with the host user's uid 1000: exit 0, 7 files passed, 23 tests
passed and 2 skipped, 190 s. With the CI's `docker` job green as uid 1001 (run 51121499146 on `e03252ff`; `22efadbb`
changes only a comment and a unit test), criterion 3 has its evidence on both uids.
