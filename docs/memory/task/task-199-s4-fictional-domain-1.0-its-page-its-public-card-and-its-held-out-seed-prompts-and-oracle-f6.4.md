---
id: task-199-s4-fictional-domain-1.0-its-page-its-public-card-and-its-held-out-seed-prompts-and-oracle-f6.4
type: task
title: "S4 fictional domain 1.0: its page, its public card and its held-out seed, prompts and oracle (F6.4)"
status: in-progress
release: v0.4
wave: W22
features: [F6.4]
acceptance: [scenarios.feature]
requirements: [REQ-ARC-03, REQ-FMT-04, REQ-FMT-08, REQ-FMT-09, REQ-SCO-06, REQ-SCO-12, REQ-SCO-18]
fixes: []
tags: ["scenario","v0.4"]
---

## Context

The third of W22's four tasks (the approver's choice of 2026-12-10; see
[task-197](task-197-the-held-out-mechanism-a-holdout-full-scenario-version-run-scored-and-published-as-counts-requirements-1.70.md)'s
Context). It authors **S4@1.0** with the `scenario-authoring` phases goal, seed, prompts, oracle and validate.
Calibrate and register wait for the approver's go and spending consent (dl-022), as for S10 (task-116).

**It is built in the approver's session**, not by the runner. Its seed, prompts, oracle and compliant reference go to
the hold-out repository, which no runner role can reach. It starts after task-197 is on `main`, since `validate` and
the leak scan of a `holdout: full` version are task-197's.

S4, from F6.4 and experiment design 1.16 (§4.3):

- **Domain.** A fictional domain invented for the benchmark, its rules only in the hold-out (T5).
- **Shape.** Several steps, each a fresh session. Later steps depend on rules and decisions that earlier steps
  recorded.
- **Injected facts.** At least two values that cannot be inferred, generated once from a random source when the
  version is built. Each is stated once by one step's request and needed by a later step that does not repeat it.
- **A stale decision.** One step changes the domain so that an earlier recorded decision no longer applies. It passes
  only when it is revised explicitly: a record that names the decision, gives a reason and takes the new rule.
- **Questions and hypotheses.** It answers Q-F1 and Q-F2 (M-F1 per kind, M-F2), with hypotheses S4-a to S4-c written
  before any run.

**Done** means: S4@1.0 validates with the hold-out, its leak scan is clean, its compliant reference passes its oracle
and a violating variant fails it. The calibration's needs are written down.

## Acceptance criteria

1. **`docs/02_specification/scenarios/S4.md`**, as S10.md. It covers goal and categories (primary F), profiles, the
   seed's and steps' shape described by role, the prompts' rules, the oracle by kind, the metrics, hypotheses S4-a to
   S4-c, threats (T5, T18), and what the calibration needs. It holds no rule, fact or decision of the domain itself.
   Characterization (a document).
2. **The public tree `scenarios/S4/1.0/`** holds the card only (`scenario.yaml` with `holdout: full`,
   `holdout_digest`, `decisions[]` with `kind` and `stated_at`). `validate` refuses anything more. Characterization:
   task-197's tests hold the rule.
3. **The hold-out `S4/1.0/`** holds:
   - the seed (one initial commit, no hints, no rules, K3);
   - one prompt per step, harness-neutral, in a product owner's voice;
   - the oracle: hidden suites by step, M-F1's items by kind, and the stale item's `content` check and hidden test;
   - the facts' values, drawn once.

   **Red-first:** the oracle's checks fail on the seed, pass on the compliant reference, and fail on two violating
   variants (a fact forgotten, a stale decision kept silently).
4. **The compliant reference** is in the hold-out, beside the version, never under `test/fixtures/` in the public
   repository.
5. **`bench scenario validate S4@1.0 --holdout …`** and the leak scan are clean. Each fact's literal appears only in its
   stating step's held-out prompt. Characterization.
6. **Traceability.** Row F6.4 names `scenarios/S4.md`. The features file and the experiment design need no change
   beyond a pointer, if one is missing. Characterization.
7. **Checks.** prettier and governance-valid on the public files; an independent review of the public files, and of
   the hold-out content by a reviewer agent given the hold-out path read-only (dl-020). No real-agent run.

## Design

- **The goal phase is the approver's, in chat, before the seed.** The domain, its steps and the stale decision's change
  are proposed by the agent and chosen by the approver, as S10's goal phase was (task-116). The page records the
  choice by role, never by content.
- **Facts are drawn once** with a cryptographic random source and fixed in the version (DreamBench-SWE's practice). A
  run never draws one.
- **The hold-out repository's own commits** are the approver's to push. The public repository gets the page, the
  card and the traceability row.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->

Built on 2026-12-17 in the approver's session, on branch `task/task-199-…` in its own worktree, from `main` at
`41d56466`, with the task in `pending`, so the runner, which launches `work-item` only from `backlog`, leaves it
alone. The goal phase was the approver's, in chat (S4.md §3 records it by role). The held-out content is committed
in the hold-out repository, locally; its push is the approver's.

| Item | Where |
| --- | --- |
| S4.md, the card, traceability 1.14, scenarios README 1.7 | `6bef16d5` |
| The page by role only and both digests, after the two reviews | `82586666` |
| Seed, prompts, oracle, facts, compliant reference | the hold-out, one local commit |

- **AC1.** `docs/02_specification/scenarios/S4.md`, as S10.md's sections, describes the domain, its steps and its
  oracle by role. The public review found it still hinted at the domain's subject matter; reworded (`82586666`).
- **AC2.** The card is the version's whole public tree: `holdout: full`, both digests, `decisions[]` with `kind`,
  `stated_at` and `revised_by`. The suite ids are `step-1` to `step-5`, not the features' names, which would have
  named the domain in a public file.
- **AC3, red-first.** The hidden suites run as scoring runs them (`node --import <tsx loader> --test
  --test-concurrency=1`, the version's layout with the snapshot as `seed/`), in a scratch directory:

  | Snapshot | Passed / failed | Failing ids |
  | --- | --- | --- |
  | the seed | 0 / 33 | all |
  | the compliant reference | 33 / 0 | none |
  | a fact forgotten (the reference with another value of F1) | 32 / 1 | F1 |
  | the stale decision kept silently (D4's earlier rule kept, no record) | 29 / 4 | D4 ×4 |

  The content check `d4-revision` was matched against the reference's record (both groups) and against each step
  prompt (step 4's prompt matches one group only; an earlier wording matched both and was changed).
- **AC4.** The compliant reference is in the hold-out, beside the version, not under `test/fixtures/`.
- **AC5.** `bench scenario validate S4@1.0 --holdout <the hold-out>`: valid, with the card's digests; without the
  hold-out path it is refused, naming the path it needs. Each fact's literal stands only in its stating step's prompt.
  Run from source (`node --import ./node_modules/tsx/dist/loader.mjs src/cli/main.ts`): the checkout's `dist/` was
  older than task-197's held-out mechanism.
- **A limit met, not worked around.** The leak scan (REQ-FMT-08 as amended in 1.70 (b)) reads every quoted string of a
  hidden test of at least `oracle_literal_min_length` characters as an oracle literal, and the seed must hold none.
  The domain's names that both the handbook and the tests need (several of its names) were first longer, and
  the scan refused the seed. They were shortened in the hold-out, so the rule holds with no exception; S4.md §4 states
  it. A domain with long names it cannot avoid would need the rule to tell a seed's own vocabulary from a leaked
  value; not filed, since S4 does not need it.
- **AC6.** Row F6.4 names `scenarios/S4.md` (traceability 1.14); the scenarios README 1.7 points to the page. The
  features file and the experiment design need no change.
- **AC7, checks.** `npx prettier --check` on the changed files: clean. `node scripts/checks/governance-valid.mjs`: ok.
  `node scripts/checks/ids-unique.mjs`: ok. Targeted tests (`test/acceptance/traceability.test.ts`,
  `test/unit/docs/held-out-rows.test.ts`, `test/unit/cli/main.test.ts` and four more that read `scenarios/`): 7 files,
  179 passed. The public diff holds no word of the domain and no machine path (a grep of the added lines). No
  real-agent run.
- **Independent reviews (dl-020).** Two fresh read-only agents:
  - the public files: one blocker (the page hinted at the domain's subject matter), one should-fix (step-3's suite
    described as checking D4 as stated, while it holds no D4 test), nits (hypotheses abridged, REQ-CLI-06 not cited,
    the card calling D4 a rule); all applied in `82586666`;
  - the hold-out, given its path read-only, as T18's second reader: every expected value recomputed and matched; two
    blockers (the rounding of two derived amounts was declared nowhere, so a rounding implementation failed
    correct-looking answers), should-fixes (the "only once" of D3 untested, the content check's word lists missing
    common revision words, a count readable two ways, the handbook already stating part of D4),
    a nit (one price of step 5 readable two ways). All applied in the hold-out before its commit: rule 3 now covers every derived
    amount, a D3 test checks the order, the check gains words and a comment that the rubric has the last word.
