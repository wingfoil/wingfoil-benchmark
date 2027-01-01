# Traceability (v0.1, v0.2, v0.3)

**Version:** 1.27
**Date:** 2026-12-31
**Status:** Approved
**Traces to:** [06_features.md](../01_vision/06_features.md) 1.2, [07_sequencer.md](../01_vision/07_sequencer.md) 1.1, [09_experiment-design.md](../01_vision/09_experiment-design.md) 1.1, [scenarios/](scenarios/), [acceptance/](acceptance/), [requirements.md](requirements.md)

---

Three matrices:

- **§1** answers: does every measurement question have a scenario, a metric and something that
  computes it?
- **§2** answers: does every v0.1 feature have a journey, acceptance criteria, requirements and a
  wave?
- **§3** answers: does every validity threat have a mitigation that is actually built?

Findings from building them are in §4.

---

## 1. GQM question → scenario → metric → acceptance → requirements

The questions active in v0.1 are listed, and from v0.4 Q-A1 and Q-A2 (G-A, S5) and Q-B1 (G-B, S6). Q-E2, Q-E3
(deferred in experiment design 1.2: no scenario scheduled) and G-G (v1.0) have no scenario by design.

| Question | Scenario / step | Metrics | Acceptance | Requirements |
|---|---|---|---|---|
| Q-C1 spec conformance | S1 (all steps), S3, S8 | M-Q1, M-Q2 | scoring.feature @F4.1 @F4.2 | REQ-SCO-01–04 |
| Q-C2 cost of development | S1 | M-K1, M-K2 | scoring.feature @F4.3; runner.feature @F2.3 | REQ-RUN-09, REQ-SCO-* |
| Q-D1 real defects fixed | S2 steps 1–3 | M-D1 | scoring.feature @F4.1 | REQ-SCO-01, REQ-SCO-02 |
| Q-D2 non-defects rejected | S2 step 2 (false), step 3 (duplicate) | M-D2 | scoring.feature @F4.8 (content check) | REQ-SCO-06 |
| Q-D3 regressions | S2, S1 steps 4–5 (S1 1.1, 1.3) | M-D3 | scoring.feature @F4.1 | REQ-SCO-02, REQ-SCO-12 |
| Q-E1 directives respected | S8 steps 1–4 | M-E1 | scoring.feature @F4.8 | REQ-SCO-05 |
| Q-F1 decisions respected or revised | S3 (D1–D5), S2 step 3 | M-F1 | scoring.feature @F4.7 | REQ-SCO-06, REQ-SCO-12 |
| Q-F2 next-change cost | S3 steps 2–5, S1 steps 4–5 | M-F2 | scoring.feature @F4.7 | REQ-RUN-09, REQ-SCO-12 |
| Q-A1 expected requirements covered (v0.4; traceability 1.16) | S5 | M-A1 | scoring.feature, scenarios.feature (written by S5's runner task and the judge's task, W23) | REQ-FMT-04, 15; REQ-SCO-20, 21, 22; REQ-RES-13 |
| Q-A2 ambiguities flagged (v0.4; traceability 1.16) | S5 | M-A2 (with M-A3, the questions asked, as context) | scoring.feature, runner.feature (written by S5's runner task and the judge's task, W23) | REQ-RUN-24; REQ-SCO-20, 21, 22; REQ-RES-13 |
| Q-B1 plan executable by a fresh session (v0.4; traceability 1.27) | S6 (steps 1 to 4) | M-B1 (with M-B2 and M-B3, the costs, as context) | scoring.feature, scenarios.feature, results.feature (written by S6's runner task, W24) | REQ-FMT-04, 08, 16; REQ-SCO-02, 06, 08, 09, 23; REQ-RES-14 |
| G-X1 cost of the harness | all | M-K3, M-K4 | runner.feature @F2.5; scoring.feature @F4.4 | REQ-RUN-03, REQ-SCO-08 |
| G-X2 determinism | S1 × 3 repetitions | M-R1–M-R3 | scoring.feature @F4.5 | REQ-SCO-05, REQ-SCO-07 |
| (model sensitivity, T14) | S1 Opus 5 slice | all of the above, as a separate comparison | campaign.feature @F1.1 (`models` slices) | REQ-FMT-01 |

## 2. Feature → journey → acceptance → requirements → wave

| Feature | Journey | Acceptance | Requirements | Wave |
|---|---|---|---|---|
| F1.1 campaign file | J2.1 | campaign.feature | REQ-FMT-01, 02, 03; REQ-CLI-01, 13 (v0.3); REQ-RUN-16 | W1; presets W15 (v0.3) |
| F1.2 cost estimate | J2.2 | campaign.feature | REQ-CLI-02; REQ-NFR-06 | W5 |
| F1.3 budget guard | J2.2, J2.4 | campaign.feature | REQ-CLI-03; REQ-RUN-08, 13 | W5 |
| F1.4 resumable campaign (v0.2) | J2.4 | campaign.feature | REQ-FMT-01, 06; REQ-CLI-02, 03, 06; REQ-RUN-19; REQ-RES-06; REQ-NFR-03 | W14 |
| F2.1 isolated run | J2.3 | runner.feature | REQ-RUN-01, 02; REQ-CLI-10 | W1 |
| F2.2 fresh-session steps | vision | runner.feature | REQ-RUN-04, 05 | W2 |
| F2.3 Claude Code adapter | J2.3, J2.7 | runner.feature | REQ-RUN-04, 09, 15; REQ-ARC-04 | W2 |
| F2.4 neutral approver | J2.4 | runner.feature | REQ-RUN-06, 07, 17 | W2 |
| F2.5 arm setups | J6.1 | runner.feature | REQ-FMT-05; REQ-RUN-03, 11 | W3 |
| F2.6 WingFoil under test | J2.1, J4.4 | runner.feature | REQ-RUN-14 | W3 |
| F2.7 arm activation | J3.3, J6.1 | runner.feature | REQ-RUN-12; REQ-FMT-05 | W3 |
| F3.1 scenario format | J3.2–J3.5 | scenarios.feature | REQ-FMT-04; REQ-ARC-03 | W1 |
| F3.2 validator and leak scan | J3.6 | scenarios.feature | REQ-FMT-08; REQ-CLI-04 | W4 |
| F3.3 dry run | J3.7 | scenarios.feature | REQ-CLI-05; REQ-RES-01 | W5 |
| F3.4 scenario versioning | J3.8 | scenarios.feature | REQ-FMT-09 | W4 |
| F3.5 hold-out integration | J2.5, J3.4 | scenarios.feature; runner.feature | REQ-ARC-03; REQ-CLI-10; REQ-SCO-09 | W4 |
| F3.6 expected failures | vision | scenarios.feature | REQ-FMT-10; REQ-SCO-10 | W6 |
| F4.1 hidden-test oracle | J2.5 | scoring.feature | REQ-SCO-01, 02, 03, 12 | W6 |
| F4.2 static quality | J2.5 | scoring.feature | REQ-SCO-04 | W9 |
| F4.3 cost metrics | J2.5 | scoring.feature | REQ-RUN-09; REQ-SCO-15 (v0.3) | W6; the weak against the strong model W17 (v0.3) |
| F4.4 setup/step split, break-even | J5.3 | scoring.feature | REQ-RUN-03; REQ-SCO-08 | W9 |
| F4.5 determinism | J2.6 | scoring.feature | REQ-SCO-05, 07 | W10 |
| F4.7 continuity metrics | vision | scoring.feature | REQ-SCO-06, 12; REQ-RUN-09 | W9 |
| F4.8 tool-neutral governance | J5.2, J6.1 | scoring.feature | REQ-SCO-05, 06 | W8 |
| F5.1 results store | J2.7 | results.feature | REQ-FMT-06, 07; REQ-RES-01, 06 | W7 |
| F5.3 run detail | J2.7, J4.2 | results.feature | REQ-CLI-08; REQ-RES-06 | W10 |
| F5.4 finding note | J4.3 | results.feature | REQ-CLI-07; REQ-RES-05 | W10 |
| F5.5 landing page | J1, J6.2 | results.feature | REQ-RES-02, 03, 11 (v0.3), 12 (v0.3); REQ-CLI-09 | W11; the catalogue and the home W15 (v0.3) |
| F5.6 manual publish | J2.8 | results.feature | REQ-RES-04, 06; REQ-CLI-09, 11 | W11 |
| F5.8 method page | J5.4 | results.feature | REQ-RES-02, 09 (v0.4: the external-evidence page it links), 12 (v0.3) | W11; the parity statement W17 (v0.3) |
| F6.1 S1 | — | scenarios.feature (outline) | scenarios/S1.md; REQ-FMT-04 | W7 |
| F6.2 S2 | — | scenarios.feature (outline) | scenarios/S2.md; REQ-FMT-04 | W7 |
| F6.3 S3 | — | scenarios.feature (outline) | scenarios/S3.md; REQ-FMT-04 | W8 |
| F6.8 S8 | — | scenarios.feature (outline) | scenarios/S8.md; REQ-FMT-04 | W8 |
| F5.2 campaign comparison (v0.2) | J2.6 | comparison.feature | REQ-CLI-12; REQ-SCO-13; REQ-RES-02, 07 | W14 |
| F5.7 profile filter, stable URLs (v0.2) | J5.1, J5.5 | comparison.feature | REQ-RES-02 (as amended in 1.26), 04, 08 | W14 |
| F7.4 eligibility criteria (v0.2) | J6.1 | competitors.feature | REQ-FMT-01, 11; REQ-RES-09 | W12 |
| F7.1 competitor arms (v0.2) | J6.1 | competitors.feature | REQ-FMT-01, 05, 06, 12, 13, 14; REQ-RUN-01, 11, 12, 14, 18; REQ-SCO-14; REQ-RES-09; REQ-CLI-11 | W12 (Spec Kit), W13 (OpenSpec) |
| F7.2 setup contest process (v0.2) | J6.3 | competitors.feature | REQ-FMT-01, 06, 13; REQ-RES-10 | W13 |
| F7.5 configured variants (v0.3) | J6.1 | campaign.feature, competitors.feature, scenarios.feature, runner.feature, scoring.feature, results.feature (W18's tasks) | REQ-ARC-03; REQ-FMT-01, 04, 05, 08, 13; REQ-RUN-03, 11, 20; REQ-SCO-08; REQ-RES-02, 10; REQ-CLI-11, 14 | W18 |
| F4.9 review loop per arm (v0.3) | J2.5 | campaign.feature, runner.feature, scoring.feature, results.feature (W19's tasks) | REQ-FMT-01, 06, 08; REQ-RUN-01, 02, 08, 09, 13, 19, 21; REQ-SCO-14, 16; REQ-RES-02, 06; REQ-CLI-02, 03, 05, 11 | W19 |

| F2.8 the wingfoil arm's step B (v0.4) | J3.3, J6.1 | runner.feature, results.feature (W21's tasks) | REQ-FMT-01, 05, 12; REQ-RUN-09, 22; REQ-RES-02 | W21 |
| F6.4 S4 fictional domain (v0.4) | — | campaign.feature, runner.feature, scenarios.feature, scoring.feature, results.feature, comparison.feature (the held-out mechanism's scenarios: task-197 and task-201, W22; Q-F1, Q-F2 in experiment design 1.16) | scenarios/S4.md; REQ-ARC-03; REQ-CLI-05, 06, 08, 10, 11, 14; REQ-RUN-02; REQ-FMT-04, 06, 08, 09; REQ-SCO-03, 06, 07, 09, 12, 13, 18; REQ-RES-02, 03, 06, 07 | W22 |
| F6.7 S7 legacy refactoring (v0.4) | — | campaign.feature, runner.feature, scenarios.feature, scoring.feature, results.feature, comparison.feature (the held-out mechanism's scenarios: task-197 and task-201, and S7's metrics: task-198, W22; Q-D1 to Q-D3 in experiment design 1.16) | scenarios/S7.md; REQ-ARC-03; REQ-CLI-05, 06, 08, 10, 11, 14; REQ-RUN-02; REQ-FMT-04, 06, 08, 09; REQ-SCO-03, 06, 07, 09, 12, 13, 17, 19; REQ-RES-02, 03, 06, 07 | W22 |
| F6.5 S5 spec authoring (v0.4) | — | scenarios.feature, runner.feature, scoring.feature, campaign.feature, results.feature (the spike's, S5's runner task's and the judge's task's, W23; Q-A1, Q-A2 in experiment design 1.17) | scenarios/S5.md; REQ-FMT-04, 15; REQ-RUN-24; REQ-SCO-09, 21; REQ-CLI-10; REQ-RES-02, 06, 13 | W23 |
| F6.6 S6 plan then execute (v0.4) | — | scenarios.feature, scoring.feature, results.feature (S6's runner task, W24; Q-B1 in experiment design 1.27) | scenarios/S6.md (the content task); REQ-ARC-03; REQ-FMT-04, 08, 16; REQ-CLI-10; REQ-SCO-02, 06, 08, 09, 23; REQ-RES-06, 14 | W24 |
| F4.6 blind rubric judge (v0.4) | J2.5 | scoring.feature, campaign.feature, results.feature, scenarios.feature (the judge's task, W23; experiment design 1.17 §4.8) | REQ-FMT-15; REQ-CLI-15; REQ-SCO-20, 21, 22; REQ-RES-13 | W23 |
| F6.14 S11 role isolation (v0.4) | — | scenarios.feature (W25's tasks; Q-E4, M-E5 to M-E8 in experiment design 1.14) | scenarios/S11.md and its requirements, written by W25's specification task; REQ-FMT-04 | W25 |

**Coverage:**

- All 39 features, 33 of v0.1 and 6 of v0.2, have at least one acceptance file and at least one requirement.
- Requirements that serve no single feature are cross-cutting: REQ-ARC-01/02/05, REQ-NFR-01–05 and
  REQ-CLI-06.

## 3. Validity threat → mitigation → built by

| Threat | Mitigation | Built by |
|---|---|---|
| T1 maintainer bias | GQM fixed before runs; losses published equally; tool-neutral metrics; eligibility by published criteria, WingFoil assessed too; contest process | REQ-RES-03, REQ-SCO-06; v0.2: REQ-FMT-11, REQ-RES-09, REQ-RES-10 |
| T2 category bias | no overall score; outcome-based governance | REQ-RES-03; REQ-SCO-05, 06 |
| T3 more context, not harness | a docs control per harness, generated mechanically; each harness compared with its own; manual size recorded | REQ-RUN-11, 12; v0.2: REQ-FMT-14, REQ-SCO-14; v0.3: REQ-RUN-11 (1.50), the configured docs controls |
| T4 prompt leakage or asymmetry | identical prompts; leak scan | REQ-FMT-08; runner.feature @F2.7 |
| T5 training contamination | hold-out additions; purpose-written seeds (S2, S3, S8); v0.4 (experiment design 1.17): S5's interview, answers and expected list held out, the judges' vendors the residual (T19) | REQ-SCO-09; scenario specs; v0.4: REQ-FMT-15, REQ-RUN-24, REQ-SCO-20, 22 (1.73); S6's domain, seed, requirements and hidden tests held out too: REQ-FMT-16 (1.87) |
| T6 model non-determinism | repetitions; `n` on every value | REQ-FMT-07; REQ-SCO-07 |
| T7 model or agent drift | model id and agent version pinned; baseline rerun per campaign | REQ-FMT-01 (baseline mandatory, 1.1); REQ-RUN-16 |
| T8 small n | preliminary labels | REQ-RES-03 |
| T9 approver policy favours some tools | one versioned policy; interventions per arm | REQ-RUN-06, 07 |
| T10 harness capability gap | expected failures | REQ-FMT-10; REQ-SCO-10 |
| T11 oracle validity | several metrics per goal | scoring.feature (all); blind judge in **v0.4** (sequencer 1.2), specified in experiment design 1.17 §4.8: REQ-SCO-20, 21, 22, REQ-CLI-15, REQ-RES-13 (1.73), built in W23 |
| T12 unequal setup effort | scripted setups from official documentation; telemetry off; setups published and contestable; setup cost apart; v0.3: the configured variants' configuring agent the same for every harness (experiment design 1.7) | REQ-RUN-03; REQ-FMT-05; v0.2: REQ-RUN-18, REQ-RES-09, REQ-RES-10; v0.3: REQ-FMT-01, REQ-RUN-20, REQ-RES-02 (1.50) |
| T13 answer lookup | web requests logged; hold-out additions; v0.4 (experiment design 1.16): S4's and S7's seeds and prompts held out | REQ-RUN-10 (**partial**: shell network use is not detected); REQ-SCO-09; v0.4: REQ-CLI-10, REQ-FMT-04, REQ-FMT-08, REQ-RES-06 (1.70); S5's transcript, answers file and expected list held out (experiment design 1.17): REQ-FMT-15, REQ-RUN-24, REQ-SCO-22 (1.73); S6's seed, requirements and hidden tests held out (experiment design 1.27): REQ-FMT-16 (1.87) |
| T14 model sensitivity | model slices as a separate comparison; v0.2: a model ladder (dl-007, dl-008), cross-model comparisons marked | REQ-FMT-01 (`models` slices); v0.2: REQ-SCO-13 |
| T15 tool drift (v0.2) | every harness pinned, assessed at that version and its artifact published; the version beside every value; across campaigns only deltas | REQ-FMT-03, 11, 12; REQ-RES-03 (as amended in 1.26); REQ-SCO-13 |
| T16 reviewer kinship (v0.3) | one reviewer, model and prompt for every arm; M-V values marked across models | REQ-RUN-21; REQ-RES-02 |
| T17 stripping limits (v0.3) | every path the setup added, the reserved names and the run's history stripped from the reviewer's copy | REQ-RUN-21 |
| T19 judge bias (v0.4; traceability 1.16) | two vendors preferred, a panel of one declared (1.25), never the evaluated model; item-by-item binary verdicts; a stripped input; a third pass; a calibration gate; each judge's figures shown apart and marked | REQ-SCO-20, 21, 22; REQ-FMT-15; REQ-RES-13 (1.73) |
| T20 invented-interview ambiguity (v0.4; traceability 1.16) | the hold-out; a second reader; a reference specification judged before a version is frozen; a new version for an item found wrong | REQ-FMT-15; REQ-RUN-24; REQ-SCO-22 (1.73); scenarios/S5.md |
| T21 plan ceiling and planner's build (v0.4; traceability 1.27) | values only the planning prompt gives, the ceiling read by the spike before a campaign, `plan-only` reported apart, no judge of the plan | REQ-FMT-16; REQ-SCO-06, 23; REQ-RES-14 (1.87) |

## 4. Findings

1. **REQ-SCO-11 is in the wrong section.** The approval-authority requirement is about the wingfoil
   arm's setup and identity, not about scoring. The proposal is to move it to §4 (Runner) as
   REQ-RUN-17 in requirements 1.1, with no change in content.
2. **T13 is only partly mitigated.** Shell-level network use (`curl`, `npm view`, …) is not
   detected (REQ-RUN-10). This is accepted and declared on the method page. A stronger option,
   logging DNS or HTTP at the container's network level, could be added later without changing the
   scenarios.
3. **The "baseline rerun per campaign" part of T7 is implicit.** It holds because every v0.1
   campaign runs all three arms, but no requirement enforces it. The proposal is to add to REQ-FMT-01
   in requirements 1.1: "a campaign must include the baseline arm".
4. **S1 carries Q-D3 through step 4, but S1's card does not list Q-D3.** S1 lists D as a secondary
   category, and its oracle checks regressions, but its GQM field omits Q-D3. The proposal is to add
   Q-D3 to S1's card in S1 1.1.

## Decisions from the traceability review

All four findings accepted (2026-09-22):

1. REQ-SCO-11 moved to REQ-RUN-17 (requirements 1.1).
2. T13 stays partly mitigated. Shell-level network use is not detected, and the method page declares
   this limit. Container-level network logging is a possible later addition.
3. REQ-FMT-01 makes the baseline arm mandatory (requirements 1.1).
4. Q-D3 added to S1's card (S1 1.1).

## Amendment 1.1 (delivery, W9 task-039, 2026-09-29)

REQ-SCO-12 (requirements 1.14) joins:

- Q-D3, for M-D3 from the seed's own verdicts;
- Q-F1 and Q-F2, for M-F1 and M-F2;
- F4.7;
- F4.1. M-D3 has no feature of its own in v0.1, and this matrix already traces Q-D3 to
  `scoring.feature` @F4.1.

Q-F1's "S2 step 3" is unchanged: S2's duplicate is a content check (task-035), and S2 lists no
decision.

Source: [task-039](../memory/task/task-039-continuity-metrics-and-regressions-from-the-seed.md), design
confirmed by the approver on 2026-09-29; review decision of the approver at that task's review, 2026-09-29 (`f11113a`).

## Amendment 1.2 (delivery, W11 task-047, 2026-10-01)

F5.6 gains REQ-CLI-11 (`bench transcripts pack`, requirements 1.22) and REQ-RES-06, whose transcripts
become release assets there (W11 plan-phase decision 4).

Source: [task-047](../memory/task/task-047-manual-publish-and-transcript-assets.md), design confirmed by the
approver on 2026-10-01; review decision of the approver at that task's review, 2026-10-01 (`39cb104`).

## Amendment 1.3 (calibration, task-050, 2026-10-02)

Q-D3 and Q-F2 read S1's step 5 as well as its step 4 (S1 1.3: `createPatch`, and Patch and Merge Patch run
again after it). No feature, acceptance or requirement changes.

Source: [task-050](../memory/task/task-050-calibration-of-v0-1-dry-runs-measured-costs-and-the-revised-budget.md);
review decision of the approver at that task's review, 2026-10-03 (`721321f`).

## Amendment 1.4 (v0.2 release-planning, 2026-10-05)

**§1:** Q-E2 and Q-E3 are deferred with no scenario scheduled (experiment design 1.2).

**§2** gains the six v0.2 features:

- their acceptance: `competitors.feature`, `comparison.feature`, and `campaign.feature` 1.1;
- their requirements: requirements 1.26;
- their waves: W12–W14.

**§3:**

- the header no longer reads "(v0.1)";
- T1, T3, T12 and T14 read their v0.2 mitigations;
- T15 (tool drift) is added.

Source: [rel-v0-2](../memory/release/rel-v0-2.md) and the approver's decisions on the specification review
(2026-10-05); review decision: the approver's review decision in chat, 2026-10-05 ("ok prosegui"), after three independent reviews.

## Amendment 1.7 (v0.3, W18 task-138, 2026-11-06)

**§2** gains F7.5, the configured variants, with the requirements of requirements 1.50 and its acceptance files, whose
scenarios W18's tasks write with their tests. **§3:** T3 and T12 read the configured variants' requirements.

Source: [task-138](../memory/task/task-138-w18-s-requirements-and-acceptance-configured-variants-f7.5.md).

## Amendment 1.8 (v0.3, W19 task-147, 2026-11-13)

**§2** gains F4.9, the review loop per arm, with the requirements of requirements 1.58 (REQ-RUN-21, REQ-SCO-16 and
the amendments) and its acceptance files, whose scenarios W19's implementing tasks write; **§3** gains T16 and T17
(experiment design 1.13). Source:
[task-147](../memory/task/task-147-w19-s-requirements-and-acceptance-the-review-loop-f4.9.md).

## Amendment 1.9 (v0.4, W20 task-162, 2026-11-24)

**§2** gains F2.8, the wingfoil arm's step B (REQ-RUN-22 and requirements 1.61), and F6.14, S11 role isolation, whose
scenario specification and requirements are W25's first task; the acceptance scenarios of both are written by the
implementing tasks. Q-E4 (experiment design 1.14) has no scenario until S11 exists. Source:
[task-162](../memory/task/task-162-v0.4-s-specification-the-sequencer-s-amendment-1.3-features-f2.8-and-f6.14-step-b-and-q-e4-in-the-experiment-design.md).

## Amendment 1.10 (v0.4, W21 task-176, 2026-11-30)

REQ-RUN-23, the release watch (requirements 1.63), serves no feature of §2: it prepares the pins and the campaign of
each WingFoil and agent release (dl-034) and serves REQ-NFR-02's repeatable pins; its tests are `test/release-watch/`.
Source: [task-176](../memory/task/task-176-dl-034-a-release-watch-that-prepares-the-pins-and-the-campaign-of-each-wingfoil-and-agent-release.md).

## Amendment 1.11 (v0.4, W20 task-181, 2026-11-30)

F5.8 (the method page) also traces to REQ-RES-09 as amended in 1.64: the external-evidence page the method page links,
from `site-content/external-evidence.yaml`, apart from every result. REQ-RES-02 (1.64) names that page, its register and
the register's dates as the exception to "no date"; its test is `test/unit/site/external-evidence.test.ts`, and
`test/unit/site/site-spec.test.ts` ties every page and site-content file to a requirement that names it.
Source: [task-181](../memory/task/task-181-an-external-evidence-page-on-the-site-from-a-register-of-sources-with-their-grades-and-a-verification-date.md).

## Amendment 1.12 (v0.4, W22 task-194, 2026-12-09)

**§2** gains F6.4 (S4) and F6.7 (S7), with REQ-SCO-17, 18 and 19 (requirements 1.70), the held-out seed's
requirements (REQ-ARC-03; REQ-CLI-05, 06, 08, 10, 11 and 14; REQ-RUN-02; REQ-FMT-04, 06, 08 and 09; REQ-SCO-06, 07,
09, 12 and 13; REQ-RES-02, 03, 06 and 07, each amended in 1.70) and the questions Q-F1, Q-F2 and Q-D1 to Q-D3 as
experiment design 1.16 places them. Their scenario specifications (`scenarios/S4.md`, `scenarios/S7.md`) and acceptance
scenarios are written by the two scenario tasks of W22. Source:
[task-194](../memory/task/task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed.md).

## Amendment 1.13 (v0.4, W22 task-201, 2026-12-15)

**§2**: the held-out mechanism's acceptance scenarios are written by [task-197](../memory/task/task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70.md)
(format, validation, run, dry run, records, scoring), task-198 (S7's metrics) and
[task-201](../memory/task/task-201-the-held-out-mechanism-s-readers-and-pages-run-show-run-compare-transcripts-pack-campaign-compare-and-the-site-for-a-holdout-full-version-requirements-1.70.md)
(the readers, the aggregate across runs, the pages), not by the scenario tasks: the F6.4 and F6.7 rows name them, and
each row of requirements 1.70 that they hold names its feature file and its scenario (requirements 1.72). The scenario
tasks of S4 and S7 keep the scenarios' own specifications (`scenarios/S4.md`, `scenarios/S7.md`).

## Amendment 1.14 (v0.4, W22 task-199, 2026-12-17)

**§2**: row F6.4 names [scenarios/S4.md](scenarios/S4.md), written by
[task-199](../memory/task/task-199-s4-fictional-domain-1.0-its-page-its-public-card-and-its-held-out-seed-prompts-and-oracle-f6.4.md),
in place of "written by S4's task". The version's public tree is its card, `scenarios/S4/1.0/scenario.yaml`.

## Amendment 1.15 (v0.4, W22 task-200, 2026-12-17)

**§2**: row F6.7 names [scenarios/S7.md](scenarios/S7.md), written by
[task-200](../memory/task/task-200-s7-legacy-refactoring-1.0-its-page-its-public-card-and-its-held-out-seed-and-tests-f6.7.md),
in place of "written by S7's task". The version's public tree is its card, `scenarios/S7/1.0/scenario.yaml`.

## Amendment 1.16 (v0.4, W23 task-207, 2026-12-22)

**§1**'s introduction is rewritten to count the v0.4 questions, and it gains two rows: Q-A1 (S5, M-A1) and Q-A2 (S5,
M-A2, with M-A3 as context), experiment design 1.17 §1 and §4.8.
**§2** gains F6.5 (S5) and F4.6 (the blind rubric judge), with REQ-FMT-15, REQ-RUN-24, REQ-CLI-15, REQ-SCO-20, 21 and 22
and REQ-RES-13 (requirements 1.73); the F6.5 row also lists `results.feature`, REQ-SCO-09 and REQ-RES-02, 06 and 13.
Their acceptance scenarios are written by the spike, S5's runner task and the judge's task, three of the four tasks
filed after this one (plan-006's W23 row); `scenarios/S5.md` is written by the fourth, S5's content task. **§3**
gains two rows, T19 (the judge's bias) and T20 (the invented interview's ambiguity), and T5, T11 and T13 name S5 and the
judge (experiment design 1.17 §5). The tags "(v0.4; traceability 1.16)" on the Q-A1, Q-A2, T19 and T20 rows name this
amendment. Source (1.17 follows below):
[task-207](../memory/task/task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md).

## Amendment 1.20 (v0.4, W23 task-213, 2026-12-25)

Requirements 1.81, each traced to scenarios that exist. **REQ-SCO-22** (the gate reads the repository's calibration of
a held-out version): `campaign.feature`, `test/acceptance/judge-gate.test.ts`. **REQ-RES-06, REQ-SCO-20, REQ-CLI-15**
(a held-out run judged and scored from its private copy; numbers free in both places): `scenarios.feature`,
`scoring.feature`, `judge-readers.test.ts`, `s5-scoring.test.ts`. **REQ-CLI-15** (the sample's key, a run listed
twice, the readers' refusals, the sample's ceiling, the pin against the stored runs, `--dry` and the gate):
`scenarios.feature`, `judge-readers.test.ts`, `judge-cli.test.ts`. **REQ-FMT-15** (the join key; `judged_file`):
`test/unit/results/repetitions.test.ts`, `scenarios.feature`, `s5-format.test.ts`. **REQ-RES-13** (the run's vendor,
no item text from a scored fixture, the runs named): `scoring.feature`, `results.feature`, `s5-scoring.test.ts`,
`results.test.ts`. **REQ-CLI-10** (the judge's commands read the hold-out): `test/unit/cli/requirement-rows.test.ts`.
The recorded question of 1.19 is traced to the `runner.feature` scenario "The question the answers file replied to is
recorded, and the private copy keeps it with the reply", and the disputed count, `not calibrated` in `score`, a run
with no judgment and the aggregate's `m_a` to the `scoring.feature` scenarios added with 1.81.

## Amendment 1.19 (v0.4, W23 task-213, 2026-12-24)

Requirements 1.80. **REQ-FMT-15** (`oracle.judged_file`): `scenarios.feature`, `test/acceptance/s5-format.test.ts`.
**REQ-RUN-24, REQ-RUN-09, REQ-RES-06** (the recorded question, held out): `runner.feature`, `s5-answers.test.ts`.
**REQ-CLI-15, REQ-SCO-20** (the default readers): `scenarios.feature`, `judge-readers.test.ts`. **REQ-SCO-21** (the
disputed count) and the aggregate's `m_a`: `scoring.feature`, `s5-scoring.test.ts`. **REQ-RES-13** (S5's page, the
method page's text): `results.feature`, `results.test.ts` and `test/unit/site/method-statements.test.ts`.

## Amendment 1.18 (v0.4, W23 task-213, 2026-12-24)

**REQ-CLI-15** and **REQ-SCO-22**: the held-out calibration files are at
`<holdout>/calibration/<id>/<version>/<judge-version>/` (requirements 1.79), traced to
`test/acceptance/judge-cli.test.ts` and `judge-sample.test.ts` (`scoring.feature`, `scenarios.feature`). The gate's
`sample.yaml` comparison and `--dry`'s sizes have tests seen failing under a mutation of their code (task-213's
notes).

## Amendment 1.17 (v0.4, W23 task-213, 2026-12-24)

The judge's task traces Q-A1, Q-A2 and T19 to its scenarios. **REQ-FMT-15** (the judge pin): `campaign.feature`,
`test/acceptance/judge-pin.test.ts`. **REQ-SCO-20** (the input, the third pass, the stored judgment): `scoring.feature`,
`test/acceptance/judge.test.ts`. **REQ-SCO-21** with **REQ-SCO-22** (`not calibrated` stored by `score`):
`scoring.feature`, `test/acceptance/s5-scoring.test.ts`. **REQ-SCO-22** (the record, its thresholds, the gate
comparing the models): `scoring.feature`, `campaign.feature`, `test/acceptance/judge-calibration.test.ts`,
`judge-gate.test.ts`, `judge-sample.test.ts`. **REQ-CLI-15** (`bench judge`, `calibrate`, `sample`; the guards):
`scenarios.feature`, `test/acceptance/judge-cli.test.ts`, `judge-sample.test.ts`. **REQ-RES-13** (S5's page) was
not traced to a test in 1.17: 1.19 above traces it. The calibration is committed in
`calibration/<id>/<version>/<judge-version>/` (requirements 1.78).

## Amendment 1.21 (v0.4, W23 task-218, 2026-12-25)

Requirements 1.82. **REQ-RUN-24, REQ-RUN-06, REQ-SCO-20, REQ-SCO-21** (approver policy v7, the questions sent with an
approval request): `runner.feature`, `test/acceptance/s5-answers.test.ts`, `test/unit/core/approver-answers.test.ts`.

## Amendment 1.22 (v0.4, W23 task-212, 2026-12-26)

**§2**: row F6.5 names [scenarios/S5.md](scenarios/S5.md), written by
[task-212](../memory/task/task-212-s5-s-content-task-the-interview-the-answers-file-and-the-oracle-s-items-in-the-hold-out-and-s5-s-public-card.md),
in place of "written by S5's content task". The version's public tree is its card, `scenarios/S5/1.0/scenario.yaml`.

## Amendment 1.23 (v0.4, W23 task-217, 2026-12-26)

Requirements 1.83. **REQ-SCO-20, REQ-RUN-09** (the vendors' clients, a failed call's usage): `scoring.feature`,
`test/unit/scoring/judge-clients.test.ts`. **REQ-CLI-15, REQ-NFR-01, REQ-NFR-06, REQ-CLI-10** (the ceiling's margin, the
keys, the costs printed, the ledger line): `scenarios.feature`, `test/acceptance/judge-clients.test.ts`,
`test/unit/cli/requirement-rows.test.ts`. Source: [task-217](../memory/task/task-217-the-judge-s-real-clients-one-per-vendor-its-prompt-its-priced-usage-and-its-credentials.md).

## Amendment 1.24 (v0.4, W23 task-220, 2026-12-28)

Requirements 1.84. **REQ-CLI-15, REQ-SCO-20, REQ-SCO-22, REQ-FMT-04** (dry runs in the sample, one content for every
judgment, `bench judge reference`, a sample with no run): `scenarios.feature`,
`test/acceptance/judge-reference.test.ts`. **REQ-CLI-10** (the command's variables):
`test/unit/cli/requirement-rows.test.ts`. Source: [task-220](../memory/task/task-220-the-calibration-s-sample-takes-dry-runs-and-the-panel-judges-the-reference-specification.md).

## Amendment 1.25 (v0.4, W23 task-222, 2026-12-29)

Requirements 1.85. **REQ-FMT-15** (a panel of one vendor): `campaign.feature`, `test/acceptance/judge-pin.test.ts`;
`scenarios.feature`, `test/acceptance/judge-sample.test.ts`. **REQ-CLI-10** (one vendor's key alone):
`scenarios.feature`, `test/acceptance/judge-clients.test.ts`. **REQ-RES-13** (the vendors recorded and shown):
`scoring.feature`, `test/acceptance/s5-scoring.test.ts`; `results.feature`, `test/acceptance/results.test.ts`. **§3**:
T5 and T19 reworded. Source:
[task-222](../memory/task/task-222-a-judge-s-panel-may-hold-two-models-of-one-vendor-and-the-results-say-so.md).

## Amendment 1.26 (v0.4, W24 task-224, 2026-12-30)

Requirements 1.86. **REQ-RUN-25** (the record of the `baseline-log` arm: its delivery outside the patches, its figures
in `run.json`, its scope), **REQ-RUN-05, REQ-FMT-06, REQ-SCO-06** (no patch, commit list or check holds it; a file
that holds its first line is left out of a check, and counted in `copied_files`; a line that repeats a prompt is the
agent's own): `test/unit/runner/session-record-run.test.ts` (the delivery, a resume, the copy and the edit scored with
and without the agent's own line, the held-out copy), and `test/unit/scoring/checks.test.ts` (`contains` and `words`:
a prompt's line passes, a copy or a paste from the first line does not, the agent's own file beside it passes, a commit
message with the first line does not), `test/unit/core/record-header.test.ts` (the one parser: copies by file, a rename,
a binary and a deleted file apart), and, in `test/unit/runner/session-record-run.test.ts`, that an arm without the
record counts no copy (N-155).
**REQ-RUN-25** (the extract and the cap): `test/unit/agents/session-record.test.ts`. **REQ-FMT-05**
(`session_record`): the same tests and `arms/baseline-log/arm.yaml`. **REQ-RES-06** (the record git-ignored, never
packed; a held-out version's record held out): `test/unit/results/ignored-files.test.ts`,
`test/unit/results/transcripts.test.ts`, `test/unit/runner/session-record-run.test.ts`. **REQ-SCO-18** (a fact stated
in a prompt stays whole in the record): `test/unit/agents/session-record.test.ts` ("never drops a prompt"). The
acceptance features have no scenario of this task. **§3**: T3 reworded. Source:
[task-224](../memory/task/task-224-the-baseline-log-control-arm-a-bounded-record-of-the-earlier-sessions-outside-what-is-scored-dl-039.md).

## Amendment 1.27 (v0.4, W24 task-225, 2026-12-31)

(Version 1.26 is task-224's.) Requirements 1.87 and experiment design 1.27. **§1** gains Q-B1 (S6, M-B1, with M-B2 and
M-B3 as context). **§2** gains F6.6 (S6), with REQ-FMT-16, REQ-SCO-06 as amended, REQ-SCO-23 and REQ-RES-14. Their
acceptance scenarios are written by S6's runner task and `scenarios/S6.md` by S6's content task, two of the three tasks
filed after this one (plan-006's W24 row), the third being the spike. **§3** gains T21 (the ceiling and a planner's
build), and T5 and T13 name S6. After review round 1, Q-B1 and F6.6 also trace REQ-FMT-08 (the validator's refusals),
REQ-SCO-02 (the census) and REQ-SCO-08 (M-K1); the new rules cite experiment design §4.9's Terms. After round 2 the
same rows trace the requirements text (`oracle/requirements.md`), the arm's own directories, the commit messages of
the plan's text and each hypothesis's stored figure; after round 3, the own directory of the arm as a directory absent
from the seed, and the statements REQ-RES-14 shows, clause by clause. No row is added. Source:
[task-225](../memory/task/task-225-w24-s-specification-s6-plan-then-execute-its-question-hypotheses-requirements-and-acceptance.md).
