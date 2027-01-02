---
id: task-228-s6-s-spike-the-ceiling-of-a-plan-that-copies-the-requirements-the-planning-prompt-s-fit-and-a-run-s-cost-on-a-held-out-draft
type: task
title: "S6's spike: the ceiling of a plan that copies the requirements, the planning prompt's fit and a run's cost, on a held-out draft"
status: pending
release: v0.4
wave: W24
features: [F6.6]
acceptance: []
requirements: [REQ-SCO-23]
fixes: []
tags: ["spike","s6","v0.4"]
---

## Context

The next task of W24 after
[task-225](task-225-w24-s-specification-s6-plan-then-execute-its-question-hypotheses-requirements-and-acceptance.md)
(experiment design 1.27 §4.9, requirements 1.87), in the order of plan-006's W24 row: the spike, S6's runner task, S6's
content task. A planner may copy the requirements whole into its plan; every arm would then pass, and S6 would measure
nothing. Rule 5 of §4.9 wants this looked for first, before the scenario is built.

**It is built in the approver's session and stays `pending`**, as S5's spike did (task-210): its draft is held out, and
no runner role reaches the hold-out.

**What a run may cost**, from the stored scores on claude-sonnet-5-5 (M-K1, the five-step S1 and S3, 1.0 and 1.1): a
`baseline` run 0.23 to 0.39 EUR, a `wingfoil` run 0.47 to 0.72 EUR. S6 has four steps, but its first one writes a whole
plan, so these are an order of size and not an estimate (§6 leaves the figure to this spike).

**Done** means: the ceiling is read as reached or not, by the figures that rule 5 names; the planning prompt's fit and
a run's cost are written down; S6's runner task and content task can start from them.

## Acceptance criteria

1. **Characterization.** A draft of S6 is in the hold-out only: a seed, the requirements text, one planning prompt that
   holds it whole and names the three parts in order, one sentence repeated in the three executing prompts, at least
   two injected values for each part, drawn once from a random source, and one hidden suite for each part. The public
   tree and these notes name its items by id only (T5).
2. **Characterization.** Before any paid run, with no agent: the hidden suites fail on the seed and pass on a reference
   solution; a variant of the reference with one injected value wrong fails, for each value; no injected value is in
   the seed or in an executing prompt.
3. **Red-first.** A script, with unit tests on invented fixtures, reads a stored run and the requirements text, and
   prints the copy share and the injected values left out of the plan (by id), by the Terms of §4.9. It writes nothing,
   calls nothing, and never prints a requirement line or a value.
4. **Characterization.** The dry runs start only after the approver has read the draft and recorded consent and ceiling
   in these notes (dl-022). Proposed: three runs in the `baseline` arm, which rule 5 reads, and one in `wingfoil`, which
   shows that an arm with a process gets through four sessions and what it costs; 1 EUR of cap for each run, **4 EUR
   for them all**. Without the consent the task ends at criterion 3.
5. **Characterization.** The notes hold, for each run: the final hidden tests passed over the census, the copy share,
   the values left out, whether step 1 changed code (read by hand against the Terms), the executing steps with an
   empty patch, and the cost of step 1 apart from steps 2 to 4. They give the `baseline`'s pooled counts against 0.95.
6. **Characterization.** When the ceiling is reached, the notes say so, and the next version's `plan-size` limit (rule
   5) goes to the approver as a proposal. A second round of runs needs a new consent. No text of §4.9 is changed here.
7. **Checks.** `scripts/pre-review.sh main`, the docs and traceability tests, a search of the public tree for the
   draft's text, the CI green, an independent review (dl-020).

## Out of scope

The validator's refusals, `plan-only` and `plan-size` as checks, and the metrics in `score.json` (S6's runner task);
the final content, its page and its hypotheses' margins (S6's content task and the calibration); any other arm or model.

## Design

- **The draft's card** declares suites only, each scored after the steps that §4.9's rule 2 gives, and no `oracle.plan`:
  today's format has no such field, and the loader stays as it is. The card and the dry-run profile are on the branch.
- **The profile** copies the pins of S5's calibration (`s5-calibration.dry-run.yaml`): Claude Code 2.1.300 on
  claude-sonnet-5-5 at effort medium, WingFoil v0.3.2, policy v7, 1 EUR a run, so that costs compare.
- **The order of the runs:** one `baseline` run, read at once. A defect of the draft stops the spike there, before the
  other three are paid.
- **The script's rules** are the ones S6's runner task moves into the scorer, so its fixtures are written to be reused.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

**The draft (2027-01-01, the approver's session), criteria 1 and 2. No agent, no spend.** The draft of S6@1.0 is in the
hold-out (one local commit): a small seed with its own tests, the requirements text (63 lines), four prompts, eleven
injected values V1 to V11 (three in part 1, four in part 2, four in part 3) and one suite for each part. The approver
read it and accepted it as written on 2027-01-02, the planning prompt's silence below included.

- **The suites**, run as scoring runs them (the tsx loader, `--test-concurrency=1`) in a scratch directory:

  | Snapshot | part-1 | part-2 | part-3 |
  | --- | --- | --- | --- |
  | the seed | 0 / 11 | 0 / 13 | 0 / 11 |
  | the reference | 11 / 11 | 13 / 13 | 11 / 11 |

- **One value wrong at a time:** each of V1 to V11 fails at least the test named after it, and only suites that read
  it. One limit: V9 wrong by less than about 7 units is lost in a rounding and passes.
- **The prompts:** the planning prompt holds the requirements text whole; the three executing prompts are the same
  bytes and name no path. No injected value is in the seed or in an executing prompt.
- **The validator:** with a draft card, `bench scenario validate S6@1.0 --holdout <the hold-out>` finds it valid, the
  leak scan included. The card goes on this task's branch with the profile.
- **Corrected while it was written:** a test that the seed already passed is gone; a rule that no input could reach is
  gone from the requirements; four values easy to guess were drawn again.
- **For the approver to weigh:** the planning prompt says that each part is carried out later, on a request of its own.
  It does not say that the later sessions never see the requirements; the arms' manual already says that nothing
  carries over between requests. Saying it in the prompt would push every planner to copy more.
