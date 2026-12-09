---
id: bug-066-the-wingfoil-runner-arm-s-steps-lose-turns-to-refused-compound-commands-and-to-guessed-directive-paths
type: bug
title: "The wingfoil-runner arm's steps lose turns to refused compound commands and to guessed directive paths"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["wingfoil-runner-arm","runner","v0.4"]
---

## Observed

task-193's consented dry run of S1@1.1 in the wingfoil-runner arm (N-099, 2026-12-09, `results/dry-runs/265`,
runner-1.2.16, Sonnet 5.5 at effort medium) completed its five requests, but its steps spent turns on refusals. Read
from the run's five step transcripts before they were lost (bug-067):

- **Refused Bash calls:** 68 calls refused by a permission rule (`toolDenialKind: permission-rule`): 14, 15, 14, 11
  and 14 in steps 01-05. They are mostly compound or writing commands: `cd /workspace; cat …`, `cd … && cat …`,
  `python3 - <<'EOF'` scripts that edit the plan's Memory file, `cat >> <plan> <<'EOF'`, `find / -name …`, and
  `wingfoil directives show traceability`. No refusal hit `wingfoil memory show` (bug-064 did not recur). Agents
  retried with a single command or with Edit/Write, and every step completed.
- **Guessed directive paths:** the step prompt names the directives to read ("read them first: doc-versioning,
  documentation, security, security-secrets, traceability.") with no location. S1's setup puts them under
  `.wingfoil/directives/{built-in,custom}/` (`setup/diff.patch`). Agents ran `cat directives/custom/*.md` from the
  project root ("No such file or directory", in steps 01-03), `find / -name traceability.md`, and a correct
  `cd /workspace/.wingfoil && cat directives/custom/…` that was refused as a compound command.

The run's cost (2.70 EUR for five requests) and turn counts (49 to 69 per step) include this friction, so the arm's
efficiency metrics carry it.

## Expected

A step reads the directives its prompt names, at their path, without a refusal. A compound read-only command
(`cd <dir> && cat <file>`) is either allowed by the arm's permissions or avoided because the prompt gives the paths.

Runner 1.2.17 changes how the prompt names directives (only those `.wingfoil/directives/` holds); whether it gives
their paths is to be read when the arm moves past 1.2.16 (adoption waits for 1.2.18, the approver, 2026-12-09).

Class: friction that does not fail a run, but inflates the turns and tokens a harness is measured on. The measure is
the count of permission refusals per step in the next dry run's transcripts.
