---
id: F-051
title: "workflow start adds a plan it cannot submit"
kind: defect
status: open
wingfoil_version: 0.3.2
answered_by: []
---

New note (task-183).

## Observed

On WingFoil 0.3.2 (`6de2e13c`), `wingfoil workflow start governance-evolution --title "governance-evolution —
runner-1.2.11"` committed `wf(plan): add plan-008-…` and then exited 1:

```text
error: plan plan-008-governance-evolution-runner-1.2.11 was added but not submitted: run wingfoil memory submit plan-008-governance-evolution-runner-1.2.11
  missing required field on submit: workflow, phase
```

The added plan has `workflow: ""` and `phase: ""` in its frontmatter. The plan type requires both on submit, and
`workflow start` knows both: the workflow it starts and that workflow's first phase. They were filled by hand, then
`memory submit` moved the plan draft → active. The same happened for plan-007 on 2026-11-25.

## Expected

`workflow start` fills the fields it knows (`workflow: <name>`, `phase: <first phase>`) before it submits, so that
it either starts the plan in one command or fails before it commits anything.
