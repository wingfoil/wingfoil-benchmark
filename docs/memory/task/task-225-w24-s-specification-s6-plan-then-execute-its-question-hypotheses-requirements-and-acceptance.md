---
id: task-225-w24-s-specification-s6-plan-then-execute-its-question-hypotheses-requirements-and-acceptance
type: task
title: "W24's specification: S6 plan then execute, its question, hypotheses, requirements and acceptance"
status: in-progress
release: v0.4
wave: W24
features: [F6.6]
acceptance: []
requirements: [REQ-ARC-03]
fixes: []
tags: ["specification","scenario","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md), Delivery order 3: each wave's specification first, then the scenario,
and S6 starts with a spike (high uncertainty). W23 is closed. W24 is "Planning": F6.6, S6 (plan, then execute the plan
in another session), under G-B Planning & Management, Q-B1 "Is the plan executable by a fresh session?". Its "Ends
with" is "category B covered". The external-benchmarks triage in plan-006 gives S6 no proposal.

**Decisions for the approver.** The approver chose all four on 2026-12-30:

1. **What the executor receives:** only the request to carry out the plan. The requirements are given to the planning
   session alone, so what the plan leaves in the repository is the only bridge. Not the requirements a second time:
   more realistic, but a poor plan would not show.
2. **The sessions:** one that plans and three that execute, so that the score also says whether the plan survives being
   picked up again. Not a single execution.
3. **The measure:** hidden tests on the result, and the cost. No judge of the plan's quality.
4. **The confidentiality:** a held-out scenario with a domain invented for the benchmark, as S4 (T5, T13).

**Done** means: the vision and the specification describe S6 well enough that the spike, then the scenario's own task,
can build it, cite its feature, requirements and acceptance, and write its oracle before any run.

## Acceptance criteria

<!-- Documentation: no code, so no red-first test; the docs and traceability tests are characterization. -->

1. `docs/01_vision/06_features.md`: F6.6 names its release (v0.4), wave (W24) and goal, as decisions 1 to 4 shape it.
2. `docs/01_vision/09_experiment-design.md`, with a version entry:
   - S6 under G-B, with Q-B1 and its metrics: the downstream pass rate and the cost, the planning session's cost apart
     from the executions';
   - the rules that the Design below asks it to settle;
   - S6's hypotheses, written before any run (T1), numbered when the scenario is calibrated, with what would refute
     each and where another harness may win (Spec Kit's strength, `06_features.md`);
   - the threats it answers or adds (T1, T5, T13, and the ceiling: a planner that copies the requirements whole).
3. `docs/02_specification/requirements.md`, an amendment: the requirements S6 needs and the format lacks, each with its
   acceptance scenario or test named for the task that implements it; `traceability.md` with them. If the format
   already covers S6, the amendment says so and by which requirements.
4. plan-006's wave table and [rel-v0.4](../release/rel-v0.4.md)'s W24 row agree with the specification. The spike and
   the scenario task are named as the wave's next tasks, filed after this task's done. The spike's spending waits for
   the approver's consent and ceiling (dl-022).
5. Checks: `scripts/pre-review.sh main`, the docs and traceability tests at low priority; an independent review
   (dl-020).

## Classification of the acceptance criteria

All five are **characterization**, none red-first: the task changes documents and no behaviour. Criteria 1 to 4 are
held by the docs and traceability tests, which must stay green; criterion 5 is the pre-review script and the
independent review.

## Design

Documentation only, in the order of the acceptance criteria, as task-207 did for W23. Each document takes the next free
version when the build reads it. S6's seed, prompts and oracle are built by the scenario task, described here by their
role and never published (T5). No real-agent run and no spending.

The four decisions leave these points open. The specification settles each one, with its reason:

- **Where the plan lives.** The prompts must be the same in every arm (parity), so they name no file and no tool's
  command beyond what the arms' step protocol already allows. What a session finds is what the arm left in the
  repository.
- **How the work is split in three.** If the plan chose its own parts, a hidden test after each execution could not know
  what to expect. Either the planning prompt fixes three deliverables and their order, or only the last state is scored
  with progress reported. The first gives a score per session, the second leaves more of the planning to the agent.
- **A planner that starts to build.** Code written in the planning session would carry the requirements over by another
  way than the plan. The rule says whether that is allowed, how it is detected in the step's patch, and how such a run
  is reported.
- **What makes a plan insufficient.** Requirements that an executor cannot guess from the seed or from common sense, or
  the score would not depend on the plan.
- **The ceiling.** A planner may copy the requirements whole into its plan, and every arm would then pass. The spike
  looks for this first; the specification says what is changed if it happens, before any campaign.
- **An executor that finds no plan.** It is a result of the arm, not a failed run: the rule says how it is scored.
- **The arms.** Every arm of the reference campaign. `baseline-log` stays out
  ([dl-039](../decision-log/dl-039-a-baseline-log-control-arm-the-verbatim-log-of-earlier-sessions-with-no-process.md)
  names S2, S3 and S4): its record keeps the prompts whole and would hand the requirements to the executors.

## Execution notes

**Build, 2026-12-31** (documents only; no code, no figure and no real-agent run, so no script output is quoted).

- **Versions taken.** task-224 (in review, not merged) holds requirements 1.86, experiment design 1.26 (entry 30) and
  traceability 1.26, so this task takes requirements 1.87, experiment design 1.27 (entry 31), traceability 1.27 and
  features 1.13. The headers will conflict with task-224's at the merge and keep the higher number.
- **Criterion 1.** `06_features.md` 1.13: F6.6 names v0.4, W24, G-B and the four choices; entry 18.
- **Criterion 2.** `09_experiment-design.md` 1.27: §1's G-B row, the new §4.9 (shape, seven rules with reasons, M-B1 to
  M-B3, hypotheses S6-a to S6-d with S6-b as Spec Kit's ground, the spike), T21 (the ceiling and a planner that builds),
  T5 and T13 naming S6, §6's line, entry 31. The ceiling's figure, 0.95 of the baseline's final M-B1, and its remedy,
  a stated size limit checked by script, are written before the spike reads it.
- **Criterion 3.** `requirements.md` 1.87: the format already covers the steps, the per-part suites (`after_steps`), the
  hold-out and the per-step cost and patch. It lacks and gets REQ-FMT-16, REQ-SCO-23 and REQ-RES-14 as new rows and
  REQ-SCO-06's `plan-only` and `plan-size` kinds as an amendment, each with its feature file, named for S6's runner task.
  `traceability.md` 1.27 gains Q-B1, F6.6 and T21, and T5 and T13 are amended. No REQ-RUN row changes.
- **Criterion 4.** plan-006's and rel-v0.4's W24 rows name task-225 and the three tasks filed after it: the spike (its
  spending waits for the approver's consent and ceiling, dl-022), S6's runner task and S6's content task.
- **Review round 1 (2026-12-31).** Class: an operand that checks and metrics read but no rule defines. Structural fix:
  experiment design 1.27 §4.9 gains one **Terms** list (the plan's text, a requirement line and when it is found, the
  copy share, a part's injected values, a code change, survival, the ceiling's aggregate as pooled counts), and the
  REQ rows cite it. The plan's text no longer depends on a place (blocker 1); `plan-only` counts deleted files and code
  outside the seed's directories; REQ-FMT-16 asks at least two injected values per part and names the hold-out file;
  S6-c measures part 1's suite after steps 2 and 4 with a variance criterion; the rows of REQ-SCO-23 and REQ-RES-14
  state or cite the amendment; the traceability rows gain REQ-FMT-08, REQ-SCO-02 and REQ-SCO-08; rule 6 says its proxy
  under-counts; the amendment says the every-step binding does not apply to S6. Docs tests 11 files, 101 green.
- **Points the approver may rule on.** Rule 2 fixes the three parts in the planning prompt (a score per session) and not
  a free split. Rule 3 reports a planner that builds apart and never stops the run. Both follow the Design's reasons.


**Ruling on review 2 (N-157, 2026-12-31): proposed in the approver's session on 2027-01-01, in force once the approver
resumes the line.** Review 1's findings are resolved. This ruling settles review 2's and closes the task's scope. Each
term below is written once, in experiment design 1.27 §4.9's Terms, and the REQ rows and Amendment 1.87 cite it.

1. **N1: the requirements text is a file.** The held-out requirements are `oracle/requirements.md`, covered by the
   `oracle` digest as `oracle/injected.yaml` is. The planning prompt holds that file's text whole, beside its framing
   (a plan, no code, the three parts). The copy share's denominator is the file's requirement lines, never the prompt's.
   The validator refuses a version whose planning prompt does not hold the text (REQ-FMT-16).
2. **N2: the arm's own places, by script.** "The arm's own records" becomes **the arm's own directories**: a directory
   that holds a file the arm's stored `setup/diff.patch` adds and that does not exist in the seed, with everything under
   it. A file there is no code change, whatever its extension. `plan.code_paths` always counts, in every arm. The rule
   names no harness (T3). Outside these directories, a file with a `plan.code_extensions` extension is a code change
   when it is added, changed, deleted or renamed, which settles the nit on changed files too.
3. **N3: the plan's text includes the commit messages.** It is the lines step 1 added to files outside
   `plan.code_paths`, less the setup's template lines, and the messages of the step's commits (`commits.json`,
   REQ-RUN-05), as content checks v2 read both. What else a session may leave, such as a git-ignored file or another
   branch, is not read: a limit stated in §4.9 and on the method page. Rule 1 cites the term and does not restate it.
4. **N4: each hypothesis has a stored figure.** `aggregate.json` stores, per run and with `n`: M-B1 per execution and
   final (S6-a, S6-b); part 1's passed count and census after step 2 and after step 4, and the fall between the two
   (S6-c); M-B2, M-B3 and the cost per passed hidden test (S6-d). REQ-RES-14's page shows each of them. REQ-SCO-23 and
   REQ-RES-14 say so.
5. **The nits.** A requirement line is found within one file or one commit message, never across two, so no order of
   files matters. A path in an executing prompt is a `/` or a `\`, or a match of
   `[A-Za-z0-9_-]+\.[A-Za-z][A-Za-z0-9]{0,5}\b`; a false refusal is reworded by the author. The template lines are the
   lines the setup added. Terms cites `oracle/injected.yaml`. REQ-RES-14's row says "the count of". Entry 31 lists
   §4.9 before its Terms, Amendment 1.87 gains a note on the review rounds, and the lines this task added are wrapped
   to 120.
6. **The branch already holds `main`** (task-224's 1.86 and 1.26), merged in the approver's session on 2027-01-01. The
   versions stay 1.87 and 1.27.
7. **The next review** reads the change against points 1 to 5. It rejects for a blocker, for a point not met, or for a
   defect that makes a score or a published statement wrong. Anything else it finds is listed in these notes for the
   approver to read at the gate, and does not open another round: S6's runner task can still refine a term by an
   amendment before any run.

**Build, review round 2 (2027-01-01).** Class: an operand that a Terms entry reads and no rule defines. Structural
fix: every operand inside a Terms entry is itself a Terms entry. Experiment design 1.27 §4.9 Terms now holds the
requirements text (`oracle/requirements.md`, under the `oracle` digest; the validator refuses a planning prompt that
lacks it), the setup's template lines (the lines the setup added), the arm's own directories (by the stored setup
patch), the plan's text over both stored channels (added lines and commit messages, with the limit for what else a
session may leave), a requirement line found within one file or one message, a code change (changed files counted, the
arm's own directories exempt, `plan.code_paths` always counted), a path (exact form) and survival (counts and fall).
Rule 1 cites the term. A line under the metrics names each hypothesis's stored figure; REQ-SCO-23 stores and
REQ-RES-14 shows them. The nits are done, Amendment 1.87 has a review-rounds note, entry 31 lists §4.9 before its
Terms, and the lines this task added are within 120. The docs tests pass (11 files, 101).

**Build, review round 3 (2027-01-01).** Class: a Terms definition whose qualifier can attach to two nouns. Structural
fix: each Terms entry is a predicate over one noun. "An own directory of the arm" is a directory that does not exist in
the seed and directly holds a file the setup adds, with everything under it; the repository root and an ancestor are
never one, so a new `CLAUDE.md` at the root exempts nothing. The code-change entry is a file under `plan.code_paths`, or
with a code extension in no own directory, so a seed directory and a new directory that is not an own directory both
count; REQ-SCO-06 carries the same wording. "The template lines" and "a template line of a step" are two entries. Every
statement §4.9 says is shown has a clause in REQ-RES-14 (numbered 1 to 8): the plan's-text limit on the method page, the
copy share and the `plan-only` outcome per run, the empty-step proxy's under-count, each run's rate beside the ceiling's
pooled figure. REQ-SCO-23 says "after step 2 and after step 4" as Terms does. The lines over 120 are wrapped
(traceability 1.27, requirements 1.87). Docs tests 11 files, 101 green; 30 files, 256 with the site method statements
and the scripts.

Nothing else is added to the task.

**Ruling on review 4 (N-158, 2027-01-01): proposed in the approver's session, in force once the approver resumes the
line.** The ruling of N-157 stands, and review 4 found everything else in it met. What is left is wording, so the text
is given here and is copied as it stands. Nothing else in the branch changes.

1. **Experiment design §4.9, "An own directory of the arm"** becomes: "is a directory that does not exist in the seed
   and that directly holds a file the arm's stored `setup/diff.patch` adds, with everything under it. A directory of the
   seed is never one, the repository root included. A new directory that directly holds no such file is not one by
   itself, also when it is the ancestor of one. Nothing in an own directory is a code change, whatever its extension,
   except under `plan.code_paths` (a path there always counts, in every arm). No harness is named (T3)." So
   `.claude/` with a setup's `settings.json` and a setup's `commands/x.md` is an own directory, whole.
2. **REQ-SCO-06 in Amendment 1.87 cites and does not restate.** Its two parentheses become "(§4.9 Terms, a code change)"
   and "(§4.9 Terms; the check names no file)".
3. **REQ-FMT-16 in Amendment 1.87:** "the extensions that make a file code wherever it lies" becomes "the extensions
   that the term 'a code change' reads, §4.9".
4. **Experiment design §4.9, "The requirements text":** "Every denominator below is this file's, never the prompt's"
   becomes "The copy share's denominator is this file's, never the prompt's", since M-B1 and survival divide by a
   census.
5. **Lines.** The REQ-FMT-16 line over 120 characters is wrapped, and the paragraphs of §4.9 rule 5, entry 31 and
   REQ-SCO-06 that a rewrap left with short lines are filled. Amendment 1.87's note gains one sentence on round 4.
6. **The next review** checks that points 1 to 5 are in the text, and that the docs tests and the CI are green. It
   rejects only when one of them is not. Any other finding, whatever its weight, is listed in these notes for the
   approver to read at the gate: no run exists yet, and S6's runner task writes each term's test and can amend the term
   before one does.

Nothing else is added to the task.

**Ruling on review 6 (N-159, 2027-01-01): proposed in the approver's session, in force once the approver resumes the
line.** Review 6 found the meaning of every point of N-158 in the text, and two matters of form left. Both are fixed in
the approver's session, on the branch, at bff31b7d: REQ-FMT-16 has the quotation marks of point 3, and the paragraphs of
§4.9 rule 5, entry 31, REQ-FMT-16, REQ-SCO-06 and REQ-SCO-23 are filled. No word of the specification changed.

1. **The start step changes no document.** It submits the task as it is.
2. **The next review** reads bff31b7d's diff, which the reviewer did not write, and checks that the docs tests and the CI are
   green. It rejects only for a red test or a red CI, or when that diff changes the meaning of the specification. A
   matter of form (a line's length, a break, a quotation mark) never opens another round. Any other finding is listed in
   these notes for the approver to read at the gate.

**Review round 7 (2027-01-01, independent reviewer, read-only), against N-159 point 2.** Accepted.

- **bff31b7d's diff.** `git show bff31b7d --word-diff=porcelain` shows one word-level change in 32 insertions and 33
  deletions over `09_experiment-design.md` and `requirements.md`: the quotation marks around "a code change" in
  REQ-FMT-16. Every other line is a reflow. The meaning of the specification is unchanged.
- **Docs tests.** `npm run test -- test/unit/docs --maxWorkers=2 --coverage.enabled=false`: 11 files, 101 passed. The
  sandbox refused the `nice -n 19 ionice -c3` wrapper, so they ran without it.
- **CI.** The runner's live check `full-suites` passed. `gh run list` for the branch returns no run: the branch is not
  pushed, and this step does not push.
- **wingfoil commands, declared vs observed.** `wingfoil workflow next plan-006-release-v0.4`, declared to list the
  ready steps: it listed this review step, role reviewer, action `memory.submit`, evidence missing `state`, as declared.
- **For the approver at the gate (opens no round).** Both documents still hold lines over 120 characters (77 and 186,
  mostly table rows that predate this task). That is form, not meaning (N-159 point 2).
