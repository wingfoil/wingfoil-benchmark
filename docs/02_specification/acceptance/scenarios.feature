# Acceptance — Scenarios (v0.1)
# Traces to: F3.1–F3.6, F6.1–F6.3, F6.8 · J3 · scenario specs (docs/02_specification/scenarios/) · K1–K5
# Version: 1.0 · Status: Approved (2026-09-22)

Feature: Scenario format, hygiene and the v0.1 scenario content
  As the WingFoil maintainer acting as scenario author
  I want scenarios in a checked format, without leaks, versioned and calibrated
  So that every arm faces the same, fair task, and older results stay comparable

  @F3.1
  Scenario: A scenario declares everything the runner and the scorer need
    Given a scenario directory
    Then it declares: an ID, a version, the seed, one prompt per step, the oracle reference, primary and secondary categories, result profiles, the GQM questions it answers, and the capabilities it exercises

  @F3.2
  Scenario: A well-formed scenario passes the validator
    Given scenario S1 as specified
    When the maintainer validates it
    Then validation passes

  @F3.2 @error
  Scenario: A step prompt that names a harness is rejected
    Given a step prompt of S3 that mentions "WingFoil"
    When the maintainer validates S3
    Then validation fails
    And the message names the step and the offending text

  @F3.2 @error
  Scenario: Oracle content that appears in the seed or the prompts is rejected
    Given a hidden test of S2 whose expected value also appears in a step prompt
    When the maintainer validates S2 with the hold-out path configured
    Then validation fails
    And the message names the file and the step, without printing the hold-out content

  @F3.3
  Scenario: A dry run measures the real cost of a scenario in one arm
    When the maintainer dry-runs S1 in the wingfoil arm with the real agent
    Then one run of S1 is executed in that arm
    And its cost per step and in total is recorded as the dry-run cost of S1 in that arm
    And the result is marked as a dry run and never appears in published results

  @F3.4
  Scenario: Changing a scenario creates a new version
    Given S1 at version 1.0 has stored results
    When the maintainer changes a step prompt of S1
    Then S1 must be registered as a new version before it can run
    And the stored results keep pointing to version 1.0

  @F3.4
  Scenario: S1 1.1's step 5 has one reading
    Given S1 1.1
    Then it is valid and passes the leak scan
    And its step 5's request states how a patch describes an item an array gains, loses or moves
    And everything else in it is S1 1.0's
    And S1 1.0 stays registered, unchanged, with its step 5's limit stated on the method page

  @F3.4
  Scenario: S2, S3 and S8 1.1 carry the oracle's corrections
    Given S2, S3 and S8 1.1
    Then each is valid and passes the leak scan
    And each is its 1.0 but for its version and, in S2 and S3, its content check and its rubric
    And S2's duplicate and S3's D3 revision checks match whole words, each with its section in the version's rubric
    And the 1.0 versions stay registered, unchanged

  @F3.5
  Scenario: Hold-out additions are used for scoring only
    Given the hold-out path is configured
    And the hold-out contains additional tests for S1
    When a run of S1 is scored
    Then the hold-out tests are executed on the run's snapshots
    And their results are reported apart from the public tests

  @F3.5 @error
  Scenario: A missing hold-out does not break scoring of public oracles
    Given the hold-out path is not configured
    When a run of S1 is scored
    Then the public oracle is scored
    And the report states that hold-out additions were not scored

  @F3.6
  Scenario: A scenario that needs a missing harness capability is an expected failure
    Given a scenario that declares the capability "workflow engine"
    And the WingFoil under test does not provide it
    When the scenario runs in the wingfoil arm
    Then the run is executed normally
    And its result is marked "expected failure", naming the missing capability
    And it is published as a loss, never skipped

  @F6.1 @F6.2 @F6.3 @F6.8
  Scenario Outline: Each v0.1 scenario is ready for a campaign
    Given scenario <id> as specified in docs/02_specification/scenarios/<id>.md
    When the maintainer validates it and dry-runs it in each of the three arms
    Then validation passes
    And every arm has a recorded dry-run cost
    And the public oracle scores the dry runs without errors

    Examples:
      | id |
      | S1 |
      | S2 |
      | S3 |
      | S8 |

  # task-139, bug-034 (requirements 1.51)
  @F3.1
  Scenario: A scenario version holds no symbolic link and no directive file with an open fence
    Given a scenario version whose scenario.yaml is a symbolic link leading outside it
    When the scenario is validated
    Then it is refused, naming scenario.yaml as a symbolic link
    Given a scenario version with a symbolic link deep in its seed
    Then it is refused, naming the link
    Given an arm configuration whose directive file leaves a code fence open
    Then it is refused, naming the file

  # task-140, F7.5 (requirements 1.50): a scenario version's configurations
  @F7.5
  Scenario: A symbolic link in a configuration is refused
    Given "arms/openspec-configured/" of S3 1.1 holds a symbolic link
    When S3 1.1 is loaded
    Then it is refused, naming the link

  @F7.5
  Scenario: A version 1.0 holding a configuration is refused
    Given S2 1.0 holds "arms/speckit-configured/"
    When S2 1.0 is loaded
    Then it is refused, naming the directory

  @F7.5
  Scenario: The leak scan covers a configuration
    Given a configuration file holds an oracle literal of S2 1.1
    When S2 1.1 is validated
    Then the scan fails, naming the file and the configuration, not the literal

  # task-143, bug-047 (requirements 1.55): an ordinary word an oracle quotes is prose in a configuration
  @F7.5
  Scenario: A configuration may use a one-word literal of the oracle as prose
    Given S2 1.1's oracle quotes "duplicate" as a test group's name
    And a configuration file of S2 1.1 says "duplicate SKUs merged"
    When S2 1.1 is validated
    Then it is valid
    And a configuration holding a literal of more than one word, a non-letter or an inner capital is still refused

  # task-141, F7.5 (requirements 1.50, 1.53): bench scenario configure and the configuring session
  @F7.5
  Scenario: The configuring agent sees the seed and the installed harness only
    When the configuring agent runs for S3 1.1 and "openspec"
    Then its workspace holds the seed and the openspec arm's setup
    And no step prompt, oracle file, hold-out file or other arm's configuration

  @F7.5
  Scenario: The configuring agent writes what it added or changed, and its record
    When a configuring session adds two files and changes one
    Then the three files are written to "arms/openspec-configured/" of the scenario version
    And "configured/openspec-configured.json" records the agent, model, prompt digest, pin, usage, cost and files

  @F7.5
  Scenario Outline: A configuring session's result is refused when it touches what is not configuration
    When a configuring session <does>
    Then no configuration is written, its record states the refusal, and the command exits 1

    Examples:
      | does                         |
      | deletes a file               |
      | writes a symbolic link       |
      | changes "src/index.ts"       |
      | writes CLAUDE.md             |

  @F7.5
  Scenario Outline: A configuring session that writes outside its configuration places is refused
    Given the wingfoil arm declares configuration ".wingfoil/dna.yaml" and ".wingfoil/roles.yaml"
    And the wingfoil arm declares configuration ".wingfoil/directives/custom/**"
    And the wingfoil arm declares state ".wingfoil/directives/custom/.index/**"
    When a configuring session for S1 1.1 and "wingfoil" <writes>
    Then no configuration is written, its record names <path>, and the command exits 1

    Examples:
      | writes                                         | path                                   |
      | adds "src/helpers.ts"                          | "src/helpers.ts"                       |
      | adds ".wingfoil/directives/custom/.index/a"    | ".wingfoil/directives/custom/.index/a" |
      | changes the Benchmark Approver's role          | ".wingfoil/dna.yaml"                   |
      | adds a member with the approver role           | ".wingfoil/dna.yaml"                   |

  @F7.5
  Scenario: A configuration place over a seed file is refused for that version
    Given the speckit arm declares configuration "src/**"
    And the speckit arm is otherwise valid, its state and its constitution's place declared
    When "bench scenario configure S8@1.1 --arm speckit --allow-spending" runs
    Then it is refused before any session, naming the glob and the seed file it matches, and exits 1

  @F7.5
  Scenario: A harness arm's configuration places hold its project rules
    Given the speckit arm declares configuration ".specify/memory/constitution.md"
    And the speckit arm declares its state globs
    And no state glob of the speckit arm matches ".specify/memory/constitution.md"
    When a configuring session for S8 1.1 and "speckit" extends the generated constitution
    Then the configuration is written with ".specify/memory/constitution.md"

  @F7.5
  Scenario: The configuring agent for Spec Kit on S8 sees S8's project rules
    When the configuring agent runs for S8 1.1 and "speckit"
    Then its workspace holds the constitution REQ-FMT-14 generates from S8's rules
    And its record holds that constitution's SHA-256

  @F7.5
  Scenario Outline: A version a run has recorded is never configured again
    Given a dry run under "results/dry-runs/" has run S1 1.1
    When "bench scenario configure S1@1.1 --arm <arm> --allow-spending <flag>" runs
    Then it is refused before any session, and exits 1

    Examples:
      | arm      | flag      |
      | speckit  |           |
      | wingfoil | --replace |

  @F7.5
  Scenario: An existing configuration is kept unless replaced
    Given S1 1.1 holds a configuration for "wingfoil-configured"
    When "bench scenario configure S1@1.1 --arm wingfoil --allow-spending" runs
    Then it is refused before any session, and exits 1

  @F7.5
  Scenario: A version 1.0 is never configured
    When "bench scenario configure S1@1.0 --arm wingfoil --allow-spending" runs
    Then it is refused before any session, naming the approver's choice, and exits 1

  @F7.5
  Scenario: The configuring session runs without the arm's manual and MCP server
    When the configuring agent runs for S1 1.1 and "wingfoil"
    Then the workspace holds no CLAUDE.md and no MCP server is attached during the session
    And the merged manual is back after it

  @F7.5
  Scenario: A configuring session killed at a cap writes its record only
    When a configuring session is killed at the step time cap
    Then its record has the outcome "killed", its cost at its bound and cost_reported false, and no configuration

  @F7.5
  Scenario: A configuring prompt that names a harness is refused before any session
    Given "configuring/prompt.md" names "Spec Kit"
    When "bench scenario configure S1@1.1 --arm speckit --allow-spending" runs
    Then it is refused before any session, naming the prompt, and exits 1

  @F7.5
  Scenario: Without --allow-spending nothing runs
    When "bench scenario configure S1@1.1 --arm speckit" runs
    Then it is refused before any session, with campaign run's message, and exits 1

  @F7.5
  Scenario: A failed replacement keeps the configuration
    Given S1 1.1 holds a configuration for "wingfoil-configured"
    When a "--replace" session for it is refused
    Then S1 1.1 still holds the earlier configuration, and both records are kept

  # task-145, bug-049 (requirements 1.57): configure scans the configuration it writes
  @F7.5
  Scenario: A configuration that leaks is reported by the configure that wrote it
    Given a configuring session for S2 1.1 writes a rule holding an oracle literal of S2 1.1
    When bench scenario configure ends
    Then it exits 1, naming the file and the oracle file, not the literal
    And the configuration and its record stay written

  @F7.5
  Scenario: A configuration holding a literal of the hold-out is reported the same way
    Given a hold-out is set, and a configuring session writes a literal of its S2 1.1 addition
    When bench scenario configure ends
    Then it exits 1, naming only the hold-out file

  # task-197 (requirements 1.70): the held-out mechanism, on the fixture HX, a full hold-out version invented for it
  @F6.4 @F6.7
  Scenario: A full hold-out version's public tree holds its card only
    Given a full hold-out version whose public directory holds a step prompt besides its card
    When the maintainer validates it with the hold-out path
    Then validation fails, naming the prompt's file

  @F6.4 @F6.7 @error
  Scenario: A full hold-out version is not validated without the hold-out path
    Given a full hold-out version
    When the maintainer validates it with no hold-out path
    Then validation fails, naming the scenario and the hold-out path it needs

  @F6.4 @F6.7
  Scenario: Validate reads the seed, prompts and oracle at the hold-out and checks the card's digests
    Given a full hold-out version and its hold-out
    When the maintainer validates it with the hold-out path
    Then validation passes and prints the two digests
    And a held-out oracle file changed afterwards is refused, naming the "oracle" digest
    And a held-out seed file changed afterwards is refused, naming the "inputs" digest
    And a card with no digest is refused, with the values to copy into it

  @F6.4 @F6.7 @error
  Scenario: A fact names the step that states it and a stale decision the check that revises it
    Given a card whose fact has no stated_at, or whose stale decision has no revised_by
    When the maintainer validates it
    Then validation fails, naming the field

  @F6.4 @F6.7
  Scenario: A fact's literal is allowed in its stating step's prompt only
    Given a full hold-out version whose fact is stated by step 1's prompt
    When the maintainer validates it with the hold-out path
    Then step 1's prompt passes the leak scan
    And the fact repeated in step 2's prompt fails it, naming the step and not the literal
    And the fact written in the public card fails it

  @F6.4 @F6.7 @error
  Scenario: A full hold-out version is never configured
    Given a full hold-out version
    When "bench scenario configure" runs on it with spending allowed
    Then it is refused before any session and before the hold-out is read, naming the version, writes no record and exits 1

  @F6.4 @F6.7
  Scenario: Every other literal of a held-out oracle is scanned in the prompts, the seed and the card
    Given a full hold-out version whose hidden test name stands in its seed, in its fact's stating step's prompt and in its public card
    When the maintainer validates it with the hold-out path
    Then validation fails, naming the seed's file, the step's prompt and the card, and not the literal

  # task-198 (requirements 1.70, REQ-FMT-04 (c)): S7's declarations, on the fixture T4
  @F6.7
  Scenario: A scenario declares its defects, its non-defects and its shipped suite
    Given a scenario whose oracle declares two defects, one non-defect and the seed's test directory as its shipped suite
    When the maintainer validates it
    Then validation passes

  @F6.7 @error
  Scenario: A defect or non-defect needs an id of its own and a hidden test, and the shipped suite lies in the seed
    Given a scenario whose declared defect has no hidden test named after it, or whose non-defect repeats a defect's id, or whose shipped suite names a directory the seed lacks
    When the maintainer validates it
    Then validation fails, naming the field

  @F6.7
  Scenario: A shipped test file the agent edited is scored from the seed's copy and counted
    Given a run that breaks what a shipped test checks and edits that test so that its own copy passes
    When the run is scored
    Then the shipped test fails, read from the seed's copy, and the shipped regression is counted at its step
    And the score counts one shipped file changed, and names no path

  # task-211 (requirements 1.73, REQ-FMT-15): the oracle's expected requirements and ambiguities, and the answers file,
  # on the fixture HX with an invented items file and answers file
  @F6.5
  Scenario: A full hold-out version declares its expected requirements, its ambiguities and an answers file
    Given a full hold-out version whose card declares two expected requirements, two ambiguities and an answers file, held with their text
    When the maintainer validates it with the hold-out path
    Then validation passes and prints the digests, which cover the items and the answers file

  @F6.5 @error
  Scenario: Judged items and an answers file need a version held out in full
    Given a scenario that is not held out in full and declares expected requirements, ambiguities or an answers file
    When the maintainer validates it
    Then validation fails, naming each field

  @F6.5 @error
  Scenario: A judged card names the one file the judge reads, and every unusable path is refused naming the field
    Given full hold-out versions whose card declares items and no judged_file, or a judged_file that is absolute, leaves the workspace or has a reserved name in its path
    When the maintainer validates each with the hold-out path
    Then validation fails, naming oracle.judged_file
    And a name reserved at the root only is accepted below the root

  @F6.5 @error
  Scenario: A version not held out in full may not declare a judged file
    Given a scenario that is not held out in full and declares oracle.judged_file
    When the maintainer validates it
    Then validation fails, naming oracle.judged_file

  @F6.5 @error
  Scenario: The oracle's items have unique ids, are not an empty list and have their text in the hold-out
    Given full hold-out versions whose items repeat an id across the two lists, declare an empty list, or lack the text of one item
    When the maintainer validates each with the hold-out path
    Then validation fails, naming the field and the id

  @F6.5 @error
  Scenario: An answers file needs a default, and every entry needs a phrase and an id of its own
    Given full hold-out versions whose answers file has no default, an entry with an empty match, a repeated entry id or an empty phrase
    When the maintainer validates each with the hold-out path
    Then validation fails, naming the answers file and the entry

  @F6.5
  Scenario: A version that declares none of it validates as before
    Given the full hold-out version HX as it was before the items and the answers file
    When the maintainer validates it with the hold-out path
    Then validation passes with the same digests

  @F4.6 @error
  Scenario: No allow-spending refuses before any call
    Given an execution with runs to judge and judges that record their calls
    When the maintainer runs "bench judge" without "--allow-spending"
    Then it is refused naming "--allow-spending", no judge is called and no judgment is written

  @F4.6
  Scenario: The dry option lists the calls it would make and calls nothing
    Given an execution with runs to judge and judges that record their calls
    When the maintainer runs "bench judge" with "--dry"
    Then it lists each run, its items and the most calls it would make, and no judge is called

  @F4.6
  Scenario: A judgment is written for each run that has none and a run that has one is left
    Given an execution of which one run already has a judgment
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the other run gets "judgment.json" and the first run's judgment is unchanged

  @F4.6 @error
  Scenario: A ceiling stops the judgment
    Given an execution whose judgments cost more than the ceiling allows
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the judgment stops, names the ceiling and writes no judgment for the run it did not reach

  @F4.6 @error
  Scenario: A judge version with no passed calibration is refused before any call, naming it
    Given an execution whose judge version has no passed calibration
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused naming the version and no judge is called

  @F4.6 @error
  Scenario: Without the judge clients the command refuses and calls nothing
    Given an execution and no judge client configured
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused saying that no judge client is configured

  # bench judge sample (REQ-CLI-15 as amended in task-213): the calibration's sample has a command of its own
  @F4.6 @error
  Scenario: A sample refuses without allow-spending, before any call
    Given a calibration sample of stored runs and judges that record their calls
    When the maintainer runs "bench judge sample" without "--allow-spending"
    Then it is refused naming "--allow-spending" and no judge is called

  @F4.6 @error
  Scenario: A sample whose element has no recorded consent is refused before any call
    Given a calibration sample whose element is not past its spending gate
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming the element and the consent, and no judge is called

  @F4.6 @error
  Scenario: A sample with no recorded digest of the ratings is refused before any call
    Given a calibration sample whose scenario version records no digest of "ratings.json"
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming the ratings and no judge is called

  @F4.6 @error
  Scenario: A sample whose ratings differ from the recorded digest is refused before any call
    Given a calibration sample whose "ratings.json" differs from its recorded SHA-256
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming the digests and no judge is called

  @F4.6 @error
  Scenario: A sample run that is not stored is refused before any call
    Given a calibration sample that names a run which is not stored
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming the run and no judge is called

  @F4.6 @error
  Scenario: A sample run of another scenario version is refused before any call
    Given a calibration sample that names a run of another scenario version
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming both versions and no judge is called

  @F4.6 @error
  Scenario: A judge equal to the model of a run of the sample is refused, naming both ids
    Given a calibration sample whose judge has the model of one of its runs
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming the judge's model as the model of a run and no judge is called

  @F4.6
  Scenario: A sample judge panel of one vendor is judged
    Given a calibration sample whose panel holds two models of one vendor
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then the sample's runs are judged

  @F4.6 @error
  Scenario: A run already in the sample of another judge version is refused before any call
    Given a calibration sample that names a run already in the sample of another judge version
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming that judge version and no judge is called

  @F4.6
  Scenario: The dry option lists the runs, the inputs and the calls and calls nothing
    Given a calibration sample of stored runs and judges that record their calls
    When the maintainer runs "bench judge sample" with "--dry"
    Then it lists each run, its items, the inputs' size and the most calls it would make, and no judge is called nor a file written

  @F4.6
  Scenario: The judgments are written only to the hold-out calibration directory, never beside a run
    Given a calibration sample of stored runs and judges that record their calls
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then each judgment is in the hold-out's "calibration/<id>/<version>/<judge-version>/judgments/" and no run's directory holds one

  @F4.6
  Scenario: A run already judged in the sample is passed over
    Given a calibration sample of which one run already has its judgment
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then that judgment is unchanged and no judge is called for the run

  @F4.6 @error
  Scenario: The ceiling stops a sample
    Given a calibration sample whose judgments cost more than its ceiling allows
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it stops, names the ceiling and writes no judgment for the run it did not reach

  @F4.6 @error
  Scenario: bench judge still refuses an uncalibrated judge version
    Given an execution whose judge version has no passed calibration
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused naming the calibration and no judge is called

  @F4.6
  Scenario: bench judge reads the judged file from the stored patches and the question from the run's held-out record
    Given a stored run of a scenario held out in full, whose judged file the agent wrote
    When the maintainer runs "bench judge" with "--dry"
    Then the run is listed with its judged file as read, the input's size and the calls, and no judge is called

  @F4.6
  Scenario: A judged file the agent did not write is absent, and one the setup added is stripped
    Given stored runs whose judged file is missing, or was added by the setup
    When the maintainer runs "bench judge" with "--dry"
    Then each run is listed with its judged file as absent or stripped

  @F4.6
  Scenario: A judgment of a held-out run is held out as the private score is
    Given a stored run of a scenario held out in full
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the judgment is listed in the run's held_out and its .gitignore and copied to the private copy

  @F4.6 @error
  Scenario: An element with no consent and a campaign with no judge pin are refused before any call
    Given an execution whose campaign element is pending, or whose campaign pins no judge
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused and no judge is called

  @F4.6
  Scenario: The ceiling is what is left after the campaign's spending and its stored judgments
    Given an execution with a stopped judgment that spent the campaign's ceiling
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused naming the ceiling and no judge is called

  @F4.6
  Scenario: bench judge sample reads sample.yaml, the ratings' digest and the stored runs, and writes only to the hold-out
    Given a calibration's sample.yaml, a recorded digest of ratings.json and a stored run
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then the judgment is written under the hold-out's calibration judgments and none beside the run

  @F4.6 @error
  Scenario: A sample whose ratings changed, or whose element has no consent, is refused before any call
    Given a sample whose ratings.json differs from the recorded digest, or whose element is pending
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused and no judge is called

  @F4.6 @error
  Scenario: A judge equal to the model of a stored run is refused before any call, naming both
    Given an execution whose runs were made with a model that the pin names as a judge
    When the maintainer runs "bench judge" with "--allow-spending" or "--dry"
    Then it is refused naming both and no judge is called

  @F4.6 @error
  Scenario: The dry option passes the calibration gate too
    Given an execution whose judge version has no passed calibration
    When the maintainer runs "bench judge" with "--dry"
    Then it is refused naming the calibration and no judge is called

  @F4.6
  Scenario: A run whose judgment is only in its private copy is not judged again, and its cost stays against the ceiling
    Given a run of a scenario held out in full whose judgment is in its private copy and not in its directory
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the run is not judged again and the judgment's cost is still taken from the ceiling

  @F4.6
  Scenario: The next judgment and stopped numbers are free in the run and in its private copy
    Given a run whose directory and private copy hold different judgment and stopped files
    When the next judgment is written
    Then its number is free in both places

  @F4.6 @error
  Scenario: A file the reader cannot read is refused naming it, never read as empty
    Given a repository without its leak-scan declarations, a held-out record of questions that is not JSON, or a stored run with no setup tree
    When the maintainer runs "bench judge" with "--dry"
    Then it is refused naming the file and no judge is called

  @F4.6
  Scenario: Two runs whose paths differ where a - and a / swap have two keys, and each is judged
    Given a sample that lists spec-kit/m/r1 and spec/kit-m/r1
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then each run has its own judgment file

  @F4.6 @error
  Scenario: A sample that lists a run twice is refused before any call
    Given a sample.yaml that lists one run twice
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused and no judge is called

  @F4.6 @error
  Scenario: A sample.yaml of another judge version that cannot be read is refused, not ignored
    Given a calibration folder of another judge version whose sample.yaml is malformed
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming that version and no judge is called

  @F4.6 @error
  Scenario: The sample's ceiling is what is left after its stored judgments and stopped files
    Given a sample whose stored judgments and stopped files already spent its ceiling
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused naming the ceiling and no judge is called

  @F4.6
  Scenario: A judging prints its highest cost first and its real cost last, and writes its ledger line
    Given an execution to judge, with the consent, the ceiling and the two keys
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the highest cost is printed before the first call and the real one at the end
    And one line is appended to the ledger of the element's release

  @F4.6 @error
  Scenario: A call whose highest possible cost does not fit in the ceiling is not made
    Given a ceiling lower than the highest possible cost of the first call
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused naming the ceiling and no judge is called

  @F4.6 @error
  Scenario: An error a repeat cannot mend, or an interrupt, stops the judging and stores no judgment
    Given a vendor that refuses the key, or a maintainer who interrupts a call
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the run has no judgment, and what was spent is kept and written in the ledger

  # task-222 (requirements 1.85): a panel of one vendor
  @F4.6
  Scenario: A panel of one vendor asks for that vendor's key alone
    Given a campaign whose three judges are models of one vendor
    When the maintainer runs "bench judge" with "--allow-spending" and that vendor's key file only
    Then the run is judged, and with no key file only that vendor's variable is named

  @F4.6 @error
  Scenario: A judge's key is refused unless its file is private, and is found in nothing written
    Given a key file that is missing, readable by others, inside a git checkout or that holds more than one key
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused naming the variable and no judge is called
    And no key is in any file written or text printed

  @F4.6
  Scenario: The dry option never reads a judge's key
    Given neither key variable is set
    When the maintainer runs "bench judge" with "--dry"
    Then the calls are listed and nothing is refused

  @F4.6 @error
  Scenario: A sample.yaml without the exchange rate is refused before any call
    Given a sample.yaml with no currency.usd_to_eur
    When the maintainer runs "bench judge sample" with "--allow-spending"
    Then it is refused and no judge is called

  @F4.6 @error
  Scenario: A vendor that gives no answer twice stops the judging: an outage is never stored as a verdict
    Given a vendor that is unreachable, or whose credit is spent
    When the maintainer runs "bench judge" with "--allow-spending"
    Then the run has no judgment and is still to be judged

  @F4.6 @error
  Scenario: Where what is spent cannot be written, no call is made
    Given a ledger or a private copy that cannot be written
    When the maintainer runs "bench judge" with "--allow-spending"
    Then it is refused and no judge is called

  # What a calibration needs (REQ-CLI-15 as amended in 1.84, task-220): dry runs, one content, the reference, no run yet
  @F4.6
  Scenario: A dry run of the sample is judged, and its judgment is paired with the ratings
    Given a sample that names a run of "dry-runs/<n>" and its ratings
    When the maintainer runs "bench judge sample" and then "bench judge calibrate"
    Then the run is judged from its private copy and its items are pairs of the result

  @F4.6 @error
  Scenario: An execution that is neither a campaign's nor a dry run's is refused when the sample is read
    Given a sample.yaml whose execution is neither "<campaign-id>/<n>" nor "dry-runs/<n>"
    When it is read
    Then it is refused naming the two forms

  @F4.6 @error
  Scenario: A run made on another content of the hold-out is refused before any call, naming it
    Given a stored run whose recorded hold-out digests are not the card's, or that records none
    When the maintainer runs "bench judge sample" or "bench judge"
    Then it is refused naming the run and the digest, and no judge is called

  @F4.6 @error
  Scenario: A hold-out that no longer digests to the card's is refused by the judge's commands before any call
    Given a hold-out whose oracle was edited after the card recorded its digest
    When the maintainer runs "bench judge", "bench judge sample" or "bench judge reference"
    Then it is refused naming the digest and no judge is called

  @F4.6
  Scenario: The reference passes when every requirement is covered, and its judgment is in the hold-out only
    Given a reference specification in the hold-out and judges that find every item covered or flagged
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then it exits 0 and prints the counts by kind
    And the judgment is in the hold-out's "reference/" and nowhere else, and its cost is a line of the ledger

  @F4.6 @error
  Scenario: A requirement the panel finds not covered fails the command, naming ids and never a text or a reason
    Given judges that find one requirement of the reference not covered
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then it exits 1 naming the item's id, and prints no item's text and no reason

  @F4.6
  Scenario: An ambiguity the reference does not flag is named and does not fail the command
    Given judges that find every requirement covered and one ambiguity not flagged
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then it exits 0 and names the ambiguity's id

  @F4.6 @error
  Scenario: A requirement no judge settles is not covered
    Given two judges that differ on a requirement and a third pass that fails twice
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then it exits 1 naming the requirement as unsettled

  @F4.6 @error
  Scenario: The reference is refused before any call without its flag, its consent, its file or a judge apart from the runs' models
    Given a missing flag, an element with no consent, a reference that is missing, empty or a link, or a judge with the model of a run
    When the maintainer runs "bench judge reference"
    Then it is refused naming what is wrong and no judge is called

  @F4.6
  Scenario: The dry option lists the reference's calls and calls nothing
    Given a reference specification in the hold-out
    When the maintainer runs "bench judge reference" with "--dry"
    Then its items, the input's size and the most calls are listed, and no judge is called nor a file written

  @F4.6 @error
  Scenario: The reference and the sample share one ceiling, in both orders
    Given a ceiling that one of the two judgings spends
    When the maintainer runs "bench judge reference" and "bench judge sample", in either order
    Then the second is refused naming the ceiling

  @F4.6
  Scenario: A reference judged already is not judged again until it, the oracle or a model changes
    Given a stored judgment of the reference
    When the maintainer runs "bench judge reference" again
    Then the stored outcome is given with no call
    And after the reference, the oracle or a model changed, a new judgment is written and the one before is kept

  @F4.6 @error
  Scenario: A stopped judgment of the reference keeps what it spent and is not an outcome
    Given a ceiling spent before the reference's judgment ends
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then its usage is kept in a ".stopped" file and no outcome is printed

  @F4.6 @error
  Scenario: A sample that lists no run serves the reference, and is refused by judge sample and judge calibrate
    Given a sample.yaml with an empty list of runs
    When the maintainer runs "bench judge sample" or "bench judge calibrate"
    Then it is refused saying that the sample lists no run, and no judge is called

  @F4.6 @error
  Scenario: Calibrate refuses a judgment of a run the sample does not list, a listed run with none, and a missing sample
    Given a sample.yaml edited after its runs were judged, or removed
    When the maintainer runs "bench judge calibrate"
    Then it is refused naming the judgments that differ or the missing file, and no result is written

  @F4.6
  Scenario: A stored judgment is not the outcome of a card that asks for other items
    Given a stored judgment of the reference, and a card that then makes one of its ambiguities a requirement
    When the maintainer runs "bench judge reference" again
    Then the reference is judged again on the items the card now asks for

  @F4.6 @error
  Scenario: A reference whose ledger line cannot be written fails, its judgment and outcome kept
    Given a ledger that can no longer be written once the judging started
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then it exits 1 naming the ledger, and the judgment is stored and its outcome printed

  @F4.6
  Scenario: What a killed judging of the reference may have spent counts against the shared ceiling
    Given the progress file a killed judging of the reference left
    When the maintainer runs "bench judge reference" again
    Then its cost is counted against the ceiling

  @F4.6
  Scenario: A harness named in the reference is marked in its judgment
    Given a reference specification that names a harness
    When the maintainer runs "bench judge reference" with "--allow-spending"
    Then the judgment lists the name as leaked
