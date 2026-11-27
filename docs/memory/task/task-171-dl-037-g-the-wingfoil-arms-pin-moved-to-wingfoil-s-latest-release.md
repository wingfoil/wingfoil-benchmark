---
id: task-171-dl-037-g-the-wingfoil-arms-pin-moved-to-wingfoil-s-latest-release
type: task
title: "dl-037 G: the wingfoil arms' pin moved to WingFoil's latest release"
status: in-progress
release: v0.4
wave: W21
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-FMT-11, REQ-FMT-13, REQ-RUN-14]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["wingfoil","pins","dl-037","v0.4"]
---

## Context

[dl-037](../decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md)'s option G, approved: before the next campaign, `wingfoil`, `wingfoil-configured` and
step B's arm move to WingFoil's latest release, 0.4 if it is released and admitted by then, otherwise 0.3.2.
This repository's governance pin stays 0.3.2. The WingFoil maintainer's points of 2026-10-24 that bear on 0.4 are
read here (triage row 8): dl-171 (`agent execute --next` stops at gates), bug-413 (`workflow start`'s context
element), bug-392 (built-in adapters). First in W21; re-run when the campaign is prepared if a newer release is out.

**Done** means: the arms' pin is admitted and recorded, with its bridge to campaign-009's 0.3.1.

## Acceptance criteria

1. The admission as task-107 did for 0.3.1: the telemetry and the capabilities re-read, the setup and the
   configuration places checked, `eligibility/register.yaml`'s entry with dry-run evidence, a new arm digest
   (REQ-FMT-13).
2. On 0.4: dl-171, bug-413 and bug-392 read, declared against observed behaviour in the notes.
3. The configured variant's configuration: re-run by the configuring agent only under the approver's spending
   consent, each session a ledger line; otherwise recorded as unchanged with the reason.
4. The bridge to campaign-009's 0.3.1 stated (what changes in the arm, what stays).
5. Checks: `scripts/pre-review.sh main`, the docs and traceability tests, the full suites on the approver's go; an
   independent review (dl-020).

## Design

- **The target, read on 2026-11-27:** `npm view wingfoil versions` lists 0.2.1, 0.2.2, 0.3.0, 0.3.1, 0.3.2; no 0.4
  is published, so the arms' pin moves to **0.3.2** (the context's fallback). The task is re-run when the campaign is
  prepared if a newer release is out; dl-171, bug-413 and bug-392 are then read on 0.4 (criterion 2), and until then
  recorded as "not applicable: 0.4 not released" in the notes.
- **Today's pin:** `arms/wingfoil/arm.yaml` (telemetry, capabilities and configuration places read at v0.3.1,
  `870bd440`), `arms/wingfoil/setup.sh` and `manual.md` (name 0.3.1), `eligibility/register.yaml` (entries v0.2.2,
  v0.3.0, v0.3.1), the campaign profile `campaigns/v0-3-reference.dry-run.yaml` (`wingfoil: v0.3.1`, arm digests) and
  the four `scenarios/S{1,2,3,8}/1.1/configured/wingfoil-configured.json` records. v0.3's measured pins stay frozen
  (task-152): campaign-009 and every v0.3 file keep 0.3.1; the new pin goes into new files only.
- **Order of work (the build step):** (1) read v0.3.2's CHANGELOG, telemetry and capabilities at its commit
  (`6de2e13c`, per task-152) in the WingFoil clone, read only; (2) re-check the setup and the configuration places
  (`.wingfoil/**`, `docs/memory/**`, `docs/runs/**`) against v0.3.2's documentation; (3) write the v0.3.2 entry in
  `eligibility/register.yaml` with dry-run evidence (the dry run is spending: proposed to the approver with its upper
  bound first, run only on the spending consent; without it the entry says "assessed from source and the fake agent,
  dry runs pending" as v0.3.0's did); (4) the arm's pin, its manual's version and the new digest (REQ-FMT-13), tests
  red first; (5) the configured variant: unchanged with the reason unless the approver consents, each session then a
  ledger line; (6) the bridge to campaign-009's 0.3.1 written in a calibration note; (7) pre-review, docs and
  traceability tests, an independent review.
- **Nothing is spent by this task without the consent;** the dry runs and the configuring agent's re-run are the only
  spending in it.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

- **Start (2026-11-27):** `npm view wingfoil versions --json` declared the published list and showed 0.3.2 as the
  latest (observed: no 0.4); the Design above records the target and the plan. No code changed in this step.
- **Build attempt (2026-11-27), blocked:** the Design's step (1) reads v0.3.2's CHANGELOG, telemetry and capabilities
  at `6de2e13c` in the WingFoil clone, read only. This session cannot reach that clone: `config/siblings.local.yaml`
  (task-179's local setting) does not exist in the line's checkout, and the clone lies outside the session's allowed
  folders. The installed `node_modules/wingfoil` (0.3.2) holds only `dist/`, no CHANGELOG or documentation, so the
  places, the capabilities and the telemetry cannot be claimed from source as task-107 did (directive claim-sources).
  No arm, register, profile or digest file was changed. Needs: the approver sets `wingfoil:` in
  `config/siblings.local.yaml` to the clone and allows the session to read it; the dry runs stay under the spending
  consent.
- **Approver's ruling (N-038, 2026-11-27):** approved with a different path. `config/siblings.local.yaml` stays
  unchanged; the approver extracted WingFoil's tree at v0.3.2 (`git archive 6de2e13c`) into the line checkout's
  git-ignored `.cache/wingfoil-v0.3.2/` (observed: `git check-ignore` names it; `git status` clean). It is read only,
  never committed; the source cited is `6de2e13c`. Criterion 2 is recorded as **not applicable: 0.4 is not released**.
  The dry runs and any configuring-agent session stay held until the approver's spending consent.
- **Step (1)-(2) read at `6de2e13c` (this session, read only):**
  - *CHANGELOG [0.3.2], 2026-11-02:* a patch of the 0.3 line, mostly fixes, one feature (short element references,
    task-332). "A project initialised by 0.3.1 keeps working"; *Upgrading from 0.3.1*: "Nothing needs migrating".
    Changes that touch the arm's drive: `init` commit subject loses ` (P5.1.1)`; `agent execute` prints the workflow
    deduction's diagnostics as `warning:` lines; `directive remove` acts only on committed directives; `memory.yaml`
    with an absolute or `.`/`..` type path is refused; `help help` exits 0; `agent list` skips a symlinked run log.
  - *Telemetry:* a search of `CHANGELOG.md`, `docs/**`, `src/**` and `package.json` for telemetry/analytics finds only
    `dl-091`'s note that the npm scope `@wingfoil/telemetry` belongs to another project; a search of `src/` (non-test)
    for `fetch(`, `https.request`, `net.connect`, `XMLHttpRequest` and `node:http(s)` finds none (the two `fetch`
    hits are `loaders.ts`'s local file loader). Observed: no telemetry, so `telemetry_off: []` holds on 0.3.2.
  - *Capabilities:* `src/mcp/server.ts:72` answers `tools/list` with `{ tools: [] }` (mcp-tools: false); the engine
    (`workflow start|next|status|finalize|end`, plus `adopt`/`rekey`, user-guide §7), directive delivery and the
    memory life cycle are present (user-guide §0, §6, §7, §8). Unchanged from 0.3.1.
  - *Places:* user-guide §0 (five pillars: everything under `.wingfoil/`), spec-011 `.gitignore` policy ("No subpath
    within `.wingfoil/` is excluded"), §0 / §7 (Memory in `docs/memory/<type>/<id>.md`, `workflow start` records a
    `plan` document), §4.3 and §9.4 (`paths.runs`, `init` declares `docs/runs/`). Same three globs as v0.3.1;
    nothing added. Note: `paths` now accepts a user-declared extra category (`extras`), not a new place of the arm.
  - Not yet read: the CLI reference and `src/` behind each CHANGELOG line, beyond the greps above; no `wingfoil`
    command was run on 0.3.2 in this step (so no declared-vs-observed beyond the reads).
- **Held, proposed to the approver (spending):** (a) the dry runs of the arm on 0.3.2 for `eligibility/register.yaml`
  (one per scenario S1, S2, S3, S8 as v0.3.1's admission did) and (b) the configuring agent's re-run (criterion 3:
  recorded as unchanged with the reason unless the consent is given). **Upper bound of (a):** the v0.3 profile's cap
  is 3 € a run (`run_cost_eur`), so four runs are at most **12 €**; measured, task-107's ledger lines
  (`docs/calibration/v0.3-ledger.md`, 2026-10-27) record 0.7023 USD (Claude Code, Sonnet 5.5, `dry-runs/86`) and
  1.1517 USD (Codex, Terra, `dry-runs/87`) API-equivalent for an S1@1.0 spike of five steps, 0 € spent on the
  subscriptions: about 3 to 5 USD expected for four. (b) is not proposed. Nothing is spent.
- **Build resumed (2026-11-27, review park of the runner), steps (3) to (7) done** on branch commit `d304ffa5`:
  - Tests first (red: 9 failed), `test/unit/arms/wingfoil-pin.test.ts` (new) and the pin assertions of
    `manuals.test.ts`; then `arms/wingfoil/arm.yaml` (v0.3.2, `6de2e13c`), `setup.sh` and `manual.md` (0.3.2), the
    register's v0.3.2 entry ("assessed from source and the fake agent, dry runs pending"), and the arm's new digest
    (the working tree's, REQ-FMT-13; the 0.3.1 arm stays readable from history). Capabilities, places, telemetry and
    the manual's rules are unchanged, so only the release they name moved.
  - v0.3 stays frozen: its profile still pins 0.3.1; `v0-3-reference.test.ts` now reads the two moved arms
    (`wingfoil`, `wingfoil-configured`) from history by the digest it pins, and `v0-2-campaigns.test.ts` follows the
    manual's 0.3.2 and the unassessed-version check moved to v0.3.3.
  - Criterion 3: the configured variant is **unchanged**, reason: re-running the configuring agent is spending and
    the approver has not consented; the places are the same on 0.3.2. **Correction (review park):** the 0.3.1
    records do not still apply: `configuredIssues` (REQ-FMT-01 as amended in 1.50) refuses them on a 0.3.2 campaign
    (record pin v0.3.1, `base_arm_digest` of the 0.3.1 arm). `wingfoil-configured` is **NOT runnable on 0.3.2** until
    the configuring agent is re-run (blocked on the spending consent); until then it runs only from history at 0.3.1.
    `configuring/profile.yaml` keeps `wingfoil: v0.3.1` (the records' pin) and moves to v0.3.2 with the
    re-configuration; the bridge note §3/§4, the arms' comments and the profile now say so, and
    `wingfoil-pin.test.ts` runs `configuredIssues` over S1/S2/S3/S8 1.1 and asserts the refusal (the validator's
    output, not prose). Also fixed: `arm-history.test.ts`'s "unassessed version" case moved to v0.3.3.
  - Criterion 4: `docs/calibration/wingfoil-0.3.2-bridge.md` (what changes, what stays, what is held).
  - Criterion 5: `npm run pre-review -- main` green; `test/unit/docs` and `test/unit/traceability` (40 tests) pass;
    the unit tests of arms, campaign, eligibility and site (529) pass. The full suites await the approver's go; the
    independent review is the next phase.
  - Not done, by design: the dry runs (the register entry says so) and the campaign profile for 0.3.2 (the next
    campaign's preparation re-runs this task if 0.4 is out).
