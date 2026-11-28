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
