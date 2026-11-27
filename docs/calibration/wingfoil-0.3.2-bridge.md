# The wingfoil arms on WingFoil 0.3.2: the bridge to campaign-009's 0.3.1

**Version:** 1.0
**Date:** 2026-11-27
**Status:** Draft
**Traces to:** [task-171](../memory/task/task-171-dl-037-g-the-wingfoil-arms-pin-moved-to-wingfoil-s-latest-release.md);
[dl-037](../memory/decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md)
option G; [requirements](../02_specification/requirements.md) REQ-FMT-11, REQ-FMT-13, REQ-RUN-14

---

## 1. What moved

The `wingfoil` arm's pin goes from WingFoil 0.3.1 (`870bd440`) to **0.3.2** (`6de2e13c`), the latest release on
2026-11-27: `npm view wingfoil versions` lists 0.2.1 to 0.3.2 and no 0.4. The register has the v0.3.2 entry
(`eligibility/register.yaml`), assessed from the source and the fake agent, **dry runs pending**. The arm's
`arm.yaml`, `setup.sh` and `manual.md` name 0.3.2, so the arm's digest (REQ-FMT-13) is new, and so is the digest of
`wingfoil-configured`, which covers its base arm's files.

## 2. What stays, and what 0.3.2 changes for the arm

Read at `6de2e13c` (CHANGELOG [0.3.2]: "Nothing needs migrating"): telemetry none (`telemetry_off: []`), capabilities
unchanged (directive delivery, memory life cycle, workflow engine; `tools/list` answers `[]`), the three places
unchanged (`.wingfoil/**`, `docs/memory/**`, `docs/runs/**`), the setup's verbs unchanged. The 0.3.2 changes that the
arm's drive can meet: `init`'s commit subject loses ` (P5.1.1)`; `agent execute` prints the workflow deduction's
diagnostics as `warning:` lines (the arm does not use it); `directive remove` acts only on committed directives;
`memory.yaml` with an absolute or `.`/`..` type path is refused; `agent list` skips a symlinked run log. None is in the
manual's rules; the manual's text is unchanged but for the release it names.

## 3. The configured variant: unchanged

`wingfoil-configured`'s configuration (the four `scenarios/S{1,2,3,8}/1.1/configured/wingfoil-configured.json`
records, written by the configuring agent on 0.3.1) is **unchanged**. Reason: re-running the configuring agent is
spending, and the approver has not consented; the places the configuration writes to are the same three globs on 0.3.2,
so the 0.3.1 records still apply. Its arm digest moves only through its base arm's files.

## 4. The bridge

| | campaign-009 (v0.3) | next campaign |
|---|---|---|
| WingFoil pin | 0.3.1 (`870bd440`) | 0.3.2 (`6de2e13c`), once its dry runs are done |
| `wingfoil` arm digest | the one `campaigns/v0-3-reference*.yaml` pin | new (REQ-FMT-13) |
| `wingfoil-configured` | configuration of 0.3.1 | unchanged (§3), digest new |
| Manual | rules as today | same rules, names 0.3.2 |

v0.3's files stay frozen (task-152): campaign-009 and its profile keep 0.3.1 and read the 0.3.1 arm from history by the
digest they pin (`armFromHistory`). A comparison across the bridge carries the pin change as a stated difference, not a
silent one: nothing the arm declares changed, so none is expected from the arm's text; any from WingFoil's own 0.3.2
fixes is read when the dry runs and the campaign are done.

## 5. Held for the approver (spending)

The dry runs of the arm on 0.3.2 (S1, S2, S3, S8 at 1.1, one each) and the configuring agent's re-run. Upper bound of
the dry runs: the profile's cap is 3 € a run (`run_cost_eur`), so 4 runs are **at most 12 €**; measured, task-107's
two S1@1.0 spikes cost 0.70 USD (Claude Code, Sonnet 5.5) and 1.15 USD (Codex, Terra) API-equivalent, 0 € spent on the
subscriptions ([v0.3 ledger](v0.3-ledger.md), 2026-10-27), so about 3 to 5 USD is expected for four. The configuring
agent's re-run is not proposed: it stays unchanged (§3). Nothing is spent by task-171.
