---
id: task-172-step-b-spike-the-external-runner-runner-1.2.0-drives-s1-in-the-run-s-container
type: task
title: "Step-B spike: the external runner (runner-1.2.6) drives S1 in the run's container"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RUN-02, REQ-RUN-09, REQ-FMT-12]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["spike","runner","step-b","dl-037","v0.4"]
---

## Context

[dl-037](../decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md)'s option B and the approver's rulings of 2026-11-23: the campaign uses the external
workflow runner as WingFoil's projects do. The Benchmark prepares the run's environment; the runner drives the
scenario through WingFoil's commands; a wrapper answers its gates as the fixed approver, with an approver identity of
its own listed only in the campaign clone. `runner-1.2.6` (the version that governs this repository, task-180; manifest digest
`sha256:0c22a39ed7d204fc53508fb07de5e28d63a90b92f5cb6e1ee8877485642c0157`, `scripts/runner/MANIFEST.sha256` in the
checkout) states R1 to R6; only a fixture covers subagent usage, and it was never run on WingFoil 0.4. (Amended per
the approver's ruling N-043, option A: the task first named runner-1.2.0, digest `7deb889e…c47749`.) A spike: at most one real-agent dry run,
with the approver's spending consent.

**Done** means: R1 to R6 are shown to hold in the run's container on the campaign's WingFoil, or the gap is named
and dl-037's fallback (E, or the following campaign) is put to the approver.

## Acceptance criteria

1. The runner-1.2.6 files (digest `sha256:0c22a39ed7d204fc53508fb07de5e28d63a90b92f5cb6e1ee8877485642c0157`) packed as the campaign's `harnesses.tar.gz` would hold them (`common/`,
   `MANIFEST.sha256`, the adapters used, the Benchmark's runner config; never local overrides, the ledger or its key),
   and the digest checked with `manifest.mjs --digest`.
2. R1: container mode (`--container`, `--record-dir`, `DFD_RUNNER_CONTAINER=1`) in the run's image, exit 12 and
   `waiting.json` at a gate. R2: the wrapper rules each waiting item through `gate.mjs --container` as the fixed
   approver. R3: one adapter for every tier. R4: one record per launch, tokens including a real subagent's.
3. On WingFoil 0.4 (if G picked it): a doctor pass, a dry run and a scripted end-to-end story before the real run.
4. One real-agent dry run on S1, under the approver's consent and ceiling, its ledger line written.
5. A thin wrapper or not: what the Benchmark had to write, against dl-021's rule on drivers (T1, T12).
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

Order of work, each stage gated on the one before (the spike stops at the first gap and names it):

1. Pack the runner's files at the tag per criterion 1; check the digest with `manifest.mjs --digest`.
2. Offline checks in the run's image: R1 (container mode, exit 12, `waiting.json`), R2 (wrapper rules a waiting
   item through `gate.mjs --container` as the fixed approver), R3 (one adapter for every tier), R4 (one record per
   launch) with the fixture that covers subagent usage.
3. On WingFoil 0.4 (if G picked it): doctor, dry run, scripted end-to-end story.
4. The one real-agent dry run on S1 only after the approver's spending consent and ceiling are on file; none is
   spent before. If consent is absent the task records that and puts the question to the approver.
5. Wrapper size judged against dl-021 (T1, T12); checks and independent review (dl-020) per criterion 6.

Runner version (ruling N-043, option A): the spike drives runner-1.2.6. Runner 1.2.7 and 1.2.8 do not change
container mode, so the spike's result is re-checked on the adopted version when the campaign is prepared.

Who does what: stages 1 and 2 (the pack, `manifest.mjs --digest`, the offline R1 to R4 checks in the run's image) are
outside a headless session's allowlist; they are hand-built in the approver's interactive session, not by this step.
Stage 3 is not applicable (WingFoil 0.4 is not released). No spending consent now: the one real-agent S1 dry run is
asked again, with its upper bound, after stages 1 and 2 hold.

Code lands on this task's branch; any gap found is filed as an element, and dl-037's fallback goes to the approver.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Build step, 2026-11-28 (headless developer session): the spike stops at stage 1 and names the gap.**

- **Stage 1 (pack at the tag, `manifest.mjs --digest`) not done.** The task names `runner-1.2.0`; the runner's package
  and its tag are outside this checkout and outside a headless agent's read scope (dl-038 option 1 says the same of
  the adoption task). What the checkout holds is `runner-1.2.6` (`scripts/runner/VERSION`, adopted by task-180), not
  1.2.0. A pack of these files would test 1.2.6, not the 1.2.0 this task and its manifest digest `7deb889e…c47749`
  name. `node scripts/runner/manifest.mjs …` is outside the headless allowlist (refused: "requires approval"), so no
  digest was checked here.
- **Stages 2 to 4 not reached.** R1 to R4 need the run's image and the packed files; the docker run is not in the
  allowlist either.
- **WingFoil 0.4 does not exist yet** (task-171, read 2026-11-27: `npm view wingfoil versions` ends at 0.3.2), so
  stage 3 is "not applicable" until 0.4 is released and admitted.
- **No spending consent or ceiling is on file** (task-171 holds its dry runs for the same reason). Nothing was spent;
  no ledger line was written.
- **No code changed** on this task's branch.
- `wingfoil memory --help` was also refused as needing approval; no `wingfoil` command ran.

**Question for the approver:** which runner version should the spike drive: `runner-1.2.0` as written (the approver
or a session with the package packs it), or `runner-1.2.6` that already governs this repository (then the task's
title, criterion 1 and the digest are amended)? And, for the real run, the spending consent and ceiling.

**Build step 2, 2026-11-28: stages 1 and 2 hand-built in the approver's interactive session (ruling N-043, option A;
the line held on N-044).** Offline, scripted fake agent only: no model was called, nothing was spent, no ledger line
was written. The runner was launched only inside the container, never against the real trunk line, and no gate of the
real line was ruled. Code: `spikes/task-172/` (the pack, the stage-2 setup, the fake `claude`, the gate wrapper and
its tests); the full logs are in `spikes/task-172/out/` (git-ignored evidence).

*Stage 1 (criterion 1): holds, with one Benchmark defect on the way (bug-057).*

- `spikes/task-172/pack.sh <repo> <out> sha256:0c22a39e…0157` packs, with the Benchmark's reproducible tar flags
  (`REPRODUCIBLE`, `src/results/transcripts.ts`), one harness directory as under `.cache/harnesses/<tool>/<version>/`:
  `wingfoil-runner/1.2.6/common/` (every file `scripts/runner/MANIFEST.sha256` lists, at its repository path, and
  the manifest itself, where `manifest.mjs` finds it two folders above itself), `adapters/` (the adapters the line's
  tiers name: `claude-opus.yaml`, `claude-sonnet.yaml`) and `config/runner.yaml`. Never packed, and checked absent:
  `runner.local.yaml`, the ledger, its key. The machine file `scripts/setup/codex-apparmor.sh` is not in this
  repository and stays out, as the manifest allows. The archive is reproducible: two packs gave the same
  `sha256 18022e06309d6263757c24e8ec486770674d04798d78e9996d18552f70f29cc6`.
- Extracted into a `mktemp -d` folder and checked there with the packed script:

  ```
  $ node /tmp/tmp.eLWKsxShL4/wingfoil-runner/1.2.6/common/scripts/runner/manifest.mjs --digest sha256:0c22a39ed7d204fc53508fb07de5e28d63a90b92f5cb6e1ee8877485642c0157
  runner 1.2.6 · wingfoil not found
  ok: runner 1.2.6, the 16 common files match the manifest, 1 machine file(s) left out: scripts/setup/codex-apparmor.sh
  ok: manifest sha256 0c22a39ed7d204fc53508fb07de5e28d63a90b92f5cb6e1ee8877485642c0157
  ```

  With the old digest (`sha256:7deb889e…c47749`, padded) it prints `manifest sha256 0c22a39e…, not 7deb889e…` and
  exits 1.
- **Gap, a Benchmark defect, filed as bug-057:** the tar flags' `--mode=u=rw,go=r` gives every directory mode 0644, so
  the extracted tree cannot be entered (`ls: cannot access '…/wingfoil-runner/1.2.6': Permission denied`, then
  `Cannot find module …/manifest.mjs`). It holds for every published `transcripts.tar.gz` and `harnesses.tar.gz`. The
  spike's workaround is the reader's: `chmod -R u+X,go+X` after extracting.
- The packed `config/runner.yaml` is the Benchmark's own governance config (its work-item workflow, its machine paths
  in `runner.local.yaml`): it cannot drive S1. Stage 2 uses a config written for S1's run
  (`spikes/task-172/stage2/runner.s1.yaml`); the arm's pack should hold that one in its place.

*Stage 2 (criterion 2): R1 to R4 hold offline in the run's image, with the gaps below.*

The command (`nice -n 19 ionice -c3`, the approver's go of 2026-11-28):
`spikes/task-172/stage2/run.sh . <stage-1 out> <out>` builds `docker/run-image` with `AGENT_NAME=fake` (no agent
installed) and runs `stage2/in-container.sh` with `--network none`. In the container: S1 1.1's seed set up as
`arms/wingfoil/setup.sh` steps 2–5 do (`wingfoil init --template Kanban`, the approver member, `workflow start
sw-life-cycle` and two `finalize`, WingFoil 0.3.2 as `wingfoil` on the PATH), plus what the runner arm adds (below);
a bare origin, the line's checkout and the runner home cloned from it, the stage-1 pack extracted into the home;
`WINGFOIL_RUNNER_CONTAINER=1` (the 1.2.1 name; `DFD_RUNNER_CONTAINER` is its alias) and `WINGFOIL_RUNNER_STATE` set to
a folder of the container's own; then rounds of `node scripts/runner/run.mjs --container --line trunk --record-dir
/out/records --until-idle`, each exit 12 answered by the wrapper. The fake `claude` (`stage2/fake-claude.mjs`, on the
model of `src/agents/fake.ts`) runs the commands `stage2/fake-script.json` declares for the step its prompt names and
answers with `stage2/subagent-session.json`, the runner tests' fixture whose `modelUsage` holds a subagent's model.

- **R1 holds.** Round 1 launched `kanban-delivery.plan` (product-owner) and `kanban-delivery.build` (developer), then
  stopped at the approval: `notice N-001: kanban-delivery.review waits for the approver`, `run.mjs exit 12`, and
  `/out/records/waiting.json` held one item `{ "id": "N-001", "kind": "gate", "verified": true, "cwd":
  "/home/node/runner-home", "argv": ["node", "scripts/runner/gate.mjs", "--container", "--line", "trunk", "N-001",
  "--reason"] }`. Round 2 ended with `run.mjs exit 0` (`1 step(s) outside launch.allow: sw-life-cycle.sunset`, `no open
  step`), round 3 with exit 10 and an empty `waiting.json`. No push, notification or budget ran; the container's
  ledger and key are in its own state folder.
- **R2 holds, through the N-id.** `spikes/task-172/gate-wrapper.mjs` ruled N-001 with the argv waiting.json gave,
  the ruling added as one argument: `N-001 ruled: the runner closes the notice on its next run`, after `wingfoil
  memory approve` moved `task-001-s1-request-1-json-pointer-resolvepointer` `pending → approved` as `Benchmark
  Approver`; round 2 began with `closed N-001: the approver ruled the gate`. `waiting.json` hands the N-id form of
  `gate.mjs --container`; the `--step <instance>/<key>` form was not needed and was not exercised.
- **R3 holds.** One adapter, `claude-sonnet`, for both tiers (`high`: product-owner, reviewer; `intermediate`:
  developer): `kanban-delivery.plan on plan:sw-life-cycle-1-plan as product-owner with claude-sonnet`, `… build … as
  developer with claude-sonnet`, `… deliver … as developer with claude-sonnet`. `distinct_from` was not exercised:
  kanban-delivery declares none.
- **R4 holds, on the fixture.** Three launches, three records (`sw-life-cycle-1-plan_{plan,build,deliver}_1.json`),
  each with the run record, `adapter: claude-sonnet`, `model: "claude-haiku-5-5,claude-sonnet-5-5"`, `tokens: {input:
  41, output: 22, cache_read: 303, cache_write: 43188}` (the subagent's model counted: `usage` alone is 10/5/2/600),
  `exit_status: 0`, `result: completed` and the agent's stdout. A real subagent's tokens are not shown: no real agent
  ran (criterion 4).

What the setup had to add for the runner, each found by a refusal (the runner's doctor or its run):

1. The runner's agent in S1's `team.agents`, executing every role but the approver's, product-owner included (without
   it `kanban-delivery.plan` has `agentRole: false` and is taken for the approver's); its email off the reserved
   domains (WingFoil refuses `.localhost`: `benchmark-runner@wingfoil.github.io`).
2. `docs/notices.md` with the runner's `<!-- runner:open -->` and `<!-- runner:closed -->` markers, committed (the
   first run stopped on `ENOENT … docs/notices.md`).
3. The approver's git identity in the container's global config: the checkout's own config may hold nothing outside
   the runner's allowlist (`its git config runs programs, so the runner does nothing in it: user.name=…, user.email=…`,
   exit 11).
4. In the runner config: `phases.integrate: [kanban-delivery.deliver]` (the default `dev-loop.done` is not a phase of
   S1's scaffold), `cli: [wingfoil]` (S1's workspace has no `node_modules`), `launch.allow: [kanban-delivery]`.

Findings that bear on the runner, for its maintainers with F-041 (dl-037; not the Benchmark's defects, not filed here):

- `--doctor` refuses `WINGFOIL_RUNNER_CONTAINER=1` without `--container`; with it, it still reports three problems
  that are not the run's: `line 'trunk' has no weekly_token_budget` (container mode nulls it), `the checkout has no
  node_modules/.bin/wingfoil` (with `cli: [wingfoil]`), and `the CLI 'codex' is not on the PATH` (an adapter of
  WingFoil's scaffold the line does not use).
- The prompt names `npx wingfoil` (for example `npx wingfoil memory search`) whatever `cli` says; the arm installs
  WingFoil outside the workspace, so a real agent that follows the prompt finds no `npx` package offline. The fake
  ran its own `wingfoil` commands, so this is not shown here; it is a risk for the real dry run.
- The notice's printed command omits `--container`; `waiting.json`'s argv has it.

**The gap that stops the spike before a real run: S1's requests.** The runner drives a workflow, not a scenario: its
plan prompt names the step, never S1's request, and a run ends at `sw-life-cycle.sunset`, outside `launch.allow`, with
nothing waiting. S1 is five prompts in sequence. Its caller would have to put each request where the plan step's
agent reads it (committed in the workspace before the run, or in the instance's context) and open the next
instance after each sunset. That is not filed as a defect: it is the arm's design, and it decides criterion 5.

*Criterion 5, against dl-021's rule on drivers (T1, T12).* What the Benchmark wrote for stage 2: the gate wrapper
(46 lines, 34 of code), which approves only gates the runner signed, with the runner's own argv, and leaves every
decision, block or unsigned notice to its caller; the S1 runner config (64 lines); the setup additions 1–3 above; the
loop that calls `run.mjs` again after each ruling. Today that is a thin wrapper: it selects no step, writes no prompt
and makes no decision the fixed approver does not make in every arm (the approvals), and its files are scripted and
published with the arm (T12). It stays thin only if the runner takes S1's requests itself (an input naming each
request, and a new instance per request): a Benchmark-side feeder that chooses when and what to start would be the
driver dl-021 rejects (option A: it measures the Benchmark's script and gives one arm a driver the others lack, T1,
T12). Put to the approver: ask the runner's maintainers for that input with R1–R6, or weigh dl-037's fallback (E, or
the following campaign).

*Stage 3:* not applicable (WingFoil 0.4 is not released).

**Next step, for the approver: the one real-agent S1 dry run (criterion 4) and its upper bound.** Only after the
requests' gap is settled, on `claude-sonnet-5-5`, one S1 run through the runner in the run's container. The bound
proposed: **5 €**. Step A's S1 on the wingfoil arm cost 0.556–0.601 € per run on Sonnet 5.5 (campaign-009, three
repetitions, five steps each); through the runner each of S1's five requests becomes about four launches (plan,
build, review, deliver), each a fresh session that reads its context again, so about 4× step A's, 2.4 €, with twice
that as the ceiling. Nothing is spent before the approver's consent and ceiling are on file.
