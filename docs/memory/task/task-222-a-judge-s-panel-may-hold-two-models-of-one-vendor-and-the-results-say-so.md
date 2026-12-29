---
id: task-222-a-judge-s-panel-may-hold-two-models-of-one-vendor-and-the-results-say-so
type: task
title: "A judge's panel may hold two models of one vendor, and the results say so"
status: in-progress
release: v0.4
wave: W23
features: [F4.6]
acceptance: [campaign.feature, results.feature]
requirements: [REQ-FMT-15, REQ-SCO-20, REQ-RES-13]
fixes: []
tags: ["judge","s5","v0.4"]
depends_on:
  - task-220-the-calibration-s-sample-takes-dry-runs-and-the-panel-judges-the-reference-specification
---

## Context

The panel must hold one Anthropic and one OpenAI model (experiment design §4.8, REQ-FMT-15; `judgePinIssues` in
`src/core/campaign.ts`). On 2026-12-29 the approver reported that no OpenAI API key can be created now, so S5's
calibration (task-221) cannot start, and chose in chat to go on with Anthropic's models only for the time being.

What the second vendor gave is a guard against a judge that favours its own vendor's output (T19). What is left
without it: every arm of a campaign runs the same model, so such a favour is expected to weigh on the arms alike; and
the panel is used only if it agrees with the approver's own ratings. It is weaker, and the results must say so.

W23, before task-221. Built in the approver's session, since the loop stays off while task-221 waits. No paid call.

## Acceptance criteria

1. Red first: a judge pin whose panel holds two different models of one vendor is accepted, in a campaign file and in
   a calibration's `sample.yaml`. A panel of one Anthropic and one OpenAI model stays accepted. The three model ids
   still differ from each other and from every run's model.
2. Red first: with every judge of one vendor, `bench judge`, `bench judge sample` and `bench judge reference` ask for
   that vendor's key alone.
3. Red first: the site's method page and S5's figures name the vendors of the panel in use. When both judges are of
   one vendor, they say that no judge of another vendor checked the output (T19). The mark on a judge that shares the
   run's vendor stays, on each judge it applies to.
4. Documents, by amendment: experiment design §4.8, T5 and T19 (two vendors are preferred, one is allowed and
   declared; a one-vendor panel's figures are not used to compare runs of different vendors' models); requirements
   REQ-FMT-15, REQ-SCO-20 and REQ-RES-13; F4.6 in the features; traceability; the two acceptance files; S5's page; the
   README.
5. Checks: `scripts/pre-review.sh main`, the CI green before the review, an independent review (dl-020).

## Out of scope

Any paid call, the judges' prompt, items and thresholds, another transport for OpenAI's models, and the calibration
(task-221). A later panel with an OpenAI judge is a new judge version, with a calibration of its own.

## Execution notes

**Build (2026-12-29).** Tests first (34d06197: the pin, the sample, the key, the aggregate, S5's page and the method
page red), then the code.

- **Criterion 1**: `judgePinIssues` (`src/core/campaign.ts`), which a campaign and a sample share, no longer asks for
  one model of each vendor. The refusal of a model used twice, or by a run, is unchanged.
- **Criterion 2**: no code was needed: the clients were already made for the pinned vendors only. A test holds it.
- **Criterion 3**: `aggregate.json` records the vendors of the panel and of the third pass from the execution's own
  pin (`src/results/aggregate.ts`), and S5's page names them per arm (`src/site/render.ts`). When only the third pass
  is of another vendor, the page says that it read the disputed items alone. The method page
  (`site-content/method.md`) names `j1`'s vendors.
- **Criterion 4**: experiment design 1.24, features 1.11, requirements 1.85, traceability 1.25, the four acceptance
  files, S5's page and the README.
- **An assumption, not a measure**: that a judge's favour for its own vendor weighs alike on arms that run one model.
  The experiment design says so.

**Review round 1 (independent, at bb0ef0cf): changes needed**, no blocker, 2 should-fix, 7 nits. The two, and six nits,
are fixed:

- **S1**: experiment design §4.8 said that `j1` was calibrated. It is to be calibrated, in task-221.
- **S2**: the third pass's vendor, taken from a panel judge by mistake, passed the aggregate's test. The test now has a
  third pass of another vendor, and a pin that names OpenAI first.
- **Nits**: the page and the method say "no judge of a vendor other than Anthropic", clear for a Codex run too; "a judge
  of the run's vendor", since both may be; pointers to 1.85 in three requirement rows; one paragraph re-wrapped.
- **Left**: plan-006's W23 row says "two vendors". It records what was planned.

**Review round 2 (independent, the fix's diff at 244c2f37): approve**, no new finding; the two mutations that had
survived are caught. `bash scripts/pre-review.sh main` is green at 244c2f37. No paid call was made.

**CI (2026-12-29):** green at eee697b4, run 52484863698, both jobs (the full suites and docker). The commits after it
touch only this file.
