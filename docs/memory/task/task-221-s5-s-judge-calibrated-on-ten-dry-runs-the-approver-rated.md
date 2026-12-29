---
id: task-221-s5-s-judge-calibrated-on-ten-dry-runs-the-approver-rated
type: task
title: "S5's judge calibrated on ten dry runs the approver rated"
status: in-progress
release: v0.4
wave: W23
features: [F4.6, F6.5]
acceptance: []
requirements: [REQ-SCO-20, REQ-SCO-22, REQ-CLI-15, REQ-NFR-06]
fixes: []
tags: ["judge","calibration","s5","spending","v0.4"]
depends_on:
  - task-218-approver-policy-v7-the-questions-sent-with-an-approval-request-are-answered-from-the-answers-file
  - task-220-the-calibration-s-sample-takes-dry-runs-and-the-panel-judges-the-reference-specification
  - task-222-a-judge-s-panel-may-hold-two-models-of-one-vendor-and-the-results-say-so
---

## Context

No judged figure enters a campaign before the panel agrees with the approver's own ratings (experiment design §4.8,
REQ-SCO-22). task-217 built the judges' clients and task-220 the commands; nothing has called a judge yet. This task
makes that calibration for `S5@1.0` and judge version `j1`, and measures a judgment's real cost, which task-210 could
only estimate. It is W23's last task. The release's calibration phase (plan-006, step 3) stays apart.

It reads the hold-out and spends, so it is done in the approver's session, never on the runner's line (dl-048,
dl-022). **Done** means: `calibration/S5/1.0/j1/result.json` is committed, `passed` or `failed`, and the measured cost
is recorded.

**The spending this task asks consent for.** The approver's `pending → backlog` approval is the consent (dl-022);
before it there is no paid call and no run.

| Item | Runs or calls | Models | Ceiling |
|---|---|---|---|
| Dry runs of `S5@1.0`, policy v7 | 10: `baseline` 3, `baseline-docs` 3, `wingfoil` 4 | claude-sonnet-5-5, effort medium | 5 € in all, 1 € a run; on the subscription |
| Judgments | 11: the reference and 10 outputs | claude-opus-5-6 and claude-sonnet-5-6; third pass claude-fable-5-2 | 10 €, billed by Anthropic |

The arms are the ones S5's hypotheses compare. A campaign with another arm needs at least one output of that arm in a
sample, and one that evaluates a judge's model cannot use this panel. All three judges are Anthropic's, because no
OpenAI key can be created now (task-222): the figures say so, and do not compare runs of different vendors' models.

## Acceptance criteria

1. **The reference first** (T20). `sample.yaml` is committed with the models, the ceiling, the rate and this task, and
   no run. `bench judge reference S5@1.0 j1` finds every requirement covered. If it does not, the task stops there and
   the approver decides; an ambiguity it does not flag is named for the approver to read.
2. **The dry runs.** 10 completed runs from one committed profile with approver policy v7, in the numbers above, each
   with its ledger line and each listed in `sample.yaml`. A run that fails is recorded, never dropped silently.
3. **The ratings.** The approver rates every item of every output, with no judge's verdict on it made yet. The rating
   sheets and `ratings.json` stay in the hold-out; the SHA-256 is committed in `ratings.sha256` before criterion 4. At
   least 100 pairs, with at least 15 on each side: with fewer, more dry runs are made within the 5 €, and past that
   the approver is asked.
4. **The judgments.** `bench judge sample S5@1.0 j1` judges the listed runs, under the one ceiling it shares with
   criterion 1.
5. **The result.** `bench judge calibrate S5@1.0 j1` writes `result.json`, committed whatever it says. A `failed`
   panel is not used, and no threshold, rating or sample is changed after the verdicts are read: another attempt is a
   new judge version on a fresh sample, in a task of its own.
6. **The measures.** The real cost per judgment and the judges' tokens replace the estimate in experiment design §4.8
   and §6, by an amendment.
7. **Checks.** Nothing held out is printed or committed in this repository: ids and figures only. No key is read,
   printed or committed. `scripts/pre-review.sh main`, the CI green before the review, an independent review (dl-020).

## Out of scope

Any campaign, any change to the judges' prompt, items or thresholds, S5's hypotheses' margins, and the release's
calibration phase.

## Execution notes

**The plan, confirmed by the approver in chat on 2026-12-28:** the arms, the runs' model, the panel and the two
ceilings. The confirmation registers the task; it is not the consent to spend.

**The panel changed (2026-12-29).** The panel confirmed and approved was claude-opus-5-6 and gpt-6.2-sol, third pass
gpt-6.3-astra. The approver cannot create an OpenAI key now and chose Anthropic's models only. The new models have the
same list prices, so the estimate and the ceilings stay. The approver's amendment of this task is the consent for the
new panel; no call was made under the first one.

## Execution notes

- **The reference, judged first (2026-12-29):** 14 of 14 requirements covered, 9 of 9 ambiguities flagged, no
  disagreement, no third pass; 0.0857 EUR in 2 calls, against an upper bound of 4.5883 EUR printed before the calls.
- **The ten dry runs (2026-12-29):** `dry-runs/267` to `276` with `campaigns/s5-calibration.dry-run.yaml`, one after
  another; ten completed, none failed, 2.4465 EUR in all of the 5 EUR (0.0987 to 0.3771 EUR a run). Three runs asked
  no question (270, 273, 274). They are repetitions of the same arms, so the ledger's lines leave out the
  "superseded by" that `scripts/ledger-lines.mjs` writes for a dry run followed by one of the same arm.
- **The approver's sheet:** one page in the hold-out, the ten specifications in a random order with no arm and no
  verdict of a judge shown. No run is judged before `ratings.sha256` is committed: `bench judge sample` refuses, tried
  with `--dry`.
- **The first sheet left out some messages (2026-12-29).** It showed the interventions of kind `question` only, while a
  judge also reads the approval requests that put questions (`questionsOf`, `src/cli/judge-readers.ts`). Four
  specifications (`dry-runs/269`, 272, 275 and 276) were rated without them. Found before any rating was frozen and
  before any judge read a run. A second sheet showed those four with every message and the approver looked at their 36
  ambiguity votes again: 14 changed, all from no to yes. Both sets of votes are in the hold-out.
- **Three more dry runs (2026-12-29, the approver in chat).** The votes were 216 yes and 14 no, one no short of the 15
  criterion 3 asks. Three runs were added, one an arm so that no arm is chosen by its votes: `dry-runs/277`
  (`baseline`), 278 (`baseline-docs`) and 279 (`wingfoil`), same profile, all completed, 0.7029 EUR; 3.1493 EUR in all
  of the 5 EUR. The 230 votes stay as they are; the approver rates the three on a sheet of their own. The sample is
  now 13 runs.
- **The ratings, frozen (2026-12-29):** 299 pairs of 13 runs, 279 yes and 20 no; the 182 requirement pairs are all
  yes, the 20 no are ambiguities. `ratings.sha256` is committed before any judge reads a run of the sample.
- **The judgments (2026-12-29):** 13 of 13 runs judged, 26 calls, no repeat, no third pass; 1.9052 EUR, 1.9909 EUR
  with the reference, of the 10 EUR. `dry-runs/275` is marked `leaked`: the harness's name is in the judge's input.
  Its verdicts count, marked (§4.8).
- **The result: `j1` passed.** Settled agreement 0.9866 (0.85 asked), kappa 0.8876 (0.60), each judge 0.9866 (0.80);
  requirements 1.0000 over 182 pairs, ambiguities 0.9658 over 117. The four disagreements: 268 and 275 on `Gap4`, 276
  on `Gap9` (the judges flagged, the approver did not), 276 on `Gap8` (the reverse).
- **What the pass does not show:**
  - every requirement was rated covered, so the judges' recognition of a missing requirement is not tested;
  - the two judges gave the same verdict on all 299 pairs. They are one vendor's, so the second adds no independent
    check here (T19), and the approver's ratings are the only outside one;
  - the third pass never ran, in the reference or in the sample;
  - only 20 pairs are a no, so kappa rests on few of them.
- **The approver's remark on the method**, for a later version of the oracle or of the judge: the rating separates
  poorly an ambiguity left open from one the author settled with the client and did not document as such. Nothing is
  changed here (criterion 5).
- **The measures (criterion 6):** experiment design 1.25, §4.8 and §6.
- **`result.json` is kept as the command writes it**, on one line: `.prettierignore` names the calibrations' records.

### Review round 1 (2026-12-29, an independent read-only agent at e8922326): no blocker, 3 should-fix, 5 nits

It recomputed the figures from the stored records and found them right. All eight points are taken:

- **The second look touched one arm only.** The four runs rated again are the first four of `wingfoil`: the only arm
  where an approval request held questions the answers file answered. The page showed the first votes already selected
  and marked the added messages, so it was not a blind second rating. Of the 14 changed votes 13 equal the verdicts
  the judges gave later. The same judgments against each set of votes:

  | Votes | Pairs | Settled agreement | Kappa | Ambiguities |
  |---|---|---|---|---|
  | the first votes of the ten runs | 230 | 0.9304 | 0.5685 | 0.8222 |
  | the first votes, and the three added runs | 299 | 0.9465 | 0.6660 | 0.8632 |
  | the final ratings, frozen before the judges | 299 | 0.9866 | 0.8876 | 0.9658 |

  (`python3 -I <hold-out>/calibration/S5/1.0/j1/sheet/figures.py` prints these figures and those below.)

  On the 13 runs the thresholds hold with either set, but the three runs were added only because the second look left
  14 no. With the first votes (28 no) the sample would have stayed at ten runs, and the panel would have failed on
  kappa and on the ambiguities. **The pass therefore depends on the second look**, which was made before any rating was
  frozen and before any judge read a run.
- **The disagreements by arm**, on the ambiguities: `baseline` 0 of 36, `baseline-docs` 1 of 36, `wingfoil` 3 of 45.
- **M-A1 did not separate the arms:** all 14 requirements are covered in all 13 runs. M-A2 varied, as the panel
  judged: 7 to 8 of 9 in `baseline`, 8 to 9 in `baseline-docs`, 5 to 8 in `wingfoil`. S5's specification (K6) says so,
  as an observation on dry runs.
- **The rating was not wholly blind:** 275's text holds the harness's name, which the approver could read as the judges
  did.
- **The approver knew that one no was missing** when rating the three added runs, and the page shows the running
  totals. The three gave 6 no.
- **13 runs and 14 judgments**, the reference included, where the table above says 10 and 11: the added runs are
  criterion 3's, and both ceilings are unchanged and held.
- **The other corrections:** features 1.12 names the calibration, not the spike, as the source of the judge's cost;
  the profile's comment counts 13 runs; the design says the cost is tokens at list prices.

### Review round 2 (2026-12-29, the same agent on `e8922326..7622149f`): one should-fix, two nits

Round 1's eight points are resolved. The should-fix: the figures above and amendment 1.25's averages had no script
beside them. They come from `python3 -I <hold-out>/calibration/S5/1.0/j1/sheet/figures.py`, which reads the votes, the
ratings and the judgments and prints ids and figures only; its output equals what is written here and in 1.25. The two
nits (long comment lines, uneven wrapping) are fixed.

### Review round 3 (2026-12-29): the same agent on the last fix, then a fresh one on `e8922326..95f26a9b`

The same agent found nothing in the content, and noted that the directive asks a fresh reviewer for a fix's diff. A
fresh read-only agent then read all the fixes: no blocker, one should-fix, three nits, all taken. The should-fix: round
1's paragraph said that the pass does not rest on the correction of the votes. It does, and the paragraph now says so,
with the two conditions the first votes would have failed. The nits: those conditions named, the script's command
beside its figures, and whose verdicts the M-A2 ranges are.

**The last fix, read by another fresh agent (`95f26a9b..b833f992`): approve**, no finding. `bash scripts/pre-review.sh
main` is green at b833f992.

**CI (2026-12-29):** green at b833f992, run 52561773917, both jobs (the full suites and docker). The commits after it
touch only this file.
