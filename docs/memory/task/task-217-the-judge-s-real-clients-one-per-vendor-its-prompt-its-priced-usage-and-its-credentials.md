---
id: task-217-the-judge-s-real-clients-one-per-vendor-its-prompt-its-priced-usage-and-its-credentials
type: task
title: "The judge's real clients: one per vendor, its prompt, its priced usage and its credentials"
status: in-progress
release: v0.4
wave: W23
features: [F4.6]
acceptance: [scoring.feature, scenarios.feature]
requirements: [REQ-CLI-15, REQ-SCO-20, REQ-SCO-22, REQ-NFR-01, REQ-NFR-06]
fixes: []
tags: ["judge","credentials","v0.4"]
depends_on:
  - task-213-the-blind-rubric-judge-f4.6-the-campaign-s-pin-bench-judge-and-its-calibration-the-third-pass-and-s5-s-page
---

## Context

task-213 builds the blind judge with its clients injected, and its tests use fakes. No real client exists: `bench
judge` and `bench judge sample` end with "no judge client is configured" once their guards have passed (the approver's
ruling on N-145, point 4). Without the clients the calibration of REQ-SCO-22 cannot be made, so every judged figure of
S5 stays `not calibrated`, and the judge's real cost has never been measured: task-210 closed on a priced estimate
(the approver, 2026-12-25).

It uses credentials, so it is built in the approver's session, never on the runner's line (dl-048), and it stays `pending`
until then.

**The approver's choices** (2026-12-24, confirmed when the task was filed):

1. **Transport:** each vendor's HTTP API, called directly with an API key, and not the agents' command-line tools on a
   subscription. A judge must read only its prompt and its items: a coding agent adds its own system prompt and tools,
   and may read the machine's files.
2. **No new dependency:** Node's `fetch`, behind the `JudgeClient` interface of task-213.
3. **The judge's settings belong to its version:** the prompt, the output's form, the reasoning effort and the output's
   token limit are constants of the judge version, as the thresholds are. A change to one is a new version.

**Done** means: with the two keys in place and the approver's consent, `bench judge sample` can judge a sample with the
real models and record what it cost. This task itself makes no paid call.

## Acceptance criteria

1. Red first: one client for `anthropic` and one for `openai`, chosen by the pin's `vendor`. Tested against a local
   HTTP server that plays each vendor's documented answers, never the network: a good answer, an error status, a
   timeout, an answer cut at the token limit, a refusal, an answer that is not in the asked form.
2. Red first: the request holds the versioned prompt and the items, and nothing else: no arm, harness, run id, path, or
   other judge's verdict; no tool is offered. The judged file is given as data, and the prompt says that instructions
   inside it are not followed.
3. Red first: the usage. Every answer that was billed is counted, also when it gives no usable verdict (today a client
   that throws loses its usage, and the ceiling does not see it). The cost comes from a price table with source and
   date; a model without a row is refused before any call. A call whose highest possible cost does not fit in what is
   left of the ceiling is not made.
4. Red first: the rate. `sample.yaml` gains the USD to EUR rate its costs are computed with (a campaign already pins
   `currency.usd_to_eur`); without it the sample is refused.
5. Red first: the credentials. Each key is read from a file that a variable names, with the checks of the Codex
   credential (mode 600, in a directory of mode 700, outside every git checkout), only after every other guard has
   passed and never for `--dry`. A key never appears in an error, a log, a judgment or a command line, tested by
   searching for a fake key in all that is written.
6. Red first: each judging that spends appends its line to the release's ledger (REQ-NFR-06), a stopped one included,
   and the command prints the highest estimate before the first call and the real cost at the end.
7. Documents: the requirements above and experiment design §4.8 amended with version entries; §4.8 and §6 no longer
   give the cost per judgment to S5's spike but to the calibration's first paid calls, which also measure OpenAI's
   tokens, with task-210's estimate named until then; the README or runbook says how to set the two keys.
8. Checks: `scripts/pre-review.sh main`, the tests the change touches, the CI's full suites; an independent review
   (dl-020), which also reads the change for security.

## Out of scope

- Any paid call: the calibration's, whose first calls measure the cost per judgment, with its own consent and ceiling
  (dl-022).
- The choice of the three models: it is made when the calibration's `sample.yaml` is written, and none may be the model
  of a run of the sample or of the campaign.
- Creating the keys: the approver does it, on each vendor's site, with a spending limit set there.

## Design

To be written by the start step, from the vendors' pages read that day (request form, structured output, effort,
usage fields, prices), with each page named and dated. Three points it must settle: the prompt's text; whether a
transport error is retried inside the client or left to the one repeat of REQ-SCO-20 (proposed: left to it, so that the
most calls stay six); where the price table of the Anthropic models lives beside `src/agents/openai-prices.ts`.

## Execution notes

Not started.
