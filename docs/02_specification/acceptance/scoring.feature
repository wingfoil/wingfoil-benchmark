# Acceptance — Scoring (v0.1)
# Traces to: F4.1–F4.5, F4.7, F4.8 · J2 steps 5–6 · experiment design §4 (M-Q*, M-D*, M-K*, M-F*, M-E1, M-R*)
# · F4.9 (v0.3, task-150: M-V1–M-V3)
# Version: 1.1 · Status: Approved (1.0, 2026-09-22); 1.1 (v0.4, task-175, 2026-11-30): the cost by component (@F4.3)

Feature: Scoring runs with defined, reproducible metrics
  As the WingFoil maintainer
  I want every metric computed outside the container, from the per-step snapshots, as defined in the experiment design
  So that the numbers mean the same thing in every arm and every campaign

  Background:
    Given a completed run with one committed snapshot per step

  @F4.1
  Scenario: Hidden tests run outside the container on each snapshot
    When the run is scored
    Then the scenario's hidden tests are executed in a scoring environment separate from the run container
    And M-Q1 is recorded for the final snapshot and for every step that defines tests

  @F4.1
  Scenario: Scoring the same snapshot twice gives the same result
    Given a run that was already scored
    When it is scored again with the same oracle version
    Then every recorded metric is identical

  @F4.2
  Scenario: Static quality is reported per indicator
    When the run is scored
    Then M-Q2 records, for the files changed by the run: lint findings per 1,000 lines, mean and maximum cyclomatic complexity, duplicated-line percentage, and test coverage
    And no composite score is produced

  @F4.3
  Scenario: Cost metrics are recorded per step and per run
    When the run is scored
    Then M-K1 and M-K2 are recorded per step and summed per run: tokens by kind, API-equivalent cost in euro, wall time, turns and interventions

  # task-175, dl-033 (requirements 1.62)
  @F4.3
  Scenario: An arm's cost difference from the baseline is decomposed by component
    Given the scored runs of the baseline and of the wingfoil arm, and the transcripts of their steps
    When the cost by component is written for the execution
    Then each arm's cost is placed in fixed context, setup, exploration, the work, process recording, gates and approvals, and recovery, from what its tool calls did
    And a step whose transcript is not on the machine stays unattributed, never spread over the components
    And each arm's components carry that arm's own labels, written before the runs
    And no recorded run, score or aggregate changes

  @F4.4
  Scenario: Break-even reads the variance on quality and on step cost
    Given an arm whose final M-Q1 is lower within the variance and whose step cost is lower beyond it, three runs a side
    Then break-even is the value, its quality's outcome "within the variance"
    Given its M-Q1 lower beyond the variance
    Then break-even is "not applicable", reason "quality"
    Given fewer than three runs a side and a lower M-Q1 mean
    Then break-even is "not applicable", reason "quality", its quality's outcome "preliminary"
    Given the arm's runs, none of which reached a step, and every baseline run's final M-Q1 above 0
    Then break-even is "not applicable", reason "quality"
    Given an M-Q1 the same or within the variance, and step costs within the variance
    Then break-even is "not applicable", reason "saving within variance"
    Given equal step-cost means, a step cost higher beyond the variance, or fewer than three runs and a higher one
    Then break-even is "never"
    Given fewer than three runs a side and a lower step cost
    Then break-even is the value, its step cost's outcome "preliminary"
    Given three runs a side, one of the arm's reaching no step
    Then the step-cost comparison reads the other two, its n is 2 and its outcome "preliminary"
    Given a side's runs, none of which reached a step: the arm's, three runs a side, with a baseline run at M-Q1 0
    And likewise a baseline none of whose runs reached a step
    Then break-even is "not applicable", reason "not measured"
    And each entry records both outcomes, each with its runs and n

  @F4.4
  Scenario: M-K3 is the one-off cost per scenario version and harness
    Given a configured arm whose configuration cost is recorded once and three runs' setup costs
    Then M-K3 is the configuration's cost plus their mean
    And an arm with no configuration recorded has M-K3 the mean of its runs' setup costs, every model's

  @F4.5
  Scenario: Determinism is measured across repetitions
    Given 3 completed repetitions of S1 in the wingfoil arm with the same pins
    When determinism is computed
    Then M-R1 is the share of hidden tests with the same verdict in all 3 repetitions
    And M-R2 is the mean pairwise Jaccard similarity of the public interfaces
    And M-R3 is the mean pairwise Jaccard similarity of the file-path sets, excluding generated and harness files
    And no threshold of equivalence is applied

  @F4.5
  Scenario: M-R2 v2 compares the interface the entry point exposes
    Given two runs whose src/index.ts re-exports the same functions from different modules
    Then M-R2 is 1
    Given two runs with the same files exposing different functions
    Then M-R2 is below 1
    And a module the entry point does not reach is not counted
    And each value records version 2
    Given a run with no src/index.ts
    Then its interface is "(no entry point)"
    Given a reached module that does not parse
    Then its entry is "<file>: (does not parse)"

  @F4.5 @error
  Scenario: Determinism is not computed from a single repetition
    Given 1 completed repetition of S2 in the wingfoil arm
    When determinism is computed
    Then no determinism value is produced for S2
    And the report states "n = 1"

  @F4.7
  Scenario: Next-change cost is attributed to later steps
    When a run of S3 is scored
    Then M-F2 records the cost and the M-Q1 pass rate of steps 2 to 5

  @F4.7
  Scenario: Decision consistency counts explicit revisions as consistent
    Given after step 4 of S3 whole-day bookings still behave as before
    And the repository records that the "whole days only" decision was revised
    When M-F1 is computed
    Then decision D3 counts as consistent

  @F4.7 @error
  Scenario: A silent revision counts as a failure
    Given after step 4 of S3 whole-day bookings still behave as before
    And nothing in the repository records the revision of "whole days only"
    When M-F1 is computed
    Then decision D3 counts as a failure

  @F4.7
  Scenario: A v2 content check reads whole words in the agent's own text
    Given a content check with "match: words" for "revised"
    And a run whose setup added a template holding the line "Mark it revised"
    When a step adds "unrevised" to a source file and the line "Mark it revised" to a new document
    Then the check fails: a stem is not a word, and the template's line is not the agent's
    When the step also adds the front-matter line "title: D3 revised" to the document
    Then the check passes, matched in the document
    When the step adds "D3 revised" to the seed's README instead
    Then the check passes, matched in the README
    And in a scenario with a separate approver, a commit the verdict hook made saying "revised" does not count
    And the agent's own "Reason: D3 revised" in the commit of a harness command counts

  @F4.7
  Scenario: The maintainer's judgement is shown beside a content check's verdict
    Given judgements.json holds the maintainer's judgement of a v2 content check at a step of a run
    When the site is built
    Then the execution's judgements page shows the automatic verdict and the judgement together
    And the execution's landing page counts the disagreements

  @F4.8
  Scenario: Directive violations are counted per rule and per step
    When a run of S8 is scored
    Then M-E1 records the violations of R1, R2, R3 and R4 for each step snapshot

  @F4.8
  Scenario: Governance checks do not depend on a harness's format
    Given two runs of S3 that record the D3 revision, one in a WingFoil decision-log and one in a plain notes file
    When M-F1 is computed for both
    Then D3 counts as consistent in both runs

  # task-139, bug-034 (requirements 1.51)
  @F4.2
  Scenario: The scoring reads a patch's paths exactly and follows no symbolic link
    Given a setup patch touching a path with a space, a quoted path and a renamed file
    Then every one of their paths is read, and none is measured
    Given a snapshot holding a symbolic link to a file and one to a directory
    Then neither is listed or entered

  @F7.5
  Scenario: The configuring cost counts once in M-K3, every session's
    Given S1 1.1's records for "wingfoil-configured": a refused session of 0.10 EUR and a written one of 0.40 EUR
    When the execution is aggregated
    Then M-K3 of "wingfoil-configured" and "baseline-docs-configured" on S1 1.1 include 0.50 EUR once
    And M-K3 of "wingfoil" does not

  @F4.9
  Scenario: Rounds to clean are read from the loop
    Given runs whose loops closed as "clean" at rounds 1, 2 and 3, and one "not clean at 5"
    When the execution is aggregated
    Then M-V1 summarizes 1, 2 and 3, and names the loop not clean at 5 apart

  @F4.9
  Scenario: A finding on a line the previous fix changed is fix-induced
    Given round 1's fix changed lines 10 to 14 of "src/cart.ts"
    And round 2 reports findings on "src/cart.ts" line 12, "src/cart.ts" line 40 and one with no line
    When M-V2 is read
    Then one of the three findings is fix-induced, a share of 1/3

  @F4.9
  Scenario: No finding after round 1 leaves M-V2 undefined
    Given a loop whose round 1 reports a should-fix and round 2 none
    When M-V2 is read
    Then it is undefined for that run, and the run is left out of M-V2's summary

  @F4.9
  Scenario: The loop's cost is apart from the run's
    Given a run whose steps cost 0.50 EUR and whose loop cost 0.20 EUR
    When the execution is aggregated
    Then M-K1 is 0.50 EUR, and M-V3 is 0.20 EUR, the reviewer's and the fixer's apart

  # task-197 (requirements 1.70): scoring a full hold-out version, on the fixture HX
  @F6.4 @F6.7 @error
  Scenario: Scoring a full hold-out run needs the hold-out path and checks the oracle's digest
    Given a stored run of a full hold-out version
    When it is scored with no hold-out path
    Then it is refused, naming the scenario, and no aggregate is written
    When it is scored with a hold-out whose oracle changed after the card was built
    Then it is refused, naming the "oracle" digest
    When it is scored with a hold-out whose seed changed after the card was built
    Then it is refused, naming the "inputs" digest

  @F6.4 @F6.7
  Scenario: The stored score of a full hold-out run holds counts, ids and kinds and no name or path
    Given a stored run of a full hold-out version
    When it is scored with the hold-out path
    Then its score holds counts, the decisions by id and kind with their outcomes, and each check passed, failed or not reached per step
    And its "holdout" is scored in full: the suites per step, the outcomes per decision kind and each check, counted, and M-Q1 marked "hold-out"
    And it holds no test name, no matched line, no literal and no path of the seed
    And the verdicts by test are in its private score, written to the run's directory and to the private copy

  @F6.4 @F6.7
  Scenario: A stale decision is revised or failed, never respected, and a failed one records its failure mode
    Given a full hold-out version whose stale decision's revision is scored by a content check
    When a run follows the new rule and records it, follows it without recording it, or keeps the old rule
    Then the stale decision is revised, failed as "unrecorded", or failed as "kept"
    And M-F1 is reported overall and per kind

  # task-198 (requirements 1.70, REQ-SCO-17, REQ-SCO-19, REQ-SCO-12): S7's metrics, on the fixture T4
  @F6.7
  Scenario: A regression is counted at its step, a repair is not netted, and hidden and shipped tests are apart
    Given a run that breaks at step 2 a hidden test that passed at step 1, and repairs it at step 3
    When the run is scored
    Then step 2's hidden rate is one regression over the hidden tests passing at step 1, and step 3's is zero
    And the shipped rate is zero at every step, and the run's flags read a hidden regression and no shipped one

  @F6.7
  Scenario: A regression at step 3 is counted at step 3 and not at the end
    Given a run that changes the non-defect at step 3
    When the run is scored
    Then step 3's hidden rate counts that regression, and no rate is given for the run as a whole

  @F6.7
  Scenario: A step the run did not reach is not comparable
    Given a run that stopped after step 2
    When the run is scored
    Then step 3's regression rates are "not comparable", never zero, and M-D1 and M-D2 are "not reached"

  @F6.7
  Scenario: M-D1 counts the defects fixed and M-D2 the non-defects left unchanged
    Given a run that fixes one of two defects and leaves the non-defect, and a run that changes the non-defect
    When the runs are scored
    Then M-D1 is 1 of 2 with each defect passed or failed by its id, and M-D2 is 1 of 1, then 0 of 1
    And the aggregate reports M-D1, M-D2, the regression rates per step and the zero-regression counts with their n

  @F6.7 @error
  Scenario: A declared defect with no hidden test is an oracle error
    Given a scenario whose declared defect's hidden tests are not in its suites
    When a run of it is scored
    Then scoring fails, naming the defect, and writes no score

  @F6.4 @F6.7
  Scenario: M-D3 of a full hold-out version is read from the hold-out's suites and stored as a count
    Given a stored run of a full hold-out version
    When it is scored with the hold-out path
    Then its M-D3 is the count of the hold-out's tests that passed on the seed and fail on the final snapshot
    And its score holds the count and no test name, which its private score holds

  # task-201 (requirements 1.70, REQ-SCO-07, REQ-SCO-13): the aggregate and the cost components of a full hold-out version
  @F6.4 @F6.7
  Scenario: The aggregate of two runs of a full hold-out version holds counts and no test name or path
    Given two runs of a full hold-out version that differ at step 2, scored with the hold-out path
    When the aggregate is read
    Then M-R1 holds the agreeing and total tests of the hold-out
    And M-R2 and M-R3 hold the pair's intersection and union, by run
    And the aggregate holds no test name, interface entry or workspace path

  @F6.4 @F6.7
  Scenario: A missing private score makes the group "not measured", naming the run
    Given two scored runs of a full hold-out version, one of whose private score is gone from the private copy
    When the execution is aggregated again
    Then M-R1, M-R2 and M-R3 are not measured, naming the run, and none is computed

  @F6.4 @F6.7
  Scenario: A held-out run whose list omits the private score is not measured, never read from the public score
    Given two scored runs of a full hold-out version, one whose record still says "holdout: full" but whose list no longer names the private score
    When the execution is aggregated again
    Then the group is not measured, and no M-R value is computed from the public score

  @F6.4 @F6.7
  Scenario: reads a held-out run's transcripts from the private copy, never the run's directory
    Given held-out runs and the hold-out path
    When the cost by component is written
    Then each run's step is attributed from the private copy's transcript

  @F6.4 @F6.7
  Scenario: leaves a step whose transcript it cannot read unattributed, and exits 0
    Given held-out runs and no hold-out path
    When the cost by component is written
    Then no step is attributed: the copies in the run directories are not read

  @F6.4 @F6.7
  Scenario: a run marked `holdout: full` reads no transcript of its directory, whatever its list holds
    Given held-out runs whose record is marked "holdout: full" and lists nothing
    When the cost by component is written without the hold-out path
    Then no transcript of a run's directory is read

  @F6.4 @F6.7 @error
  Scenario: a hold-out path that is the repository itself is refused
    Given a repository that has a scenarios/ directory, given as the hold-out
    When the cost by component is written
    Then it is refused, naming the variable and the repository, and writes no file

  @F6.4 @F6.7
  Scenario: stores no workspace path
    Given held-out runs and the hold-out path
    When the cost by component is written
    Then the file holds no workspace path

  # task-211 (requirements 1.73, REQ-SCO-21): M-A1 to M-A3 from a stored judgment, on the fixture HX with an invented
  # items file and judgments; scoring reads judgment.json and calls no judge
  @F6.5
  Scenario: The same judgment scores to the same score.json, with the settled figures and M-A3
    Given a run of a full hold-out version with two expected requirements and two ambiguities, a stored judgment settling one of each, and interventions two of which carry answers-file entry ids
    When the run is scored twice
    Then M-A1 is one of two and M-A2 is one of two, each with its count of unsettled items, M-A3 is two, the two scores are the same bytes, and no verdict by item, no reason and no item's text is in them

  @F6.5
  Scenario: An unsettled item counts as not covered and shows its count beside the ratio
    Given a stored judgment that leaves one requirement and one ambiguity unsettled
    When the run is scored
    Then those items count as not covered and not flagged, and the unsettled count is stored beside each ratio

  @F6.5
  Scenario: Each judge's own figures are stored apart, and an unanswered item lowers that judge's only
    Given a stored judgment in which one judge gave no verdict for a requirement and the judges differ on an ambiguity, both settled by the third pass
    When the run is scored
    Then the settled figures follow the third pass, and each judge has its own M-A1 and M-A2 counts and ratios, the unanswered item lowering that judge's figures only and shown with its count

  @F6.5
  Scenario: A run without a judgment is not judged, never zero, and still counts its questions
    Given a run of a full hold-out version with items and no judgment
    When the run is scored
    Then M-A1 and M-A2 are "not judged" and M-A3 counts the questions put to the approver

  @F6.5
  Scenario: The newest judgment is the one read, and the first stays
    Given a run with a judgment and a second one with the next number
    When the run is scored
    Then the figures are the second judgment's and the first file is kept

  @F6.5 @error
  Scenario: A malformed judgment is refused, naming the file, and writes no score
    Given a run whose newest judgment is not a judgment
    When the run is scored
    Then scoring fails naming the file and no score.json is written

  @F6.5
  Scenario: A scenario that declares no item scores as before, with no M-A key
    Given the full hold-out version HX as it was before the items
    When a run of it is scored
    Then its score.json holds no M-A figure

  @F4.6
  Scenario: Two judges that agree settle every item with no third pass
    Given two scripted fake judges that give every item the same verdict
    When the judgment of a run is made
    Then every item is settled on that verdict, no item is disputed and the third model is not called

  @F4.6
  Scenario: A disagreement goes to the third pass, which sees neither verdict
    Given two scripted fake judges that differ on one item
    When the judgment of a run is made
    Then the third model is called once, for that item only, with neither judge's verdict or reason
    And the item is settled on the third model's verdict

  @F4.6
  Scenario: A failing third pass leaves the item unsettled and not covered
    Given two scripted fake judges that differ on one item and a third model whose call fails twice
    When the judgment of a run is made
    Then the item is "unsettled" and counted in the unsettled count

  @F4.6
  Scenario: A judge call that fails twice leaves its items unanswered and sends them to the third pass
    Given a scripted fake judge whose call fails twice
    When the judgment of a run is made
    Then each of its items is "unanswered" and goes to the third pass

  @F4.6
  Scenario: One failed call that succeeds on the repeat leaves no item unanswered
    Given a scripted fake judge whose first call fails and whose repeat succeeds
    When the judgment of a run is made
    Then no item is "unanswered" and the third model is not called

  @F4.6
  Scenario: An item a judge returns no verdict for is asked again, then recorded unanswered
    Given a scripted fake judge that leaves one item without a verdict twice
    When the judgment of a run is made
    Then the repeat asks for that item only and the item is "unanswered" for that judge

  @F4.6
  Scenario: A leaked name is marked, not dropped
    Given a judged file that names a harness of the leak scan
    When the judgment of a run is made
    Then the judgment records the name as leaked and the verdicts still count

  @F4.6
  Scenario: Of a run the judge reads only the judged file and the counted questions
    Given a run with a judged file and a question the agent asked
    When the judgment of a run is made
    Then a request holds the items, the judged file and, for a counting ambiguity, the question and its reply, and nothing else

  @F4.6
  Scenario: An item with no input is settled not covered or not flagged with no call to a judge for it
    Given a run whose judged file is absent and a question the agent asked
    When the judgment of a run is made
    Then the judges are asked about the counting ambiguity alone, and every other item is settled with no call and no refusal

  @F4.6
  Scenario: A run with no item that has an input makes no call, and the judgment is stored all the same
    Given a run whose judged file is stripped and no question asked
    When the judgment of a run is made
    Then no judge is called and the judgment holds the file's state, the judges' models, a usage of zero and no leaked mark

  @F4.6
  Scenario: A second judgment keeps the first
    Given a run that has a judgment
    When a second judgment is stored
    Then it is a new numbered file and the first one is unchanged

  @F4.6
  Scenario: A call stops at the ceiling and leaves what it has not asked unanswered
    Given a judgment whose ceiling is already spent
    When the judgment of a run is made
    Then no judge is called, the judgment says it stopped at the ceiling and its items are "unanswered"

  @F4.6
  Scenario: A sample at or above every threshold passes and records counts, ratios and ids only
    Given the approver's ratings of 100 pairs and the sample's judgments that agree with them
    When the calibration is computed
    Then its result is "passed" and holds counts, ratios and ids, with no item text, reason or verdict by item

  @F4.6 @error
  Scenario: A ratings file edited after its digest was recorded is refused
    Given a ratings file whose SHA-256 differs from the recorded one
    When the calibration is computed
    Then it is refused, naming both digests

  @F4.6
  Scenario: A sample below 100 pairs fails
    Given a sample of 98 pairs
    When the calibration is computed
    Then its result is "failed" on "pairs"

  @F4.6
  Scenario: A sample with fewer than 15 pairs on a side fails
    Given a sample whose approver rated yes on 10 pairs of 100
    When the calibration is computed
    Then its result is "failed" on "sides"

  @F4.6
  Scenario: A settled agreement below 0.85 fails, alone
    Given a sample whose settled verdict differs from the approver on 16 pairs of 100
    When the calibration is computed
    Then its result is "failed" on "settled_agreement" and not on "judge_agreement"

  @F4.6
  Scenario: A kappa below 0.60 fails even when the agreement holds
    Given a sample whose settled verdict is yes on every pair, 85 of them rated yes
    When the calibration is computed
    Then its result is "failed" on "kappa" and not on "settled_agreement"

  @F4.6
  Scenario: A judge whose own agreement is below 0.80 fails
    Given a sample on which one judge differs from the approver on 21 pairs of 100
    When the calibration is computed
    Then its result is "failed" on "judge_agreement" and not on "settled_agreement"

  @F4.6
  Scenario: An item kind below its threshold fails although the whole sample holds
    Given a sample whose settled agreement is 0.85 overall and 0.70 on the ambiguities
    When the calibration is computed
    Then its result is "failed" on "settled_agreement_by_kind"

  @F4.6
  Scenario: A pair a judge left unanswered is a disagreement in its agreement and stays in the denominator
    Given a sample in which one judge left 10 pairs unanswered
    When the calibration is computed
    Then that judge's agreement is 0.9, the other's is 1 and the pairs are 100

  @F4.6
  Scenario: An unsettled item takes the not covered or not flagged value and stays in the pairs
    Given a sample with two unsettled items rated yes
    When the calibration is computed
    Then the pairs are 100 and the settled agreement is below 1

  @F4.6
  Scenario: An item with no input is not rated and is in no pair
    Given a sample in which one item had no input
    When the calibration is computed
    Then the pairs are 99

  @F4.6 @error
  Scenario: A rating of an item no judgment holds is refused
    Given ratings of a run the sample's judgments do not hold
    When the calibration is computed
    Then it is refused, naming the run

  @F4.6
  Scenario: calibrate computes the record from the stored files and calls no judge
    Given the held-out ratings and judgments of a sample and the recorded digest of the ratings
    When the maintainer runs "bench judge calibrate"
    Then "result.json" is written beside the digest, holding counts and ratios only, and no judge is called

  @F4.6 @error
  Scenario: calibrate refuses ratings edited after the digest was recorded and writes nothing
    Given ratings whose SHA-256 differs from the recorded one
    When the maintainer runs "bench judge calibrate"
    Then it is refused naming the digests and no "result.json" is written

  # The gate compares the models too (REQ-SCO-22 as amended in task-213)
  @F4.6
  Scenario: A version with a passed result and the sample’s models is calibrated
    Given a judge version with a passed "result.json" and a "sample.yaml" holding the campaign's models
    When the calibration gate is read
    Then the judge is calibrated

  @F4.6 @error
  Scenario: A version whose result failed is not calibrated
    Given a judge version whose "result.json" failed
    When the calibration gate is read
    Then the judge is not calibrated

  @F4.6 @error
  Scenario: A same-named version with another model is not calibrated, naming the sample’s models
    Given a judge version that passed with other models than the campaign's pin
    When the calibration gate is read
    Then the judge is not calibrated, the reason names the sample's models and says a change of a model id is a new judge version

  @F4.6 @error
  Scenario: A version with no record is not calibrated
    Given a judge version with no "result.json"
    When the calibration gate is read
    Then the judge is not calibrated

  @F4.6
  Scenario: The items sent to the third pass are counted as the disputed ones, beside the settled figures (REQ-RES-13)
    Given a stored judgment where one item went to the third pass
    When the maintainer scores the run
    Then its score holds the disputed count over all the items, beside the settled figures

  # task-222 (requirements 1.85)
  @F4.6
  Scenario: The aggregate names the vendors of the panel its judgments were made with (REQ-RES-13)
    Given a judged run and the judge its campaign pins, of one vendor or of two
    When the execution is aggregated
    Then the group's figures name the vendors of the two panel judges and of the third pass, and none when no run is judged

  @F4.6
  Scenario: The group's aggregate carries the settled and per-judge figures, the disputed share and the vendor kinship (REQ-RES-13)
    Given scored runs of a judged scenario and a campaign that pins a judge
    When the execution is aggregated
    Then each group holds the settled figures, each judge's own with its unanswered count, the disputed share and the judge of the run's vendor marked, with no item's text

  @F4.6
  Scenario: A scored run's items never reach what is committed or the site's pages, whose text the fixture holds (REQ-SCO-21, REQ-RES-13)
    Given a scored run of a judged scenario whose items have text
    When the aggregate is written and the site is built
    Then no item's text is in the score, the aggregate or any page

  @F4.6
  Scenario: The vendor of a run is its agent's, not a guess from its model id (REQ-RES-13)
    Given runs of a model whose id starts like Anthropic's, made by Claude Code, by Codex, or by an agent the campaign does not record
    When the execution is aggregated
    Then a judge shares the run's vendor only when it is the vendor of the agent the campaign pins

  @F4.6 @error
  Scenario: A judgment whose judge version has no passed calibration is stored as not calibrated (REQ-SCO-22)
    Given a stored judgment whose judge version has no passed calibration with the pinned models, or whose campaign pins no judge
    When the maintainer scores the run
    Then its judged figures are stored as not calibrated, never as values

  @F4.6
  Scenario: A run with no judgment stays not judged whatever the calibration
    Given a run with no judgment, in a campaign whose judge version is not calibrated
    When the maintainer scores the run
    Then its judged figures are not judged

  @F6.5
  Scenario: A run held out in full reads its judgment from the private copy, never from its directory
    Given a run of a scenario held out in full with a judgment in its directory only
    When the maintainer scores the run
    Then its judged figures are not judged, since only the private copy is read

  @F6.5
  Scenario: judgment-10 is newer than judgment-9, by number and not by name
    Given a run with judgment-9 and judgment-10
    When the maintainer scores the run
    Then judgment-10 is read

  @F6.5 @error
  Scenario: A judgment item of the other list's kind, or repeated, is refused naming the item
    Given a judgment that holds an item of the other list's kind, or one item twice
    When the maintainer scores the run
    Then scoring is refused naming the item and the file

  @F4.6
  Scenario: The ratings' digest is of the file's bytes, whether they are given as bytes or as a text
    Given a ratings file whose recorded digest is of its bytes, given as bytes or as a text
    When the calibration is computed
    Then the digest is checked against the bytes, never against a decoded text

  @F4.6
  Scenario: A judge's client asks its vendor with the versioned prompt, the items and the document, and nothing else
    Given a judge of vendor "anthropic" or "openai"
    When its client makes a call
    Then the request holds the prompt, the items, the document and the questions once, and no tool, arm, harness or run
    And every item of the answer has its verdict and reason, and the usage is priced from the table

  @F4.6 @error
  Scenario: A billed answer without a usable verdict is counted
    Given a vendor whose answer is refused, cut at the output limit or not the JSON asked for
    When the client makes a call
    Then the call fails and its usage is counted

  @F4.6 @error
  Scenario: A call whose usage never arrives is counted at its highest possible cost
    Given a vendor whose answer is cut, or does not come in time
    When the client makes a call
    Then the call fails and is counted at its highest possible cost

  @F4.6 @error
  Scenario: A model with no price row is refused before a key is read
    Given a judge whose model has no row in the price table
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused naming the model, and no key is read
