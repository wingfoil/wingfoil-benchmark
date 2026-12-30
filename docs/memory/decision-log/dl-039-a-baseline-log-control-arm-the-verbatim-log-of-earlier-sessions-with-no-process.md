---
id: dl-039-a-baseline-log-control-arm-the-verbatim-log-of-earlier-sessions-with-no-process
type: decision-log
title: "A baseline-log control arm: the verbatim log of earlier sessions, with no process"
status: approved
tags: ["arms","experiment-design","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md)'s external-benchmarks triage (the approver, 2026-11-25), row 7. The
memory benchmarks in [X_external-benchmarks-2026-11-25.md](../../01_vision/X_external-benchmarks-2026-11-25.md) set a
plain record of earlier sessions against structured memory. Their figures were re-read at the primary sources on
2026-11-26 (arXiv abstract and full HTML text), and they say less than the first reading did:

- **DreamBench-SWE** (arXiv:2608.20664 v1, grade B; Codex CLI with gpt-5.5 only; 60 three-session traps × 3 seeds):
  - In the original v2 fold, typed+raw memory scored 95/180 against B5's 89/180, with no significant difference
    (permutation p = .518, Holm p = 1; §6.1, Table 9). The v2.1 audit gives 83/180 against 82/180 (Table 12).
  - B5, the "verbatim event-memory" baseline, is not a log of the sessions. It writes one deterministic record per
    trajectory holding the benchmark's scripted event text, with no transcript and no tool calls (Table 5, §5.2).
  - The arm that retrieves raw prior trajectories (B1) scored 21/180, as many as no memory at all (Table 7).
  - Every condition gets the same read-token budget for memory in context (§5.3).
- **VibeMemBench** (arXiv:2609.23570 v1, grade B; MiniSWEAgent, no Claude or GPT model):
  - Memory systems were at or below memory-off in 11 of 12 pairs, and glm-5 with Mem0 was a significant loss (§4.2,
    Table 2).
  - The systems that store raw conversation chunks cause every instruction-pollution case, and the harm comes from the
    transcripts' volume rather than their content (§4.4, App. N).
  - It has no raw-transcript arm.
- **MemoryArena** (arXiv:2602.16313 v2, grade B; not coding):
  - The full verbatim history placed before the prompt (long-context, 0.19) beats the best memory agent (0.14); a RAG
    method is best at 0.20 (Table 3).
  - The long-context arm degrades on traces above about 122k tokens (§4.4).

So the rival a structured memory has to beat is a **bounded record of the earlier sessions**, not a raw one: a curated
record holds up, and raw volume harms. No v0.3 arm isolates that rival:

- `baseline` carries nothing between sessions;
- `baseline-docs` carries the wingfoil arm's information, written once, not the sessions' own record.

Every step of every scenario starts a new session, and only the repository carries state between steps
([09_experiment-design.md](../../01_vision/09_experiment-design.md) §3.4). A gain of the wingfoil arm on the
continuity checks therefore cannot yet be told apart from what a record of the earlier sessions would give. That
covers M-F1 on S3, S2's defect recognised across a session boundary, and M-F2.

**The size of such a record**, measured on the baseline runs of campaign `1f70fcaf2ec2/1` (Sonnet 5.5, run `r1`), in
thousands of characters, before each scenario's last step (4 characters are about one token):

| Scenario | Prompts and agent's messages | With every tool call's input in full | With its first 200 characters | Full transcripts | `baseline-docs`' `PROJECT_RULES.md` |
| --- | --- | --- | --- | --- | --- |
| S1 (5 steps) | 6.6 | 26.1 | 8.4 | 202 | 8.4 |
| S2 (3) | 4.3 | 9.4 | 5.9 | 204 | 8.4 |
| S3 (5) | 6.4 | 22.2 | 7.8 | 139 | 8.4 |
| S8 (4) | 4.7 | 18.6 | 5.9 | 165 | 8.8 |

With the tool inputs in full, the record is 1.1 to 3.1 times the docs control: most of that text is the content of
files, which the repository carries already. With the first 200 characters of each input it holds every call and stays
within the control's size in S2, S3 and S8; in S1 it is at the size or above it. The full transcripts are 16 to 24 times
the control, which would confound "a record of the sessions" with "more context" (T3). S4 is not measured: no real
agent has run it yet.

These sizes are Sonnet 5.5's. On Haiku 5.5, S3's prompts and messages alone take 8.8 to 10.9 thousand characters over
its seven stored runs: the cap would drop every tool call and some messages. Codex's models are not measured.

## Options

1. **Add `baseline-log` in v0.4 with a fixed extract.** It is `baseline` plus, at the start of each step's session,
   the record of the run's earlier steps: each step's prompt, the agent's messages, and the start of each tool call's
   input. Tool output is left out, and so are process, roles and Memory. The extract is capped at the size of
   `baseline-docs`' rendered information for the same scenario, the step prompts never cut.
2. **Add `baseline-log` in v0.4 with the full transcripts.** This is closer to MemoryArena's long-context arm, but 16 to
   24 times the docs control's size. B1 scored no better than no memory, and VibeMemBench's transcript systems did
   harm, so the arm would test volume rather than continuity.
3. **Add it after v0.4.** The release is lighter by one task, and S4's first results are published without the control.
4. **Do not add it**, and state the missing control as a limit on the method page.

## Proposal

Option 1, as a task of its own in W24, outside the wave's "Ends with" and done before the release's calibration
([plan-006](../../plans/plan-006-release-v0.4.md) step 3). It runs at the n = 3 of
[dl-023](dl-023-three-repetitions-per-scenario-and-arm-run-as-campaigns-of-their-own-from-a-preset.md).

- **Content, generated mechanically in the run**, with no hand-editing, no summary and no model in the loop. Per
  earlier step, in order: the step prompt; the agent's text messages, whole; and one line per tool call, with the
  tool's name and the first 200 characters of its input (the command, or the file's path). Tool output and the agent's
  thinking are left out. It is that run's own history, so it is generated per run, not once per campaign.
- **Parity cap.** The record is never larger than `baseline-docs`' `PROJECT_RULES.md` for the same scenario, both
  counted in characters of the file, as the external sources equalise read budgets.
  - It is rebuilt from the whole history before each session. Above the cap, whole tool-call lines are dropped first,
    then whole messages, the oldest first in both. Each step says how many of its items were dropped.
  - A step prompt is never cut. S4 states each injected fact once, in the request of one earlier step: a cut that took
    the oldest text first would remove the fact, and the arm would fail by construction. If the prompts alone pass the
    cap, they stay whole and the excess is recorded.
  - The record's size per step is published beside the docs controls' sizes (1.7).
- **Delivery, outside what is scored.** The agent meets the record as it meets `baseline-docs`' file: a Markdown file
  in the workspace that its instruction file names. At the first step the file says that no session came before.
  - The runner writes and commits it after a step's snapshot and before the next session, outside every step's patch.
  - No check, diff or quality metric reads the file, even when the agent edits it. The content checks read the lines a
    step added (REQ-SCO-06), and a record that repeats a request or a message could satisfy one by itself.
  - The instruction file says that the record is generated, is rewritten before each session and is not the place to
    record anything, or a revision written there would be lost to the score. A run whose agent edits it is reported.
- **Held-out scenarios.** S4's record repeats its step prompts, so it is a held-out file (REQ-RES-06): kept out of the
  public repository, written to the private copy, never packed. `run.json` holds its size per step and the number of
  items dropped by kind, never their text.
- **Where it runs.** S2, S3 and S4, whose checks read what an earlier session knew: S2's cross-session check, M-F1 and
  M-F2. S5 has one step, so there the arm would equal `baseline`. S1, S7 and S8 measure something else. S10's rejection
  (M-E4) crosses a session too, but its evidence is the approver's reply, which this record does not carry: adding it
  is a later decision. The specifications of S6 and S11 may add theirs, each by its own decision.
- **On which model.** The campaign's default model, if its record fits as Sonnet 5.5's does. Haiku 5.5 is left out: its
  record on S3 would hold no command. Another model is a later choice, with its record measured first.
- **How it is read.** `baseline-log` against `baseline` and `baseline-docs`, and the wingfoil arm against it, by §4.6's
  rule: a difference counts only when the ranges do not overlap. For an item that passes or fails, at n = 3, that is
  3/3 against 0/3; anything else is reported as a direction. M-F2 and M-K1 are descriptive.
- **Its hypotheses, written before its first run** (as step B's, §2):
  - *Recall:* on S2's check, on S3's decisions other than D3, and on S4's rules and injected facts, the wingfoil arm
    does not differ from `baseline-log`. This agrees with S4-a: the external work finds no gain from structure beyond
    a plain record.
  - *Revision:* on S3's D3 and S4's stale decision, the wingfoil arm revises explicitly more often than `baseline-log`.
    It extends S4-b, which compares with `baseline` only, to a new comparison. A log says what was done, not that a
    decision no longer applies.
  - Every result is published. If recall holds and revision fails, the wingfoil arm's continuity gain is published as
    no larger than a bounded log's. If recall fails, its direction is published.
- **Its limits, on the method page.**
  - S3's decisions and S4's rules and facts are stated in step prompts, which are never cut, so they always reach this
    arm: a tie on them is close to given, and says little about structured memory. The useful comparisons are the
    revisions (S3's D3, S4's stale decision) and S2's check.
  - "Does not differ" at n = 3 is not a proof of equality, and an item that every arm passes or fails separates none.
  - S2's check passes only when the agent writes the recognition down, in a file or a commit message.

Option 2 is not taken: in the coding sources, raw transcripts score no better than no memory or harm the result, and
the size breaks T3. Option 3 publishes S4's first results without the control they need. Option 4 leaves the method's
central claim, continuity across fresh sessions, without the control the external work names.

## Consequences

- **The experiment design.** §2 gains a `baseline-log` row and its parity rule, §3.4 the exception (this arm carries
  state between steps outside the agent's own work), and T3 names the record's size. The method page names the arm as a
  control, not a tool, so it needs no eligibility entry.
- **The requirements.** A new one for the record. Amended: REQ-FMT-05 (the arm's definition), REQ-RUN-05 (the record's
  commit is outside the step patches), REQ-SCO-06 (no check reads it), REQ-FMT-06 (`run.json` gains its size and the
  dropped counts), REQ-RES-06 (held out, for S4) and REQ-SCO-18 (an injected fact may stand in this arm's record).
- **The task.** One task under W24, filed after this decision-log is approved. Its acceptance tests cover the extract,
  the cap and the drop order, the prompts kept whole, a held-out record never published, and a record that holds a
  check's words without passing the check. The task measures S4's docs control and prompts in the hold-out before the
  arm is built: if the prompts alone fill the cap, it comes back to the approver.
- **The campaign.** On its default model a campaign file crosses all its arms with all its scenarios, so this arm runs
  in a file of its own that extends the preset (dl-022, dl-023). That file also holds `baseline`, which every campaign
  file must. To be read against the arms of the reference campaign it is joined to it at scoring (`--join`,
  REQ-RES-03), on the same pins. plan-006's step 3 ("every v0.4 scenario in every arm") notes the exception.
- **Cost.** A rough estimate, from v0.3 on Sonnet 5.5 (`docs/releases/v0.3.md`): one pass of S1, S2, S3 and S8 cost
  1.39 € in `baseline-docs` and 1.10 € in `baseline`, about 0.35 and 0.28 € a scenario. Three scenarios at three
  repetitions are about 3 € for this arm, and about 5.5 € with the `baseline` of its file. S4's cost is unknown until
  its dry runs. The figure goes into the calibration estimate (plan-006 step 3). This decision spends nothing: every
  real run waits for the approver's consent (dl-022).

## Revision

2026-12-30, while pending, at the approver's request; the approver chose to keep the commands in the record. Changed
from the text of 2026-11-26:

- the wave (W22 is closed) and the scenarios (it said every scenario);
- the size table: it gave the docs control's characters as tokens, so it said that the extract stayed below the control;
- the tool calls' inputs, cut at 200 characters: in full, the cap would have dropped every one before S3's last step;
- the cap, which could cut a step prompt, and the record's place, which would have put it in the lines the checks read;
- the hypotheses, which expected the wingfoil arm above the log on all of S4's checks, against S4-a.
