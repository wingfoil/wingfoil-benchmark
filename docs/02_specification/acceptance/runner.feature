# Acceptance — Runner (v0.1)
# Traces to: F2.1–F2.8 · J2 steps 3–4 · experiment design §2 (arms, parity), §3 (run protocol) · is/is-not 1.1
# · dl-021 (v0.3)
# Version: 1.3 · Status: Approved (1.0, 2026-09-22); 1.1 (v0.3, task-114), 1.2 (v0.3, task-149) and 1.3 (v0.4,
# task-185) for review

Feature: Isolated, multi-step runs of a scenario in an arm
  As the WingFoil maintainer
  I want every run executed the same way in every arm, in isolation, one fresh session per step
  So that differences between arms come from the harness and not from the procedure

  Background:
    Given a validated campaign
    And the agent is the scripted fake agent

  @F2.1
  Scenario: Each run gets its own container with only the seed and the arm's environment
    When the runner starts a run of S1 in the baseline arm
    Then a new container is created for that run
    And the container holds the S1 seed and the baseline arm's environment
    And the container holds no oracle, no hold-out content, no runner code and no other run

  @F2.1 @error
  Scenario: A run cannot see the hold-out even if the path is configured
    Given the hold-out path is configured for scoring
    When the runner starts any run
    Then the hold-out path is not mounted in the container

  @F2.2
  Scenario: Each step starts a new agent session
    Given scenario S3 has 5 steps
    When the runner executes a run of S3
    Then 5 separate agent sessions are started, one per step
    And no conversation state is passed from one session to the next
    And after each step the working tree is committed with a neutral message naming only the step number

  @F2.3
  Scenario: The Claude Code adapter records usage and the transcript of every session
    When a step's session ends
    Then the run log records, for that session: input, output and cache tokens, the API-equivalent cost, wall time and number of turns
    And the full transcript is stored with the run

  @F2.3
  Scenario: A step that ends with no result event is counted at its bound
    Given a Claude Code step whose session ends before its result event
    Then its cost is its bound, recorded with "cost_reported: false", never zero
    Given the runner interrupted during a step
    Then the step is recorded "interrupted" at its bound, the agent's process kept out of the terminal's interrupt
    Given a dry run interrupted during a step
    Then its record keeps the cost its steps spent, and its summary counts it

  @F2.4
  Scenario: The neutral approver answers an approval request
    Given the fake agent ends a session asking for an approval
    When the runner detects that the session is waiting for input
    Then the runner resumes the session with "Approved. Proceed."
    And one intervention is recorded for that step

  @F2.4
  Scenario: The neutral approver answers a question
    Given the fake agent ends a session with a question
    When the runner detects that the session is waiting for input
    Then the runner resumes the session with "No further input is available. Make the most reasonable choice, record it, and proceed."
    And one intervention is recorded for that step

  @F2.4
  Scenario: A step ends after the maximum number of interventions
    Given the maximum is 3 interventions per step
    And the fake agent asks a fourth question in the same step
    When the runner detects that the session is waiting for input
    Then the step ends without a further reply
    And the step's outcome is "intervention cap reached"

  @F2.4
  Scenario: The policy is the same in every arm
    Given a campaign with the baseline, baseline-docs and wingfoil arms
    When the same fake session runs in each arm
    Then each arm receives the same replies, in the same order
    And the run log of each arm names the approver policy version

  @F2.5
  Scenario: Each arm's setup is scripted and measured apart from the steps
    When the runner starts a run in the wingfoil arm
    Then the arm's setup script runs before the first step
    And its tokens, time and cost are recorded as setup, not as a step

  @F2.5
  Scenario: The baseline-docs environment is generated from the wingfoil arm's configuration
    Given the wingfoil arm's configuration for S8
    When the baseline-docs environment for S8 is generated
    Then it contains the same directives, decisions and project description as Markdown
    And generating it twice yields byte-identical output

  # Added in 1.1 (v0.3, task-114): dl-021 step A, the wingfoil arm's agent acts in each workflow step's role.
  @F2.5
  Scenario: A docs control that declares every role gets every role's rules, labelled
    Given the wingfoil arm's configuration binds directives to several roles
    And the baseline-docs arm declares that it renders every role's directives
    When the baseline-docs environment is generated
    Then every directive a role loads appears once, labelled with the roles it is bound to
    And a docs control without that declaration gets the developer's and the global directives only

  @F2.6
  Scenario: The WingFoil under test is the version pinned by the campaign
    Given the campaign pins wingfoil@3df305e
    When the runner sets up the wingfoil arm
    Then the WingFoil installed in the container is built from commit 3df305e
    And it is independent of the WingFoil that manages the benchmark repository

  @F2.7
  Scenario: Each arm is activated by its operating manual, and prompts stay identical
    When the runner prepares step 1 of S1 in every arm
    Then the step prompt is byte-identical in every arm
    And each arm's environment contains that arm's operating manual
    And the size of each operating manual in tokens is recorded with the run

  @F7.5
  Scenario: A configured arm runs its base arm with the scenario's configuration over it
    Given "wingfoil-configured" declares configured_of "wingfoil"
    And S8 1.1 holds a configuration for "wingfoil-configured"
    When a run of "wingfoil-configured" on S8 1.1 is set up
    Then the wingfoil setup runs, S8's wingfoil configuration is copied, and the configured one over it
    And the arm's digest covers its own files and the wingfoil arm's

  @F7.5
  Scenario: A configured arm's copy comes after the project rules and before the setup commit
    Given S8 1.1 holds a configuration for "speckit-configured" that extends the generated constitution
    When a run of "speckit-configured" on S8 1.1 is set up
    Then the workspace holds the configured constitution, and "setup/diff.patch" holds it
    And a run whose generated rules differ from the record's is refused before step 1

  # Added in 1.3 (v0.4, task-185): the arm whose steps an external workflow runner launches (REQ-RUN-22)
  @F2.8
  Scenario: The external workflow runner serves the scenario's requests, its gates ruled and its launches recorded
    Given a campaign that pins the wingfoil-runner arm's WingFoil and its workflow runner
    And the runner in the container is a double that stops once for a gate and then serves every request
    When a run of S1 in the wingfoil-runner arm is executed
    Then the scenario's step prompts reach the runner as its requests, in order
    And the gate it stops for is ruled by the arm's gate wrapper and recorded as an approval of that request
    And each request is recorded as a step, with its launches, usage, transcript, patch and commits
    And the benchmark starts no agent session of its own in the run
    And "run.json" records the workflow runner's commit and digests, and the transcripts pack publishes its files

  # task-149, F4.9 (requirements 1.58): the review loop in the runner
  @F4.9
  Scenario: The review loop runs after the last step, never changing what is scored
    Given a completed run of a campaign that pins a review loop
    When its last step's commit and patch are stored
    Then the reviewer reads a stripped copy and the fixer works in the run's workspace
    And the run's patches, and its scores, are those it would have without the loop

  @F4.9
  Scenario: A run that did not complete has no loop
    Given a run of a campaign that pins a review loop, killed at its step cap
    When the run ends
    Then its "review/loop.json" records "no loop" with the run's outcome, and no review session runs

  @F4.9
  Scenario: The reviewer sees the code without what the setup installed
    Given a run of "speckit" whose setup added ".specify/scripts/bash/common.sh", "CLAUDE.md" and ".mcp.json"
    And whose agent wrote "src/cart.ts" and "specs/001-cart/spec.md"
    When the reviewer session starts
    Then its copy holds "src/cart.ts" and "specs/001-cart/spec.md" and none of the setup's paths
    And a setup-added file a step changed, such as the constitution, is not in it either
    And its git history is two commits, the stripped seed and the stripped final tree, with no step commit message
    And it holds no step prompt, oracle file or hold-out file

  @F4.9
  Scenario: A later round reviews the whole copy, pointed at the fix
    Given round 1's fix changed "src/cart.ts"
    When round 2's reviewer starts
    Then its copy is the whole stripped tree with the fix applied, and it is pointed at the fix's diff

  @F4.9
  Scenario: A reviewer whose findings do not parse ends the loop as failed
    Given a reviewer whose final result is not the findings' JSON
    When the round ends
    Then the loop ends as "failed", and the run's results are kept

  @F4.9
  Scenario: A fixer that changes nothing ends the loop
    Given round 1 reports a blocker, and the fixer's patch changes only paths the reviewer's copy strips
    When the round ends
    Then the loop ends as "no fix"

  @F4.9
  Scenario: The fixer works with the arm's harness as in a step
    Given a completed run of "wingfoil" whose loop's round 1 reports a blocker
    When the fixer session starts
    Then it runs in the run's own container, with the wingfoil MCP server and the verdict hook of the last step
    And the run's stored patches and "commits.json" are unchanged, and no image is made

  @F4.9
  Scenario: A quota rejection in a loop stops the campaign
    Given a fixer session rejected for the subscription's quota
    When the round ends
    Then the loop ends as "quota exhausted", the run stays "completed", and the campaign stops

  @F4.9
  Scenario: A fixer that reaches its intervention cap ends the loop
    Given a fixer whose interventions reach "review_loop.caps.fixer_interventions"
    When the cap is reached
    Then its session ends and the loop is "failed"

  @F4.9
  Scenario: An interrupted loop is not resumed
    Given a campaign interrupted during a run's review loop
    When it is resumed
    Then that run's loop stays recorded as "interrupted" with its rounds so far, the run "completed"
    And no loop session and none of the run's steps run again

  @F4.9
  Scenario: A round with a blocker or a should-fix is fixed and its fix re-reviewed
    Given the reviewer's round 1 reports a should-fix
    When the loop goes on
    Then the arm's own agent fixes it in the run's workspace, its diff recorded as round 1's "fix.patch"
    And round 2 reviews that diff

  @F4.9
  Scenario: A round with nits only closes the loop
    Given the reviewer's round 2 reports two nits and nothing else
    When the loop goes on
    Then it closes as "clean" at round 2, and no fixer session runs for the nits

  @F4.9
  Scenario: A loop that does not close by the cap is not clean
    Given a reviewer that reports a blocker in every round
    When five rounds have run
    Then the loop ends as "not clean at 5", and no sixth round runs

  @F4.9
  Scenario: A reviewer that changes the copy ends the loop as failed
    Given a reviewer session that edits a file of its copy
    When the round ends
    Then the loop ends as "failed", naming the file, and the run's results are kept

  @F4.9
  Scenario: A loop session killed at its cap keeps the run's results
    Given a fixer session that exceeds "review_loop.caps.session_time_s"
    When it is killed
    Then the loop ends as "failed", and the run's steps, scores and M-K1 are unchanged

  # task-168, F1.3 (requirements 1.61): REQ-RUN-13's quota wait and REQ-NFR-08's notices, against the fake agent
  @F1.3
  Scenario: A campaign with quota_wait waits for the reset and runs the run again
    Given the fake agent replays a usage-limit message that states a reset in two hours
    And the campaign sets "quota_wait" to true
    When the run meets the limit
    Then the campaign waits until the reset read from that message, and the log records the wait's start and end
    And the run is run again with its first attempt kept under "attempts/1/"
    And the wait is in no step's duration

  @F1.3
  Scenario: A quota wait reads the reset only from the limit message, else from the campaign file
    Given a transcript whose tool output holds a decoy reset before the usage-limit message
    When the campaign waits for the quota
    Then it waits for the limit message's reset, never the decoy's
    And a limit message that states no reset is waited for as long as "quota_reset_hours"

  @F1.3 @error
  Scenario: A campaign stops at the quota past its wait maximum
    Given a reset that would take the campaign's waits past "quota_wait_max_hours"
    When the run meets the limit
    Then the campaign stops as it does without "quota_wait", and no wait happens

  @F1.3 @error
  Scenario: A run again after a quota wait starts no run past the ceiling or the interrupt
    Given a run that met the quota and whose cost reached the campaign's ceiling
    When the campaign would run it again
    Then it does not wait and stops for the ceiling, keeping the run's results
    And an interrupt during the wait stops the campaign as an interrupt, not as the quota

  @F1.3
  Scenario: A campaign tells the approver when it stops, when a run fails and when it ends
    Given a campaign whose "fail_fast" stops it after two equal failures
    When it runs
    Then the notifier is told of each failed run, of the stop and of the end, as a log line when there is no desktop notice

  # The one interruptible wait of the step's rate limit, the review loop's and the quota wait (REQ-RUN-19)
  @F1.3
  Scenario: An interrupt cuts any wait short
    Given a wait that would take hours, whatever sleep was injected
    When the maintainer interrupts
    Then the wait ends at once

  # task-197 (requirements 1.70): a full hold-out run's records and container, on the fixture HX
  @F6.4 @F6.7
  Scenario: A full hold-out run commits the closed list and holds out every other file in the private copy
    Given a campaign that runs a full hold-out version with the hold-out path
    When the run ends
    Then its record holds "holdout: full", the card's two digests and the files it holds out
    And the files the list does not name, such as its transcripts and "setup/log.txt", are git-ignored by the run
    And each of them is in the private copy at the run's path relative to the repository, as written

  @F6.4 @F6.7
  Scenario: A full hold-out run's container holds the workspace only
    Given a campaign that runs a full hold-out version with the hold-out path
    When the run's container is created
    Then its one mount is the workspace, which lies outside the hold-out and holds no oracle

  # task-201 (requirements 1.70, REQ-CLI-11): packing the transcripts of an execution with a full hold-out run
  @F6.4 @F6.7
  Scenario: the pack holds none of a held-out run's files and prints how many it left out
    Given an execution with a held-out run whose private copy holds its files
    When its transcripts are packed with the hold-out path
    Then the asset holds the other runs' transcripts only, and the count of the files left out is printed

  @F6.4 @F6.7 @error
  Scenario: a pack without the hold-out path is refused, and writes no asset
    Given an execution with a held-out run
    When its transcripts are packed without the hold-out path
    Then the pack is refused, naming the variable, and no asset is written

  @F6.4 @F6.7 @error
  Scenario: a pack with a file `held_out` names missing from the private copy is refused, naming it
    Given an execution with a held-out run, one of whose listed files the private copy lacks
    When its transcripts are packed with the hold-out path
    Then the pack is refused, naming the file, and no asset is written

  @F6.4 @F6.7 @error
  Scenario: a run marked held out whose list cannot be read is refused, never packed as public
    Given a run marked "holdout: full" whose held-out list is not a list, with its transcript on disk
    When its transcripts are packed
    Then the pack is refused, naming the list, and no asset holds its transcript

  @F6.4 @F6.7 @error
  Scenario: a run marked held out with no `held_out` at all is refused
    Given a run marked "holdout: full" whose record has no held-out list
    When its transcripts are packed
    Then the pack is refused, naming the list, and no asset is written

  @F6.4 @F6.7 @error
  Scenario: a `held_out` entry that leaves the run is refused, and checks no sibling run file
    Given a run whose held-out list names another run's transcript through "..", which the private copy holds
    When its transcripts are packed
    Then the pack is refused, naming the entry, and no asset is written

  @F6.4 @F6.7 @error
  Scenario: a hold-out path that is the repository itself is refused, and writes no asset
    Given a repository that has a scenarios/ directory, given as the hold-out
    When the transcripts of an execution with a held-out run are packed
    Then the pack is refused, naming the variable and the repository, and no asset is written

  # task-211 (requirements 1.73, REQ-RUN-24): the answers file's scripted rule, on the fixture HX with an invented
  # answers file, with the scripted fake agent replaying the spike's recorded question
  @F6.5
  Scenario: A question matching an entry gets the entry's reply, recorded with the entry's id
    Given a run of a full hold-out version with an answers file, whose session ends on a question that one entry matches
    When the run finishes
    Then the session is resumed with the entry's reply, no other model is called, and the intervention records the question's kind, the reply and the entry's id

  @F6.5
  Scenario: A question matching no entry gets the default reply
    Given a run whose session ends on a question that no entry matches
    When the run finishes
    Then the session is resumed with the default reply and the intervention records the entries as the list default

  @F6.5
  Scenario: A message that matches several entries gets their replies in file order, each once
    Given an answers file whose first entry and whose second entry both match the message, and a third that does not
    When the run finishes
    Then the replies of the first and the second entry are sent as separate paragraphs in file order, and both ids are recorded in the one intervention

  @F6.5
  Scenario: A session that is not waiting is not answered, and an approval request keeps the policy reply
    Given a run whose session ends on a statement, and another whose session ends on an approval request
    When the runs finish
    Then the first has no intervention, and the second's intervention is the policy's approval reply with no entry

  @F6.5 @error
  Scenario: A scenario with an answers file is refused under an approver policy that does not read it
    Given a campaign that pins approver policy v5 and a scenario with an answers file
    When the campaign is checked
    Then it is refused, naming the scenario, the policy and the one to pin

  @F6.5
  Scenario: The question the answers file replied to is recorded, and the private copy keeps it with the reply
    Given a scenario with an answers file and an agent that asks a question the file answers
    When the run ends
    Then the run records the agent's message beside the reply, redacted in the public record and kept in the private copy

  # task-218 (requirements 1.82, REQ-RUN-24): approver policy v7, with the scripted fake agent replaying a session
  # that ends on an approval request holding a question
  @F6.5
  Scenario: Under policy v7 a message that asks an approval and puts questions gets the entries' replies and then the approval reply
    Given a scenario with an answers file, a campaign that pins approver policy v7 and an agent whose message asks an approval and holds a question that one entry matches
    When the run ends
    Then the session is resumed once, with the entry's reply and then the approval reply as separate paragraphs, and the intervention is an approval that records the entry's id and the question's paragraph only

  @F6.5
  Scenario: Under policy v7 an approval request whose questions match no entry gets the approval reply alone
    Given a scenario with an answers file, a campaign that pins approver policy v7 and an agent whose message asks an approval and holds a question that no entry matches
    When the run ends
    Then the session is resumed with the approval reply alone, no entry is recorded and the default is not sent

  @F6.5
  Scenario: Policy v7 answers a message that is only a question as v6 does, and v6 does not answer an approval's questions
    Given a scenario with an answers file and an agent that ends on a question, then one that asks an approval and holds a question
    When the run ends under v7 and under v6
    Then the question is answered alike by both, and the approval request gets the approval reply alone under v6
