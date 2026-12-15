# Acceptance — Campaign comparison and Dana's views (v0.2, v0.3)
# Traces to: F5.2, F5.7 · J2 step 6, J5 steps 1 and 5 · experiment design 1.2 §4.6, §5 T7, T14, T15
# Version: 1.1 · Status: Approved (1.0, 2026-10-05); 1.1 (v0.3, task-104, 2026-10-25) for review

Feature: A campaign compared with an earlier one, and filtered views with permanent links
  As the maintainer, and as Dana who evaluates adoption
  I want a campaign compared with an earlier one, and views filtered by my profile that I can link to
  So that progress between campaigns is visible, and a shared link keeps showing what it showed

  @F5.2
  Scenario: Two campaigns are compared through each arm's delta against its own baseline
    Given two aggregated executions that share scenario versions and arms
    When the maintainer compares them, naming the earlier one first
    Then for each category and arm, the comparison shows each execution's delta against its own baseline, and the change of that delta
    And it shows n, and the range from three runs
    And it lists the pins that differ between the executions

  @F5.2
  Scenario: A comparison across models is marked
    Given two executions run on different models
    When the maintainer compares them
    Then every row of the comparison is marked cross-model

  @F5.2 @error
  Scenario: A group whose scenario changed is not compared
    Given two executions where a scenario's content hash differs
    When the maintainer compares them
    Then that scenario's groups read "not compared", naming the two hashes

  @F5.2 @error
  Scenario: Only aggregated campaign executions can be compared
    When the maintainer compares a dry run, an execution not yet aggregated, or one execution with itself
    Then the comparison is refused, naming what was given

  @F5.2
  Scenario: The comparison is published with the newer execution
    Given a comparison whose newer side is an execution
    When the maintainer builds the site
    Then that execution's landing page links its comparison page

  @F5.7
  Scenario: A result profile filters the landing page
    Given the result profiles and the categories each one covers
    When the site is built
    Then each profile has its own page, showing only its categories, with a headline over those categories only
    And no client-side script is needed to filter

  @F5.7
  Scenario: A published link keeps showing the same values
    Given an execution published earlier, and a newer execution of another campaign
    When the site is rebuilt and published
    Then every page of the earlier execution has the same address and shows the same values as before
    And the root index lists both executions with the date each ended

  # v0.3 (task-104): two agents compared on the baseline arm, never mixed with the headlines (T14, dl-022).

  @F5.2
  Scenario: Two executions of different agents are compared on the baseline arm
    Given two scored executions of the baseline arm whose agents differ, the earlier pinning a harness its baseline does not run
    When the maintainer compares them and builds the newer execution's site
    Then its landing page links an across-agents page, not a comparison of deltas
    And the page shows one row per scenario and model of each agent, with n on every value and no better or worse mark
    And the baseline's determinism across the two agents is measured

  # task-201 (requirements 1.70, REQ-SCO-13, REQ-RES-07): a full hold-out version across two executions
  @F6.4 @F6.7
  Scenario: M-R across two executions of a full hold-out version is not measured (held out), with each side's runs
    Given two aggregated executions whose runs are held out
    When the maintainer compares them, with no hold-out path
    Then M-R across is recorded as held out, with the runs compared on each side, and no value

  @F6.4 @F6.7
  Scenario: The comparison page and the across-agents page show M-R across as `not measured (held out)`
    Given the same full hold-out version run by two agents, and by one agent in two executions
    When the maintainer compares each pair and builds the newer execution's site
    Then both pages say M-R across is not measured (held out) beside each side's runs, and hold no test name or path
    And the across-agents page keeps each side's own values

