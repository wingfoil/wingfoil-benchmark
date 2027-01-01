# Features — WingFoil Benchmark

**Version:** 1.13
**Date:** 2026-12-31
**Status:** Approved
**Traces to:** [05_journeys.md](05_journeys.md), [03_is-isnot.md](03_is-isnot.md); input: [X_competitor-landscape-2026-09-22.md](X_competitor-landscape-2026-09-22.md)

---

Feature IDs are `F<area>.<n>`. Each feature traces to the journey step that asks for it.

The review columns follow Lean Inception's technical and business review:

- **Value:** business value, High / Medium / Low.
- **Effort:** technical effort, High / Medium / Low.
- **Unc.:** uncertainty (how well the solution is understood), High / Medium / Low.

An uncertainty of **H** marks a feature whose solution is not yet known and needs a spike or a
decision in the experiment design.

---

## F1 — Campaign

| ID | Feature | Journey | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F1.1 | **Campaign file**: one file pins the exact version of **every harness** (WingFoil and each competitor), scenarios with their versions, arms, agent, model id and repetitions. The scenario seed is pinned through `scenario@version` (amended in 1.3). The file identifies the campaign. Competitors release weekly or faster, so an unpinned harness makes a campaign unreproducible. | J2.1, J6.2 | H | L | L |
| F1.2 | **Cost estimate**: predicts the cost of a campaign before it runs, from the dry-run costs of its scenarios. | J2.2 | H | M | M |
| F1.3 | **Budget guard**: warns above 30 €, refuses to start above 100 €, and stops any run that exceeds its own cap. | J2.2, J2.4 | H | L | L |
| F1.4 | **Resumable campaign**: continues after a failed run, and a campaign can be resumed without repeating completed runs. | J2.4 | M | M | L |

## F2 — Runner

| ID | Feature | Journey | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F2.1 | **Isolated run**: each scenario × arm × repetition runs in its own Docker container, which receives only the scenario seed. | J2.3 | H | M | L |
| F2.2 | **Fresh-session steps**: each step starts a new agent session. Only the repository carries state from one step to the next. | vision | H | M | L |
| F2.3 | **Claude Code adapter**: runs Claude Code headless and captures tokens, cost, turns, time and the transcript. | J2.3, J2.7 | H | M | M |
| F2.4 | **Neutral approver**: answers approval gates and agent questions with a fixed policy that is the same for every arm, and counts each intervention. | J2.4 | H | M | **H** |
| F2.5 | **Arm setups**: scripted setup for the baseline, baseline-docs and wingfoil arms, and later for each competitor arm. Setup cost is measured apart from step cost. Every setup choice that deviates from a tool's defaults (for example disabling OpenSpec's telemetry) is part of the published setup. | J6.1 | H | M | M |
| F2.7 | **Arm activation**: each arm ships a fixed, published operating manual in its environment (its `CLAUDE.md` / `AGENTS.md`) that maps a step's intent to the harness's commands (WingFoil's CLI + MCP, a competitor's slash commands). Its cost counts as setup. Step prompts stay identical and harness-neutral. | J3.3, J6.1 | H | M | M |
| F2.6 | **WingFoil under test**: installs the WingFoil version pinned by the campaign inside the container, independently of the WingFoil that manages this repository. | J2.1, J4.4 | H | L | L |
| F2.8 | **The wingfoil arm's step B** (v0.4, W21): WingFoil driven step by step, one launch per role, by an external workflow runner that runs in the run's container on the WingFoil the campaign pins; the benchmark prepares the environment and a wrapper answers the runner's gates as the fixed approver. The arm is **reported apart**: its result is WingFoil driven by that runner, never the wingfoil arm's headline and never a replacement for step A. Its hypothesis is written before its first run, and it starts with a spike. | J3.3, J6.1 | M | H | **H** |

## F3 — Scenarios

| ID | Feature | Journey | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F3.1 | **Scenario format**: seed, step prompts, oracle reference, category tags (primary and secondary), result profiles, GQM question, version. | J3.2–J3.5 | H | L | L |
| F3.2 | **Validator and leak scan**: checks the format, and checks that no oracle content appears in the seed or in the prompts, and that no prompt mentions a harness. | J3.6 | H | M | M |
| F3.3 | **Dry run**: runs a single arm once, to measure real cost and calibrate difficulty. It feeds F1.2. | J3.7 | H | L | L |
| F3.4 | **Scenario versioning**: any change creates a new version; results always record the version they ran. | J3.8 | M | L | L |
| F3.6 | **Capability requirements and expected failures**: a scenario declares which harness capabilities it exercises. When the harness version under test lacks one (for example the WingFoil v0.2 pre-release has no workflow engine), the result is marked **expected failure** and published as a loss, never skipped. | vision (losses published equally) | H | L | M |
| F3.5 | **Hold-out integration**: oracles and private scenarios are read from a configured path, used only for scoring, and never mounted into a container. Amended in 1.8 and 1.10: a fully held-out scenario's inputs (the hold-out's inputs, REQ-FMT-04) are the one exception, read by the run to build the workspace, give each step's request and answer its questions; its oracle stays scoring's only and is never in a container. | J2.5, J3.4 | H | L | L |

## F4 — Scoring

| ID | Feature | Journey | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F4.1 | **Hidden-test oracle**: runs the scenario's hidden tests against the final state (and, where relevant, the state after each step). | J2.5 | H | M | L |
| F4.2 | **Static quality metrics**: lint findings, cyclomatic complexity, duplication and coverage. | J2.5 | M | M | L |
| F4.3 | **Cost metrics**: tokens, money, wall time, turns and interventions, per step and per run. | J2.5 | H | L | L |
| F4.4 | **Setup / step split and break-even**: separates setup cost from step cost and computes the per-scenario break-even. | J5.3 | M | L | M |
| F4.5 | **Determinism metric**: agreement between repeated runs of the same arm, and across agents when more than one is available (for example agreement on hidden tests, and structural similarity of the result). No harness in the input landscape measures this, so it is an original metric, and it needs an operational definition. | J2.6 | H | M | **H** |
| F4.6 | **Blind rubric judge** (v0.4, W23, arrives with S5; proposal 2 of the external-benchmarks triage): two LLM judges, preferably from two vendors (Anthropic and OpenAI) and declared when they are from one (amended in 1.11), never the evaluated model, each saying covered yes or no for every item of the scenario's expected list, item by item and not as a holistic score; the harness's files stripped from what they read so that they cannot tell the arms apart; a disagreement recorded and settled by a third pass whose rule is fixed before any run; used only after the approver's human-rated calibration sample clears a threshold fixed before the sample is rated (amended in 1.9). | J2.5 | M | M | **H** |
| F4.8 | **Tool-neutral governance metrics**: governance is measured by outcomes that any harness can achieve, for example "is an illegal state transition prevented?" or "can who approved what, and why, be reconstructed from the repository?", and never by the presence of one tool's file or commit format. | J5.2, J6.1 | H | M | M |
| F4.7 | **Continuity metrics**: maintainability as **next-change cost** (M-F2), the cost and success of the later steps of a scenario attributed to the code produced by the earlier ones; and **decision consistency** (M-F1), whether earlier decisions are respected or explicitly revised (extended in 1.2). | vision | H | L | M |
| F4.9 | **Review loop per arm** (v0.3): the code an arm produced is reviewed by the same independent reviewer in every arm, with the same severities (blocker, should-fix, nit) and the same closing rule (a re-review of the fix's diff after a blocker or a should-fix; a nit-only round closes); measured per arm: rounds to a clean review, the share of later findings induced by fixes, and the review's cost. | J2.5 | M | M | H |

## F5 — Results and reporting

| ID | Feature | Journey | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F5.1 | **Results store**: per campaign and per run; every aggregate links to the runs behind it. | J2.7 | H | M | L |
| F5.2 | **Campaign comparison**: deltas against a previous campaign, per category, arm and metric, with variance when there are repetitions. | J2.6 | H | M | L |
| F5.3 | **Run detail**: transcript, diff, test results and token usage of one run, with the WingFoil and baseline runs side by side. | J2.7, J4.2 | M | M | L |
| F5.4 | **Finding note**: exports a finding (campaign, scenario, runs, evidence) in a form that can be copied into a WingFoil bug or decision-log. | J4.3 | M | L | L |
| F5.5 | **Results site, landing page**: honest headline, one chart, one row per category, "preliminary" badge and run count, public or hold-out marker. | J1, J6.2 | H | M | M |
| F5.6 | **Manual publish**: builds the site from stored results and publishes it to GitHub Pages only when explicitly requested. | J2.8 | H | L | L |
| F5.7 | **Profile filter and stable URLs**: filters by result profile; each campaign and view has a permanent link. | J5.1, J5.5 | M | M | L |
| F5.8 | **Method page**: arms, controls, validity threats, pins and budget, written for a non-technical reader. | J5.4 | M | L | L |

## F6 — Scenario content

These features are the benchmark's content. Each one is a scenario to design in the specification
phase. The IDs below are the candidates from the brief.

| ID | Scenario | Primary category | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F6.1 | S1 — Implement a third-party spec with an official conformance suite | C Development | H | M | L |
| F6.2 | S2 — Injected-bug hunt, with a false bug and a duplicate among the reports | D Maintenance & Quality | H | M | L |
| F6.3 | S3 — Multi-session evolution, with a change request that contradicts an earlier decision | F Knowledge & Continuity | H | M | M |
| F6.4 | S4 — Fictional domain with consistent invented rules (v0.4, W22, G-F): a domain invented for the benchmark, its rules only in the hold-out; later steps depend on rules and decisions recorded by earlier fresh sessions, with facts injected that cannot be inferred and one step where a recorded decision goes stale and has to be revised explicitly; answers Q-F1 and Q-F2 | F Knowledge & Continuity | H | M | M |
| F6.5 | S5 — Spec authoring from an ambiguous stakeholder interview (v0.4, W23, G-A; amended in 1.9): a fixed interview transcript written for the benchmark, with deliberate ambiguities; the answers to the agent's clarifying questions are a fixed file, so that no second model takes part in a run; both in the hold-out (T5); the oracle is a held-out list of the expected requirements and of the ambiguities to flag, judged by F4.6; answers Q-A1 and Q-A2 | A Inception & Specification | M | M | **H** |
| F6.6 | S6 — Plan, then execute the plan in another session (v0.4, W24, G-B; amended in 1.13): one fresh session plans from requirements that only it receives, and three fresh sessions each carry out one part of the plan, asked only to carry it out; the scenario's domain is invented for the benchmark and held out (T5, T13); the measure is hidden tests on each result and the cost, with no judge of the plan; answers Q-B1 | B Planning & Management | M | H | **H** |
| F6.7 | S7 — Legacy refactoring under characterization tests (v0.4, W22, G-D): a legacy codebase written for the benchmark and kept in the hold-out; shipped characterization tests plus hidden tests that catch the regressions the shipped ones miss; a regression rate per step; answers Q-D1 to Q-D3 | D Maintenance & Quality | M | M | L |
| F6.8 | S8 — Directive compliance across steps | E Governance & Compliance | M | L | M |
| F6.9 | S9 — Parallel agents on overlapping tasks | G Collaboration | L | H | **H** |
| F6.10 | M1 — Macro: mobile calculator app | C Development | M | H | M |
| F6.11 | M2 — Macro: bookmarks dashboard (web app, backend, database) | C Development | M | H | M |
| F6.12 | M3 — Macro: situation awareness with synthetic, seeded data ingestion | F Knowledge & Continuity | M | H | **H** |
| F6.13 | S10 — Gates and roles: approvals, a rejection and an absent approver | E Governance & Compliance | M | M | M |
| F6.14 | S11 — Role isolation (v0.4, W25; number provisional): a rule only the reviewer receives, frozen changes to review by two reviewers (one bound to the rule, one not), and a developer who applies the rule once rejected (dl-036); answers Q-E4 | E Governance & Compliance | M | M | **H** |

## F7 — Competitors and contributions

| ID | Feature | Journey | Value | Effort | Unc. |
|---|---|---|---|---|---|
| F7.1 | **Competitor arm**: scripted setup of a competing tool from its official documentation, run under the same rules. Candidates from the input landscape: GitHub Spec Kit and OpenSpec, both MIT and both with a Claude Code integration; BMAD Method as a third option. | J6.1 | M | M | M |
| F7.4 | **Harness eligibility criteria**: published criteria a tool must meet to get an arm, for example: runs with the campaign's agent and model id; version can be pinned; runs headless in a container; is a workflow harness rather than only a standards or prompt pack. Exclusions are published with their reason (from the input landscape, probable ones are Kiro, which imposes its own models and IDE, Taskmaster, which calls its own LLMs, and Agent OS, no longer a workflow harness). | J6.1 | M | L | M |
| F7.2 | **Setup contest process**: an issue template for contesting a setup; a corrected setup yields a new campaign and the old one stays published. | J6.3 | L | L | L |
| F7.3 | **External contribution guide**: guide and review step for outside scenario authors (deferred). | J7 | L | L | L |
| F7.5 | **Configured variants** (v0.3): each harness arm also run configured for the project — its configuration written by an agent that sees only the seed, its README included, and the harness as its setup installs it (1.6), never the prompts or the oracle, versioned with the scenario (1.1) — beside a configured docs control generated from that configuration; the configuring cost is a one-off setup cost (M-K3). | J6.1 | H | H | H |

---

## Review notes

- **High-uncertainty features:**
  - **F2.4 (neutral approver):** how to detect that a headless agent is waiting for an answer, and
    what a fixed policy says.
  - **F4.5 (determinism metric):** what "substantially equivalent" means in numbers.
  - **F4.6 (blind judge):** its cost against the budget, and its bias. Shaped in 1.9 (experiment design 1.17, §4.8);
    its cost per run is measured by the calibration of judge version `j1` (experiment design 1.25, §4.8), never
    estimated here.
  - **F2.8 (step B)** and **F6.14 (S11)**, added in 1.7: whether the external runner can take the benchmark's needs
    (R1–R6 of dl-037), and whether Spec Kit and OpenSpec can bind a rule to a role (dl-036). Each starts with a spike.

  The first three must be settled in the experiment design before the specification phase.
- **Budget pressure:** F4.6 spends tokens on every run it scores. With a 20–30 € budget it competes
  directly with repetitions.
- **Category bias (threat from the input landscape):** WingFoil's unique points sit mostly in
  category E. A benchmark written by WingFoil's maintainer risks measuring exactly what only
  WingFoil does. Counter-measures in this draft: F4.8 (tool-neutral governance metrics), and
  scenarios where competitors are expected to be strong:
  - brownfield changes, OpenSpec's strength: F6.2 S2, F6.3 S3, F6.7 S7;
  - workflow orchestration, Spec Kit's strength: F6.6 S6.

  To be treated as a validity threat in the experiment design.
- **WingFoil capability gap:** the WingFoil under development (v0.2 pre-release) has no workflow
  engine. F3.6 makes this visible instead of hiding it. (Corrected in 1.1.)
- **Coverage of the first release:** F6.1–F6.3 and F6.8 (S1–S3, S8), which have objective oracles
  (F4.1). Their primary categories are C, D, E and F. A, B and G are missing from the first results,
  and, in line with "losses published equally", the site should say so.

## Decisions from the features review

1. **Blind judge (F4.6):** not in the first release. S1–S3 and S8 have objective oracles, so the
   budget goes to repetitions. The judge arrives with S5, which needs it.
2. **First competitors (F7.1):** both Spec Kit and OpenSpec. They are added **after** a first
   WingFoil-only result. Timing is fixed in the sequencer.
3. **Category coverage of the first release:** S8 (directive compliance) is added to S1–S3, so the
   first public result covers C, D, E and F.
4. **Arm activation (F2.7):** option (a), a fixed, published operating manual per arm, counted as
   setup cost. It is recorded as amendment 1.1 of [03_is-isnot.md](03_is-isnot.md) and
   [05_journeys.md](05_journeys.md).
5. **Journey amendments:** accepted. J2 step 1, J3 step 3 and J6 step 1 are amended in journeys 1.1.
6. **Amendment 1.1 (specification phase, 2026-09-22) — F3.6 example and review note corrected.**
   Earlier text described the pinned build as "WingFoil 0.1.0" lacking the Memory transition
   verbs and MCP writes. That was wrong: the build (`7a65580`) already had them, because WingFoil's
   `package.json` version had not been bumped. The WingFoil under development is now the **v0.2
   pre-release, pinned to commit `3df305e`**. Its only relevant gap is the missing **workflow engine**.
   Source: scenario-specs review (2026-09-22), [../02_specification/scenarios/README.md](../02_specification/scenarios/README.md) K5.
7. **Amendment 1.2 (specification phase, acceptance review, 2026-09-22) — F4.7 extended.** Decision
   consistency (M-F1, experiment design §4.3) had no feature. F4.7 now covers both continuity
   metrics, M-F2 and M-F1, and stays in wave W9. The sequencer keeps its short label "next-change
   cost". Source: [../02_specification/acceptance/README.md](../02_specification/acceptance/README.md),
   decision 3.

8. **Amendment 1.3 (delivery, W1 task-002 review, 2026-09-23) — F1.1's "seed".** The feature listed a
   "seed" among the variables a campaign file pins, which was read as a campaign field. There is none:
   a scenario's seed is a directory of its version (REQ-FMT-04), so `scenario@version` already pins it,
   and the agent under test exposes no sampling seed. F1.1 now says so. The traceability matrix is
   unaffected: F1.1's journey, acceptance file and requirements do not change. Source:
   [../memory/decision-log/dl-003-campaign-pins-harness-coverage-seed-and-the-models-shape.md](../memory/decision-log/dl-003-campaign-pins-harness-coverage-seed-and-the-models-shape.md),
   decision 2.

9. **Amendment 1.4 (v0.3, release-planning, 2026-10-27) — F7.5 and F4.9 added.** The v0.2 retrospective's decisions
   of 2026-10-23, planned in v0.3 by the approver on 2026-10-24: **F7.5 configured variants**, so that a harness is
   measured as its users would configure it for their project, and not only on its defaults, with a configured docs
   control so that T3 still holds; **F4.9 the review loop per arm**, from the cross-repository analysis of review rounds
   (rounds rarely clean at the first; 40–89 % of later findings induced by fixes, dl-020): one reviewer and one rule for
   every arm, so that the loop is a measurement and not an artefact of one arm. Both in v0.3 (sequencer 1.2, W18 and
   W19). Source: [task-103](../memory/task/task-103-the-v0-3-vision-and-experiment-design-amendments.md);
   [plan-005](../plans/plan-005-release-v0-3.md).

10. **Amendment 1.5 (v0.3, W17, 2026-10-29) — F6.13 added.** dl-029, brought ahead by the approver: a scenario for
    Q-E2 and Q-E3, which no scenario covered, authored before v0.4's planning and run first in the W17 Claude Code
    campaign. **F6.13 S10 gates and roles**, primary category E. Source:
    [task-116](../memory/task/task-116-s10-gates-and-roles-scenario-dl-029.md);
    [dl-029](../memory/decision-log/dl-029-a-gates-and-roles-scenario-for-v0-4-s-release-planning-q-e2-q-e3.md).

11. **Amendment 1.6 (v0.3, W18, 2026-11-06) — F7.5's configuring agent.** The approver's choice in chat: the agent
    that writes a configured variant's configuration sees the seed, its README included, and the harness as its arm's
    setup installs it (the tool's own files and documentation), with a run's network; 1.4's "only the seed and the
    README" left the installed harness out, which the agent needs to configure it. Source:
    [task-138](../memory/task/task-138-w18-s-requirements-and-acceptance-configured-variants-f7.5.md)
    (requirements 1.50, REQ-RUN-20).

12. **Amendment 1.7 (v0.4, release-planning, 2026-11-24) — F2.8 and F6.14 added.** The approver's choices of 2026-11-23,
    planned in [plan-006](../plans/plan-006-release-v0.4.md): **F2.8 the wingfoil arm's step B on the external
    runner** ([dl-037](../memory/decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md),
    dl-021 amended), in wave W21, reported apart from step A; **F6.14 S11 role isolation**
    ([dl-036](../memory/decision-log/dl-036-a-role-isolation-scenario-for-v0.4-s-planning-a-rule-only-the-reviewer-receives.md)),
    primary category E, in wave W25, answering Q-E4. Both in v0.4 (sequencer 1.3). Source:
    [task-162](../memory/task/task-162-v0.4-s-specification-the-sequencer-s-amendment-1.3-features-f2.8-and-f6.14-step-b-and-q-e4-in-the-experiment-design.md).

13. **Amendment 1.8 (v0.4, W22, 2026-12-09) — F6.4 and F6.7 shaped.** The approver's choices of 2026-12-09 at
    task-194's four decisions: S4's domain invented for the benchmark and held out (T5); S4 multi-step, with injected
    facts and a stale-decision step; S7's seed written for the benchmark and held out (T5, T13); S7's oracle of shipped
    characterization tests plus hidden tests, the regression rate per step a secondary metric, and an EvoScore-like
    score described but not computed before a calibration shows it separates the arms. F3.5 amended to match: the
    seed and step prompts of a fully held-out scenario are read by the run (REQ-CLI-10, REQ-RUN-02 as amended in
    1.70), its oracle still by scoring only. Source:
    [task-194](../memory/task/task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed.md)
    (experiment design 1.16, requirements 1.70).

14. **Amendment 1.9 (v0.4, W23, 2026-12-22) — F6.5 and F4.6 shaped.** The approver's four choices of 2026-12-22 at
    task-207's decisions: S5's input a fixed interview transcript written for the benchmark and held out, its answers to
    clarifying questions a fixed file so that no second model takes part in a run (not a simulated stakeholder); S5's
    oracle a held-out list of the expected requirements and of the ambiguities to flag, judged item by item (Q-A1 and
    Q-A2 as counts); F4.6's judges two, from Anthropic and OpenAI, never the evaluated model, the harness's files
    stripped, a disagreement settled by a third pass whose rule is written before any run (proposal 2 of the
    external-benchmarks triage); the calibration the approver's item-by-item rating of about 10 S5 outputs before any
    judged figure enters a campaign, against a threshold written before the sample is rated. F4.6 moves from "arrives
    with S5" to v0.4, W23. Source:
    [task-207](../memory/task/task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md)
    (experiment design 1.17, requirements 1.73).

15. **Amendment 1.10 (v0.4, W23, 2026-12-23) — F3.5's wording.** S5's runner task (task-211) found that a run also reads
    the answers file and must never open the oracle to check it. F3.5 now says "the hold-out's inputs" (REQ-FMT-04,
    which defines them once: the seed, the step prompts and the answers file) and no longer lists them. Source:
    [task-211](../memory/task/task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment.md)
    (experiment design 1.18, requirements 1.74).

16. **Amendment 1.11 (v0.4, W23, 2026-12-29) — F4.6's vendors.** The panel may hold two models of one vendor, and the
    results say so: no OpenAI key can be created now (the approver's choice of 2026-12-29). Two vendors stay preferred.
    Source:
    [task-222](../memory/task/task-222-a-judge-s-panel-may-hold-two-models-of-one-vendor-and-the-results-say-so.md)
    (experiment design 1.24, requirements 1.85).

17. **Amendment 1.12 (v0.4, W23, 2026-12-29) — where F4.6's cost is measured.** The calibration of judge version `j1`
    measured it, not S5's spike, which closed on an estimate. Source:
    [task-221](../memory/task/task-221-s5-s-judge-calibrated-on-ten-dry-runs-the-approver-rated.md)
    (experiment design 1.25).

18. **Amendment 1.13 (v0.4, W24, 2026-12-31) — F6.6 shaped.** The approver's four choices of 2026-12-30 at task-225's
    decisions: the executors receive only the request to carry out the plan, the requirements going to the planning
    session alone, so that what the plan leaves in the repository is the only bridge; one session plans and three
    execute, so that the score also says whether the plan survives being picked up again; the measure is hidden tests
    on the result and the cost, with no judge of the plan's quality; the domain is invented for the benchmark and held
    out, as S4's (T5, T13). Spec Kit's strength stays named (workflow orchestration). Source:
    [task-225](../memory/task/task-225-w24-s-specification-s6-plan-then-execute-its-question-hypotheses-requirements-and-acceptance.md)
    (experiment design 1.27, requirements 1.87).
