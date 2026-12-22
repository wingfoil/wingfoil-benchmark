---
id: task-207-w23-s-specification-s5-spec-authoring-and-the-blind-rubric-judge-f4.6-their-questions-hypotheses-requirements-and-acceptance-with-the-external-benchmarks-proposal-2-weighed
type: task
title: "W23's specification: S5 spec authoring and the blind rubric judge F4.6, their questions, hypotheses, requirements and acceptance, with the external benchmarks' proposal 2 weighed"
status: in-progress
release: v0.4
wave: W23
features: [F6.5, F4.6]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-ARC-03]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["specification","scenario","judge","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md), Delivery order 3: W22 → W24, each wave's specification first (its
scenario, its requirements and acceptance), then the scenario; S5 starts with a spike (high uncertainty). W22 is
closed (task-200 and task-203 done; task-205, the CI, done on 2026-12-21). W23 is "Specification": F6.5, S5 (spec
authoring from an ambiguous stakeholder interview, G-A Inception & Specification, Q-A1 coverage of the expected
requirements, Q-A2 ambiguities flagged), and F4.6, the blind rubric judge, which S5's oracle needs. Its "Ends with" is
"category A covered".

The external-benchmarks triage in plan-006 (accepted by the approver, 2026-11-25) gives this task **proposal 2**: the
blind rubric judge with judges from more than one vendor, never the evaluated model, calibrated on a human-rated sample
first. Each external figure is re-read at its primary source with its grade before an element cites it
([X_external-benchmarks-2026-11-25.md](../../01_vision/X_external-benchmarks-2026-11-25.md): OctoBench, grade B, a
panel of three LLM judges with an evaluated model among them; Spec Kit Agents, grade B−, one LLM judge).

**Decisions for the approver, at triage.** The approver chose all four on 2026-12-22:

1. **S5's input:** a fixed interview transcript written for the benchmark, with deliberate ambiguities, kept in the
   hold-out (T5); the answers to the agent's clarifying questions are a fixed file, so no second model takes part in a
   run. Not a simulated stakeholder.
2. **S5's oracle:** a list of the expected requirements and of the ambiguities to flag, in the hold-out; the blind judge
   says covered yes or no item by item (Q-A1 and Q-A2 as counts), not a holistic score.
3. **F4.6's judges (proposal 2):** two judges from two vendors (Anthropic and OpenAI), never the evaluated model; the
   harness's files stripped so that a judge cannot tell the arms apart; a disagreement is recorded and settled by a
   third pass, whose rule is written before any run.
4. **The calibration:** the approver rates about 10 of S5's outputs item by item before the judge's figures enter a
   campaign; the judges pass when their agreement with the approver is above a threshold written before the sample is
   rated.

**Done** means: the vision and the specification describe S5 and F4.6 well enough that their own tasks (the spike,
then S5's content and the judge, after this one) can build them, cite their features, requirements and acceptance,
and write the oracle and the judge's rule before any run.

## Acceptance criteria

<!-- Documentation: no code, so no red-first test; the docs and traceability tests are characterization. -->

1. `docs/01_vision/06_features.md`: F6.5 and F4.6 each name their release (v0.4), wave (W23) and goal, as decisions 1
   to 4 shape them.
2. `docs/01_vision/09_experiment-design.md`, with a version entry:
   - S5 under G-A, with Q-A1 and Q-A2 and their metrics (expected-items coverage, ambiguities flagged);
   - F4.6's judge: its panel, its blindness (what is stripped), its disagreement rule, its calibration and its
     threshold, its cost per run against the budget;
   - S5's hypotheses, written before any run (T1), numbered when the scenario is calibrated;
   - the threats each answers or adds (T5 for the transcript and the expected list; the judge's bias as a threat of its
     own).
3. `docs/02_specification/requirements.md`, an amendment: the requirements S5 and F4.6 need (the scenario format's
   additions for a fixed answers file, the judge's inputs and outputs, its record in a run, the calibration's record),
   each with its acceptance scenario or test named for the task that implements it.
4. Proposal 2: cited with its primary sources and grades, or the parts not adopted recorded with their reason.
5. [plan-006](../../plans/plan-006-release-v0.4.md)'s wave table and [rel-v0.4](../release/rel-v0.4.md)'s W23 row agree
   with the specification; the spike and the scenario and judge tasks are named as the wave's next tasks (filed after
   this task's done). The spike's real-agent spend waits for the approver's consent and ceiling (dl-022).
6. Checks: `scripts/pre-review.sh main`, the docs and traceability tests at low priority; an independent review
   (dl-020).

## Classification of the acceptance criteria

All six are **characterization**, none red-first: the task changes documents and no behaviour, so there is no failing
test to write first. Criteria 1 to 5 are held by the existing docs and traceability tests, which must stay green;
criterion 6 is the pre-review script and the independent review. `fixes` stays empty.

## Design

Documentation only, in the order of the acceptance criteria, as task-194 did for W22. Each document gets its version
bump as the doc-versioning directive asks: `06_features.md` 1.8 → 1.9, `09_experiment-design.md` 1.16 → 1.17,
`requirements.md` 1.72 → the next free amendment (1.73 at the time of this start; the build re-reads the file for the
number then free). The scenario id and version (`S5@1.0`), its seed, the transcript, the expected list and the judge's
code are built by the spike and by the scenario and judge tasks, not here. The hold-out content (transcript, answers
file, expected requirements and ambiguities) is described by its role, never published in this repository (T5). The
judge's agreement threshold and the third-pass rule are written in the experiment design before any run and before the
sample is rated (decision 4), as numbers or a rule, not as "to be set". Proposal 2's sources (OctoBench, Spec Kit
Agents) are re-read at their primary source with the browser, never from a cached summary; a figure is cited only where
the quote held, otherwise the part is recorded as not adopted with its reason. No real-agent run and no spending
(dl-022); the spike's spend waits for the approver's consent and ceiling. The wave table in plan-006 and rel-v0.4's W23
row are updated last, so that they agree with the three documents above.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**Build (developer, 2026-12-22).** Documentation only, so nothing is red-first (the Classification). Commits on the
task's branch, in the order of the criteria: `06_features.md` 1.9 (criterion 1), `09_experiment-design.md` 1.17 with
§4.8, T19 and T20 (criteria 2 and 4), `requirements.md` 1.73 and `traceability.md` 1.16 (criterion 3), plan-006's W23
row (criterion 5); rel-v0.4's W23 row is in this checkout, committed with these notes.

**Checks.** `nice -n 19 npm run -s lint` (eslint and prettier): clean. `nice -n 19 npm run test -- test/unit/docs
test/acceptance/traceability.test.ts test/unit/site/site-spec.test.ts test/unit/scripts/pre-review.test.ts
--maxWorkers=2 --coverage.enabled=false`: 14 files, 159 tests, all passed. `bash scripts/pre-review.sh main` was **not
run**: this headless step may run checks only through `npm run`, and the call was refused. The review step runs it
(AGENTS.md). The independent review (criterion 6) is the next step, not this one.

**Proposal 2's sources**, re-read on 2026-12-22 at arXiv (abstract page and HTML text; an appendix the reader saw only as a
model-written summary is not cited). Quotes as found, with their location:

- OctoBench, arXiv:2601.10343, v1 2026-01-15, v2 2026-01-16, grade B. §3.2: "we use an LLM judge to evaluate each
  checklist item independently"; "We use a panel of three judge models and the mean score across judges, unless
  otherwise stated." §3.3: "For each item k∈𝒦i, the judge returns ri,k∈{0,1}". §4.2: "we score with three judge models
  (GPT-5.1 (OpenAI, 2025), Claude-Sonnet-4.5 (Anthropic, 2025c), and Gemini-3-Pro …) and report the ensemble-averaged
  results to mitigate potential judge bias". §4.1: the evaluated models include Claude-Opus-4.5, Claude-Sonnet-4.5 and
  Gemini-3-Pro. §4.3.4, Finding 7: "Judge models do not give higher scores to themselves." §3.1.3: "We further perform a
  20% manual spot-check of the generated and consolidated checklists …" (the checklists, not the verdicts). Not found:
  a judge-versus-human agreement figure, a tie-break or majority rule, an inter-judge kappa.
- Spec Kit Agents, arXiv:2604.05278, v1 2026-04-07, grade B−. §3.3: "Quality is evaluated independently using Claude
  Opus 4.6 as an LLM-as-judge. Outputs are scored on a 1–5 scale along four dimensions: completeness, correctness,
  style, and maintainability, and the composite score is their mean."; "The agentic workflow … is executed through
  Claude Code CLI, routed to an Anthropic-compatible endpoint backed by MiniMax-M2.5."; "This separation reduces
  self-evaluation bias by isolating scoring from the agent's prompts and tool access." §4.1: "Our primary outcome is
  judged quality, measured by an independent LLM-as-judge (Claude Opus 4.6) using a 1–5 composite score." Abstract:
  "+0.15 on a 1–5 composite LLM-as-judge score". Table 2: "Full vs. Full-Aug. | 6 | 60 | 19 | 33 | 8" (6 tasks, 60
  votes, 19 for Full, 33 ties, 8 for Full-Augmented; a blinded preference vote). Not found: a judge-versus-human
  agreement figure, a limitations section on the judge. The "+13 min" of the triage note reads "+13.2" in Table 4
  (Full 24.0 min, Full-Augmented 37.2 min, 16 pairs); experiment design 1.17 does not cite it.

These are the checker's quotes of the page text as the fetch returned it, not typed from the triage note.

**Choices of mine, for the review and the approver.**

- The calibration thresholds (settled agreement ≥ 0.85, kappa ≥ 0.60, each judge ≥ 0.80, at least 100 pairs and 15 on
  each side, by item kind) are mine, written before the sample is rated as decision 4 asked. They are numbers the
  approver may change before any rating; after one is seen they are a new judge version.
- The third pass is a third model id of either vendor, never a run's, reading only the disputed items. A failed
  third pass leaves the item `unsettled`, counted as not covered. The approver chose "a third pass whose rule is
  written before any run" and left the rule open.
- The judges read the oracle's items, which are hold-out text, so the two vendors see them (T5's residual, T19). The
  approver's choice 3 implies it; it is stated so that it is a decision made knowingly, not found later.
- The judge's cost per run is **not estimated** here (no script measured it, and figures come from a script): the
  spike measures it, and the real-agent spend waits for the approver's consent and ceiling (dl-022). No real-agent run
  and no spending took place in this step.
- No existing requirement row was amended: S5 uses the held-out mechanism of 1.70 to 1.72 as it stands. Seven rows are
  new (REQ-FMT-15, REQ-RUN-24, REQ-CLI-15, REQ-SCO-20, 21, 22, REQ-RES-13).

**`wingfoil` commands.** None run in this step (no Memory transition: the runner submits).

**Review round 1 (developer, 2026-12-22).** Each finding answered for its class:

- **B1** (the 122-character line): `npm run pre-review -- main` is runnable by a headless step; the earlier note that
  it was refused was wrong (the form `bash scripts/pre-review.sh` was what was refused). It reads the **committed**
  text, so it runs after the commit. Run three times; the markdown gate flagged two lines of the amendment's own list
  in experiment design (868, then 879), both reflowed. Now: markdown and prettier pass; `tsc` is red only in
  `scripts/exec-bits.mjs`, the known bug-058 on main.
- **S1** (amendment text against the diff): traceability 1.16 gains the rows it described: §1 Q-A1 and Q-A2, §3 T19
  and T20, and T5, T11 and T13 now name S5 and the judge; the F6.5 row lists `results.feature`, REQ-SCO-09 and
  REQ-RES-02, 06, 13. The amendment's text was rewritten line by line against `git diff`.
- **S2** (implementer not named): four tasks are filed after this one, not three: the spike, **S5's runner task**
  (REQ-RUN-24, REQ-SCO-21, REQ-FMT-15's oracle part), the judge's task and S5's content task (the approver's session).
  Named in plan-006's W23 row, rel-v0.4's W23 row (this checkout) and requirements 1.73.
- **S3** (T5 leak path): the calibration commits `result.json` (counts, ratios, ids; no item text) and the digest of
  `ratings.json`; `ratings.json` and the sample's judgments are held out (REQ-SCO-22, requirements 1.73).
- **S4** (unnamed file): the public part of a judgment is `score.json` (REQ-SCO-21); no separate file (REQ-SCO-20).
- **Nits**: M-A3 counts as M-K2 does; the calibration's sample names the arms of the campaign that will use it, and
  condition 4 says that no per-kind minimum is set beyond the overall one; T19 and REQ-RES-13 show each judge's M-A
  figures apart, the run's own vendor's marked; §6 has a one-line pointer to the judge's measured cost. Experiment
  design 1.17's list records the round.

**The approver's ruling after review round 2 (N-127, 2026-12-22).** Given in chat to the approver's session, which
wrote it here. It holds for round 3 and after.

- **The four should-fix stay.** (1) The calibration's sample stays in the hold-out whole: experiment design §4.8 and
  REQ-SCO-22 say so in one place (§4.8 cites REQ-SCO-22 instead of restating the split), and `result.json` holds ids
  and counts only. (2) Requirements 1.73's entry names every row traceability 1.16 adds or amends. (3) The two S5
  tasks are named apart wherever "S5's task" stood (REQ-FMT-15, REQ-RUN-24, REQ-SCO-21, traceability's F6.5 row and
  amendment), and the F6.5 row names all four of W23's next tasks. (4) REQ-SCO-21's `score.json` gains each judge's
  M-A1 and M-A2 counts and ratios, which REQ-RES-13 and T19 read.
- **The three nits are fixed** (the "always shares it" wording of T19 and REQ-RES-13; traceability §1's introduction;
  the "(v0.4, 1.16)" tags).
- **Review scope.** Round 3 reviews the fix diff of these points only, with the post-fix term search over every
  document the fix touches. A new finding of another class goes to a follow-up element, not to a should-fix of this
  task.

**The approver's ruling after review rounds 3 and 4 (N-128, 2026-12-22).** Given in chat to the approver's session,
which wrote it here. It holds for round 5 and after.

- **SF1 stays.** It is point (1) of N-127's ruling: experiment design §4.8 says only that REQ-SCO-22 fixes what is
  committed and held out, with no list of its own; requirements 1.73's entry cites REQ-SCO-22 instead of restating
  the split.
- **SF2 stays,** because the text it reads was added by the fix: REQ-SCO-20 (and §4.8) states what a judge's failed or
  incomplete call records, REQ-SCO-21 cites that state by name, and both acceptances name the case.
- **Nits N1 to N3 are fixed.**
- **Before the hand-over** the fix runs `bash scripts/pre-review.sh main` on the committed fix and hands over only
  when it is green; a refused call goes in these notes.
- **Review scope.** Round 5 reviews the fix diff of these points only. A new finding of another class goes to a
  follow-up element, not to a should-fix of this task; the two out-of-scope points of round 4 are such follow-ups.

**Review round 6 (reviewer, 2026-12-22).** Scope: the fix diff of `beb54aaf` only (round 5's B1 and N1). An
independent read-only agent re-reviewed it: B1's reflow is word for word the same text and every line it added is
within 120 characters; N1's wording ("differ, or on which either is unanswered"; disputed items include the
unanswered) agrees with the unanswered bullet above it, REQ-SCO-20, REQ-SCO-21 and REQ-RES-13, and the term search
over `docs/` for "third pass", "disputed" and "unanswered" found no contradiction. No blocker, no should-fix.

- **Nit, fixed:** experiment design §4.8, the third-pass bullet stopped short after "fails after one" (the rest of the
  paragraph was not reflowed); reflowed in `54f86941`, text unchanged. Nits only, so the review closes with no new
  round.
- **Follow-up candidate, not a finding:** §4.8's calibration bullet has the same cosmetic short line ("… The panel").
- **Checks**, run by the reviewer on the committed branch: `npm run pre-review -- main` markdown and prettier pass,
  eslint skipped (no source changed), `tsc` red only in `scripts/exec-bits.mjs` (bug-058, unchanged on this branch);
  docs, traceability and site-spec tests 13 files, 136 passed, and after the nit 12 files, 106 passed; full-suites
  passed (runner). `ionice` was refused in this headless step, so the checks ran under `nice -n 19` only.

**`wingfoil` commands (round 6).** None run (the runner submits).
