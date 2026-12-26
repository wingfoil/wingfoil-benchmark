# Scenario specifications — common conventions (v0.1)

**Version:** 1.9
**Date:** 2026-12-26
**Status:** Approved
**Traces to:** [09_experiment-design.md](../../01_vision/09_experiment-design.md), [06_features.md](../../01_vision/06_features.md) F3.1, F3.6, F6.1–F6.5, F6.7, F6.8, F6.13; plan [plan-002](../../plans/plan-002-benchmark-specification.md)

---

These conventions apply to every v0.1 scenario (S1, S2, S3, S8). Each scenario spec states only
what differs from them.

## 1. Decisions from the scenario-specs kickoff (2026-09-22)

| # | Topic | Decision |
|---|---|---|
| K1 | Stack of the seeds | **TypeScript / Node.js 22** for all v0.1 scenarios, so that oracles share the runner's tooling. A Python scenario arrives in v0.3 (v0.4 from sequencer 1.2). |
| K2 | Visibility | All four scenarios are **public**, so that they can be rerun without the hold-out. Each one also has **hold-out additions** (extra tests, variants), kept in the private repository (T13). Fully hold-out scenarios start in v0.3 (v0.4 from sequencer 1.2). |
| K3 | Project rules | A scenario's rules (directives, decisions to follow) live **only in the arm's environment**: none in baseline, Markdown in baseline-docs, WingFoil directives and Memory in wingfoil. The seed carries no `CONTRIBUTING.md` with rules. |
| K4 | Cost sizing | The per-run target of the experiment design (§6, about 1.2 € on Sonnet 5) is **indicative, with a loose gate**, until dry runs (F3.3) provide real data. The budget is then revised. Step counts below are sized with that target in mind. |
| K5 | WingFoil under test | Scenarios and the runner are developed against the **WingFoil 0.2 pre-release** in the WingFoil repository, pinned to a commit when the arm is built (during development `3df305e`; from calibration the release `v0.2.2`, amended in 1.3). Compared with the v0.1 release it adds `memory submit/approve/reject/deprecate/history`, `directive create/assign/remove`, read-only MCP Resources and MCP Prompts that load role directives (mutating MCP Tools come in a later build; amended in 1.1). It still has **no workflow engine**. Note: WingFoil's `package.json` still says `0.1.0`, so the version string does not identify the build. The commit does. The first public campaign still runs on the latest *released* WingFoil (sequencer decision 3): from calibration on, the wingfoil arm runs **v0.2.2** (`12537b62`), which offers the same capabilities, still with no workflow engine and no MCP Tools (amended in 1.3). From v0.2's reference campaign the wingfoil arm runs **v0.3.0** (`cc31d7a8`), which adds a workflow engine that records and routes a workflow's steps and carries none out, still with no MCP Tools; the arm declares the engine (`provides`), though its runs leave it unstarted, since WingFoil's guide has an agent start a workflow only when asked; v0.2's bridge keeps v0.2.2 (amended in 1.4, task-095). |

## 2. What a scenario spec contains

1. **Card:** ID, categories, GQM questions, metrics, result profiles, repetitions and models,
   visibility, number of steps.
2. **Rationale:** why this scenario answers its questions.
3. **Seed:** what the starting repository contains, and what it must not contain.
4. **Required entry points:** the minimal interface the hidden tests call. Everything else is left
   free, so that M-R2 and M-R3 measure real choices.
5. **Steps:** for each step, the intent and what its prompt must say. The final prompt text is
   written in delivery (F6.x) and passes the leak scan (F3.2).
6. **Oracle design:** what the public oracle checks, and what *kind* of hold-out additions exist.
   The content of the hold-out additions is **never** written in this repository.
7. **Capability requirements (F3.6):** harness capabilities the scenario exercises, and whether the
   WingFoil version under development (0.2 pre-release, K5) lacks any.
8. **Scenario-specific threats**, beyond T1–T14.
9. **Open questions.**

## 3. Rules shared by all step prompts

- They are identical in every arm. They name no harness, no tool, no methodology, and do not tell
  the agent how to keep notes or records.
- Each prompt is self-contained for its task, but it does **not** restate information given in
  earlier steps, unless the scenario explicitly measures something else. Continuity is what F
  measures.
- They state the required entry points (§2 item 4) when a step introduces or changes them.
- They are written in English, in the voice of a product owner or a user, not of a test author.

## 4. Oracles, shared rules

- Hidden tests run **outside** the run container, on the per-step snapshots (experiment design §3.7).
- Every oracle is versioned together with its scenario (F3.4).
- Third-party test material is pinned to a commit when it comes from a git repository, or else by the
  SHA-256 of the file as vendored into the oracle. The entry names the files it vendors, which lie in a
  suite, and records their license: an SPDX identifier, or a `LicenseRef-` when the license has none
  (changed in 1.2, dl-002).
- Scripted checks (decision consistency, directive violations, approval reconstructibility) look for
  **content**, never for a specific harness's file or commit format (F4.8).

## 5. Open questions

1. **Approval authority in the wingfoil arm.** WingFoil 0.2 checks approval authority: only an
   identity with the `approver` role may run `memory approve` or `memory reject`. In a run, the
   neutral approver answers "Approved. Proceed." (experiment design §3). Two ways to connect the two:
   - **(a)** the container's git identity is a declared benchmark approver, so the agent executes
     the approval after the neutral approver's reply;
   - **(b)** the runner itself executes the approval command, as the neutral approver's identity,
     whenever the agent asks for it. This counts as an intervention.

   (b) keeps "agents never approve", which is a WingFoil principle, but it needs runner support.
   **Deferred to the requirements phase** (scenario-specs review). It affects M-E3 and the wingfoil
   arm's operating manual. **Answered per scenario in 1.6:** (a) for every scenario but S10; S10 takes (b) in the
   variant (b1) (amendment 1.6).

## 6. Amendments

### Amendment 1.1 (delivery, W3 task-011 spike, 2026-09-25)

- **K5:** WingFoil `3df305e` has **no MCP Tools**. Its MCP server declares only the `resources` and
  `prompts` capabilities: the Resources `wingfoil://dna`, `wingfoil://workflows`,
  `wingfoil://memory/{type}[/{id}]`, `wingfoil://dna/{section}`, `wingfoil://workflows/{name}`, and
  seven role Prompts; `tools/list` answers "Method not found". Its source says so on purpose (Tools are
  a later work item). K5 had listed "mutating MCP Tools" among what the build adds. In the wingfoil
  arm the agent therefore reads through MCP and acts through the CLI
  ([adr-003](../../memory/adr/adr-003-w3-arm-conventions.md) decision 13). No scenario depended on an
  MCP Tool; F2.7's "WingFoil's CLI + MCP" stays true.

Source: [task-011](../../memory/task/task-011-wingfoil-in-the-run-container-spike.md) Execution notes
(Q6), review decision of the approver, 2026-09-25.

### Amendment 1.2 (delivery, W7 task-031, 2026-09-28)

- **§4:** third-party material without a git commit — the examples of a published document, such as S1's
  RFC 6901 §5 and RFC 7386 Appendix A — is pinned by the SHA-256 of the one file it is vendored as, which
  anyone can check with `sha256sum`; git material keeps its full commit. Every entry names its vendored
  files, and they lie in a suite, so that they are hidden from the agent and leak-scanned like the suite's
  tests. A license with no SPDX identifier is written as an SPDX `LicenseRef-`
  ([dl-002](../../memory/decision-log/dl-002-third-party-oracle-material-without-a-git-commit.md),
  requirements 1.10).

Source: [task-031](../../memory/task/task-031-third-party-oracle-material-pinned-by-commit-or-sha256.md),
review decision of the approver at that task's review, 2026-09-29 (`312c4c1`).

### Amendment 1.3 (calibration, task-049, 2026-10-02)

- **K5:** the WingFoil under test from calibration on is the released **v0.2.2** (`12537b62`), the version
  the reference campaign pins, and no longer the development pin `3df305e`. Read from the tag: directives by
  role and the memory life cycle as before; no workflow engine (only `workflow list`); no MCP Tools
  (Resources and role Prompts only). The MCP requests sent to `wingfoil mcp` of the `wingfoil@0.2.2` package
  confirm it: `tools/list` answers "Method not found" (task-049's notes). The runner's container, in the
  Docker tests, shows the setup, the directive commands and the approval working on the tag's build. The
  wingfoil arm's `provides` keep their four values. What v0.2.2 adds that the arm meets: approval authority
  read from the committed `dna.yaml`, a write guard on the memory transitions `approve`, `reject` and
  `deprecate`, and `dna add`, which the setup now uses for the Benchmark Approver.

Source: [task-049](../../memory/task/task-049-wingfoil-v0-2-2-as-the-harness-under-test.md), review decision of
the approver at that task's review, 2026-10-02 (`cd062e2`).

### Amendment 1.5 (v0.3, release-planning, 2026-10-27)

- **K6, saturation**
  ([dl-013](../../memory/decision-log/dl-013-saturation-levels-of-delegation-and-an-external-neutral-control.md),
  as amended at v0.3's planning): a scenario version is **saturated** when every arm reaches the maximum on its final
  hidden tests in every run. A saturated version is revised (a new version), never edited. Every version 1.1 records
  whether its 1.0 was saturated, read from the published campaigns. Levels of delegation and the external control are
  deferred to v0.4, which adds scenarios.
- **K7, the versions 1.1:** S1, S2, S3 and S8 at 1.1 carry the oracle's corrections (content checks v2, the human
  rubric) and S1's step 5 stated (bug-025); what a correction would change in 1.0 is published as an **erratum** for
  1.0, whose results stay as published. A configured variant's configuration (F7.5) is written **per scenario
  version** and versioned with it.

Source: [task-103](../../memory/task/task-103-the-v0-3-vision-and-experiment-design-amendments.md); the approver's
review decision at the task's review.

### Amendment 1.6 (v0.3, W17, task-116, 2026-10-29)

- **S10 (F6.13)**, gates and roles (dl-029, brought ahead): [S10.md](S10.md).
- **Open question 1, for S10 only:** option (b), variant (b1), chosen by the approver in S10's goal phase: the agent's
  identity holds no approver role; the scenario's scripted verdict is carried out by the runner under a separate
  approver identity, through each tool's documented approval mechanism, and given as text to an arm with none; a
  ledger of the verdicts carried out is kept per run. Every other scenario keeps option (a) (dl-029 constraint 5),
  and the difference of treatment is stated where both are read. The runner's support is task-117's (the scripted
  verdicts) and task-118's (the approver's identity, the arms' verdict hooks, the ledger; REQ-RUN-17 as amended in
  1.44).

Source: [task-116](../../memory/task/task-116-s10-gates-and-roles-scenario-dl-029.md); the approver in chat,
2026-10-29 (S10's goal phase).

### Amendment 1.7 (v0.4, W22, task-199, 2026-12-17)

- **S4 (F6.4)**, fictional domain, held out in full (`holdout: full`, requirements 1.70): [S4.md](S4.md). Its page
  describes the scenario by role; its seed, prompts and oracle are in the hold-out.

Source: [task-199](../../memory/task/task-199-s4-fictional-domain-1.0-its-page-its-public-card-and-its-held-out-seed-prompts-and-oracle-f6.4.md);
the approver in chat, 2026-12-17 (S4's goal phase).

### Amendment 1.8 (v0.4, W22, task-200, 2026-12-17)

- **S7 (F6.7)**, legacy refactoring, held out in full (`holdout: full`, requirements 1.70): [S7.md](S7.md). Its page
  describes the scenario by role; its seed, prompts, oracle and compliant reference are in the hold-out.

Source: [task-200](../../memory/task/task-200-s7-legacy-refactoring-1.0-its-page-its-public-card-and-its-held-out-seed-and-tests-f6.7.md);
the approver in chat, 2026-12-17 (S7's goal phase).

### Amendment 1.9 (v0.4, W23, task-212, 2026-12-26)

- **S5 (F6.5)**, spec authoring from an interview, held out in full (`holdout: full`, requirements 1.70 and 1.73):
  [S5.md](S5.md). Its page describes the scenario by role; its seed, prompt, answers file and items are in the
  hold-out. It is the first scenario with no hidden test: the blind judge reads its output (experiment design §4.8).

Source: [task-212](../../memory/task/task-212-s5-s-content-task-the-interview-the-answers-file-and-the-oracle-s-items-in-the-hold-out-and-s5-s-public-card.md);
the approver in chat, 2026-12-23 (S5's goal phase) and 2026-12-26 (its final content).
