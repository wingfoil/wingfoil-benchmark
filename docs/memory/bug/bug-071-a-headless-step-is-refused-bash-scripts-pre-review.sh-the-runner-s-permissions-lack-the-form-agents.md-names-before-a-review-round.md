---
id: bug-071-a-headless-step-is-refused-bash-scripts-pre-review.sh-the-runner-s-permissions-lack-the-form-agents.md-names-before-a-review-round
type: bug
title: "A headless step is refused bash scripts/pre-review.sh: the runner's permissions lack the form AGENTS.md names before a review round"
status: approved
fixed_by: task-208-fix-bug-058-and-bug-071-tsc-clean-on-main-and-a-headless-step-may-run-pre-review.sh
tags: ["runner","review-practice","v0.4"]
---

## Context

Found on 2026-12-22 in task-207's build step (`work-item.start`, step `build_1` of the line `trunk`): the agent ran
`bash scripts/pre-review.sh main`, the form [AGENTS.md](../../../AGENTS.md) names before a review round, and the launch
refused it ("This command requires approval"). The task notes recorded the refusal, and review round 1 found the
markdown line over 120 characters that the script would have shown. The approver's ruling on N-128 named the same
form, so a later fix step would have been refused it too. Severity: should-fix; it hides one of the checks every
review round starts from.

## Expected

A headless step of the runner's line may run the checks AGENTS.md asks for before a review round in the form AGENTS.md
names: `bash scripts/pre-review.sh main` is allowed, as `npm run pre-review -- main` already is.

## Actual

`config/runner.yaml`'s `permissions.extra` lists `npm ci`, `npx tsc`, `node --test` and `node scripts/checks/`, but no
`bash scripts/pre-review.sh`. The `.claude/settings.json` allow `Bash(bash scripts/pre-review.sh *)` (task-206) does
not reach a launch, whose tools the runner sets. `npm run pre-review -- main` passes, so an agent that tries the npm
form gets the check and one that follows AGENTS.md does not.

## Suggested fix

`permissions.extra` gains `Bash(bash scripts/pre-review.sh:*)`, with a line in `test/unit/docs/runner-config.test.ts`
that pins it (red first). Small enough to share a task with [bug-058](bug-058-tsc-is-red-on-main-scripts-exec-bits.mjs-from-task-167-leaves-its-split-results-possibly-undefined-so-pre-review-fails-on-every-branch.md),
whose red `tsc` makes the same check useless on every branch.
