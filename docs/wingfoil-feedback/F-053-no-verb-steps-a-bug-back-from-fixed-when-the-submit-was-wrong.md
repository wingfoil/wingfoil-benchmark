---
id: F-053
title: "No verb steps a bug back from fixed when the submit was wrong"
kind: gap
status: open
wingfoil_version: 0.3.2
answered_by: []
---

New note (task-195).

## Observed

On WingFoil 0.3.2 (`6de2e13c`), this repository's bug type has the sequence `draft, pending, approved, fixed`, and
`approved → fixed` is a plain `wingfoil memory submit <bug>`. A bug was submitted to `fixed` by mistake: the
repository's traceability rule wants a fixed bug to name a done `fixed_by` task, and this bug had none yet. No verb
moves it back: `memory submit` only moves forward, `memory reject` and `memory park` apply to gated states, and
`memory amend` keeps the state unchanged. The local, unpushed submit commit was undone with `git revert`, outside the
CLI, so the element's history shows a submit and a plain revert commit, not a transition.

## Expected

A verb, gated to the approver, that steps an element back one state with a reason (for example
`memory revert-transition <id> --reason`), recorded as a transition in `memory history`. Or `memory submit
--dry-run`'s output names the checks a repository runs on the target state, so the mistake is seen before it is
committed.
