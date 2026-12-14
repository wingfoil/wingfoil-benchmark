# Acceptance — Results and reporting (v0.1, v0.3)
# Traces to: F5.1, F5.3, F5.4, F5.5, F5.6, F5.8 · J1, J2 steps 7–8, J4 · vision (losses published equally) · experiment design §4.6
# · F4.9 (v0.3, task-150: the review loop on the method page, the result pages and a run's page)
# Version: 1.1 · Status: Approved (1.0, 2026-09-22); 1.1 (v0.3, task-104, 2026-10-25) for review

Feature: Stored results, run detail, finding notes and the published site
  As the WingFoil maintainer, and as Riley the curious reader
  I want every published number traceable to runs, and a page that is honest at a glance
  So that the results are credible and can steer WingFoil

  @F5.1
  Scenario: Every aggregate links to the runs behind it
    Given a scored campaign
    When the maintainer opens any aggregate value in the results store
    Then it lists the runs it was computed from, with their campaign, scenario version, arm, model id and repetition

  @F5.1
  Scenario: Dry runs never enter campaign results
    Given dry runs and campaign runs of S1 exist
    When the campaign's results are aggregated
    Then only campaign runs are included

  @F5.3
  Scenario: Run detail shows everything about one run
    When the maintainer opens the detail of one run
    Then it shows the transcript of every step, the diff of every step, the test results, the token usage and the interventions

  @F5.3
  Scenario: Two arms of the same scenario can be compared side by side
    When the maintainer compares the wingfoil and baseline runs of S3
    Then their steps are shown side by side, with cost and pass rate per step

  @F5.4
  Scenario: A finding note is ready to become a WingFoil bug or decision-log
    Given the maintainer selects a difference between arms in a scored campaign
    When the maintainer exports it as a finding note
    Then the note contains the campaign identity, the WingFoil commit, the scenario and version, the runs involved, the metric values, and links to the run details
    And the note is written as a file in the benchmark repository
    And nothing is written to the WingFoil repository

  @F5.4
  Scenario: A finding cites the template of the WingFoil the campaign pinned
    Given an execution whose campaign pins WingFoil v0.3.1
    When a finding is exported
    Then its WingFoil section cites v0.3.1's template, with the commit its runs recorded, not a constant
    Given a note whose arms ran two WingFoil versions, as in a bridge
    Then each arm's template is named
    Given a note of arms none of which ran WingFoil
    Then its WingFoil section names no template

  @F5.5
  Scenario: The landing page answers the question at a glance
    Given a scored campaign
    When the site is built
    Then the landing page states that harnesses are compared, not models, and names the model
    And it shows a headline sentence and one chart comparing the arms
    And it shows one row per category, with the delta per arm

  @F5.5
  Scenario: Losses, ties and gaps are as visible as wins
    Given a campaign where the wingfoil arm loses in category D and wins in category F
    When the site is built
    Then category D shows the loss with the same prominence as the win in category F
    And categories A, B and G are listed as "not covered in this campaign"

  @F5.5
  Scenario: A difference is marked only beyond the variance
    Given two arms with three runs a side whose ranges overlap
    When the site is built
    Then the comparison shows the delta and "within the variance", with no symbol, and the headline counts it so
    Given a side with fewer than three runs
    Then the comparison shows the delta and "preliminary", with no symbol, and the headline counts it apart
    Given equal means
    Then the comparison shows "the same"
    And a difference beyond the variance is marked ▲ or ▼, in the same markup
    And the parity page reads its quality comparisons by the same rule

  @F5.5
  Scenario: Preliminary results are labelled
    Given a category whose results come from a single repetition
    When the site is built
    Then that category carries a "preliminary" badge and shows "n = 1"
    And results from hold-out additions are marked as such

  @F5.8
  Scenario: The method page explains how to read the results
    When the site is built
    Then the method page describes the arms, the controls, the run protocol, the approver policy, the validity threats, the pins and the budget, in plain language

  @F5.6
  Scenario: Publishing is explicit
    Given the site was built from a scored campaign
    When the maintainer does not request publishing
    Then nothing is published

  @F5.6
  Scenario: Publishing deploys exactly the built site
    Given the site was built from a scored campaign
    When the maintainer requests publishing
    Then the built site is deployed to GitHub Pages
    And the published pages show the same numbers as the results store for that campaign

  # v0.3 (task-104): the home groups the published executions by kind, from the site's catalogue (REQ-RES-11).

  @F5.5
  Scenario: The home groups the published executions by kind
    Given a scored execution with its entry in the site's catalogue
    When the site is built
    Then the home says that results are preliminary and that the benchmark is built by WingFoil's maintainer
    And it lists the execution under its kind's heading, with its title, its end date, its agent and its arms

  @F5.5 @error
  Scenario: An execution missing from the catalogue is not built
    Given a scored execution with no entry in the site's catalogue
    When the site is built
    Then the build is refused, naming the execution
    And nothing is written to the site

  @F5.5
  Scenario: A baseline-only execution says that no harness is compared
    Given a scored execution of the baseline arm alone
    When the site is built
    Then its landing page says that no harness is compared, in place of the headline


  @F7.5
  Scenario: A configured arm is compared with its configured docs control
    Given an execution that ran "speckit-configured" and "speckit-docs-configured" on S1 1.1
    When it is aggregated
    Then the harness-versus-docs comparison pairs "speckit-configured" with "speckit-docs-configured"
    And the site gives "speckit-configured" a setup page with the speckit arm's manual and setup script

  # task-146, F7.5 (REQ-RES-10 and REQ-RES-02 as amended in 1.50): the configured variants published
  @F7.5
  Scenario: The contest form covers a configured arm's configuration
    When the contest form is read
    Then it lists the configured arms and asks whether the setup or the configuration is contested

  @F7.5
  Scenario: The method page states the configuring agent and each configuration
    When the site is built for an execution that ran "speckit-configured" on S1 1.1
    Then the method page names the agent, the model and the caps, and quotes the prompt with its SHA-256
    And lists the configuration's files and the session's patch against the setup's workspace
    And lists the configuration files its docs control did not render

  @F4.9
  Scenario: The method page states the review loop
    When the site is built for an execution whose campaign pins a review loop
    Then the method page names the reviewer, its model and effort, quotes its prompt with its SHA-256
    And states the closing rule, the round cap and what the reviewer's copy lacks

  @F4.9
  Scenario: A run's page shows its rounds
    When the site is built for a run whose loop closed at round 2
    Then the run's page lists both rounds, each finding's severity, file, line and title, and the outcome "clean"

  # task-174, dl-040, REQ-RES-03 as amended in 1.61: repetition campaigns of one key read as one group
  @F5.5
  Scenario: A joined group shows its n and loses the label at 3
    Given the reference campaign's run of one key and two repetition campaigns of the same key
    When the reference execution is aggregated with them and the site is built
    Then the page shows n = 3 for the group, without the preliminary badge, and lists the three runs

  @F5.5
  Scenario: A run of another key is not joined
    Given a repetition campaign whose arm digest differs from the reference campaign's
    When the reference execution is aggregated with the repetition campaigns
    Then that run is a group of its own, and the others read n = 2

  @F5.5
  Scenario: A run that lacks a pin its key needs is refused, never joined
    Given a repetition campaign whose campaign file records no arm digest for the arm
    When the reference execution is aggregated with it
    Then nothing is aggregated and the run and the missing pin are named

  @F5.5
  Scenario: Each group's page reports the runs that kept every check beside the mean
    Given a group of three runs where one check fails once
    When the site is built
    Then the scenario's section reports two of three runs passing every check, and the check not passed in every run

  # task-198 (requirements 1.70, REQ-RES-03 as amended in 1.70): S7's metrics on D's page
  @F6.7
  Scenario: D's page shows M-D1, M-D2 and the regression rates for the scenario that declares them
    Given an execution whose scenario of category D declares defects, non-defects and a shipped suite
    When the site is built
    Then D's page shows M-D1, M-D2 and the hidden and shipped regression rates per step and per arm, each with n
    And the zero-regression counts beside them, and no EvoScore-like score
    And the page of another scenario shows no M-D1 and no M-D2
