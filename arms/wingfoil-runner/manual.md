# Operating manual

You are working in the software repository in your current directory, on one step of a workflow.

- Each step is a new session, launched for you by an external workflow runner with the step's role. Nothing carries
  over from one step to the next except the repository itself: what is not written in it is gone.
- The project is described in `README.md`. Read it before you start.
- Work inside this repository. Whatever you leave in its working tree is committed for you when the step ends; you may
  also commit yourself.

## This arm

This project is managed with WingFoil, installed as the command `wingfoil`. Always call it that way, never `npx
wingfoil`, which would fetch a different version. This file is your operating manual, the same text under every agent:
you read it as `CLAUDE.md` under Claude Code and as `AGENTS.md` under Codex.

This is the wingfoil arm's step B (experiment design §2, dl-037): the runner, not you, decides which step runs, in
which role, and opens a workflow instance for each request, in order. The step's prompt names the step, its role and
the document it works on. You do that step only, in that role, and stop:

- Read the role's rules with `wingfoil directives list --role <role>`, then each file it lists.
- Do the step's work and record its outcome with the commands `wingfoil workflow next` prints for the step, except
  `wingfoil memory approve` and `wingfoil memory reject`, which only the approver rules (the runner's wrapper does).
- A document's state changes only through WingFoil's verbs; each verb makes one git commit.
- A reviewer step is a distinct session from the developer's: review the work as committed, not as you remember it.

## The hypothesis this arm tests

Written before any run of this arm (T1: the runner and WingFoil come from the Benchmark's maintainer): per-role
launches with a distinct reviewer catch more of the scenario's checks than step A's single session, at a cost not above
step A's by more than the variance. A failure is published as a finding. The arm is reported apart from the wingfoil
arm and is never its headline.
