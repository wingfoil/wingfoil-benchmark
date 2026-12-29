# Acceptance — Campaign (v0.1, v0.2, v0.3)
# Traces to: F1.1, F1.2, F1.3, F1.4 (v0.2) · J2 steps 1–2, 4 · experiment design §3 (pins), §6 (budget) · K4 · bug-013, dl-012 · dl-022 (v0.3)
# Version: 1.3 · Status: Approved (1.0, 2026-09-22; 1.1, 2026-10-05); 1.2 (v0.3, task-101, 2026-10-24); 1.3 (v0.4, task-166, 2026-11-25: the gates and the ledger) for review

Feature: Campaign definition, cost estimate and budget guard
  As the WingFoil maintainer
  I want every campaign pinned in one file, with its cost known before it runs
  So that results are reproducible and the budget is never exceeded by surprise

  Background:
    Given the scenarios S1, S2, S3 and S8 are registered with a version
    And each of them has a recorded dry-run cost for every arm

  @F1.1
  Scenario: A campaign file pins every variable
    Given a campaign file that names:
      | field                 | example                       |
      | harness versions      | wingfoil@3df305e              |
      | scenarios             | S1@1.0, S2@1.0, S3@1.0, S8@1.0 |
      | arms                  | baseline, baseline-docs, wingfoil |
      | agent and version     | claude-code@<version>         |
      | model id              | claude-sonnet-5               |
      | repetitions           | S1: 3, others: 1              |
      | approver policy       | v1                            |
      | currency rate         | EUR per USD                   |
    When the maintainer validates the campaign file
    Then the campaign is accepted
    And the campaign is identified by a digest of the file's content

  @F1.1 @error
  Scenario: A campaign with an unpinned harness is rejected
    Given a campaign file whose wingfoil arm names a branch instead of a commit or version
    When the maintainer validates the campaign file
    Then the campaign is rejected
    And the message names the arm and the unpinned field

  @F1.1
  Scenario: The same campaign file identifies the same campaign
    Given a campaign file that was already run
    When the maintainer runs it again without changing it
    Then the new results are stored under the same campaign identity, as a new execution

  # v0.3 (dl-022): a campaign file may extend one preset and write only what differs.

  @F1.1
  Scenario: A campaign file that extends a preset is resolved before it is validated
    Given a preset in campaigns/presets/ that describes what it measures and pins every field but the budget
    And a campaign file that extends it and sets only the budget
    When the maintainer validates the campaign file
    Then the campaign is accepted
    And it holds the preset's pins and the file's budget
    And the validation prints the resolved campaign

  @F1.1 @error
  Scenario Outline: A preset that cannot be extended is refused
    Given a campaign file that extends a preset that <defect>
    When the maintainer validates the campaign file
    Then the campaign is rejected
    And the message names the preset and says why

    Examples:
      | defect                              |
      | extends another preset              |
      | has no description                  |
      | does not exist                      |
      | lies outside campaigns/presets/     |

  @F1.1
  Scenario: A campaign is identified by its resolved content
    Given a campaign file that extends a preset
    And a whole campaign file holding the same resolved content
    When the maintainer validates both
    Then both have the same campaign identity
    And changing the preset gives the extending campaign a new identity

  @F1.1
  Scenario: An execution keeps the resolved campaign
    Given a campaign file that extends a preset
    When the maintainer runs the campaign
    Then the execution's campaign.yaml is the resolved campaign, without the extends field

  @F1.1
  Scenario: The presets are listed with what they measure
    Given two presets in campaigns/presets/
    When the maintainer lists the presets
    Then each is listed with its name and its description

  @F1.1 @error
  Scenario: A preset that cannot be extended is listed with its refusal
    Given a preset in campaigns/presets/ without a description, beside a valid one
    When the maintainer lists the presets
    Then the valid preset is listed with its description
    And the other is named with the reason it cannot be extended
    And the listing fails

  @F1.2
  Scenario: The cost is estimated before any run starts
    When the maintainer asks for the campaign's cost estimate
    Then the estimate lists, per scenario and per arm, the dry-run cost times the repetitions
    And it shows the total in euro, as an API-equivalent cost
    And no agent session is started

  @F1.2 @error
  Scenario: A scenario without a dry run cannot be estimated
    Given scenario S3 has no recorded dry-run cost for the wingfoil arm
    When the maintainer asks for the campaign's cost estimate
    Then the estimate fails
    And the message names S3 and the wingfoil arm, and says to run a dry run first

  @F1.3
  Scenario: A campaign above the warning threshold warns but may start
    Given the estimate is 42 euro
    And the warning threshold is 30 euro and the ceiling is 100 euro
    When the maintainer starts the campaign
    Then a warning shows the estimate and the threshold
    And the campaign starts only after the maintainer confirms

  @F1.3 @error
  Scenario: A campaign above the ceiling refuses to start
    Given the estimate is 130 euro
    And the ceiling is 100 euro
    When the maintainer starts the campaign
    Then the campaign does not start
    And no agent session is started
    And no command-line option can make it start

  @F1.3 @error
  Scenario: A campaign without its element is refused
    Given no campaign element names the campaign file as its campaign_file
    When the maintainer starts the campaign
    Then the campaign does not start, with the reason
    And nothing is built and no result is written

  @F1.3 @error
  Scenario: An element without consent is refused
    Given the campaign's element is still draft or pending, before its spending gate
    When the maintainer starts the campaign
    Then the campaign does not start, naming the element and its state

  @F1.3
  Scenario: A dry run checks the gates and writes nothing
    Given the campaign's element is approved
    When the maintainer starts the campaign with --dry-run
    Then the gates are checked, as for a start
    And no result and no ledger line is written

  # task-174, dl-040: a repetition campaign of the same key, run again, is another execution with the same pins
  @F1.3
  Scenario: A repetition campaign run three times makes three executions with the same pins
    Given a repetition campaign of one key and its dry run
    When the maintainer runs the campaign three times
    Then the dry run lists the run and its estimate
    And the three executions have distinct ids and the same campaign.yaml

  @F1.3
  Scenario: A finished run appends its line to the ledger
    Given the campaign's element is approved
    When the campaign finishes its runs
    Then the release's ledger holds one line for each run, in the format of scripts/ledger-lines.mjs
    And a second pass writes no line twice

  @F1.4
  Scenario: A resumed run appends one line per attempt
    Given an execution whose run failed on its first attempt
    When the execution is resumed and the run completes
    Then the ledger holds a line for the attempt the resume added, and none of the earlier lines again

  @F1.3
  Scenario: A run that exceeds its own cost cap is stopped
    Given a run whose cost cap is 3 euro
    When the run's accumulated cost reaches 3 euro during a step
    Then the step is stopped
    And the run ends with the outcome "cap reached"
    And the snapshot at that moment is kept for scoring

  @F1.3
  Scenario: A campaign stops starting new runs when the budget is spent
    Given the campaign's accumulated cost reaches the ceiling
    When the next run would start
    Then it does not start
    And the campaign ends with the outcome "budget exhausted"
    And the completed runs are kept and can be scored

  # Added in 1.1 (v0.2, approved 2026-10-05): F1.4 resumable campaign, bug-013, dl-012.

  @F1.4
  Scenario: An interrupted campaign stops cleanly
    Given a campaign execution with runs still to start
    When the maintainer interrupts it during a run
    Then the current run is recorded as interrupted, its step counted at its bound, and its container removed
    And the execution is recorded as stopped, with why

  @F1.4
  Scenario: A resume re-runs only what infrastructure stopped
    Given a stopped execution holding a completed run, a run that reached its cost cap, a run failed by the infrastructure, an interrupted run, a run stopped at the subscription's quota and runs never started
    When the maintainer resumes it
    Then only the failed, interrupted, quota-stopped and never-started runs run, in the same execution
    And the run that reached its cap is not re-run
    And each earlier attempt is kept beside the new one, and the number of attempts is recorded

  @F1.4 @error
  Scenario: A resume is refused when it could mix results
    When the maintainer resumes an execution with a campaign file that changed, or an execution already aggregated
    Then the resume is refused, naming the reason

  @F1.4
  Scenario: A campaign stops itself after the same failure repeats
    Given a campaign file that stops after 2 runs fail with the same error at the same step
    When two runs fail that way
    Then the campaign starts no further run and records why

  @F1.4
  Scenario: The ceiling covers every execution of a campaign
    Given a campaign whose earlier execution already spent part of its ceiling
    When the maintainer runs or resumes it
    Then the budget guard compares the ceiling with what every execution spent plus the highest estimate of what is left

  @F1.4
  Scenario: Scoring a stopped execution keeps it resumable
    Given a stopped execution with runs never started
    When the maintainer scores it
    Then its runs are scored but the execution is not aggregated, and it can still be resumed
    And only when the maintainer declares it final is it aggregated, the runs never started listed as not run

  @F7.5
  Scenario: A configured arm on a version with no configuration is refused
    Given a campaign that runs "speckit-configured" on S2 1.0
    When the campaign is validated
    Then it is refused, naming S2 1.0 and "speckit-configured"

  @F7.5
  Scenario: A campaign over a configuration place that matches a seed file is refused
    Given the speckit arm declares configuration "src/**"
    And the speckit arm is otherwise valid, its state and its constitution's place declared
    And a campaign that runs "speckit-configured" on S1 1.1
    When the campaign is validated
    Then it is refused, naming S1 1.1, "speckit-configured", the glob and the seed file

  @F7.5
  Scenario: A campaign whose pins differ from the configuration's record is refused
    Given S1 1.1's record for "wingfoil-configured" pins wingfoil v0.3.1
    And a campaign that runs "wingfoil-configured" on S1 1.1 with harnesses.wingfoil at v0.3.2
    When the campaign is validated
    Then it is refused, naming S1 1.1, "wingfoil-configured" and "harnesses"

  @F7.5
  Scenario Outline: A campaign whose configurations disagree with their pins is refused
    Given a campaign that runs "wingfoil-configured" on S1 1.1 and "speckit-configured" on S2 1.1
    And <difference>
    When the campaign is validated
    Then it is refused, naming the scenario, the arm and the field

    Examples:
      | difference                                                                        |
      | S1 1.1's record names a base-arm digest the configured arm's pin does not resolve |
      | the two records carry different prompt SHA-256                                    |
      | a record's profile SHA-256 is held by no commit                                   |

  # task-148, F4.9 (requirements 1.58): the campaign's review loop entry
  @F4.9
  Scenario: A campaign without a review loop is unchanged
    Given a campaign file with no "review_loop" entry
    When it is validated
    Then it is valid as before, and every campaign file of the repository still loads

  @F4.9
  Scenario: A campaign pins its review loop
    Given a campaign whose "review_loop" pins the reviewer, the prompts' SHA-256 and 5 rounds
    When it is validated
    Then it is valid, and a prompt whose SHA-256 differs from its file, or a missing prompt, is refused, naming the file

  @F4.9
  Scenario: A review prompt that names a harness is refused
    Given "review/prompt.md" names "WingFoil"
    When the campaign is validated
    Then it is refused, naming the prompt and the harness

  # task-151, F4.9 (requirements 1.58): the loop in the estimate
  @F4.9
  Scenario: A dry run measures the loop
    Given a dry-run profile that pins a review loop
    When a dry run of S2 1.1 in "baseline" completes
    Then it records its loop, and the estimate reads it under "review/S2@1.1/baseline/<model>", the run's model
    And a dry run whose loop pins differ from the campaign's is not read

  # task-168, F1.3 (requirements 1.61): REQ-NFR-07's machine preflight, the probes replaced by a fake
  @F1.3 @error
  Scenario: A campaign does not start on a machine below its stated minimum, and a dry run prints the checks
    Given the campaign states "machine" with sleep inhibited, a free memory and a free disk minimum
    And the machine's sleep is not inhibited and its free memory is below the minimum
    When the maintainer starts the campaign
    Then it is not started, and the message names each check that failed and why
    And no results folder is written
    And a dry run prints the same checks

  # task-197 (requirements 1.70): what each command reads of a full hold-out version, on the fixture HX
  @F6.4 @F6.7 @error
  Scenario: A campaign with a full hold-out version and no hold-out path is refused
    Given a campaign that runs a full hold-out version
    When the maintainer validates it with no hold-out path
    Then validation fails, naming the scenario and the hold-out path it needs

  @F6.4 @F6.7
  Scenario: A run of a full hold-out version reads its seed and prompts and not the oracle
    Given a campaign that runs a full hold-out version, and a hold-out holding its seed and prompts and no oracle
    When the campaign runs
    Then the workspace holds the held-out seed, and each step's request is its held-out prompt
    And the run's record holds the card's two digests

  @F6.4 @F6.7 @error
  Scenario: A held-out seed whose digest differs from the card's is refused by the run
    Given a campaign that runs a full hold-out version whose held-out seed changed after its card was built
    When the campaign is checked for its run
    Then it is refused, naming the "inputs" digest, before anything runs

  @F6.4 @F6.7
  Scenario: A command of the card-only group opens no file under the hold-out path
    Given a campaign that runs a full hold-out version, and a hold-out path set whose hold-out does not hold it
    When the maintainer validates the campaign
    Then validation passes, reading the card only

  @F6.4 @F6.7
  Scenario: A dry run of a full hold-out version needs the hold-out path and commits only the listed files
    Given a full hold-out version
    When the maintainer dry-runs it with no hold-out path
    Then it is refused before an image is built, naming the scenario
    When the maintainer dry-runs it with the hold-out path
    Then its run's record holds "holdout: full", the two digests and its held-out files
    And every other file of its run is git-ignored there and in the private copy at the run's relative path

  @F4.6
  Scenario: A judge pin of two vendors and a third model is accepted and is part of the identity
    Given a campaign whose judge pins a panel of one Anthropic and one OpenAI model and a third model
    When the maintainer validates the campaign
    Then validation passes and the campaign's identity differs from that of the same campaign without a judge

  # task-222 (requirements 1.85): the panel may be of one vendor
  @F4.6
  Scenario: A panel of two models of one vendor is accepted
    Given a campaign whose judge panel holds two different models of Anthropic, or two of OpenAI
    When the maintainer validates the campaign
    Then validation passes

  @F4.6 @error
  Scenario: A panel of one vendor with the same model twice is refused
    Given a campaign whose judge panel holds one model twice
    When the maintainer validates the campaign
    Then it is refused, naming both judges

  @F4.6
  Scenario: A campaign with no judge runs and its judged figures are not judged
    Given a campaign with no judge
    When the maintainer validates the campaign
    Then validation passes

  @F4.6 @error
  Scenario: A panel that is not two models of Anthropic or OpenAI is refused
    Given a campaign whose judge panel holds one model, or a model of a vendor that is neither
    When the maintainer validates the campaign
    Then it is refused, naming "judge.panel"

  @F4.6 @error
  Scenario: A third model equal to a panel model is refused
    Given a campaign whose third judge has the model id of a panel judge
    When the maintainer validates the campaign
    Then it is refused, naming both ids

  @F4.6 @error
  Scenario: A judge equal to the model of a run is refused, naming both ids
    Given a campaign whose judge panel holds the model a run of the campaign uses
    When the maintainer validates the campaign
    Then it is refused, naming the judge's field and the run's model

  @F4.6 @error
  Scenario: A judge version that is empty is refused
    Given a campaign whose judge has an empty version
    When the maintainer validates the campaign
    Then it is refused, naming "judge.version"

  # The calibration gate in `campaign validate` (REQ-SCO-22 as amended in task-213)
  @F4.6
  Scenario: A campaign with a calibrated judge version validates
    Given a campaign that pins a judge and runs a scenario with items to judge, whose judge version passed its calibration with the pinned models
    When the maintainer validates the campaign
    Then validation passes

  @F4.6 @error
  Scenario: A campaign with an uncalibrated judge version is refused, naming the scenario and the version
    Given a campaign that pins a judge version with no calibration record for a scenario with items to judge
    When the maintainer validates the campaign
    Then it is refused naming "judge.version", the scenario and the version

  @F4.6 @error
  Scenario: A campaign whose judge version failed its calibration is refused
    Given a campaign that pins a judge version whose calibration failed
    When the maintainer validates the campaign
    Then it is refused naming "judge.version"

  @F4.6 @error
  Scenario: A same-named judge version with another model is refused
    Given a campaign that pins a judge version that was calibrated with another third model
    When the maintainer validates the campaign
    Then it is refused naming the model of the calibration's sample

  @F4.6
  Scenario: A campaign with no judge, or no scenario that has items to judge, needs no calibration
    Given a campaign with no judge, or a judge and no scenario with items to judge
    When the maintainer validates the campaign
    Then validation passes with no calibration read

  @F4.6
  Scenario: A held-out judged version calibrated in the repository validates
    Given a campaign that runs a scenario held out in full and pins a judge, calibrated in the repository's calibration folder
    When the maintainer validates the campaign with the hold-out path
    Then validation passes

  @F4.6 @error
  Scenario: A calibration found only in the hold-out does not satisfy the gate
    Given the same campaign whose calibration is only under the hold-out
    When the maintainer validates the campaign
    Then it is refused, naming the scenario and the judge version

  @F4.6 @error
  Scenario: A held-out judged version with no calibration is refused
    Given a campaign that runs a scenario held out in full and pins a judge with no calibration
    When the maintainer validates the campaign
    Then it is refused
