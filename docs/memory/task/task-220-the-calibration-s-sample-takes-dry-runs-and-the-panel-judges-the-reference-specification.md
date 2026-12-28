---
id: task-220-the-calibration-s-sample-takes-dry-runs-and-the-panel-judges-the-reference-specification
type: task
title: "The calibration's sample takes dry runs, and the panel judges the reference specification"
status: in-progress
release: v0.4
wave: W23
features: [F4.6]
acceptance: [scenarios.feature]
requirements: [REQ-CLI-15, REQ-SCO-20, REQ-SCO-22, REQ-RES-06]
fixes: []
tags: ["judge","calibration","s5","v0.4"]
depends_on:
  - task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
  - task-217-the-judge-s-real-clients-one-per-vendor-its-prompt-its-priced-usage-and-its-credentials
---

## Context

Found on 2026-12-27 while estimating S5's calibration (REQ-SCO-22). Three things the calibration needs are missing:

- Experiment design §4.8 takes the sample's outputs from S5's dry runs, but `sample.yaml` accepts only a campaign's
  execution (`<campaign-id>/<n>`, `src/scoring/sample.ts`), so `bench judge sample` can judge none of them.
- T20 has the panel judge the author's reference specification before the version is frozen and before any run of the
  calibration (S5's page, §10). No command does it.
- Dry run 266 is recorded as `S5@1.0`, as the next ones will be, but it ran the draft. Nothing compares the hold-out
  digests a run recorded with the card's, so a sample could mix outputs of two contents.

W23, after task-219. It reads the hold-out, so it is built in the approver's session, never on the runner's line
(dl-048), and stays `pending` until then. **Done** means: the calibration can be made with the commands as they are.
The task itself makes no paid call.

## Acceptance criteria

1. Red first: `sample.yaml` accepts `dry-runs/<n>` as an execution beside `<campaign-id>/<n>`. `bench judge sample`
   judges such a run from its private copy, and `bench judge calibrate` pairs its judgment with the ratings.
2. Red first: a run whose recorded hold-out digests differ from the card's is refused before any call, naming the run.
3. Red first: `bench judge reference <id>@<version> <judge-version> [--holdout <path>] [--allow-spending] [--dry]`
   judges the hold-out's reference specification with the panel, third pass, prompt and items of a run's judgment, no
   questions, under the guards, the consent and the one ceiling of the judge version's sample.
   - It passes when every requirement is settled covered, and exits non-zero otherwise. It blocks no other command
     (the approver's choice, 2026-12-27): what to correct is the approver's decision.
   - It prints ids, kinds and counts only. The judgment, with its reasons, is written to the hold-out alone, outside
     `judgments/`, so that `bench judge calibrate` never reads it.
   - What it spent counts against the ceiling of `bench judge sample`, and the reverse; its ledger line is written.
4. Red first: a `sample.yaml` with the models, the ceiling, the rate and the element but no run is valid, since the
   reference is judged before the dry runs exist. `bench judge sample` and `bench judge calibrate` refuse it, saying
   that the sample lists no run.
5. Documents: amendment 1.84 of the requirements, `scenarios.feature`, the README's commands and variables, and S5's
   page §10, which lists the calibration's steps in order: the reference, the dry runs, the ratings and their digest,
   the sample's judgments, the result. The experiment design changes only if its text no longer holds.
6. Checks: `scripts/pre-review.sh main`, the CI green before the review, an independent review (dl-020) that also reads
   the change for held-out text in what is printed or committed.

## Out of scope

The dry runs, any real call of a judge, the choice of the models and the ceiling: they belong to the calibration's own
task, which records the approver's consent (dl-022).

## Design

Confirmed by the approver in chat on 2026-12-28, the three decisions at the end included.

**1. Dry runs in the sample** (`src/scoring/sample.ts`). `execution` is `<campaign-id>/<n>` or `dry-runs/<n>`. Nothing
else changes: a dry run's private copy has the layout of a campaign's run (REQ-RES-06), and a judgment's file name takes
the execution with `~` for `/`, as today.

**2. One content for every judgment** (`src/cli/judge-readers.ts`). Before a plan is returned, for a version held out in
full:

- the hold-out's `inputs` and `oracle` digests, recomputed, must be the card's (the check `bench score` makes, moved to
  a module both use);
- the `holdout_digest` that a run's `run.json` records must be the card's; a run that records none is refused too. The
  refusal names the run and the part that differs. So dry run 266, made on the draft, is in no sample.

**3. `bench judge reference <id>@<version> <judge-version>`** (`src/cli/judge-reference.ts`, new).

- The document is `<holdout>/reference/<id>/<version>/<judged_file>`; the items are the oracle's; there are no
  questions, so a counting ambiguity is judged on the document alone. It must be a regular file, never reached through a
  link.
- It goes through `judgeRuns`, so the guards, the ceiling, the progress file, the interrupt and the ledger line are
  those of `bench judge sample`. The ratings' digest is not asked for: the reference is judged before the ratings exist.
- The judgment is written to `<holdout>/calibration/<id>/<version>/<judge-version>/reference/judgment.json` (`-2`, `-3`
  for the next ones), with the SHA-256 of the reference and the oracle's digest beside the judgment's own fields.
- `bench judge sample` and `bench judge reference` both count `judgments/` and `reference/` against the one ceiling.
- It prints each kind's counts and the ids that are not positive, and exits 0 only when every requirement is settled
  covered; an unsettled one is not.

**4. A sample with no run.** `runs` may be empty (the key stays required). `bench judge sample` and `bench judge
calibrate` refuse it; `calibrate`, which did not read `sample.yaml`, now does, and refuses a missing one as the gate
already would.

**Decisions**

- An ambiguity the reference does not flag is printed and does not fail the command: T20 asks for the requirements.
- A second launch with the same reference, oracle and models makes no call and prints the stored outcome again. When one
  of them changed it makes a new judgment and keeps the one before.
- The check of the hold-out's digests is added to `bench judge`, `judge sample` and `judge reference`: S5's page (§10)
  says that the judge's commands make it, and none did.

## Execution notes

**Build (the approver's session, 2026-12-28).** Red first: the 14 tests of `test/acceptance/judge-reference.test.ts`
failed before the code, and pass after it.

- **Criteria 1 to 4**: as the design says. The command line of `judge sample` and `judge reference` is read by one
  function (`calibrationArguments`), and the check of the hold-out's digests by one with `bench score`
  (`src/cli/held-out-digests.ts`).
- **Tried on the real S5, with `--dry` and no call**, from a `sample.yaml` that is not committed: the reference has 23
  items, all with an input, and up to 6 calls; an empty sample is refused; dry run 266 is refused, naming both digests.
- **Two tests changed besides the new ones**: `judge-cli.test.ts` gives its calibration a `sample.yaml`, which
  `calibrate` now reads, and `requirement-rows.test.ts` runs the new command without each of its variables.
- **Criterion 5**: requirements 1.84, traceability 1.24, `scenarios.feature`, the README and S5's page §10. The
  experiment design is unchanged: its §4.8 takes the outputs "from S5's spike and dry runs, each rated against the same
  oracle", and the spike's run had another oracle, so the check applies that sentence.
- **Criterion 6**: `bash scripts/pre-review.sh main`, run on the committed branch. No paid call was made.

**Review round 1 (independent, at d7dd505a): changes needed**, no blocker, 4 should-fix, 7 nits. All fixed, tests first:

- **S1**: a stored judgment of the reference stood after the card made an ambiguity a requirement, since no digest of
  the hold-out covers the card. It is given again only when its items, by kind, are the ones the card asks for.
- **S2**: the pre-review was red on two long lines. It had been run before the commit, and its markdown stage reads the
  committed diff: it is now run after.
- **S3**: tests for the guards whose mutants survived: the oracle's change, the `inputs` digest, a ledger line that
  cannot be written, the `.progress` file's place, the leak scan, and a missing `sample.yaml`.
- **S4**: `calibrate` also refuses a judgment of a run the sample does not list and a listed run with no judgment. No
  criterion asked for it: it is in 1.84.
- **Nits**: the panel's order does not make a new judgment; `--dry` needs no client; the reference is hashed as bytes;
  the README's warning covers the shared ceiling, and says that an unflagged ambiguity does not fail; long comment
  lines.
- **Left as designed**: an `unsettled` outcome is given again too, until the reference, the oracle or a model changes
  (1.84 says so).

**Review round 2 (independent, the fix's diff at c74ff1fc): approve**, with 5 nits, all taken: a test that `--dry` needs
no client, two long comments, a test group's name, what to do about a judgment of a run no longer listed, and 1.84's
wording on a judged run without ratings. `bash scripts/pre-review.sh main` was green at c74ff1fc.

**CI (2026-12-28):** green at dcc0d33a, run 52282283706, both jobs (the full suites and docker), and
`bash scripts/pre-review.sh main` green at the same commit. The commits after it touch only this file.
