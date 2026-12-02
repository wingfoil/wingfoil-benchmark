---
id: F-052
title: "workflow start --set phase is refused for a plan, as its help offers it"
kind: defect
status: open
wingfoil_version: 0.3.2
answered_by: []
---

New note (task-183).

## Observed

On WingFoil 0.3.2 (`6de2e13c`), `wingfoil workflow start --help` offers `--set <name=value>`, which it describes as
"override a derived plan token: phase=<v> (default: the element's id, else 1) or scope=<v>". In this repository,
`wingfoil workflow start governance-evolution --title "…" --set phase=runner-1.2.11` exited 1 and wrote nothing:

```text
Error: --set phase: memory type 'plan' has no token {phase} in its id_pattern or path
```

The plan type here is the default one, so the documented override never applies to the type the command adds.

## Expected

The help names the tokens that the plan type in use declares, or `--set phase` sets the plan's `phase` field when
the id pattern has no `{phase}` token.
