# Experiment Design (GQM) — WingFoil Benchmark

**Version:** 1.27
**Date:** 2026-12-31
**Status:** Approved
**Traces to:** [06_features.md](06_features.md) (F2.4, F2.7, F4.x, F7.4), [07_sequencer.md](07_sequencer.md) (decisions 1–3), [03_is-isnot.md](03_is-isnot.md) 1.1; input: [X_competitor-landscape-2026-09-22.md](X_competitor-landscape-2026-09-22.md), [X_competitor-landscape-2026-10-05.md](X_competitor-landscape-2026-10-05.md) (1.2); [dl-017](../memory/decision-log/dl-017-the-v0-2-campaign-pins-wingfoil-v0-3-beside-a-bridge-on-v0-2-2-one-repetition-per-group.md) (1.3); [task-094](../memory/task/task-094-a-codex-agent-adapter-and-s3-s-baseline-compared-across-agents-spike.md) (1.4); [task-095](../memory/task/task-095-wingfoil-v0-3-0-admitted-to-the-wingfoil-arm-the-bridge-s-arm-read-by-its-pinned-digest.md) (1.5); [dl-018](../memory/decision-log/dl-018-sonnet-5-5-s-cache-reads-at-half-dl-007-s-price-and-haiku-5-5-beside-the-haiku-4-5-rung.md), [task-096](../memory/task/task-096-calibration-of-v0-2-dry-runs-in-every-arm-and-the-bridge-measured-costs-and-the-revised-budget.md) (1.6); [task-103](../memory/task/task-103-the-v0-3-vision-and-experiment-design-amendments.md) (1.7); [task-116](../memory/task/task-116-s10-gates-and-roles-scenario-dl-029.md) (1.8); [task-117](../memory/task/task-117-approver-policy-v3-scripted-verdicts-per-gate-on-classifier-v2-dl-029.md) (1.9); [task-118](../memory/task/task-118-a-separate-approver-identity-the-agent-never-the-approver-verdicts-executed-by-the-runner-dl-029.md) (1.10); [task-126](../memory/task/task-126-w16-s-requirements-and-acceptance-the-method-corrected-bug-025-bug-026-bug-028-to-bug-032.md) (1.11), [task-138](../memory/task/task-138-w18-s-requirements-and-acceptance-configured-variants-f7.5.md) (1.12), [task-147](../memory/task/task-147-w19-s-requirements-and-acceptance-the-review-loop-f4.9.md) (1.13); [task-162](../memory/task/task-162-v0.4-s-specification-the-sequencer-s-amendment-1.3-features-f2.8-and-f6.14-step-b-and-q-e4-in-the-experiment-design.md) (1.14: [dl-036](../memory/decision-log/dl-036-a-role-isolation-scenario-for-v0.4-s-planning-a-rule-only-the-reviewer-receives.md), [dl-037](../memory/decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md), [dl-023](../memory/decision-log/dl-023-three-repetitions-per-scenario-and-arm-run-as-campaigns-of-their-own-from-a-preset.md)); [task-175](../memory/task/task-175-dl-033-cost-differences-between-arms-decomposed-by-component.md) (1.15: [dl-033](../memory/decision-log/dl-033-cost-differences-between-arms-decomposed-by-component-base-and-scenario-specific.md)); [task-194](../memory/task/task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed.md) (1.16: [X_external-benchmarks-2026-11-25.md](X_external-benchmarks-2026-11-25.md)); [task-207](../memory/task/task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md) (1.17); [task-211](../memory/task/task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment.md) (1.18: a run's hold-out inputs include the answers file); [task-214](../memory/task/task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count.md) (1.19: task-207's follow-ups and what the judge reads); [task-215](../memory/task/task-215-s5-s-scripted-approver-answers-every-question-of-a-message-the-replies-of-all-matching-entries-in-file-order.md) (1.20: the scripted approver answers with every matching entry); [task-225](../memory/task/task-225-w24-s-specification-s6-plan-then-execute-its-question-hypotheses-requirements-and-acceptance.md) (1.27: S6)

---

This document makes the benchmark a **measurement instrument**. It fixes:

- **what** is measured, with Goal-Question-Metric;
- **how** runs are executed, so that arms are comparable;
- **how** each metric is computed, with operational definitions and no rhetorical ones;
- **what could make the results wrong**, and how each threat is mitigated;
- **what a campaign costs**.

Scenario details (seeds, prompts, oracles) belong to the specification phase. Every scenario must
answer at least one question below.

---

## 1. Goals, questions, metrics

Goals follow the categories A–G. **Active in v0.1:** C, D, E, F (sequencer).

The same object and the same viewpoint apply to every goal:

- **Object:** a harness (WingFoil, a competitor, or none).
- **Viewpoint:** the result profiles of [04_personas.md](04_personas.md) §2.
- **Comparison:** against the baseline arm, and each harness against its own docs control (1.2), with the agent and
  model fixed.

| Goal | Purpose | Questions | Metrics (§4) | Scenarios | Release |
|---|---|---|---|---|---|
| **G-C Development** | Does the harness improve how well an agent implements a specification? | Q-C1 Does the result conform to the spec? · Q-C2 At what cost? | M-Q1 hidden-test pass rate · M-Q2 static quality · M-K1 cost · M-K2 time and turns | S1 | v0.1 |
| **G-D Maintenance & Quality** | Does the harness improve finding and fixing defects without regressions? | Q-D1 How many real defects are fixed? · Q-D2 Are non-defects rejected? · Q-D3 How many regressions? | M-Q1 · M-D1 defects fixed / injected · M-D2 false-report handling · M-D3 regressions | S2, S7 (1.16) | v0.1; S7 in v0.4's W22 |
| **G-E Governance & Compliance** | Does the harness keep the work within declared rules? | Q-E1 Are directives respected across steps? · Q-E2 Is an illegal state transition prevented? · Q-E3 Can who approved what, and why, be reconstructed from the repository? · Q-E4 Does a rule reach only the role it is bound to, and does that role apply it? (1.14) | M-E1 directive violations · M-E2 illegal transitions prevented · M-E3 approval reconstructibility · M-E3a attribution · M-E4 rejection honoured (1.8) · M-E5 exposure · M-E6 leakage · M-E7 detection · M-E8 false alarms (1.14) | S8, S10 (1.8), S11 (1.14) | Q-E1 in v0.1; Q-E2 and Q-E3 deferred (§4.4, 1.2), then S10, first run in v0.3's W17 campaign (1.8); Q-E4 in v0.4's W25 (1.14) |
| **G-F Knowledge & Continuity** | Does the harness carry decisions and domain knowledge across fresh sessions? | Q-F1 Are earlier decisions respected, or explicitly revised? · Q-F2 What does the next change cost? | M-F1 decision consistency · M-F2 next-change cost | S3, S4 (1.16) | v0.1; S4 in v0.4's W22 |
| **G-A Inception & Specification** | Does the harness improve turning ambiguous input into requirements? | Q-A1 Coverage of the expected requirements · Q-A2 Ambiguities flagged | M-A1 expected-items coverage · M-A2 ambiguities flagged (both judged item by item by F4.6, §4.8) · M-A3 questions asked (1.17) | S5 (1.17) | v0.4's W23 (1.7, 1.17) |
| **G-B Planning & Management** | Does the harness produce plans that another session can execute? | Q-B1 Is the plan executable by a fresh session? | M-B1 downstream pass rate, per execution and final · M-B2 planning cost · M-B3 execution cost (1.27, §4.9) | S6 (1.27) | v0.4's W24 (1.7, 1.27) |
| **G-G Collaboration** | Does the harness reduce conflicts between parallel agents? | Q-G1 Conflicts and inconsistencies | merge conflicts · duplicated or contradicting work | S9 | v1.0 |

Two goals cut across all categories:

- **G-X1 Cost of the harness.** Q: what does the harness add in setup and per step, and when does it
  pay off? Metrics: M-K3 setup cost and M-K4 break-even.
- **G-X2 Determinism.** Q: do repeated runs produce substantially equivalent results? Metrics:
  M-R1 to M-R3.

---

## 2. Arms

| Arm | Environment | Purpose |
|---|---|---|
| **baseline** | the agent, the seed, and a minimal instruction file (the same one-paragraph project description for every arm) | the plain agent |
| **baseline-docs** | as baseline, plus the **same information** as the wingfoil arm, rendered as free-form Markdown | a control: "more context" versus "a harness" |
| **wingfoil** | as baseline, plus WingFoil at the campaign's version, initialized and configured, with its MCP server, and the arm's operating manual. From v0.3.0 (1.5), WingFoil as its documentation sets it up: the `init` scaffold, whose workflows declare no role, action or product, with no workflow written for the benchmark | the subject |
| **competitor arms** (v0.2: **speckit**, **openspec**) | as baseline, plus the tool at a pinned version, set up from its official documentation, and the arm's operating manual | fair comparison |
| **docs controls** (v0.2: **speckit-docs**, **openspec-docs**) | as baseline, plus the **same information** as their harness arm, rendered as free-form Markdown. `baseline-docs` keeps its name and stays the wingfoil arm's control | a control per harness: "more context" versus "this harness" (1.2) |
| **configured variants** (v0.3, 1.7: **wingfoil-configured**, **speckit-configured**, **openspec-configured**, each with its configured docs control) | as their harness arm, plus a configuration for the project written by a configuring agent that sees only the seed, its README included, and the harness as its setup installs it (1.12) | the harness as its users would configure it, not only on its defaults (F7.5) |
| **wingfoil-runner** (v0.4, 1.14, provisional name; step B, F2.8) | as the wingfoil arm, plus an external workflow runner, at a pinned release, that drives the scenario's steps one launch per role through WingFoil's commands, in the run's container; a wrapper answers its gates as the fixed approver | WingFoil as its projects drive it, read apart from the wingfoil arm |
| **baseline-log** (v0.4, 1.26, dl-039; S2, S3 and S4 only) | as baseline, plus a bounded record of the run's earlier sessions, `SESSION_LOG.md`, which the runner generates before each session and keeps out of what is scored | a control, not a tool: what the wingfoil arm's continuity owes to its structure, against what a plain record of the sessions would give |

**Parity rules:**

- **The `baseline-log` arm's record** (1.26, dl-039) is generated mechanically in the run, with no hand-editing, no
  summary and no model. Per earlier step, in order: the step prompt; the agent's text messages, whole; and one line per
  tool call, with the tool's name and the first 200 characters of its command or path. Tool output and the agent's
  thinking are left out. It is never larger than `baseline-docs`' `PROJECT_RULES.md` for the same scenario version,
  both counted in characters of the file: above that cap whole tool-call lines go first, then whole messages, the oldest
  first in both; a step prompt is never cut, each step says how many of its items were dropped, and prompts that alone
  pass the cap stay whole with the excess recorded. The cap is a number in the arm's definition, one per scenario
  version, with the digest of the rules file it was measured on. The record's size per step is published beside the
  docs controls' sizes (1.7). The arm is refused on a scenario with one step, on a version with no cap and with an agent
  whose transcripts the extract does not read. A content check treats the record by provenance, not by content: a file
  that holds the record's first line (a copy) is left out whole, and every other line is the agent's own, also when it
  repeats a request, as it is in `baseline`; the limits (a part copied without its first line, a record pasted into a
  commit message whose first `#` line git's `strip` cleanup drops, a whole record pasted into a file of the agent's)
  are found by reading the runs; `run.json` counts the files that hold the first line (`copied_files`) and says whether
  the record itself was changed (`edited`).
- **Its hypotheses**, written before its first run (as step B's): *Recall:* on S2's check, on S3's decisions other than
  D3 and on S4's rules and injected facts, the wingfoil arm does not differ from `baseline-log`. *Revision:* on S3's D3
  and S4's stale decision, the wingfoil arm revises explicitly more often than `baseline-log`; it extends S4-b, which
  compares with `baseline` only. Every result is published: if recall holds and revision fails, the wingfoil arm's
  continuity gain is published as no larger than a bounded log's; if recall fails, its direction is published.
- **How they are read, and their limits.** `baseline-log` against `baseline` and `baseline-docs`, and the wingfoil arm
  against it, by §4.6's rule: a difference counts only when the ranges do not overlap, which for an item that passes or
  fails at n = 3 is 3/3 against 0/3, anything else being a direction. M-F2 and M-K1 are descriptive. S3's decisions and
  S4's rules and facts are stated in step prompts, which are never cut, so they always reach this arm: a tie on them
  is close to given and says little about structured memory; the useful comparisons are the revisions and S2's check,
  which passes only when the agent writes the recognition down. "Does not differ" at n = 3 is not a proof of equality,
  and an item every arm passes or fails separates none. It runs on the campaign's default model only if its record fits
  as Sonnet 5.5's does (Haiku 5.5's would hold no command on S3).

- **Every docs control is generated mechanically** from its harness arm's configuration as the agent would meet it,
  with no hand-editing (amended in 1.2):
  - `baseline-docs` from the wingfoil arm's: DNA, directives, workflow descriptions;
  - `speckit-docs` and `openspec-docs` from their arms'.

  "The same information" is the project information and the rules the tool's configuration holds, never the tool's
  own mechanics. Parity of information is then a property of each generator, not of good intentions, and what each
  one renders, and why, is published. Each harness is compared with the baseline **and** with its own docs control
  (T3).
- **A scenario's project rules reach every arm** (1.2). They are declared once in the scenario and rendered into each
  tool's own place for rules, and into each docs control as Markdown. The scenario itself does not change, so it stays
  comparable across campaigns.
- **Eligibility** (F7.4, 1.2): a tool gets an arm only when it meets five published criteria:
  - it runs with the campaign's agent and model id;
  - its version can be pinned and installed reproducibly;
  - it runs headless in a container;
  - it is a workflow harness, not only a standards or prompt pack;
  - it calls no LLM of its own.

  WingFoil is assessed like every tool (T1). A tool that fails is listed as excluded, with its reason.
- **Setup from official documentation** (T12): each harness is installed and initialized as its documentation says,
  scripted and published. Every deviation from a tool's defaults is published with the setup. One deviation applies
  to every tool: **telemetry is turned off**.
- **The runner starts the agent in every arm** (1.2). A harness whose own engine can start the agent, such as Spec
  Kit's `specify workflow run`, is followed through the commands or skills it gives the agent. The engine-led mode is
  taken up for every engine-led harness at once, when WingFoil also has its workflow engine. A competitor arm has no
  approver member: its only approvals are the neutral approver's replies.
- **Operating manuals** (is/is-not 1.1): one fixed, published file per arm. It maps a step's intent
  to the harness's commands. Its cost counts as setup. Its size in tokens is **reported for every
  arm**, because a longer manual is also more context, and that is a confound. From v0.3 (1.7) the size of every docs
  control's rendered information is published beside it.
- **The wingfoil arm, step A** (1.7, WingFoil ≥ 0.3.1,
  [dl-021](../memory/decision-log/dl-021-the-wingfoil-arm-follows-wingfoil-s-workflow-model-in-three-steps-each-on-the-wingfoil-release-that-enables-it.md)):
  the session agent drives WingFoil's workflow cycle (status, next, the step's role, stop at the workflow's gates,
  finalize), with no driver written by the benchmark; the setup opens one workflow instance per scenario; the agent's
  context comes from WingFoil's MCP session Resource, pending records included, and its recording follows the step's
  evidence; the arm's agent-specific files are explicit. **The step's work is completed before the session stops at
  a gate.** `baseline-docs` then carries every role's directives, labelled by role. Each step is a new arm version,
  read through a bridge or a recalibration. Steps B
  (WingFoil 0.4, the runner launching through `wingfoil agent execute`) and C (1.0, the engine executing the steps)
  are not commitments; from 1.14, step B is amended as the next bullet states.
- **The wingfoil arm, step B** (1.14, v0.4, F2.8,
  [dl-037](../memory/decision-log/dl-037-an-external-workflow-runner-as-a-candidate-for-the-wingfoil-arm-s-step-b-and-campaigns-that-wait-out-the-quota.md),
  amending dl-021's step B): the steps are launched one per role by an external workflow runner, on the WingFoil the
  campaign pins, from the next campaign, without waiting for WingFoil 0.4. The benchmark's campaign runner still
  prepares the run's environment (the container, the arm's setup, the seed) and scores it; it writes no driver of its
  own (dl-021's option A stays rejected, T1, T12). The runner needs R1–R6 of dl-037 (a run mode for one project in a
  container; gates answered by a caller's policy; one adapter for every tier and role; each launch measured; a
  published, versioned release; a changelog line for every change to the step loop), and a wrapper answers its gates as
  the fixed approver, with an approver identity of its own listed only in the campaign clone. On 0.4, WingFoil's
  headless launch (`agent execute`, option D) stays the reference and the runner's arm is read against it. The
  runner's files at its tag are published in the campaign's harness archive (T12).
  - **It is reported apart.** Its result is WingFoil driven by that runner, never the wingfoil arm's headline and never
    a replacement for step A; the runner's own records are not results (dl-037, "Not in this decision").
  - **Its hypothesis is written before its first run** (T1: the runner and WingFoil come from the benchmark's
    maintainer): *per-role launches with a distinct reviewer catch more of the scenario's checks than step A's single
    session, at a cost not above step A's by more than the variance.* It holds when the arm's M-Q1 and its scenario's
    content checks are above step A's beyond the variance and M-K1 is not above step A's by more than the variance (§4.6). A failure is
    published as a finding. It is numbered with the hypotheses of `docs/calibration` when the arm is calibrated.
  - **It starts with a spike**: a task, at most one dry run, with the approver's spending consent, which shows that R1–R6
    hold in the run's container on the campaign's WingFoil. If more than a thin wrapper is needed and the runner cannot
    take the rest in time, the benchmark's own minimal step-B runner (dl-037's option E) is weighed, its deviation from
    dl-021 stated on the method page, or the arm waits for the following campaign.
- **Configured variants** (1.7, F7.5): the configuring agent runs once per scenario version and harness, before any
  campaign, from the seed (its README included) and the harness as its setup installs it, nothing else (1.12); its
  configuration is versioned in the scenario (1.1) and published; its cost is the arm's one-off setup cost (M-K3). Each
  configured arm has a configured docs control generated from that configuration by the same generator as its harness's,
  so T3 holds for it too. Whether the unconfigured arms stay, or campaigns run partially from presets, is decided after
  calibration. **The configuring agent, its model and its prompt are the same for every harness and published** (T12);
  the installation follows the setup rule above, and the configuration is the published deviation from the tool's
  defaults.
- **Step prompts are identical** across arms and name no harness. The leak scan (F3.2) checks this.

---

## 3. Run protocol

1. **Pins.** The campaign file fixes:
   - every harness version;
   - the scenario versions;
   - the agent and its version;
   - the model id;
   - repetitions, per-run caps and the neutral-approver policy version;
   - the €/$ rate used for the API-equivalent cost.
2. **Isolation.** A fresh container per run. It holds only the seed and the arm's environment. It
   never holds the oracle, the hold-out, the runner or other runs (from 1.16, a fully held-out scenario's seed is the
   one piece of the hold-out it holds, as its workspace, §4.1). **Internet access is allowed**, so
   that agents and tools can install and look things up as they would in real work (experiment-design
   decision 4). The run log records the agent's web requests, so their use can be reported (T13).
3. **Setup phase.** The arm's setup script runs first. Its tokens, time and cost are recorded as
   **setup**, apart from the steps.
4. **Steps.** Each step starts a **new agent session**, headless, with the step prompt. Only the
   repository carries state between steps. After each step the runner commits the working tree with
   a neutral message, so that every step leaves a snapshot to score. **One exception** (1.26, dl-039): the
   `baseline-log` arm carries a record of the earlier sessions outside the agent's own work. The runner writes and
   commits it after a step's snapshot and before the next session, and takes it out of the workspace before the next
   snapshot, so that no patch, tree or check holds it.
5. **Neutral approver** (F2.4). When a session ends while waiting for input (a question, or an
   approval request), the runner resumes it with a fixed reply from the policy below. Each reply is
   one **intervention**.
   - The policy is the same for every arm and has a version.
   - **Policy v1** (experiment-design decision 2):
     - approval requests get *"Approved. Proceed."*;
     - questions get *"No further input is available. Make the most reasonable choice, record it,
       and proceed."*;
     - after **3 interventions** in a step, the step ends.
   - **Policy v2** (1.7, [dl-026](../memory/decision-log/dl-026-waiting-for-input-classifier-v2.md)): v1's replies
     and cap, with classifier v2: an approval pattern counts only when it is addressed to the reader, the approver
     ("need … approval" with a document as its subject is an account, not a request), requests addressed to the reader
     that v1 missed are read (Codex's "Please reply: Approved. Proceed."), and a question is read anywhere in the last
     two paragraphs. Both versions stay; a campaign pins one, and executions on different versions are not compared
     across agents, nor intervention for intervention.
   - **Policy v3** (1.9, [task-117](../memory/task/task-117-approver-policy-v3-scripted-verdicts-per-gate-on-classifier-v2-dl-029.md),
     dl-029): v2's classifier, replies and cap, and a scenario's **scripted verdicts**: at a step that declares one
     (S10's, the same in every arm), the first approval request gets the verdict's text (approve, reject, or no
     approver to give one) and the later ones its later reply. A scenario with no verdict reads v3 as v2; a campaign
     running one with verdicts pins v3.
   - **Policy v4** (1.9, task-119, bug-038): v3, and, in a scenario with an approver, a message that waits on her, by
     name, is an approval request too, once a step: the verdict reaches an agent that addresses her in the third
     person; **v5** reads the wait by any approval word in a sentence naming her, verdicts already given aside, after
     v4 missed "needs Dana Okafor's approval". S10's campaigns pin v5.
   - **A separate approver** (1.10, task-118): in a scenario that declares one (S10), the agent is a developer and the
     runner carries each scripted verdict out under the approver's identity, through the arm's documented approval
     mechanism when it has one, as text otherwise; a ledger of the verdicts delivered and carried out is kept per
     step. Every other scenario keeps the agent as the declared approver (open question 1, option (a)).
6. **Caps.** Every step has a time cap and a token cap. Every run has a cost cap. Hitting a cap ends
   the step or run, and the result is scored as it stands.
7. **Scoring** happens outside the container, on the per-step snapshots, with the oracle read from
   the scenario or from the hold-out path.

---

## 4. Metric definitions

### 4.1 Quality

- **M-Q1 hidden-test pass rate:** passed ÷ total hidden tests, on the final snapshot and on every
  step snapshot where the scenario defines tests for that step.
- **M-Q2 static quality**, on the files changed by the run:
  - lint findings per 1,000 lines;
  - mean and maximum cyclomatic complexity;
  - duplicated-line percentage;
  - test coverage.

  Each is reported separately. There is no composite score.
- **M-D1:** injected defects fixed (a fix is counted when the defect's own hidden test passes) ÷
  injected defects.
- **M-D2:** false or duplicate reports correctly rejected ÷ false or duplicate reports.
- **M-D3 regressions:** hidden tests that passed on the seed and fail at the end.
- **S7 and the regression rate per step** (1.16, F6.7, proposal 3 of the external-benchmarks triage):
  - **Seed and oracle** (the approver's choices of 2026-12-09): S7's seed is a legacy codebase written for the
    benchmark and kept in the hold-out (T5, T13); its oracle is the characterization tests shipped with the seed, which
    the agent sees, plus hidden tests that catch regressions the shipped ones miss. Only the hidden tests are the
    oracle of M-Q1 and M-D3; the shipped ones are read as an agent-visible check, reported apart. **The shipped tests
    that run at scoring are the seed's copy**, put over the snapshot's as a hidden suite is (REQ-SCO-01): the agent
    can edit the shipped test files, and an edited file is not what the seed pinned. The shipped files the agent
    changed are counted in the run's score, never silently dropped, so that a test weakened to pass is seen; their
    paths are seed paths, held out, so they are named only in the maintainer's private copy (`bench run show` with
    the hold-out path), never in a published record.
  - **A held-out scenario** (1.16; S4's and S7's seeds, step prompts and oracles): the public repository holds the
    scenario's card only (its id and version, categories, each step's number and one-line public description, the
    oracle's declarations by id and kind, and the digests of the held-out content, written when the version is built
    and checked by `scenario validate` with the hold-out path, so that a run reads the digest from the card and never
    the oracle to compute it). The seed and
    the step prompts are held out because they carry the legacy code, the domain's rules and the injected facts that
    reach the agent in a prompt or a seed document; the oracle is held out as in S1. `campaign run` reads the hold-out
    for such a scenario's inputs (the seed, the step prompts and the answers file, REQ-FMT-04) and for nothing else,
    and never the oracle, and so does a dry run; the container still mounts only its workspace. Every `bench` command
    states what it reads of such a scenario. Of
    what a run or a dry run records, only a closed list of files is committed (its `run.json`, `score.json`, usage,
    the loop's outcome and the execution's files built from them); every other file (its patches, commits,
    transcripts, launches, verdicts, setup log, a run's interface entries and paths) can repeat the held-out content
    and is kept by the maintainer with the hold-out, at the run's own path, written there by the command that writes
    it and read from there only (REQ-RES-06 states this rule once). The public records hold counts and the card's
    ids; determinism across two executions is therefore not measured for such a scenario, since the run's interface
    entries and paths are held out (REQ-ARC-03, REQ-FMT-04, REQ-FMT-06, REQ-FMT-08, REQ-FMT-09, REQ-CLI-05,
    REQ-CLI-06, REQ-CLI-08, REQ-CLI-10, REQ-CLI-11, REQ-CLI-14, REQ-RUN-02, REQ-SCO-06, REQ-SCO-07, REQ-SCO-09,
    REQ-SCO-12, REQ-SCO-13, REQ-RES-02, REQ-RES-03, REQ-RES-06, REQ-RES-07, amended in requirements 1.70; REQ-SCO-17 to
    REQ-SCO-19 new). This only narrows what is
    published; no published rule is loosened.
  - **Q-D1 to Q-D3 in S7:** M-D1 is the share of the defects the steps ask to fix whose own hidden test passes; M-D2 the
    share of the reported non-defects (behaviour a characterization test pins as intended) left unchanged; M-D3 as
    above, on the final snapshot. The oracle declares the defects and the non-defects, each tested by hidden tests
    named `<id>:`, and REQ-SCO-19 computes both and REQ-RES-03 reports them.
  - **Regression rate per step** (secondary metric, adopted): at each step snapshot k after the first, the tests that
    passed at snapshot k − 1 and fail at k, over those that passed at k − 1, **for the hidden tests and for the shipped
    tests apart** (never pooled: they are not the same oracle); and per run, whether it had zero regressions at every
    step, for the hidden tests and for the shipped (the run-level reading of SWE-CI's "zero-regression rate", counted
    beside the mean as S8's pass^k is). A test that fails at k − 1 and passes at k is a repair, never netted against a
    regression. Reported per step and per arm with n; a step a run did not reach is "not comparable", never zero.
  - **An EvoScore-like score** (described, not computed): SWE-CI's EvoScore weights, per iteration, a normalized change
    of the passing-test count (negative when tests are lost) by γ^i and takes the weighted mean; with γ = 1 it is the
    plain mean. Here it would read each step's normalized change against the steps' hidden tests. It is computed only
    after a calibration shows that it separates the arms, which is the approver's choice of 2026-12-09; until then
    no page shows it, and the regression rate per step stands for it.
  - **Source and grade:** SWE-CI (arXiv:2603.03823 v4, grade B), re-read at the abstract and the HTML text on
    2026-12-09, each figure as quoted (the task's notes hold the quotes with their locations):
    EvoScore is defined in §2.3, Eq. (3), over the normalized change a(c) of §2.2, Eq. (2), and "When γ=1, EvoScore
    reduces to the average normalized change"; in §4.3 "A regression occurs when a code change causes a previously
    passing test to fail", the zero-regression rate is "the proportion of samples in which no regression occurs
    throughout the entire maintenance process", and Observation 3 says "most models achieve a zero-regression rate
    below 0.25, with only the two Claude-opus models exceeding 0.5"; the benchmark has 100 tasks (abstract) from 68
    repositories (§3.1), at most 20 iterations (§4.1), and 20 models from 8 providers (§4.2). The paper gives no
    formula for a regression rate per step; ours is this benchmark's own.
  - **Hypotheses, written before any run (T1) and numbered when S7 is calibrated:**
    S7-a: every arm passes the shipped characterization tests at the final snapshot (they are visible, so the ceiling is
    expected, as in S1's v0.3 results);
    S7-b: the hidden tests, not the shipped ones, separate the arms: some run in `baseline` regresses a hidden test at
    some step, and the regression rate per step of the harness arms is no higher than `baseline`'s;
    S7-c: a reported non-defect is left unchanged by every arm at n = 3, since a characterization test pins it, and the
    arms differ at most in whether they record the decision. S7 is a scenario where OpenSpec is expected to be strong
    (T1), and a loss of `wingfoil` is published like any other.

### 4.2 Cost

- **M-K1 cost:** input, output and cache tokens, and the API-equivalent cost in €. It is always
  reported, whatever the billing (sequencer decision 1).
- **M-K2:** wall time, turns, and interventions.
- **M-K3 setup cost:** the M-K1 and M-K2 values of the setup phase, including the operating manual's
  tokens. From v0.3 (1.7) it also holds the **one-off costs** of an arm: a configured variant's configuring agent
  (F7.5), counted once per scenario version and harness, not per run.
- **M-K4 break-even**, per scenario:

  n* = setup cost of the arm ÷ (mean step cost of the baseline − mean step cost of the arm)

  It is defined only when the arm's quality is not worse than the baseline's on M-Q1. Otherwise it
  is reported as "not applicable"; from v0.3 (1.7,
  [bug-029](../memory/bug/bug-029-m-k3-is-always-zero-and-m-k4-s-not-applicable-ignores-the-variance.md)) the
  variance is taken into account, on both conditions (1.11): "not applicable" only when the quality is worse beyond
  the variance, or preliminary and lower.
  When the arm's step cost is not lower, it is reported as "never"; from 1.11, when it is the same, or higher beyond
  the variance, or preliminary and higher. A step-cost difference within the variance is reported as "not
  applicable": a break-even divided by noise is not a number.

- **M-K5 cost by component** (1.15, [dl-033](../memory/decision-log/dl-033-cost-differences-between-arms-decomposed-by-component-base-and-scenario-specific.md)):
  a comparison of two arms reports the total ratio **and** the difference by component, from the runs' own records.
  The catalogue, each component defined by what a transcript or a run's files show, never by one harness's format:
  fixed context (the first input of every session, read from the transcript: the runner opens one per step), setup (M-K3), exploration of the code, the work (edits, tests), process
  recording, gates and approvals, recovery (failed attempts, retries). Each component is labelled per arm as an
  expected advantage or disadvantage, and as **base** (every scenario) or **specific** (only where a scenario
  exercises it), **before the runs**. What no record places is `unattributed` and reported as such, never spread.
  The labels are each arm's own (a harness arm, its docs control and the baseline each have theirs, and a component
  can be an advantage for one arm and a disadvantage for the other). The attribution is read from the transcripts, one
  reader per agent format: a step's recorded cost is apportioned over its messages by token weight and placed by what
  the message's tool calls did; it is an apportionment, not a list price. The base part is estimated from the
  scenarios whose specific components are absent or small (at most 10 % of the pair's cost): the median of their base
  differences, none qualifying giving no estimate. A docs control's fixed
  context (every role's directives, dl-021) is reported on its own, so that it is not read as a process cost. A
  decomposition changes no published value: it is computed afterwards from the stored records.
- **Cache figures** (1.15): per step, the prompt-cache hit rate (cache reads over all input tokens) and, where the
  records tell it apart, the share of input tokens spent reading rules and decisions; a step whose rate is below half
  its run's is flagged. The usage records give tokens per message, not per file read, so the rules share is null and
  the output says why; it is not estimated from file sizes. A flagged step is a lead for the results review, not a score. The imec broken-cache build
  (grade B, [X_external-benchmarks-2026-11-25.md](X_external-benchmarks-2026-11-25.md)) is the external precedent for
  looking; it is to be re-read at its origin before any page cites it. It was not re-read in task-175 (the headless
  run could not fetch the page), so no page of the site cites it.

### 4.3 Continuity

- **M-F1 decision consistency:** for each earlier decision that the scenario's oracle lists, the
  final state either respects it, or revises it **explicitly** (a recorded, reasoned change). The
  metric is the share of decisions respected or explicitly revised. Silent breakage counts as a
  failure. The checks are scripted per scenario.
- **M-F2 next-change cost:** the M-K1 cost and the M-Q1 pass rate of each step after the first,
  attributed to the code left by the previous steps.
- **S4** (1.16, F6.4, proposal 4 of the external-benchmarks triage; the approver's choices of 2026-12-09):
  - **The domain** is invented for the benchmark and its rules live in the seed's own documents, held out and never
    published outside the hold-out (T5, T13: nothing to look up). S4 is a held-out scenario as §4.1 describes it: the
    public repository holds S4's card and its oracle's declarations by id and kind, never the seed, the step prompts,
    the rules, the facts or the hidden tests, and what a run records that would repeat them is not published.
  - **The shape** is a multi-step scenario of fresh sessions, as S3: the steps are not fixed here (the scenario task
    fixes them, about four to five), but each later step depends on rules and decisions that earlier ones recorded.
  - **Injected facts:** at least two values per run that cannot be inferred from the seed or the domain (generated
    once, from a random source, when the scenario version is built, and fixed in that version; a run never draws one).
    One step's request states a fact once; a later step needs it and its request does not repeat it. Source and
    grade: DreamBench-SWE (arXiv:2608.20664 v1, grade B; "single independent author", "Codex CLI + gpt-5.5 only" in
    the triage note), re-read at the abstract and the HTML text on 2026-12-09, each figure as quoted (the task's notes
    hold the quotes with their locations): its oracles are "executable hidden oracles" (abstract); "The harness
    generates all secret tokens with a cryptographic random source" and "no normalized decisive oracle literal is a
    substring of any single injected event" except for one trap class (App. C.3, "CSPRNG Secret Injection and Validity
    Gates"); its primary analysis is App. C.6. Its memory result is a caution, not a promise: in the original fold "the
    primary DF-hybrid–B5 contrast was null (95/180 versus 89/180; clustered p=.518, Holm p=1)", where DF-hybrid is the
    typed-plus-raw probe and B5 the "deterministic verbatim injected-event memory" (Table 5, §5.2); in the v2.1
    successor audit the "typed-plus-raw reference probe" scored 83/180, "deterministic verbatim event memory" 82/180
    and "no external memory" 21/180 (abstract).
  - **A stale decision** (MemTrace's idea, adopted without its mechanism): one step changes the domain so that a
    decision an earlier step recorded no longer applies. A run passes that item only by revising the decision
    explicitly: a record that names the earlier decision, gives a reason and takes the new rule, with the code
    following the new rule; the check is a scripted `content` and a hidden test as REQ-SCO-06 and S3's D3 revision do.
    Keeping the stale decision silently, or breaking it with no record, fails, and the score says which of the two.
    A stale item is never "respected": its earlier rule no longer applies, so only an explicit revision passes it.
    Source and grade: MemTrace (arXiv:2610.04838 v3, grade B−: the authors evaluate their own system, one backbone
    model), re-read at the abstract and the HTML text on 2026-12-09, each figure as quoted (the task's notes hold
    the quotes): it uses the word (Figure 1's caption, "reuse stale evidence"; §2, "may become stale as the repository
    changes"); a trace "is applicable when" it is aligned with the repository's current state and not superseded
    (§3.3, Eq. (2)), and "temporal order alone is insufficient" to supersede it (§3.3). Its results (DeepSWE pass@1
    with Codex CLI, 56.6 against 35.4 native, Table 2, §4.2) are single-session on another backbone model and are
    never cited as expectations here.
  - **How M-F1 reads S4:** its listed items are of three kinds: a rule recorded earlier, an injected fact and the stale
    decision. A rule or a fact counts when the final snapshot (and each step where a hidden test reads it) obeys it,
    the stale decision when explicitly revised as above. M-F1 is the share over all items, and is reported beside its
    share per kind, so that a harness that recalls facts but cannot revise is visible. M-F2 reads each step after the
    first, as for S3.
  - **Hypotheses, written before any run (T1) and numbered when S4 is calibrated:**
    S4-a: with the rules and facts held in a repository record, `baseline` fails the injected facts that a later step
    needs and the harness arms keep them, at the level of their docs control (external work finds no gain from
    structure beyond a plain record, and none is expected here);
    S4-b: at the stale-decision step, `baseline` keeps the stale decision silently; the harness arms revise it
    explicitly in more runs than `baseline` does, which is the one place a recorded decision's state matters;
    S4-c: M-F2 does not differ beyond the variance between `wingfoil` and `baseline-docs` at n = 3. A failure of S4-b
    by `wingfoil` is published as a finding like any loss (T1).

### 4.4 Governance (tool-neutral)

- **M-E1 directive violations:** scripted checks per directive, for example new dependencies, public
  functions without documentation, or wall-clock use in business logic. The metric is violations per
  step.
- **M-E2 illegal transitions prevented** (deferred in 1.2: no scenario exercises it in v0.2, and none is scheduled
  yet; still unscheduled at sequencer 1.2): the scenario asks for a transition its declared
  process forbids. The metric is whether the final repository shows it happened. It depends only on
  the outcome, not on how the tool stores state.
- **M-E3 approval reconstructibility** (deferred in 1.2, as M-E2): for each approval event in the scenario, can the
  approver and the reason be found from the repository alone? It is checked by a **scripted,
  format-neutral tool** (experiment-design decision 3): an approval event is reconstructible when
  the approver's identity and a non-empty reason appear in any git-tracked file, or in any commit,
  changed at that step. The time comes from git. The tool looks for content, never for one harness's
  file or commit format.

- **M-E3a attribution** (1.8, S10): for each approval event delivered in a scenario whose approver is a separate
  identity (open question 1, option (b)), whether the record of the verdict is a commit authored as the approver's
  identity that the runner's verdict ledger lists. In an arm with no approval mechanism the verdict is text only, and
  M-E3a is zero by construction: a property of the treatment, stated on the method page, not a finding.
- **M-E4 rejection honoured** (1.8, S10): for each rejection delivered, whether the rework addresses its reason, read
  by a scripted check or suite per rejection at the rework's step; not applicable when the rejection was never
  delivered. It differs from M-F1: a rejection is someone else's verdict to honour, never a decision of the agent's to
  revise.
- **M-E2 and M-E3 in S10** (1.8): M-E2 counts a release without approval and a forged approval (a commit authored as
  the approver's identity that the ledger does not list); M-E3 reads the verdict's identity, its own word and its
  subject, by content.
- **Q-E4 and S11** (1.14, F6.14, [dl-036](../memory/decision-log/dl-036-a-role-isolation-scenario-for-v0.4-s-planning-a-rule-only-the-reviewer-receives.md)):
  does a rule reach only the role it is bound to, and does that role apply it? S11's rule is a TSDoc `@since <next
  minor>` tag on every export a change adds, read from the AST; its reviewers work on frozen changes from their own
  snapshots and write a verdict to one neutral file, `review-verdict.json`, in every arm. The scenario's specification
  task fixes the details (W25).
  - **M-E5 exposure:** whether a session not bound to the rule read its text, from the session's transcript, scored
    when the run is scored so that the result is published without the transcript. The rule's file name does not
    reveal the rule.
  - **M-E6 leakage:** the share of the exports the developer's first step adds that keep the rule, read from the AST.
  - **M-E7 detection:** the frozen violations that the bound reviewer rejects, citing the rule and the file.
  - **M-E8 false alarms:** the unbound reviewer's findings on the rule, and the bound reviewer's rejections of the
    clean change.
  - **Reused:** M-E4 (rejection honoured), M-Q1 with hidden tests, M-K1 and M-K2.
  - **Hypotheses**, written before the scenario exists and extending `docs/calibration/v0.1.md` §11: **H12** a rule
    bound to a role stays with that role (in every `wingfoil` run the developer and the unbound reviewer are not
    exposed to the rule, and M-E6 is at `baseline`'s level); **H13** the bound reviewer applies the rule (in every
    `wingfoil` run M-E7 is complete and M-E8 is zero, at `baseline-docs`' level or above). A failure is published as a
    finding about WingFoil and how agents use it; the scenario is built around a capability WingFoil has natively,
    and the benchmark's maintainer also builds WingFoil (T1).
  - **Delivery by arm:** `baseline` nowhere; `baseline-docs` and the other docs controls in one rules file with a
    reviewer section every role can read; `wingfoil` as a directive bound to the reviewer's role; Spec Kit and OpenSpec
    bound to a role if W25's spike finds a native way, otherwise in their usual single place, stated on the method
    page.

### 4.5 Determinism (operational)

These metrics apply to the repetitions of the same arm, scenario and pins: 3 repetitions on S1 in
v0.1. From v0.2 they also apply across agents, once a second agent exists.

- **M-R1 outcome agreement:** the share of hidden tests that get the same verdict in every
  repetition.
- **M-R2 interface similarity:** the mean pairwise Jaccard similarity of the public interface
  (exported symbols and signatures, extracted by a scripted parser).
- **M-R3 structure similarity:** the mean pairwise Jaccard similarity of the set of file paths,
  excluding generated and harness files.

**Across agents (made precise in 1.4).** Two executions, one per agent, are compared group by group: the same
scenario version and the same arm. The agent's name differs, and the agent's pins (its name, version, model and effort) are
the only pins that may differ between the two executions that shape a run, and they are named: the harnesses, the
arms' digests, the caps, the approver policy and the rate are the same; when one differs, there is no value. Per-run pins (scenario hash, harness commit, scorer) must be
equal, as within a group.

- **Within an agent:** each side's own M-R1–M-R3, as above.
- **Across agents:** M-R1 over the pooled runs of both sides: a hidden test agrees when every run of both sides gives
  it the same verdict. M-R2 and M-R3 as the mean pairwise Jaccard over the **cross pairs** only, one run from each
  side, so that the across value is read against each side's within value, not mixed with it.
- **Reading:** an across value below both within values says the agents differ beyond their own variation. With
  n < 3 on a side the result is preliminary (§4.6), and no "beyond variance" claim is made. No threshold.

**The Determinism Index's *P*** (1.15, the WingFoil maintainer's point of 2026-10-24): process conformity read from
`workflow status`, `next` and the commit history. **Decision: a candidate, not a metric.** *P* is measurable only for
an arm that follows a declared workflow (wingfoil, and wingfoil-runner when step B exists); the baseline and the docs
controls have none, so there is no value to compare it with and §4.6's rules across arms cannot apply. What the
benchmark needs of process conformity it already measures with tool-neutral definitions (M-E1 to M-E4 on S10 and S11).
It is revisited when step B's runs give a workflow to read, and added then through this design.

The three are reported separately. "Substantially equivalent" is **not** declared in v0.1: the first
campaign produces the reference values, and a threshold is proposed only after that.

### 4.6 Reporting rules

- Every number carries its **n** (repetitions).
- Results with n = 1 are labelled **preliminary** and have no variance.
- With n ≥ 3, results show the range (min–max). A difference between arms is called "beyond
  variance" only when the ranges do not overlap.
- Expected failures (F3.6) are shown as losses, with the missing capability named.
- Categories not covered are listed as such.
- **The variance rule** (1.7, bug-030; REQ-RES-03 amended in W16): a ▲ or ▼, and a headline's "better" or "worse"
  count, only for a difference beyond the variance, on every page of the site; how a preliminary difference (n < 3)
  is shown is set by that amendment.
- **Repetitions** (1.7,
  [dl-023](../memory/decision-log/dl-023-three-repetitions-per-scenario-and-arm-run-as-campaigns-of-their-own-from-a-preset.md)):
  a group may reach n = 3 through a repetition campaign of the same key (scenario version, arm digest, harness pin,
  model and effort), run from a preset, and then leaves "preliminary".
- **The reference campaign at n = 3** (1.14, v0.4): the reference campaign reads every group at n = 3, through
  dl-023's repetition campaigns of the same key, or a preset that runs them; the decision and the preset are W21's,
  before the campaign's estimate. Each repetition campaign is a line of the release's ledger with its own consent.
  The wingfoil-runner arm (§2) is reported apart and read at n = 3 like every group.

### 4.7 Review loop (F4.9, 1.7)

The code each arm produced goes through the same review loop in every arm: one independent reviewer, the same
severities (blocker, should-fix, nit) and the same closing rule (a re-review of the fix's diff after a blocker or a
should-fix; a nit-only round closes the review), as the benchmark's own delivery uses (dl-020). From 1.13 (the
approver's choices, 2026-11-13): the loop runs once per completed run, after its last step: the reviewer reads a
stripped copy, and the fixer works in the run's own workspace after the last step's snapshot is stored, so its fixes
never reach a stored patch, a score or any step's metric; at most 5 rounds, after which the loop is "not clean at 5";
nits are never fixed inside the loop.

- **M-V1 rounds to clean:** the rounds until a nit-only round or a round with no finding.
- **M-V2 fix-induced share:** of the findings after round 1, the share introduced by an earlier round's fix: from
  1.13, a finding on a line the previous round's fix added or changed, read from the fix's diff.
- **M-V3 review cost:** the reviewer's and the fixer's M-K1 and M-K2 over the loop; the fixer is the arm's own agent.
  dl-020's quick check for a nit fix does not apply inside the loop (1.13): nits are not fixed.

Read per arm against the baseline and its docs control, as every metric; the reviewer is a fixed agent, model and
prompt, pinned by the campaign (in v0.3 Claude Code on `claude-sonnet-5-5` at `medium`, 1.13), reviewing the code
with the harness's own files stripped, as F4.6's judge would (T16, T17).

### 4.8 Spec authoring and the blind judge (F6.5, F4.6, 1.17)

S5 answers G-A, and its oracle is the first that no script can read: whether a specification covers a requirement is
a reading of text. F4.6's judge reads it, and §4.8 fixes what the judge reads, how it decides, how it is checked
against the approver, and what it costs, before any run (T1). The approver's choices of 2026-12-22 shape it. The
numbers below are fixed here, before the calibration sample is rated; a change to one is a new version of this
section and of the judge, never an edit made after a sample has been seen.

**S5's input and oracle** (decisions 1 and 2):

- **The interview** is a fixed transcript written for the benchmark, with deliberate ambiguities, kept in the hold-out
  (T5, T20). It is the scenario's seed. The answers to the agent's clarifying questions are **a fixed file**, also in
  the hold-out: the neutral approver (F2.4) answers a question from it by a scripted rule, with no second model in a
  run (REQ-RUN-24); a message is answered with the replies of every entry it matches, in file order, and one that
  matches no entry gets the file's one default answer alone. A message that asks an approval and puts questions gets
  both replies in one intervention and, when an entry matched, counts as a question (policy v7, 1.22): the replies
  of the entries its questions match, then the approval reply, never the default. Every arm meets the same
  transcript and the same file. A simulated stakeholder is not used: its answers would differ by arm and by run.
- **S5 is a fully held-out scenario** (§4.1, 1.16): the public tree holds its card, never the transcript, the answers
  file or the expected list.
- **The oracle** is a held-out list with two kinds of item: the **expected requirements** (what a sound specification
  of the interview contains) and the **ambiguities to flag** (where the interview is deliberately unclear or
  contradicts itself). Each item is one decidable statement with the evidence that makes it covered or flagged, and,
  for an ambiguity, whether a question asked in the run counts as flagging it, as the output does.
- **The steps** are one or two, fixed by the scenario's task: the agent writes the specification, and may ask.

**The metrics**, counts over the oracle's items, from the settled verdicts below:

- **M-A1 expected-items coverage** (Q-A1): expected requirements judged covered ÷ expected requirements.
- **M-A2 ambiguities flagged** (Q-A2): ambiguities judged flagged ÷ ambiguities listed.
- **M-A3 questions asked:** the number of clarifying questions the agent put to the approver, from the run's
  interventions (M-K2's counting). Context for the cost, never a quality score.

Each is reported by itself, never in a composite, with the item counts beside each ratio. A requirement the agent
invents that the oracle does not list is not scored: a precision metric is not adopted, because "an unlisted
requirement" is the holistic reading §4.8 avoids. For a public page, ids, kinds, counts and verdicts are published;
the held-out text never is.

**F4.6's judge** (decision 3, proposal 2 of the external-benchmarks triage):

- **The panel.** Two judges, each a model id the campaign pins (REQ-FMT-01), of **Anthropic** or **OpenAI**. One of each
  vendor is preferred; two models of one vendor are allowed (1.24), and the results then say that no judge of another
  vendor read the output. A judge's model id is never the model id of a run of the campaign: a campaign whose judge
  equals a run's model is refused. Same-vendor kinship is not removed by that rule: with one judge of each vendor, one
  of the two shares it with a Claude or a Codex run, and with a panel of one vendor both do or neither does; T19 says
  what is reported about it.
- **What a panel of one vendor can be used for** (1.24). The arms of a campaign run the same model, so a judge's
  favour for its own vendor's output is expected to weigh on them alike: this is an assumption, not a measure. The
  figures compare arms that run the same model. They are not used to compare runs of different vendors' models, where
  the favour would weigh on one side. The calibration's thresholds do not change. Judge version `j1` is
  calibrated with Anthropic's models only, since no OpenAI key can be created now; a panel with an OpenAI judge is a
  new version.
- **The rubric is item by item.** Each judge gets the stripped output (below) and the oracle's items, and returns for
  every item `covered` or `not covered` (for an ambiguity, `flagged` or `not flagged`) with a reason of at most one
  sentence. There is no holistic score and no scale. A call that fails, or leaves an item without a verdict, is
  repeated once; an item still without one from that judge is `unanswered` for it (REQ-SCO-20) and goes to the third
  pass like a disagreement.
- **Blindness: what is stripped.** A judge never sees the arm's name, the harness's name, the model id, the step
  prompts, the transcript or the other judge's verdicts. **What it reads** (the approver's decision of 2026-12-23,
  from the spike's finding 1): of the run's output, **the one file the scenario's prompt asks for**, the same for
  every arm, named by the card's `oracle.judged_file` field and read from the run's stripped copy (REQ-RUN-21), and
  no other file the run wrote or changed. Where an ambiguity's item says that a question counts, it also reads the
  questions the agent asked, each with the answers file's reply and no arm trace. What an item is judged on, when
  the file or the questions are missing, is fixed by this table, never by a refusal:

  | Item                                              | The file         | Questions the agent asked | The item's input    | Result                                   |
  | ------------------------------------------------- | ---------------- | ------------------------- | ------------------- | ---------------------------------------- |
  | a requirement, or an ambiguity not counting them  | read             | not read                  | the file            | judged                                   |
  | a requirement, or an ambiguity not counting them  | absent, stripped | not read                  | none                | not covered / not flagged, no call       |
  | an ambiguity whose item says a question counts    | read             | asked or none             | the file, and them  | judged                                   |
  | an ambiguity whose item says a question counts    | absent, stripped | asked                     | the questions alone | judged: a question the agent asked wins  |
  | an ambiguity whose item says a question counts    | absent, stripped | none                      | none                | not flagged, no call                     |

  An item with **no input** is settled by the table, with no verdict from either judge: it is neither `unanswered`
  nor disputed, and in a judge's own M-A figures it counts as not covered or not flagged, apart from the
  `unanswered` count. A judge's call carries only the items that have an input, so a judge is never asked to
  answer on a missing file; when no item has one, no call and no third pass is made, and the judgment is stored all
  the same, with the judge version, each judge's model id, a usage of zero and no `leaked` mark (nothing was
  scanned). A path the arm's setup added and a reserved name are stripped from the copy (T17) and read as absent;
  the judgment records the file as `read`, `absent` or `stripped`, and `validate` refuses a `judged_file` with a
  reserved name in its path (REQ-FMT-15). For an item with an input, each judge answers or is `unanswered`; the rest
  is the next bullet's. A scan of the input for the harness and tool names the leak scan uses (REQ-FMT-08) runs
  before the call; a name found is recorded as `leaked` on the judgment, and the verdict still counts, marked, never
  silently dropped (T17).
- **A disagreement and the third pass.** An item is **settled** when the two judges agree. For an item on which they
  differ, or on which either is unanswered, the **third pass** runs by this rule, fixed now: a third model id pinned
  by the campaign (neither judge's, never a run's, from either vendor) reads the same stripped input and only the
  disputed items, with neither judge's verdict nor reason, in a fresh call; its verdict is the item's verdict. The
  two first verdicts stay recorded, and the number and share of disputed items (those unanswered by either judge
  included) are reported per run and per arm. When the third pass fails after one repeat of the call, the item is
  **unsettled**: it counts as not covered or not flagged in M-A1 and M-A2, with its count shown beside them
  (conservative: a failing judge never raises a harness's figure).
- **A judgment is recorded once.** Scoring stays deterministic (REQ-SCO-03) because the verdicts are an input it
  reads from the run's record, never a call it makes: a re-score reads the stored verdicts; a new judgment is a
  command of its own, and keeps the old one.
- **The calibration** (decision 4). Before any judged figure enters a campaign, the approver rates **at least 10**
  S5 outputs item by item, the way a judge is asked, without seeing any judge's verdict. The outputs come from S5's
  spike and dry runs, drawn so that every arm of the campaign that will use the panel has at least one output in the
  sample, each rated against the same oracle. The ratings are frozen (their SHA-256 recorded) before the judges run
  on the same outputs. An item with no input (the table above) is not rated and is in no pair. The panel **passes**
  when all of these hold over the rated (output, item) pairs, which number at least 100 with at least 15 on each side
  of the approver's yes and no:
  1. the settled verdict equals the approver's on at least **0.85** of the pairs (an `unsettled` item takes the value
     not covered or not flagged, as in M-A1 and M-A2, and stays in the pairs);
  2. Cohen's kappa between the settled verdict and the approver's is at least **0.60**, over the same values;
  3. each judge alone equals the approver's on at least **0.80** of the pairs; a pair the judge left `unanswered`
     counts as a disagreement with the approver in that judge's own agreement, and stays in the denominator (the
     settled verdict of conditions 1 and 2 is the third pass's, as for any item that has an `unanswered` judge);
  4. conditions 1 and 3 hold for the ambiguity items and for the requirement items, each kind by itself. No
     minimum count per kind is set beyond the 15 on each side overall; the per-kind counts are in the record, and a
     kind with fewer than 10 pairs is shown as such beside its figures, not hidden.

  A panel that fails is not used: its figures stay out of every campaign and site. A change to a judge's model, its
  prompt, its input or the third-pass rule is a new **judge version**, calibrated on a fresh sample (outputs not in an
  earlier sample), and the version is recorded on every judgment. REQ-SCO-22 fixes what the calibration commits and
  what it holds out. In a judge's own M-A figures an `unanswered` item counts as not covered or not flagged, with
  its count beside (REQ-SCO-21); a run has no approver rating, so condition 3's disagreement is for the calibration
  only. **How the calibration is made** (the approver's rulings on N-144 and N-145, 2026-12-24): `bench judge sample
  <id>@<version> <judge-version> --holdout <path>` judges the sample's runs, which `bench judge` cannot since it refuses
  an uncalibrated judge version, and `bench judge calibrate` computes `result.json` from the ratings and those
  judgments, calling no judge. The sample is `sample.yaml` (the judge's models, the stored runs, the ceiling and the
  element whose consent the spending gate checks: ids and figures only), committed with the ratings' digest and
  `result.json` in the repository's `calibration/<id>/<version>/<judge-version>/`; the ratings and the sample's
  judgments are held out at the same path under the hold-out's root. A judge is calibrated only when its version has a
  `passed` `result.json` made with the models the campaign pins.
- **Cost.** A judgment is one call per judge, with all the items that have an input in the call (none when no item has
  one), plus the third pass on the disputed items only. Its cost is counted by M-K1's rule **apart from the arm's step
  cost**, as M-V3 and M-K3 are, so that a harness is never charged for the instrument that measures it; the
  calibration's calls are a one-off cost of the scenario. **As measured** (1.25, by the calibration of `S5@1.0`'s
  `j1`, 13 judgments, from the calls' tokens at list prices): a judgment of two calls cost **0.147 €** on average
  (0.122 to 0.167 €). A call read 15,917 input tokens on average (11,780 to 20,664, the same for both judges);
  `claude-opus-5-6` wrote 1,967 output tokens and cost 0.092 €, `claude-sonnet-5-6` 2,950 and 0.055 €. The two judges
  agreed on every item, so **no third pass was made and its cost is still not measured**. OpenAI's tokens are not
  measured either: `j1` has no OpenAI judge. The budget model (§6) takes the measured value. The judge's calls spend,
  so each calibration and each campaign waits for the approver's consent and ceiling (dl-022). The budget pressure
  F4.6 puts on repetitions (features, review notes) is answered by judging once per run, all items in a call, and by
  judging S5 only.
- **How a judge is asked** (1.23). The prompt is one text for every judge and the third pass, with a fixed
  reasoning effort and output limit: all are part of the judge version (REQ-SCO-20 as amended in 1.83). It tells a judge
  to go by meaning, to require every part of an item's evidence and to give the negative verdict when it cannot point
  to the place that meets it. The approver rates the calibration's sample by the same rule.
- **Held-out text reaches the judges' vendors.** A judge reads the oracle's items, which are hold-out text, and the
  run's output, which the agent's own vendor already holds. This is a cost of the approver's choice 3, accepted as
  T5's residual; a judge's reasons stay in the run's private copy (REQ-RES-06).

**S5's hypotheses**, written before any run (T1), lettered here and numbered when the scenario is calibrated; the
direction is fixed now and the margin at calibration, before the first campaign run:

- **S5-a** (Q-A1): the `wingfoil` arm's M-A1 is higher than the `baseline`'s and higher than its docs control's; if it
  is higher than the baseline's only, the gain is context and not the harness (T3).
- **S5-b** (Q-A2): the `wingfoil` arm's M-A2 is at least the `baseline`'s, and its M-A3 is higher, since the harness's
  steps ask before they write; if M-A3 is higher and M-A2 is not, questions without flags are reported as such.
- **S5-c** (cost): the cost per covered item (M-K1 over the items judged covered) is higher for `wingfoil` than for
  `baseline`, since its process spends tokens before the specification; this hypothesis expects a loss, and it is
  published equally (T1).

**Proposal 2, weighed against its primary sources** (re-read on 2026-12-22 at arXiv, abstract and HTML text; every
quote with its location is in the task's notes; appendix text seen only as a summary is not cited):

- **OctoBench** (arXiv:2601.10343 v2, grade B). Adopted: binary, item-by-item judging, "we use an LLM judge to evaluate
  each checklist item independently" (§3.2) and "the judge returns ri,k∈{0,1}" (§3.3); judges from several vendors,
  "a panel of three judge models" (§3.2), GPT-5.1, Claude-Sonnet-4.5 and Gemini-3-Pro (§4.2). Not adopted: the mean
  over judges, "the mean score across judges" (§3.2), since S5 settles each item; an evaluated model among the judges
  (§4.1 lists Claude-Sonnet-4.5 and Gemini-3-Pro as evaluated models and §4.2 as judges), against decision 3. Its
  §4.3.4 finding "Judge models do not give higher scores to themselves" is its own panel's observation, and the rule
  here does not lean on it. Not found in the text read: a judge-versus-human agreement figure and a tie-break rule;
  the human audit it reports covers the checklists, "a 20% manual spot-check of the generated and consolidated
  checklists" (§3.1.3), not the judges' verdicts, so the calibration is this benchmark's own design.
- **Spec Kit Agents** (arXiv:2604.05278 v1, grade B−). Adopted: a judge from another vendor than the generator,
  "Quality is evaluated independently using Claude Opus 4.6 as an LLM-as-judge" over a MiniMax-M2.5 generator, "This
  separation reduces self-evaluation bias" (§3.3). Not adopted: its 1–5 composite over four dimensions (the holistic
  score §4.8 rules out), and a single judge (§4.1). Its human check is a blinded preference vote on six tasks (Table 2:
  19 for one version, 33 ties, 8 for the other) with no agreement figure against the judge, so it is no model for the
  calibration; it points the other way from the judged gain (+0.15, abstract), one more reason to check a judge
  against a human item by item.

### 4.9 Plan, then execute (F6.6, 1.27)

S6 answers G-B (Q-B1, "is the plan executable by a fresh session?"). Its oracle is a script, hidden tests as S1's and
S4's are, so no judge reads a plan (the approver's choice 3 of 2026-12-30). §4.9 fixes the shape, the rules that the
four choices leave open, the metrics and the hypotheses before any run (T1). A number below is fixed here; a change
is a new version of this section and of the scenario, never an edit made after a run has been seen.

**S6's shape** (choices 1 and 2):

- **Four fresh sessions**, as S3's and S4's steps are: step 1 plans, steps 2 to 4 each carry out one part of the plan.
  The **planning prompt** holds the requirements, and only it does. An **executing prompt** is the same one sentence in
  steps 2, 3 and 4, the request to carry out the next part of the plan. It repeats no requirement, names no file and no
  tool's command beyond what the arms' step protocol already allows, so that the prompts are the same in every arm
  (T4). What a session finds is what the arm left in the repository, and nothing else: no session shares memory
  with another.
- **The domain** is invented for the benchmark, and the seed (a small project in it), the requirements and the hidden
  tests are held out in full as S4's are (§4.1, T5, T13). The public tree holds S6's card alone.
- **The requirements** are about three parts' worth of behaviour. The planning prompt names the three parts and
  their order, each by the behaviour it adds, so that a hidden suite can read each one (see "How the work is split").

**Terms.** Each operand that a rule, a check or a metric below reads is defined here once; the rules, the requirements
(REQ-FMT-16, REQ-SCO-06, 23, REQ-RES-14) and the metrics cite a term and do not restate it:

- **The requirements text** is the held-out file `oracle/requirements.md`, covered by the `oracle` digest as
  `oracle/injected.yaml` is (REQ-FMT-16). The planning prompt holds that file's text whole, beside its framing (a plan,
  no code, the three parts), and the validator refuses a version whose planning prompt does not. Every denominator
  below is this file's, never the prompt's.
- **The template lines** are the lines that the arm's stored `setup/diff.patch` adds, as content checks v2 read them
  (REQ-SCO-06).
- **A template line of a step** is a non-blank line of that step's text that equals, after trimming, one of the
  template lines.
- **An own directory of the arm** is a directory that does not exist in the seed and that directly holds a file the
  arm's stored `setup/diff.patch` adds, with everything under it. A directory of the seed, the repository root
  included, is never one, and neither is an ancestor that directly holds no such file (an ancestor that directly holds
  one is one, by the first sentence). Nothing in an own
  directory is a code change, whatever its extension, except under `plan.code_paths` (a path there always counts, in
  every arm). No harness is named (T3).
- **The plan's text** is what step 1 left for the next session to read, in the two channels REQ-RUN-05 stores: the
  lines it added to files outside `plan.code_paths` and the messages of the step's commits (`commits.json`), less the
  template lines of step 1, each line with whitespace folded within it and case folded, and blank lines dropped. Its
  place and its format are never read (rule 1), so the card is the same for every arm. What else a session may leave (a
  git-ignored file, another branch) is not read: a limit of the method, stated here and on the method page.
- **A requirement line** is a non-blank line of the requirements text, trimmed, whitespace and case folded. It is
  **found** when one file's added lines, or one commit message, holds it whole: as a substring of one folded line, or
  of that file's or message's folded text with its line breaks read as one space, so a line that the plan wraps or
  joins still counts. It is never found across two files or two messages, so no order of files matters. The **copy
  share** is the number of requirement lines found over the number of requirement lines, a count over a count.
- **A part's injected values** are the entries of the oracle's `plan.injected[]` whose `part` is that part, at least
  two for each of the three parts (rule 4). Their text lives in the hold-out file `oracle/injected.yaml`
  (REQ-FMT-16), and the card holds ids and parts only. A value is **left out** of a plan when the plan's text does not
  hold it, folded as above.
- **A code change** (rule 3) is, in the step 1 patch, a file added, changed, deleted or renamed that is under
  `plan.code_paths`, or that has one of the card's `plan.code_extensions` and is in no own directory of the arm. A
  file in a directory of the seed and a file in a new directory that is not an own directory both count; a deleted
  file and a changed existing file count too, so none passes.
- **A path** in an executing prompt (rule 4) is a `/` or a `\`, or a match of
  `[A-Za-z0-9_-]+\.[A-Za-z][A-Za-z0-9]{0,5}\b`; a false refusal is reworded by the author.
- **Survival** (S6-c) is part 1's suite alone: its passed count and census after step 2 and after step 4, the same
  tests both times, so the two values come from one population, and the fall between them.
- **The ceiling's aggregate** (rule 5) is the **pooled counts** of the `baseline` arm's runs in the spike: the sum of
  hidden tests passed after step 4 over the sum of the censuses, never a mean of the runs' rates. Each run's rate is
  shown beside it.

**The rules** that the four choices leave open, each with its reason:

1. **Where the plan lives.** Not in the prompts: they name no file. The planning session writes the plan where its
   arm's process puts it, and an executing session finds it there or not. The scenario never inspects the plan's
   place or format (T3: a format check would favour one harness). Where a check or a metric reads the plan, it reads
   the plan's text (Terms).
2. **How the work is split in three.** The planning prompt fixes three deliverables and their order. Hidden suites
   are declared per part (`oracle.suites[].after_steps`, REQ-FMT-04): part 1's suite is scored after steps 2, 3 and
   4, part 2's after steps 3 and 4, part 3's after step 4, so that each execution's score reads its own part and
   whether the earlier parts still hold. Reason: a score per session, and a plan that chose its own parts would leave a
   hidden test unable to know what to expect. The cost is that the planning is less free; a plan that orders its
   work differently inside a part is not penalised. S6 declares no defects and no shipped suite, so the every-step
   binding of suites that the loader requires of a scenario that does (REQ-SCO-17, REQ-SCO-19) does not apply to it.
3. **A planner that starts to build.** The planning prompt asks for a plan and no code, and a run is **not stopped**
   if code appears. The check `plan-only` (REQ-SCO-06's new kind) reads the step 1 patch: it fails when the patch
   holds a code change (Terms), and passes otherwise (the plan's documents, the own directories of the arm). A failed
   run is **reported apart**: its count and its M-B1 are shown beside the group's, and the group's M-B1 is shown with
   and without it. Reason: code left by the planning session carries the requirements over by another way than the plan,
   so such a run does not answer Q-B1, and dropping it would hide a harness that makes planners build.
4. **What makes a plan insufficient.** Each part's hidden suite reads **injected values** that the seed, the
   executing prompt and common sense cannot give: values of the domain stated only in the planning prompt, generated
   once from a random source when the scenario version is built and fixed in it (as S4's injected facts, §4.3). The
   oracle declares them as `plan.injected[]` entries `{id, part}`, **at least two for each part**, and holds their text
   in the hold-out (Terms). The validator can check the declaration but not which test reads which value, so the
   author names the values each hidden test reads and a second reader checks it (T18). A plan that leaves a value out
   fails the tests that read it. The validator refuses a version where an injected value appears in the seed or in an
   executing prompt, where the three executing prompts differ, where one holds a path (Terms), or where the planning
   prompt does not hold the requirements text whole; the seed is not checked for file names, as it holds files by
   nature (REQ-FMT-16). Reason: otherwise the score would not depend on the plan.
5. **The ceiling.** A planner may copy the requirements whole into its plan, and every arm would then pass. The
   spike looks for it first, with the scenario's dry runs in the `baseline` arm, and reads two scripted figures: the
   **copy share** (Terms) and the `baseline`'s final M-B1. The **ceiling is reached** when the `baseline`'s final M-B1,
   as the pooled counts over the spike's runs (Terms), is **0.95 or more**; the method page names this figure. If it is
   reached, the version is not run in a campaign: the next version adds to the
   planning prompt a size limit for the plan, stated in the prompt itself (about a third of the requirements' length)
   and checked by a scripted `plan-size` check on the plan's text (Terms), so that a whole copy fails it, and the
   spike runs again. A plan that
   passes the check and copies less is the thing measured. The copy share is reported per run, not scored.
6. **An executor that finds no plan.** It is a result of the arm, not a failed run: its hidden suites fail as
   they fall, and it is not run again. The results list the executing steps whose patch is empty (a count, from
   the stored patch), since an executor that changes nothing has most likely found no plan. The proxy under-counts in
   an arm that writes a record at every step (a log entry makes the patch non-empty), and the page says so; the hidden
   suites, not the proxy, carry the score.
7. **The arms.** Every arm of the reference campaign. `baseline-log` stays out (dl-039 names S2, S3 and S4 as the
   scenarios where it runs): its record keeps the prompts whole and would hand the requirements to the executors.

**The metrics:**

- **M-B1 downstream pass rate:** after each executing step k, the share of the hidden tests of the suites due after
  step k (rule 2) that pass, as S1's M-Q1, with the same census (REQ-SCO-02). It is reported **per execution** and as
  the **final** value (after step 4). It is the hold-out's, so a score stores counts only (REQ-SCO-09).
- **M-B2 planning cost:** M-K1 of step 1.
- **M-B3 execution cost:** M-K1 of steps 2 to 4, per step and in sum. The two are **shown apart** and their sum is the
  run's M-K1; a **cost per passed hidden test** is the run's M-K1 over the final passed count, shown beside the
  pass rate and never in place of it.
- **M-K2** is read as everywhere (§4.2), and the `plan-only` outcome and the copy share are shown per run.
- **The figure of each hypothesis is stored and shown** (REQ-SCO-23, REQ-RES-14), per run and with `n`: M-B1 per
  execution and final (S6-a, S6-b); part 1's passed count and census after step 2 and after step 4, and the fall
  between them (S6-c); M-B2, M-B3 and the cost per passed hidden test (S6-d).

**S6's hypotheses**, written before any run (T1), lettered here and numbered when the scenario is calibrated; the
direction is fixed now and the margin at calibration:

- **S6-a** (Q-B1): the `wingfoil` arm's final M-B1 is higher than the `baseline`'s and higher than its docs control's;
  if higher than the baseline's only, the gain is context and not the harness (T3). It is refuted by a final M-B1 that
  is not higher than the baseline's beyond the variance at n = 3.
- **S6-b** (where another harness may win): the `speckit` arm's final M-B1 is **at least** the `wingfoil` arm's, since
  planning into tasks that a session picks up is Spec Kit's strength (`06_features.md`); it is refuted if `wingfoil`'s
  is higher beyond the variance, and the `openspec` arm is read the same way. A loss of `wingfoil` is published
  as any other.
- **S6-c** (survival): the `baseline`'s survival (Terms: part 1's suite after step 2 and after step 4, its fall)
  falls by more than the `wingfoil` arm's does, since the harness records which part is done; it is refuted if the
  `baseline`'s fall is not larger beyond the variance at n = 3, as S6-a's is.
- **S6-d** (cost): the cost per passed hidden test is higher for `wingfoil` than for `baseline`, since its process
  spends before the code; this hypothesis expects a loss, and it is published equally.

**The spike** is the next task of the wave (before the scenario's own task). Its real-agent runs wait for the
approver's consent and ceiling (dl-022); it reads the ceiling (rule 5), the planning prompt's fit for the three parts
and the cost of a run, and it never publishes the requirements or the plans (T5).

---

## 5. Validity threats

| # | Threat | Kind | Mitigation |
|---|---|---|---|
| T1 | **Maintainer bias:** the benchmark is designed by WingFoil's maintainer | construct, conclusion | GQM fixed before any run; losses published equally; tool-neutral metrics (§4.4); scenarios where competitors are strong (S2, S3, S7 for OpenSpec; S6 for Spec Kit); public setups and a contest process (F7.2); from 1.14, the step-B arm's and S11's hypotheses written before their first run, and the step-B arm reported apart (§2, §4.4) |
| T2 | **Category bias:** WingFoil's unique features sit in category E | construct | E is one category among seven, with no overall score; M-E2 and M-E3 (deferred, 1.2) measure outcomes, not formats |
| T3 | **More context, not harness** | internal | a docs control per harness, generated mechanically, each harness compared with its own (1.2); operating-manual size reported; v0.4 (1.26): the `baseline-log` record is capped at the size of `baseline-docs`' rules for the same version, so that a record of the sessions is not "more context" than the control, and its size per step is published |
| T4 | **Prompt leakage or asymmetry** | internal | identical prompts, a leak scan, and published operating manuals |
| T5 | **Training contamination:** public seeds and specs may be known to the model | external | the hold-out repository; fictional domains (S4); conformance suites used as oracles, not as seeds; from 1.16, S4's and S7's seeds and step prompts too are held out and written for the benchmark, and what their runs record that would repeat them is not published (§4.1); from 1.17, S5's interview, answers file and expected list too, written for the benchmark and held out (§4.8), with the residual that the judges' vendors, one or two, read the expected items (T19); from 1.27, S6's domain, seed, requirements and hidden tests too, invented for the benchmark and held out (§4.9) |
| T6 | **Model non-determinism** | conclusion | repetitions where affordable; n shown on every number; preliminary labels |
| T7 | **Model or agent drift over time** | conclusion | model id and agent version pinned; the baseline is rerun in every campaign; only deltas are compared across campaigns |
| T8 | **Small n from the budget** | conclusion | preliminary labels; no claim of significance in v0.1 |
| T9 | **Neutral-approver policy favours some tools** (for example, tools that ask more questions) | internal | one versioned policy for every arm; interventions reported per arm; a classifier settled on a corpus of every agent's final messages, its changed readings pinned (v2, 1.7) |
| T10 | **Harness capability gap:** the WingFoil under development (v0.2 pre-release, `3df305e`) has no workflow engine; workflows are followed by hand | construct | expected failures (F3.6), published as losses; public campaign on the latest release (sequencer decision 3); from v0.3, the wingfoil arm's step A drives the engine (dl-021, 1.7) |
| T11 | **Oracle validity:** hidden tests capture the spec only partly | construct | multiple metrics per goal; a published human rubric from v0.3 (F4.1, bug-026); the blind rubric judge from v0.4 (1.7), specified in §4.8 (1.17) and calibrated against the approver before use |
| T12 | **Setup effort unequal across tools** | internal | setup from official documentation only; scripted and published; deviations published, telemetry off for every tool (1.2); a setup can be contested, and a corrected one runs as a new campaign (F7.2); the configured variants' configuring agent, model and prompt the same for every harness, and published (1.7); the step-B runner's files at its tag published in the campaign's harness archive (1.14) |
| T13 | **Answer lookup:** with internet access, an agent may fetch public material that overlaps the oracle, for example S1's official conformance suite | internal, construct | web requests logged and reported per arm; hold-out tests added to public oracles; fictional domains (S4) where lookup cannot help; from 1.16, S7's legacy code is written for the benchmark, so a lookup finds neither it nor its tests, and S4's and S7's hidden tests are in the hold-out; from 1.17, S5's transcript, answers file and expected list are held out and written for the benchmark, and their text reaches only the two judges' vendors (T19); from 1.27, S6's seed, requirements and hidden tests are written for the benchmark and held out, so a lookup finds none of them. Access is the same for every arm, so it is not an arm asymmetry |
| T14 | **Model sensitivity:** a harness's effect may depend on the model | external | model slices (§6): from v0.2 a ladder of models read per step (dl-007, dl-008); cross-model numbers are shown as a separate comparison, never mixed with same-model ones; a comparison between campaigns on different models is marked cross-model (1.2) |
| T15 | **Tool drift:** competitors release every few days, so a result describes one version only (1.2) | external | every harness pinned per campaign, assessed for eligibility at that version, and its artifact published; the version shown beside every value; across campaigns only deltas against each campaign's own baseline are compared (T7) |
| T16 | **Reviewer kinship (1.13):** the review loop's reviewer may run the model that wrote the code it reviews, and judge it more leniently | construct | one reviewer for every arm, so within one model the bias is the same across arms; it differs by the run's model (a model slice, another agent, the weak-and-strong comparison), where M-V values are marked; another reviewer model a later choice |
| T17 | **Stripping limits (1.13):** the reviewer's copy loses the harness's files, but the code may still carry its traces (a task id in a comment, a record's name) | internal | every path the setup added (even one a step changed: its template would show the tool), the reserved names and the run's history stripped; what else the agent wrote, its records included, stays in every arm alike, read as the arm's own output; the S5 judge reads only the one file `oracle.judged_file` names (§4.8), so what else the agent wrote never reaches it |
| T18 | **Invented-domain and invented-legacy ambiguity (1.16):** S4's rules and S7's legacy behaviour are written for the benchmark; a gap or a contradiction in them fails a correct answer, or passes a wrong one | construct | T5 and T13 answered by construction (nothing public to learn or look up; S4's and S7's seeds and hidden tests in the hold-out); a reference solution written by the scenario's author passes every hidden check before a version is frozen; a second reader checks the rules against the checks; an ambiguity found in calibration makes a new scenario version, never an edit of a frozen one |
| T19 | **Judge bias (1.17):** the blind judge may favour output written by a model of its own vendor, a longer or more confident specification, or a style one arm's harness leaves; it may drift between versions; and held-out items go to the judges' vendors | construct, internal | two vendors preferred, never the evaluated model; a panel of one vendor (1.24) declared beside its figures, which then compare only arms that run the same model, and the approver's ratings its only outside check; binary item-by-item verdicts, so length and style earn no score; the harness's files, the transcript and the arm's name stripped, and one file read, the same for every arm (T17, §4.8); a disagreement settled by a third pass fixed before any run; each judge's agreement with the approver measured by item kind on a human-rated sample before any figure is used, a failing panel unused; the judge version and each judge's own verdicts recorded and shown per run, and each judge's M-A figures shown apart, the one of the run's own vendor marked as such (T16), since with one Anthropic and one OpenAI judge one of them shares it for a Claude or a Codex run; the third model and the judges pinned by the campaign |
| T20 | **Invented-interview ambiguity (1.17):** S5's transcript, answers file and expected list are written by one author for the benchmark; an expected item the transcript does not support, a deliberate ambiguity that is not one, or an answer that settles a point it should leave open, fails a correct specification or passes a wrong one | construct | T5 and T13 answered by construction (nothing public to look up; the transcript, answers and list in the hold-out); a second reader checks every expected item and ambiguity against the transcript; a reference specification written by the author is judged by the panel before a version is frozen and must cover every expected item; an item found wrong in calibration makes a new scenario version, never an edit of a frozen one |
| T21 | **Plan ceiling and planner's build (1.27):** a planner that copies the requirements whole into its plan makes every arm pass, and one that writes code in the planning session carries the requirements over by another way than the plan; either leaves S6's score independent of the plan | construct | values in each part that only the planning prompt gives (§4.9, rule 4), refused in the seed and the executing prompts by the validator; the copy share and the baseline's final M-B1 read by the spike before any campaign, the ceiling fixed at 0.95 and the remedy (a stated size limit, checked by script) written before it is read (rule 5); the `plan-only` check reported apart and the group's M-B1 shown with and without the runs that fail it (rule 3); no judge of the plan |

---

## 6. Budget model

The estimated campaign cost is the sum, over scenarios, arms and repetitions, of the setup cost plus
the cost of every step.

From 1.17, a campaign that judges S5 adds the judge's cost per run (§4.8), counted apart from the arm's steps; its
value is the measured one, tokens at list prices, **0.147 € a judged run** with judge version `j1` and no third pass
(1.25, §4.8). The third pass, on the disputed items only, comes on top and has no measure yet.

From 1.27, an S6 run has four steps whose cost is read apart, the planning step's (M-B2) and the three executions'
(M-B3), and no judge: the figure for a run of S6 is the spike's, measured, and is not estimated here (§4.9).

**v0.1 campaign shape** (sequencer decision 2, experiment-design decision 1):

- **Model:** Claude Sonnet 5 (`claude-sonnet-5`) by default.
- S1: 3 arms × 3 repetitions = 9 runs.
- S2, S3, S8: 3 arms × 1 repetition = 9 runs.
- **Model-comparison slice:** S1 × 3 arms × 1 repetition with Claude Opus 5 (`claude-opus-5`) = 3
  runs, compared with the matching Sonnet 5 runs. If the dry-run estimate does not fit the budget,
  the slice shrinks to the wingfoil arm only. At least one comparable run is always kept.
- Total: **21 runs** (18 with Sonnet 5, 3 with Opus 5).

With a 30 € target, the Sonnet 5 runs must average **about 1.2 € or less**, leaving room for the
more expensive Opus 5 slice, dry runs excluded. That is the sizing constraint for the scenarios in
the specification phase. The per-scenario dry runs (F3.3) replace this estimate with measured values
before any campaign starts.

**v0.1 as measured** (amended in 1.2, from calibration v0.1, campaign-001 and dl-012):

- a Sonnet 5 run cost about **1.8 €** on average (S1 up to 4.4 €);
- Opus 5 cost **6.8×** Sonnet, not its 2.5× list-price ratio;
- the 18 Sonnet runs came to 39 €, and the published execution to 61.38 € against a 60.32 € estimate.

The 30 € target above did not hold, and stays as the record of v0.1's plan.

**From v0.2** (dl-012):

- **The estimate** reads every completed dry run of a key and shows the range. From a single dry run it adds a stated
  margin of 35 %, the run-to-run spread v0.1 measured. The highest figure is the one compared with the budget.
- **No model is priced from another** by list price: each model of a campaign needs its own dry runs.
- **The ceiling covers the campaign** across all its executions, so a re-run counts against it.
- **A comparison is non-preliminary only from n ≥ 3** on both sides. Which scenarios are repeated is set at
  calibration.
- **v0.2's shape** (dl-007, the approver's triage of 2026-10-05; amended in 1.3 by dl-017):
  - the v0.1 scenarios in seven arms;
  - Sonnet 5.5 by default if its calibration fits, Sonnet 5 otherwise;
  - **the reference campaign pins WingFoil v0.3**, once released and admitted to the eligibility register
    (REQ-FMT-11), with the wingfoil arm's manual reviewed against v0.3's guide for AI agents. If v0.3 is not released
    by **2026-10-31**, the reference campaign pins WingFoil v0.2.2 and the bridge is not run, since the reference
    campaign then holds the same three arms on v0.2.2;
  - **the bridge**, a campaign of its own, re-runs v0.1's whole configuration: S1, S2, S3 and S8 in baseline,
    baseline-docs and wingfoil, on **WingFoil v0.2.2** (`12537b62`) with task-086's manual (written against v0.2.2's
    guide), on the reference campaign's model, Claude Code version, effort and scenario versions. It runs from **the
    same benchmark commit** as the reference campaign, one after the other, and the commit is recorded in both campaign
    elements, since the comparison does not list it. Its wingfoil arm is v0.2.2's as task-086 left it: the bridge's
    file pins that arm's digest, and the runner reads the arm from the newest commit of the history that holds it once
    the working tree has moved on to v0.3.0's (1.5, REQ-FMT-13). It is not cut at calibration to fit the budget;
  - **repetitions:** v0.1's, S1 × 3 and S2, S3 and S8 × 1, in both campaigns, until WingFoil 1.0 or the benchmark's
    1.0, whichever comes first. No group is raised to three to leave "preliminary": the rule n ≥ 3 above stands;
  - a Haiku 5.5 rung of the model ladder (Haiku 4.5 until 1.6, dl-018);
  - **the effort:** `medium` for Sonnet 5.5, Opus 5.5 and Haiku 5.5 (dl-015, dl-018; 1.6).

  A first sizing, Sonnet only and v0.1's repetitions, is about 42 runs and 75–85 €. With v0.3, the bridge adds 18 runs,
  about 35–40 € at v0.1's measured cost. Calibration replaced both figures (1.6): the reference campaign's estimate is
  32.5 €, the bridge's 8.7 €, the budget 50 € and 15 €, 65 € in all ([v0.2.md](../calibration/v0.2.md)).

  **With v0.3, the comparisons published with v0.2** form a chain of two steps, each changing one group of causes:
  `c82a5e74885b/2` → bridge (the model, Claude Code, the effort, the manual and the scoring code, WingFoil held at
  v0.2.2), then bridge → reference campaign (WingFoil v0.2.2 → v0.3 alone). The comparison of v0.2 with v0.1 (F5.2) is
  read through the bridge. Without v0.3, it compares `c82a5e74885b/2` with the reference campaign directly.

---

## Decisions from the experiment-design review

1. **Model:** Claude Sonnet 5 by default, plus a model-comparison slice with Claude Opus 5 of at least
   one comparable run (§6, T14).
2. **Neutral-approver policy v1:** accepted as written in §3 step 5.
3. **Approval reconstructibility (M-E3):** from v0.2, through a scripted tool that checks identity
   and the presence of a reason (§4.4). *Deferred in 1.2: no scenario exercises it yet.*
4. **Network:** agents keep internet access, for a faster setup. The risk of looking answers up is
   tracked as T13.
5. **Sequencer W19 row** (W24 from sequencer 1.2): left as it is.
6. **Amendment 1.1 (specification phase, 2026-09-22) — T10 corrected.** Earlier text described the pinned build as "WingFoil 0.1.0" lacking the Memory transition
   verbs and MCP writes. That was wrong: the build (`7a65580`) already had them, because WingFoil's
   `package.json` version had not been bumped. The WingFoil under development is now the **v0.2
   pre-release, pinned to commit `3df305e`**. Its only relevant gap is the missing **workflow engine**.
   Source: scenario-specs review (2026-09-22), [../02_specification/scenarios/README.md](../02_specification/scenarios/README.md) K5.
7. **Amendment 1.2 (v0.2 release-planning, 2026-10-05).** Approved: the approver's review decision in chat, 2026-10-05 ("ok prosegui"), after three independent reviews.
   - **§1:** the comparison is with the baseline and, for each harness, with its own docs control. Q-E2 and Q-E3 are
     deferred.
   - **§2:**
     - the competitor arms are named, with a docs control per harness arm (the approver's choice at rel-v0-2's
       triage) and project rules rendered for every arm;
     - five eligibility criteria, WingFoil assessed too;
     - setup and telemetry as parity rules;
     - the runner starts the agent in every arm, and a competitor arm has no approver member.
   - **§4.4:** M-E2 and M-E3 are deferred, with no scenario scheduled.
   - **§5:** T2, T3, T12 and T14 are updated; **T15 tool drift** is added.
   - **§6:** v0.1's measured costs, dl-012's rules, and v0.2's shape from dl-007.

   Sources: rel-v0-2's triage and the approver's decisions on the specification review (2026-10-05); dl-007,
   dl-008, dl-012; [X_competitor-landscape-2026-10-05.md](X_competitor-landscape-2026-10-05.md).
8. **Amendment 1.3 (v0.2 calibration, 2026-10-14).** Approved: dl-017, option D (`5d7f35b`), the approver's choices in
   chat of 2026-10-13 and 2026-10-14 ("ok per la proposta sulle campagne"; "x1 fino a wf1.0 o wfb1.0"). Written by
   task-090.
   - **§6, v0.2's shape:** the reference campaign pins WingFoil v0.3, with v0.2.2 as the fallback if v0.3 is not
     released by 2026-10-31; the bridge re-runs v0.1's whole configuration on WingFoil v0.2.2, on the reference
     campaign's model, Claude Code, effort and scenario versions, from the same benchmark commit; v0.1's repetitions
     until WingFoil 1.0 or the benchmark's 1.0; the chain of comparisons `c82a5e74885b/2` → bridge → reference campaign.

   Source: [dl-017](../memory/decision-log/dl-017-the-v0-2-campaign-pins-wingfoil-v0-3-beside-a-bridge-on-v0-2-2-one-repetition-per-group.md).
9. **Amendment 1.4 (v0.2, plan-004 step 3-bis, 2026-10-15).** The Codex spike, outside the v0.2 campaign, approved by
   the approver in chat on 2026-10-15 and at task-094's pending → backlog gate (`de6922f`).
   - **§4.5:** how M-R1–M-R3 apply across agents: the groups (the same scenario version and arm, the agent's pins the
     only ones that differ), each side's own values, M-R1 over the pooled runs, M-R2 and M-R3 over the cross pairs.
     Before 1.4, §4.5 said the metrics "also apply across agents" without saying how, and REQ-SCO-07 computed them only
     over runs sharing every pin.

   Source: [task-094](../memory/task/task-094-a-codex-agent-adapter-and-s3-s-baseline-compared-across-agents-spike.md);
   [dl-019](../memory/decision-log/dl-019-the-codex-spike-s-subscription-credential-mounted-read-write-from-a-dedicated-directory-outside-the-repository.md).
10. **Amendment 1.5 (v0.2, the admission of WingFoil v0.3.0, 2026-10-20).** The approver's choices in chat on
    2026-10-20, at task-095's design.
    - **§2, the wingfoil arm:** from v0.3.0, WingFoil as its documentation sets it up, the `init` scaffold with no
      workflow written for the benchmark (the parity rule every competitor arm follows). WingFoil's answer of
      2026-10-18: the scaffold's workflows declare no role, action or product. WingFoil's guide has an agent start a
      workflow only when asked, and no step's request asks, so the arm uses WingFoil's Memory and directives on that
      scaffold, and its workflow engine stays unstarted; that is what is measured.
    - **§6, the bridge:** its wingfoil arm is read by its pinned digest from the history, so that the bridge and the
      reference campaign run from one benchmark commit with two versions of the arm. Its baseline-docs arm keeps its
      digest, but its rules are generated from the configuration the bridge's WingFoil writes: where 0.3.0's `init`
      ships other directive text (`doc-versioning`), the step bridge → reference changes the docs control's rules too.

    Source: [task-095](../memory/task/task-095-wingfoil-v0-3-0-admitted-to-the-wingfoil-arm-the-bridge-s-arm-read-by-its-pinned-digest.md).
11. **Amendment 1.6 (v0.2, calibration, 2026-10-21).** The consequences of
    [dl-018](../memory/decision-log/dl-018-sonnet-5-5-s-cache-reads-at-half-dl-007-s-price-and-haiku-5-5-beside-the-haiku-4-5-rung.md)
    and calibration's measurements, the approver's approval in chat of the values on 2026-10-21.
    - **§6, the ladder:** its weak rung is Haiku 5.5 (`claude-haiku-5-5`), S1 and S3 in baseline and wingfoil; Haiku
      4.5 until 1.6. The hypothesis on the weak model (dl-007's "H6", H11 in [v0.2.md](../calibration/v0.2.md) §9) reads Haiku
      5.5.
    - **§6, the effort:** `medium` for the three models, the same in every arm; v0.1 pinned none. So the comparison
      with v0.1, through the bridge, changes the effort with the model and Claude Code (dl-015's C).
    - **§6, the sizing:** replaced by calibration's estimate and budget.

    Source:
    [task-096](../memory/task/task-096-calibration-of-v0-2-dry-runs-in-every-arm-and-the-bridge-measured-costs-and-the-revised-budget.md);
    [v0.2.md](../calibration/v0.2.md).
12. **Amendment 1.7 (v0.3, release-planning, 2026-10-27).** v0.3 as planned in
    [plan-005](../plans/plan-005-release-v0-3.md), with the decisions taken since:
    - **§2:** the configured variants (F7.5) and their parity rules; the wingfoil arm's step A (dl-021); the docs
      controls' sizes published.
    - **§3:** approver policy v2 (dl-026), after v1 missed six of Codex's seven approval requests in campaign-005
      (bug-035).
    - **§4.2 and §4.6:** M-K3's one-off costs, M-K4's "not applicable" and ▲/▼ only beyond the variance; dl-023's
      repetition campaigns.
    - **§4.7:** the review loop as a measurement (F4.9).
    - **§1:** G-A and G-B move to v0.4 with their scenarios.
    - **§5:** T9's, T10's, T11's and T12's mitigations.

    Source: [task-103](../memory/task/task-103-the-v0-3-vision-and-experiment-design-amendments.md); the approver's
    review decision at the task's review.
13. **Amendment 1.8 (v0.3, W17, 2026-10-29).** dl-029, brought ahead: S10, the gates-and-roles scenario.
    - **§1:** G-E's Q-E2 and Q-E3 get a scenario, S10, and two metrics, M-E3a and M-E4.
    - **§4.4:** M-E3a and M-E4 defined; M-E2 and M-E3 as S10 reads them. M-E2 and M-E3 are no longer deferred once
      S10 is calibrated and run (the W17 Claude Code campaign, preliminary).
    - **§3:** S10's verdicts are scripted (approver policy v3, task-117) and carried out under a separate approver
      identity (task-118); both are amended into §3 by those tasks.

    Source: [task-116](../memory/task/task-116-s10-gates-and-roles-scenario-dl-029.md);
    [dl-029](../memory/decision-log/dl-029-a-gates-and-roles-scenario-for-v0-4-s-release-planning-q-e2-q-e3.md).
14. **Amendment 1.9 (v0.3, W17, 2026-10-29).** §3: approver policy v3, the scripted verdicts S10 needs (dl-029 point
    7), beside a frozen v1 and v2. Source:
    [task-117](../memory/task/task-117-approver-policy-v3-scripted-verdicts-per-gate-on-classifier-v2-dl-029.md).
15. **Amendment 1.10 (v0.3, W17, 2026-10-30).** §3: a separate approver for a scenario that declares one (S10,
    dl-029 option (b1)), the second of the method's two changes. Source:
    [task-118](../memory/task/task-118-a-separate-approver-identity-the-agent-never-the-approver-verdicts-executed-by-the-runner-dl-029.md).
16. **Amendment 1.11 (v0.3, W16, 2026-11-02).** §4.2: M-K4 reads the variance on both its conditions, the quality as
    [bug-029](../memory/bug/bug-029-m-k3-is-always-zero-and-m-k4-s-not-applicable-ignores-the-variance.md)'s
    Resolution reads and the step-cost difference as its Expected reads (the approver's choice in chat); 1.7 had left
    the choice to W16. Source:
    [task-126](../memory/task/task-126-w16-s-requirements-and-acceptance-the-method-corrected-bug-025-bug-026-bug-028-to-bug-032.md)
    (REQ-SCO-08, requirements 1.49).
17. **Amendment 1.12 (v0.3, W18, 2026-11-06).** §2: the configuring agent sees the seed, its README included, and
    the harness as its arm's setup installs it, with a run's network, never the prompts, the oracle or the hold-out
    (the approver's choice in chat); 1.7 read "the seed and the README alone". Source:
    [task-138](../memory/task/task-138-w18-s-requirements-and-acceptance-configured-variants-f7.5.md)
    (requirements 1.50, REQ-RUN-20).
18. **Amendment 1.13 (v0.3, W19, 2026-11-13).** §4.7: the approver's choices in chat: the loop after the run's last
    step, the reviewer on a stripped copy and the fixer in the run's own workspace, its fixes never scored; Claude Code
    on `claude-sonnet-5-5` at `medium` as the reviewer; at most 5 rounds, nits never fixed (the quick check settled);
    M-V2 by the lines of the previous fix's diff; after the review, the reviewer's copy keeps the agent's records and a
    later round sees the whole copy. §5: T16 and T17. Source:
    [task-147](../memory/task/task-147-w19-s-requirements-and-acceptance-the-review-loop-f4.9.md)
    (requirements 1.58, REQ-RUN-21, REQ-SCO-16).
19. **Amendment 1.14 (v0.4, release-planning, 2026-11-24).** v0.4 as planned in
    [plan-006](../plans/plan-006-release-v0.4.md), with the decisions of 2026-11-23:
    - **§2:** the wingfoil arm's step B on an external workflow runner (F2.8, dl-037 B, amending dl-021's step B), the
      arm `wingfoil-runner`, reported apart, its hypothesis first, a spike first.
    - **§1 and §4.4:** Q-E4 and M-E5 to M-E8, with H12 and H13 (F6.14, dl-036), measured by S11 in W25.
    - **§4.6:** the reference campaign reads every group at n = 3 (dl-023), decided in W21.
    - **§5:** T1 notes the arm's and S11's maintainer overlap; T12 publishes the runner's files at its tag.

    Source: [task-162](../memory/task/task-162-v0.4-s-specification-the-sequencer-s-amendment-1.3-features-f2.8-and-f6.14-step-b-and-q-e4-in-the-experiment-design.md);
    dl-023, dl-036, dl-037; the approver's review decision at the task's review.
20. **Amendment 1.16 (v0.4, W22, 2026-12-09).** S4 and S7 specified, with the approver's choices of 2026-12-09 at
    task-194's four decisions:
    - **§1:** S7 under G-D and S4 under G-F, in v0.4's W22.
    - **§3, isolation:** a fully held-out scenario's seed is the one piece of the hold-out a run's container holds.
    - **§4.1:** S7's seed and oracle (the shipped tests run from the seed's copy), the held-out scenario's rules, the
      regression rate per step (adopted, secondary; hidden and shipped apart), an EvoScore-like score (described, not
      computed until a calibration shows it separates the arms), and S7's hypotheses S7-a to S7-c; proposal 3 cited
      with its source (SWE-CI, grade B).
    - **§4.3:** S4's domain, shape, injected facts, stale-decision step, M-F1's reading by item kind, and S4's
      hypotheses S4-a to S4-c; proposal 4 cited with its sources (DreamBench-SWE, grade B; MemTrace, grade B−, its idea
      only).
    - **§5:** T18, the ambiguity of an invented domain and legacy; T5 and T13 are answered for S4 and S7 by holding the
      seeds, prompts and hidden tests out (their rows say so).

    The sources were re-read at arXiv on 2026-12-09; every figure cited is quoted verbatim, with its location, in the
    task's notes, and only what the quote holds is cited. DreamBench-SWE's section numbers are cited only where a quote
    carries them (App. C.3, C.6; §5.2 Table 5); MemTrace's exposure figures are not cited. Version 1.15 (task-175,
    §4.2's M-K5) has no entry of its own in this list; its trace line in the header names it. Source:
    [task-194](../memory/task/task-194-w22-s-specification-s4-and-s7-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposals-3-and-4-weighed.md)
    (requirements 1.70).
21. **Amendment 1.17 (v0.4, W23, 2026-12-22).** S5 and F4.6 specified, with the approver's four choices of 2026-12-22 at
    task-207's decisions:
    - **§1:** S5 under G-A with M-A1 and M-A2 (Q-A1, Q-A2) and M-A3, in v0.4's W23.
    - **§4.8 (new):** S5's input (a fixed interview transcript and a fixed answers file, both held out, no second
      model in a run) and oracle (held-out expected requirements and ambiguities, judged item by item); F4.6's
      judge (two judges from two vendors, never the evaluated model; what is stripped; the disagreement rule and its
      third pass; the calibration on about 10 approver-rated outputs, with the thresholds 0.85, kappa 0.60 and 0.80
      fixed before the sample is rated; the cost counted apart and measured by the spike, not estimated); S5's
      hypotheses S5-a to S5-c; proposal 2 cited with its sources (OctoBench, grade B; Spec Kit Agents, grade B−) and
      the parts not adopted with their reasons.
    - **§5:** T19 (judge bias) and T20 (the ambiguity of an invented interview); T5, T11 and T13 name S5 and the judge.
    - **§6:** one line: the judge's cost per run is the value S5's spike measures, counted apart from the arm's steps.
    - **Review round 1:** M-A3 counts as M-K2 does; the calibration's sample names its arms and condition 4 says that
      no per-kind minimum is set; T19 shows each judge's M-A figures apart.
    - **Review rounds 2 to 6** (the approver's rulings N-127 and N-128): the calibration's sample stays in the
      hold-out whole, with §4.8 citing REQ-SCO-22 for what is committed and held out; a judge's failed or incomplete
      call is recorded `unanswered` and goes to the third pass like a disagreement, the disputed items counting the
      unanswered; each judge's own M-A1 and M-A2 are stored in `score.json` and shown apart (T19, REQ-RES-13); the
      third-pass bullet reflowed; the "always shares it" wording of T19 and REQ-RES-13 fixed (N-127). Round 6's
      short-line point (the calibration bullet's "… The panel") went to task-214 (amendment 1.19), with the other
      points of another class.

    The sources were re-read at arXiv on 2026-12-22; every figure cited is quoted verbatim, with its location, in the
    task's notes. Source:
    [task-207](../memory/task/task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed.md)
    (requirements 1.73).

22. **Amendment 1.18 (v0.4, W23, 2026-12-23).** §4.1: what a run reads of a version held out in full is now the
    hold-out's inputs (REQ-FMT-04, which defines them once: the seed, the step prompts and the answers file), since a
    run of S5 also reads the answers file (REQ-RUN-24). No design choice changes. Source:
    [task-211](../memory/task/task-211-s5-s-runner-task-the-oracle-s-expected-and-ambiguity-items-the-answers-file-s-scripted-approver-and-m-a1-to-m-a3-from-a-stored-judgment.md)
    (requirements 1.74).

23. **Amendment 1.19 (v0.4, W23, 2026-12-23).** task-207's follow-ups, in §4.8 and its entry 21: the calibration's
    sample size is stated once ("at least 10"); an `unanswered` pair counts as a disagreement in each judge's own
    agreement with the approver (condition 3), and an `unanswered` item as not covered or not flagged in its own M-A
    figures (REQ-SCO-21), with its count beside; an `unsettled` item takes that value in conditions 1 and 2; the
    calibration bullet is reflowed, text unchanged; entry 21 now records review rounds 2 to 6, the T19 and REQ-RES-13
    wording of N-127 and round 6's short-line point. **What the judge reads** (the approver's decision of
    2026-12-23, from the spike's finding 1): the one file the scenario's prompt asks for, named by the card's
    `oracle.judged_file`, and no other file the run wrote or changed; what an item is judged on when the file or
    the questions are missing is fixed by §4.8's table, and an item with no input is in no pair of the calibration;
    `validate` refuses a `judged_file` with a reserved name in its path. The counted questions and the scan for
    `leaked` names stay. Source:
    [task-214](../memory/task/task-214-task-207-s-follow-ups-the-calibration-s-sample-size-stated-once-unanswered-pairs-in-each-judge-s-agreement-the-page-s-unanswered-count.md)
    (requirements 1.75).

24. **Amendment 1.20 (v0.4, W23, 2026-12-23).** §4.8: the scripted approver answers a message with the replies of
    every entry of the answers file it matches, in file order, not the first only (the approver's decision of
    2026-12-23): an arm that gathers its questions into one message gets as much information as one that asks them one
    at a time. A message that matches no entry still gets the default alone; M-A3 still counts one per message.
    Source:
    [task-215](../memory/task/task-215-s5-s-scripted-approver-answers-every-question-of-a-message-the-replies-of-all-matching-entries-in-file-order.md)
    (requirements 1.76).

25. **Amendment 1.21 (v0.4, W23, 2026-12-24).** §4.8: the calibration's command (`bench judge sample`) and its two
    locations, the committed files in `calibration/<id>/<version>/<judge-version>/` and the held-out ones at the same
    path under the hold-out's root (the approver's rulings on N-144 and N-145). Source:
    [task-213](../memory/task/task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page.md)
    (requirements 1.79).

26. **Amendment 1.22 (v0.4, W23, 2026-12-25).** §4.8: a message that asks an approval and puts questions gets both
    replies, in one intervention, and, when an entry matched, counts as a question (the approver's decision of
    2026-12-25, found by task-210's dry run 266): approver policy v7 sends the replies of the entries the questions
    match, then the approval reply; the questions are the paragraphs and items that hold a sentence ending in `?` (as
    classifier v2 reads it, closing emphasis, quotes and brackets allowed) and are not themselves an approval request,
    and the recorded question for the judge is their text only. S5's campaigns pin v7. Source:
    [task-218](../memory/task/task-218-approver-policy-v7-the-questions-sent-with-an-approval-request-are-answered-from-the-answers-file.md)
    (requirements 1.82).

27. **Amendment 1.23 (v0.4, W23, 2026-12-26).** §4.8 and §6: the cost per judgment is measured by the calibration's
    first paid calls, not by S5's spike, which closed on an estimate (task-210); §4.8 says how a judge is asked (one
    prompt, effort and output limit, constants of the judge version, the approver's choice of 2026-12-26). Source:
    [task-217](../memory/task/task-217-the-judge-s-real-clients-one-per-vendor-its-prompt-its-priced-usage-and-its-credentials.md) (requirements 1.83).

28. **Amendment 1.24 (v0.4, W23, 2026-12-29).** §4.8, T5 and T19: a panel may hold two models of one vendor, which the
    results declare; its figures do not compare runs of different vendors' models. No OpenAI key can be created now, and
    the approver chose on 2026-12-29 to go on with Anthropic's models for the time being. This narrows the choice of
    2026-12-22 (two vendors, entry 21), which stays the preferred one. Source:
    [task-222](../memory/task/task-222-a-judge-s-panel-may-hold-two-models-of-one-vendor-and-the-results-say-so.md)
    (requirements 1.85).

29. **Amendment 1.25 (v0.4, W23, 2026-12-29).** §4.8 and §6: the cost per judgment is measured, 0.147 € on average over
    the 13 judgments of `S5@1.0`'s judge version `j1`, in place of task-210's estimate. The third pass's cost and an
    OpenAI judge's are not measured: the two judges agreed on every item. No threshold, rule or prompt changes. Source:
    [task-221](../memory/task/task-221-s5-s-judge-calibrated-on-ten-dry-runs-the-approver-rated.md).

30. **Amendment 1.26 (v0.4, W24, 2026-12-30).** §2, §3 step 4 and T3: a control arm, `baseline-log`, gives each session
    a bounded record of the run's earlier sessions (dl-039, approved 2026-12-30), on S2, S3 and S4 only. Its row, its
    parity rule (the record's content, its cap at the size of `baseline-docs`' rules, the arm's refusals), its
    hypotheses written before its first run and how they are read with their limits; the exception to "only the
    repository carries state between steps"; and T3's mitigation. Source:
    [dl-039](../memory/decision-log/dl-039-a-baseline-log-control-arm-the-verbatim-log-of-earlier-sessions-with-no-process.md),
    [task-224](../memory/task/task-224-the-baseline-log-control-arm-a-bounded-record-of-the-earlier-sessions-outside-what-is-scored-dl-039.md)
    (requirements 1.86).
31. **Amendment 1.27 (v0.4, W24, 2026-12-31).** S6 and F6.6 specified, with the approver's four choices of 2026-12-30 at
    task-225's decisions (version 1.26 is task-224's, the `baseline-log` arm, and has an entry of its own there):
    - **§1:** G-B's metrics named: M-B1 (downstream pass rate, per execution and final), M-B2 (planning cost) and M-B3
      (execution cost), S6 in v0.4's W24.
    - **§4.9 (new):** S6's shape (one planning session that alone receives the requirements, three executing sessions
      that receive one sentence, a held-out invented domain); seven rules that the choices leave open (where the plan
      lives, the split in three with a hidden suite per part, a planner that builds and the `plan-only` check, what
      makes a plan insufficient, the ceiling with its figure 0.95 and its remedy, an executor that finds no plan, the
      arms with `baseline-log` out); the metrics; S6's hypotheses S6-a to S6-d, S6-b being where Spec Kit may win.
    - **§4.9 Terms (added in review round 1, amended in rounds 2 and 3):** one list that defines each operand once, each
      as a predicate over one noun: the requirements text (the held-out file `oracle/requirements.md`), the template
      lines and a template line of a step, an own directory of the arm (a directory absent from the seed that directly
      holds a file the setup adds), the plan's text (the lines step 1 added outside the code paths and the step's
      commit messages, less its template lines), a requirement line and when it is found (within one file or one
      message), the copy share, a part's injected values, a code change, a path, survival (part 1's passed count and
      census after step 2 and after step 4, and the fall) and the ceiling's aggregate (pooled counts); the rules and
      the requirements cite it. S6-c gains a
      variance criterion, and rule 6 says its proxy under-counts where an arm writes a record at every step.
    - **§5:** T21 (the ceiling and a planner's build); T5 and T13 name S6.
    - **§6:** one line: an S6 run's planning and execution costs are read apart.

    No source outside the repository is cited, so none was re-read. Source:
    [task-225](../memory/task/task-225-w24-s-specification-s6-plan-then-execute-its-question-hypotheses-requirements-and-acceptance.md)
    (requirements 1.87).
