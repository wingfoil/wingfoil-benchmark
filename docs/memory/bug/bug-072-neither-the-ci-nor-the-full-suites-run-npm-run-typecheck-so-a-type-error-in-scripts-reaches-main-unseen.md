---
id: bug-072-neither-the-ci-nor-the-full-suites-run-npm-run-typecheck-so-a-type-error-in-scripts-reaches-main-unseen
type: bug
title: "Neither the CI nor the full suites run npm run typecheck, so a type error in scripts/ reaches main unseen"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["v0.4","review-practice","ci"]
---

## Context

Found on 2026-12-22 by the review of task-208 (the fix of bug-058), looking for the other cases of bug-058's class: a
type error that reaches `main` because no gate on the way runs the project-wide typecheck. `npm run typecheck`
(`tsc --noEmit`, `checkJs` and `strict` over `scripts/` too) runs only in `scripts/pre-review.sh`, which an agent runs
by hand. `.github/workflows/ci.yml` runs `npm run lint`, `npm test`, `npm run build`, `test:bin`, `test:runner` and
`test:docker`; `scripts/full-suites.sh` runs the same stages (LINT TEST BUILD BIN DOCKER RUNNER). `npm run build`
compiles `tsconfig.build.json` (`src/` only), so a type error in `scripts/` passes both, as bug-058 did from
2026-12-01 to 2026-12-22.

## Expected

A type error anywhere `tsconfig.json` covers turns the CI and the full suites red, so `full-suites-gate.sh` refuses
the branch before review.

## Actual

The CI and the full suites stay green with `npm run typecheck` red; only `pre-review.sh` sees it.

## Fix (proposed, for the approver's choice)

A `TYPECHECK` stage in `scripts/full-suites.sh` (and its code in the summary line `full-suites-gate.sh` reads) and an
`npm run typecheck` step in `.github/workflows/ci.yml`, with a docs test pinning both, red first.
