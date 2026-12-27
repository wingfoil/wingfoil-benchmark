---
id: bug-073-the-typecheck-covers-5-of-the-34-files-in-scripts-so-a-type-error-in-the-others-is-seen-by-no-gate
type: bug
title: "The typecheck covers 5 of the 34 files in scripts/, so a type error in the others is seen by no gate"
status: approved
# fixed_by: task-…   # set by hand, with the fixing task's id, just before `approved → fixed`
tags: ["v0.4","review-practice","ci"]
---

## Context

Found on 2026-12-27 while drafting the fix of [bug-072](bug-072-neither-the-ci-nor-the-full-suites-run-npm-run-typecheck-so-a-type-error-in-scripts-reaches-main-unseen.md),
whose text says that `npm run typecheck` checks `scripts/` too. `tsconfig.json` includes `src`, `test`, `eslint` and
`*.config.ts`; a file of `scripts/` is checked only when a test imports it. `npx tsc --noEmit --listFiles` on main
(7d6b6b33) lists five: `doc-versions.mjs`, `exec-bits.mjs`, `judge-input-size.mjs`, `markdown-gate.mjs` and
`tokens-per-character.mjs`, of 34 script files. Seven more are the runner's (`scripts/runner/`, kept as announced, not
this repository's to change), which leaves 22 that no typecheck reads. bug-058's error was seen because its file is one
of the five.

## Expected

A type error in any of this repository's own scripts turns `npm run typecheck` red. `scripts/runner/` stays out.

## Actual

`npm run typecheck` is green whatever the 22 files hold. With them included (a copy of `tsconfig.json` outside the
repository), it reports 541 errors: 373 are parameters with no type (TS7006). Without the implicit-any and
unknown-in-catch rules 73 are left; those read are mostly values that may be undefined. Whether any of them is a real
defect has not been checked.

## Fix (proposed, for the approver's choice)

Include `scripts/` in `tsconfig.json`, without `scripts/runner/`, and settle the errors with JSDoc types and guards,
starting with `scripts/checks/`, the automatic checks. A folder may enter at a time, so that each change stays small.
bug-072's fix does not wait for this one.
