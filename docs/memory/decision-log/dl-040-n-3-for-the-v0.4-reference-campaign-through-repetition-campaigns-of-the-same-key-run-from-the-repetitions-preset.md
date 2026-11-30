---
id: dl-040-n-3-for-the-v0.4-reference-campaign-through-repetition-campaigns-of-the-same-key-run-from-the-repetitions-preset
type: decision-log
title: "n = 3 for the v0.4 reference campaign through repetition campaigns of the same key, run from the repetitions preset"
status: approved
tags: ["campaign","repetitions","dl-023","v0.4"]
---

## Context

[dl-023](dl-023-three-repetitions-per-scenario-and-arm-run-as-campaigns-of-their-own-from-a-preset.md) chose option C
(repetitions as campaigns of their own, from a preset) but never ran in v0.3, so S2, S3, S8 and the Haiku slice stay
preliminary (n = 1; [rel-v0-3](../release/rel-v0-3.md), "What to change" 7). The approver's decision of 2026-11-22:
[plan-006](../../plans/plan-006-release-v0.4.md) reads every group at n = 3 in the reference campaign. This record
settles how, before the campaign's estimate. Already in the repository: `campaigns/presets/repetitions.yaml` (the
preset, `claude-code`, Sonnet 5.5, run cap 5 €, ceiling 50 €) and the campaign file's per-scenario `repetitions` map
(`src/core/campaign.ts`). Not yet built: the joining of a repetition campaign's runs to the reference campaign's group
(REQ-RES-03), which dl-023 left to a later task.

## Options

- **A. A repetition campaign of the same key per missing run**: the reference campaign runs at n = 1 and the preset's
  campaigns add the other two, each consented and ledgered on its own.
- **B. The reference campaign file sets `repetitions: 3` on every scenario**: one campaign, one consent, n = 3 on
  every group. This is dl-023's option B.
- **C. A preset that runs them**: the `repetitions` preset, extended by a short file naming the groups, sets 3 per
  group less what the reference campaign already holds; three runs get distinct execution ids and identical pins.

## Proposal

**C**, using A's grouping rule:

1. **Mechanism.** The preset's extending file lists scenarios, arms, harnesses and arm digests; `repetitions` is 3
   less the runs the reference campaign already has for that key. Each run has its own execution id; all share the
   pins (scenario version, arm digest, harness pin, model, effort). A dry run lists the runs and their estimate.
2. **Grouping.** Results group runs by that key, whatever campaign ran them; n is the count of joined runs; a group
   reads "preliminary" below n = 3 (REQ-RES-03, dl-012). A run whose pins differ is a different group, never joined.
3. **Variance rule (bug-030).** At n = 3 the spread is the sample range (min–max) of the group's runs; ▲/▼ and the
   headline counts mark a difference only when the two groups' ranges do not overlap. Below n = 3 nothing is marked.
4. **Pass^k.** With the mean, each group reports the checks passed in every one of its runs; S8 reports the share of
   runs that kept every rule beside its per-check share (plan-006, external-benchmarks triage, row 5).
5. **Cost bound.** A Sonnet 5.5 run costs about 0.4 USD (about 0.36 €, dl-023). The upper bound is
   runs × 0.36 € with `runs = groups × 3 − runs already held`, and no repetition campaign exceeds the preset's
   50 € ceiling without a fresh consent; the figure for the v0.4 reference campaign is computed by its dry run, not
   assumed here.

## Consequences

- Task-174 builds, red first: the preset's three repetitions with distinct execution ids and equal pins, the dry run
  listing them, and the results pages reading a group at n = 3 with pass^k (fixture of three runs, one check failing
  once).
- The joining rule needs REQ-RES-03 amended (site label reads n over joined runs); this is part of the same task.
- Each repetition campaign stays a ledger line with its own consent (dl-006, dl-022).
