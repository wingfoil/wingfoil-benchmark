import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { renderMarkdown } from '../../../src/site/markdown.js';
import { METHOD_FILE } from '../../../src/site/method.js';
import { repoPath } from '../../support/paths.js';

/**
 * Every statement the method page owes, by its anchor in `site-content/method.md`, with where it comes from
 * (task-046, the approver's choice 3): a requirement, an ADR, a decision-log, a task's design, or a wave's
 * "Due before" line in rel-v0-1. A statement removed from the page, or added without a source, fails here.
 */
const STATEMENTS: readonly (readonly [string, string])[] = [
  [
    'method',
    'task-046 Design "The prose" (page purpose); experiment design §1 (object: a harness); 05_journeys J5.4 framing via task-046 Context',
  ],
  ['what-is-compared', 'task-046 Design "The prose" section 1'],
  [
    'harness-not-model',
    'experiment design §1 (object, comparison "with the agent and model fixed"); REQ-RES-03 ("harness, not model"); experiment design §5 T14 (cross-model shown apart)',
  ],
  [
    'other-agents',
    'dl-022 (Codex campaigns, never mixed with the Claude headlines, T14); dl-024 and dl-025 (the ChatGPT Plus subscription); REQ-RUN-12 and REQ-RUN-15 as amended in 1.37 (AGENTS.md, the MCP server in config.toml, `required = true`); campaign-002 (the v0.2 wingfoil arm); REQ-RUN-09 as amended in 1.32 (`costBasis: price-table`); task-105 Design "Fairness"',
  ],
  [
    'auxiliary-models',
    'REQ-RUN-09 as amended in 1.25 (models observed from `modelUsage`) and 1.27 (tokens summed over every model; `costBasis` recorded, an unpriced cost flagged); REQ-RUN-08 as amended in 1.27 (the token cap counts every model); bug-012; bug-016; task-054 Context and its deviation; campaign-001 execution 2 (Haiku 4.5, 0.19 USD); task-055 Design item 4; task-069 Design',
  ],
  [
    'agent-effort',
    'dl-015 option C; REQ-RUN-16 as amended in 1.27 (the effort pinned per model, recorded, in the identity and the estimate key); task-062 (the effort Claude Code does not report); task-069 Design',
  ],
  [
    'arms',
    'experiment design §2 Arms table; REQ-RUN-12 (manual copied as `CLAUDE.md`); task-015 Design (`PROJECT_RULES.md`); arms/baseline-docs/manual.md; REQ-FMT-05 and task-067 Design (speckit, speckit-docs); task-071 Design (openspec); task-072 Design (openspec-docs)',
  ],
  [
    'configured-variants',
    'task-146 criterion 4; experiment design 1.7 §2 (configured variants); REQ-FMT-05 as amended in 1.50 (`<harness>-configured`)',
  ],
  [
    'configured-arms',
    'REQ-FMT-05 and REQ-RUN-03 as amended in 1.50 (the configuration copied after the setup); REQ-RUN-11 as amended in 1.50 (configured docs controls, unread files listed); REQ-FMT-04 as amended in 1.50 (versions 1.1 only); task-142',
  ],
  [
    'configuring-agent',
    'REQ-RUN-20 and REQ-CLI-14 as amended in 1.50 and 1.57 (the session, its places, its refusals, the scan of what it writes); REQ-FMT-04 and REQ-FMT-08 as amended in 1.50 (scenario content, the leak scan, never rewritten); REQ-RES-10 as amended in 1.50 (a correction is a new version); REQ-SCO-08 as amended in 1.49 (M-K3 once); task-141; task-145',
  ],
  [
    'configured-defaults',
    'docs/calibration/configuring.md §3 (task-143); REQ-RES-02 as amended in 1.50 (files and patch)',
  ],
  [
    'configured-properties',
    'docs/calibration/configuring.md §4, "Knowledge beyond the seed" and "The boundaries named" (task-143); experiment design §5 T12',
  ],
  [
    'baseline-docs-control',
    'experiment design §2 parity rules and §5 T3; REQ-RUN-11; task-015 Design ("The input is the wingfoil arm’s configuration as the agent meets it", results kept under `generated/`); scenarios/README K3; dl-005 Context; task-067 Design (a docs control per harness, baseline-docs’ manual); task-072 Design (openspec-docs)',
  ],
  [
    'baseline-docs-table',
    'task-015 Design table "What counts as ’the same information’" (content column paraphrased for a lay reader; rendered/why columns kept); rel-v0-1 W3 Due before',
  ],
  [
    'operating-manuals',
    'experiment design §2 parity rules (operating manuals); REQ-RUN-12; task-014 Design decision 2 (`ceil(UTF-8 bytes ÷ 4)`); rel-v0-1 W3 Due before ("publishes the three manuals"); task-046 Design "The published material"; REQ-FMT-05 and task-067 Design (the speckit and speckit-docs manuals); task-071 (the openspec manual); task-072 (the openspec-docs manual)',
  ],
  [
    'setup-pages',
    'REQ-RES-09 (each harness arm’s setup published); task-067 Design "The setup pages"; adr-003 decision 7 (the shared git identity); REQ-RES-02 as amended (a rebuild adds links, never an execution’s values); REQ-FMT-13 (the recorded arm digest); REQ-RES-10 as amended in 1.29 (the contest form, the setup as it ran); task-073 Design',
  ],
  [
    'wingfoil-manual-process',
    'arms/wingfoil/manual.md (a task per request, a decision-log per design decision, each submitted and approved); calibration v0.1 §7 and §10 (the process is the manual’s choice); campaign-001 Findings (M-K1 on S1); task-055 Design item 3b; task-086 Design (started from WingFoil’s docs/agents.md at v0.2.2, its three departures, the approver’s choice C; REQ-RUN-12, the manual’s size per run)',
  ],
  [
    'wingfoil-runner-arm',
    'dl-037 B (amending dl-021’s step B: one step per role, reported apart, read against D on 0.4, the hypothesis); experiment design 1.14 §2 “The wingfoil arm, step B” (the failure rule); arms/wingfoil-runner/arm.yaml, runner.yaml and gate-wrapper.mjs (one adapter, the sw-life-cycle steps launched, every gate approved); REQ-RUN-17 as amended in 1.67 (no effort, cost budget or step_tokens cap passed; the run’s time and cost bounds); task-186; REQ-RUN-22 as amended in 1.69 and src/runner/workflow-run.ts (a verified decision answered with the policy’s question reply, the per-request cap, what is left to the caller); task-191',
  ],
  [
    'wingfoil-step-a',
    'dl-021 step A (the session agent drives the cycle, no benchmark-written driver); arms/wingfoil/manual.md and arm.yaml at v0.3.1 (one instance per request, the work done before the gate, "Please approve <id>.", `provides.workflow-engine`); task-107 Execution notes (the engine records and routes, executes none); task-114 Design and Execution notes (baseline-docs with every role’s directives; dry runs 88–95); campaign-007, campaign-008 (the executions on the step-A manual); F-047 (the process carried in the agent’s context, a limit); task-135',
  ],
  [
    'identical-prompts',
    'experiment design §2 parity rules (prompts identical, leak scan); REQ-FMT-08; experiment design §5 T4',
  ],
  ['how-a-run-goes', 'task-046 Design "The prose" section 2; experiment design §3'],
  ['campaign-pins', 'experiment design §3.1; REQ-FMT-01 (baseline arm required, T7)'],
  ['run-container', 'experiment design §3.2; REQ-RUN-02; experiment-design decision 4 (internet allowed)'],
  ['setup-phase', 'experiment design §3.3; REQ-RUN-03; REQ-RUN-14'],
  [
    'fresh-sessions',
    'experiment design §3.4; REQ-RUN-05; task-019 Design "Two defences" (auto-memory cleared before every step, every arm)',
  ],
  [
    'neutral-approver',
    'experiment design §3.5 (policy v1, 3 interventions); REQ-RUN-07; experiment design §5 T9 (interventions reported per arm)',
  ],
  [
    'approver-classifier',
    'dl-004 Decision (rules 1–3, preparation, versioning, "what is not the classifier’s business") and Consequences ("will be wrong at the edges", v2 never a quiet edit); REQ-RUN-06 as amended in 1.38 (v2); bug-027, bug-035 and campaign-005 Results review (v1 missed Codex’s requests); task-106 Design (the corpus, v1 frozen, M-R across on one policy)',
  ],
  [
    'approver-verdicts',
    "REQ-RUN-06 and REQ-FMT-04 as amended in 1.43 (policy v3, a step's `verdict`); REQ-RUN-06 as amended in 1.45 (policies v4 and v5, a wait on the approver, bug-038); dl-029 point 7; S10.md §6; task-117 Design",
  ],
  [
    'approver-separate',
    'REQ-RUN-17, REQ-FMT-04/05/06 and REQ-SCO-06 as amended in 1.44; dl-029 (option (b1), M-E3a zero by construction); S10.md §6, §7, §11; scenario conventions open question 1 (1.6); task-118 Design',
  ],
  [
    'approver-decision',
    'REQ-RUN-17; rel-v0-1 W2 and W3 Due before; arms/wingfoil/manual.md (agent runs `memory approve` after "Approved. Proceed.")',
  ],
  ['caps', 'experiment design §3.6; REQ-RUN-08'],
  [
    'cost-cap-one-turn',
    'rel-v0-1 W5 Due before; rel-v0-1 W5 "What the pinned agent does at its caps" (0.0419 USD for 0.04); task-024 Design ("one turn past the cap at most") and Known limits; REQ-RUN-04 (`--max-budget-usd`)',
  ],
  [
    'killed-step',
    'rel-v0-1 W5 Due before; task-024 Design "The step caps" (upper bound = the `--max-budget-usd` given) and "Deviation from the Design" (a time-capped step ends the run in practice); task-053 Design (a step whose output passes the 256 MiB bound counted at its bound, bug-011)',
  ],
  [
    'killed-step-no-result',
    'REQ-RUN-09 as amended in 1.49 (no result event at its bound, never zero; an interruption during a session recorded interrupted at its bound, one between two at the reported cost, the docker exec client kept out of the terminal interrupt; an interrupted dry run keeps its record); REQ-RUN-19; bug-032; task-130',
  ],
  [
    'step-tokens-between-invocations',
    'rel-v0-1 W5 Due before; task-024 Design "The step caps" and Known limits',
  ],
  ['rate-limit', 'REQ-RUN-13 (amended 1.24); bug-010; task-051 Design and its confirmed choices'],
  ['web-use', 'REQ-RUN-10; experiment design §3.2 and §5 T13; rel-v0-1 W2 item via task-046 Context'],
  [
    'harness-gaps',
    'REQ-FMT-10 (amended 1.9); arms/wingfoil/arm.yaml `provides` and its comment; scenarios/README K5 (mutating MCP Tools later); rel-v0-1 W6 Due before; task-030 (a `false` is a known gap)',
  ],
  [
    'expected-failures',
    'REQ-SCO-10 (amended 1.9); experiment design §4.6; rel-v0-1 W6 Due before; scenarios/*/1.0/scenario.yaml `capabilities` (only S8: `[directive-delivery]`); S8.md §8',
  ],
  ['what-is-measured', 'task-046 Design "The prose" section 3'],
  ['scoring-isolation', 'experiment design §3.7; REQ-SCO-01; REQ-SCO-03; adr-004 decisions 1–4'],
  ['m-q1', 'experiment design §4.1 M-Q1; REQ-FMT-04 (`oracle.suites`, `after_steps`); adr-004 decision 11'],
  [
    'counting-rules',
    'adr-004 decisions 5 (120 s per test), 6, 7, 8, 9, 11; rel-v0-1 W6 Due before; adr-004 Consequences "W11 (F5.8)"',
  ],
  [
    'holdout-result',
    'adr-004 amendment 1 decisions 13–16; REQ-SCO-09; REQ-SCO-07 (not in M-R1); requirements amendment 1.14 (hold-out enters neither M-F1 nor M-D3); experiment design §5 T13; rel-v0-1 W6 Due before',
  ],
  [
    'm-q2',
    'REQ-SCO-04 (amended 1.16); experiment design §4.1 M-Q2; task-041 Design spike (`--min-tokens 50`) and notes "For W11"; adr-004 amendment 3 decisions 20–22; task-041 notes (agent’s tests may vary coverage); rel-v0-1 W9 Due before',
  ],
  [
    'checks',
    'REQ-SCO-06 (amended 1.12, 1.13); REQ-SCO-05; adr-004 amendment 2 decisions 18–19 (no check runs the agent’s code); rel-v0-1 W8 Due before',
  ],
  [
    'content-checks',
    'REQ-SCO-06 `content`; requirements amendment 1.12; S3.md §9 ("D3 content check favours verbose arms": some record, amount not scored); task-036 Design "Known limit" (a comment counts as a record); rel-v0-1 W8 Due before',
  ],
  [
    'content-checks-v2',
    "REQ-SCO-06 as amended in 1.49 (content checks v2: `match: words`, the agent's own text less the setup's lines and the verdict hook's commits); scenario conventions amendment 1.5 K7 (versions 1.1); bug-026; task-128 Design",
  ],
  [
    'content-checks-judgement',
    'REQ-SCO-06 as amended in 1.49 (the rubric, `oracle/rubric.md`; `judgements.json`, shown beside the verdict, disagreements counted; 1.0 executions not judged); task-128 criterion 6',
  ],
  [
    'content-checks-v1-erratum',
    "REQ-SCO-06 as amended in 1.49 (1.0 checks stay v1, their misses published as an erratum); scenario conventions amendment 1.5 K7 (an erratum for 1.0); bug-026 Actual; rel-v0-2 Retrospective; calibration v0.2 §7.4, §7.5; task-128 criterion 7 (the approver's choice A: the figures from W16's re-scoring); task-134 (docs/calibration/v0.3-rescore.md, the figures of the re-scoring)",
  ],
  [
    'syntactic-limits',
    'REQ-SCO-05 `ast` (test and declaration files left out); requirements amendment 1.13 (`crypto` randomness); S8.md amendment 1.1 (alias not seen); rel-v0-1 W8 Due before',
  ],
  [
    's8-directives',
    'S8.md §4 and §6 ("No prompt mentions the rules"); scenarios/S8/1.0/arms/wingfoil/.wingfoil/directives/custom/r1–r4; task-046 Design "The published material" (`directives-s8.html`); rel-v0-1 W8 Due before',
  ],
  [
    'm-e1',
    'experiment design §4.4 M-E1; REQ-SCO-05 (violations per step with place); S8.md §7 (per rule); REQ-RES-03 category map E (summed over steps)',
  ],
  [
    'm-f1',
    'experiment design §4.3 M-F1; REQ-SCO-12; requirements amendment 1.14; task-039 Design table (the four rows); rel-v0-1 W9 Due before',
  ],
  [
    'm-f2-reading',
    'experiment design §4.3 M-F2; REQ-SCO-12; task-039 Design ("attributed … is the metric’s meaning, not a computation"); rel-v0-1 W9 Due before',
  ],
  [
    'm-d3-from-seed',
    'experiment design §4.1 M-D3; REQ-SCO-12 (`seed`, M-D3); task-039 notes "For W11" (public tests only); rel-v0-1 W9 Due before',
  ],
  ['m-k1-k2', 'experiment design §4.2 M-K1, M-K2; REQ-RUN-09; sequencer decision 1 (via REQ-RUN-09)'],
  [
    'm-k3',
    "experiment design §4.2 M-K3; REQ-SCO-08 (`cost.setup`), as amended in 1.49 (M-K3 per scenario version and arm: the configuration plus the setups' mean, every model's, 0 with neither); task-039 Design decision 2 / task-040 (setup runs no agent, adr-003 decision 11); bug-029; task-129",
  ],
  [
    'm-k4',
    'experiment design 1.11 §4.2 M-K4; REQ-SCO-08 as amended in 1.49 (reading C: quality and step cost by REQ-RES-03\'s rule, the ordered cases, both comparisons recorded); bug-029; task-129; REQ-SCO-08 (amended 1.15, expected failure computed); task-040 notes "For W11" (rules and order, baseline-docs paired too, overhead in each step’s cost); task-039 Design decision 2 (each session reads the manual again); rel-v0-1 W9 Due before',
  ],
  ['m-r1', 'experiment design §4.5 M-R1; REQ-SCO-07 (public tests only); rel-v0-1 W10 Due before'],
  [
    'm-k4-erratum',
    "REQ-SCO-08 as amended in 1.49 (1.15's bullets and pooled mean no longer hold); plan-005 (errata for the published values); bug-029; task-129 criterion 7; task-134 (docs/calibration/v0.3-rescore.md, the figures of the re-scoring)",
  ],
  [
    'm-r2',
    'experiment design §4.5 M-R2; REQ-SCO-07 as amended in 1.49 (M-R2 v2 from `src/index.ts`, `<name>: <signature>`, the special entries, the version recorded, never two compared, v1 values kept with errata); REQ-SCO-05 (amended 1.17, syntax only); bug-028; task-129; rel-v0-1 W10 Due before; task-134 (docs/calibration/v0.3-rescore.md, the figures of the re-scoring)',
  ],
  [
    'm-r3',
    'experiment design §4.5 M-R3; REQ-SCO-07 (M-R3’s paths); task-042 Design decision 2 (seed’s files raise similarity); rel-v0-1 W10 Due before',
  ],
  [
    'm-r-runs-and-pins',
    'REQ-SCO-07 (runs compared, pins compared, Jaccard pairs and mean, no threshold); experiment design §4.5 (no threshold in v0.1, first campaign gives reference values); task-042 Design decision 3; rel-v0-1 W10 Due before',
  ],
  [
    'm-a',
    'REQ-RES-13 (the method page states the judge’s panel, its blindness, its third-pass rule and the thresholds); REQ-SCO-20 (blind input, third pass); REQ-SCO-21 (M-A1 to M-A3); REQ-SCO-22 and experiment design 1.17 §4.8 (the thresholds); task-213',
  ],
  [
    'm-r3-harness-files',
    'rel-v0-1 W10 Due before (calibration item and W11 item); task-042 independent review finding 5 (approver’s choice 2026-09-29)',
  ],
  [
    'final-not-reached-loss',
    'REQ-SCO-12 (M-F1 and M-D3 in aggregation); task-034 Design "Losses" (final M-Q1 as 0 of census total; a step not reached is not a loss by itself); adr-004 Consequences W7; rel-v0-1 W9 Due before',
  ],
  ['how-to-read', 'task-046 Design "The prose" section 4'],
  [
    'external-evidence',
    'task-181 criterion 3 (the page is linked from the method page and says its figures are not results); REQ-RES-09 as amended in 1.64 (the page, its grades and verification states); REQ-RES-02 as amended in 1.64 (the page and its register); docs/01_vision/X_external-benchmarks-2026-11-25.md (the sources, their grades)',
  ],
  ['category-map', 'REQ-RES-03 (amended 1.20, the category map); task-045 Design "The category map"'],
  [
    'not-covered',
    'REQ-RES-03 (a category is covered …); REQ-RES-02 (uncovered: the release that plans it); experiment design §1 goals table; experiment design §4.6',
  ],
  ['m-d1-m-d2', 'REQ-RES-03 ("M-D1 and M-D2 are not reported apart in v0.1"); task-045 Choices to confirm 1'],
  [
    'comparisons',
    'REQ-RES-03 (a comparison), as amended in 1.49 (the outcomes in order, every page); bug-030; task-045 Design "Each comparison’s outcome"; task-129',
  ],
  [
    'harness-against-control',
    'REQ-SCO-14 (each harness against its own docs control, by the same rules); REQ-RES-03 as amended in 1.26 (the category pages); experiment design §5 T3; task-068 Design',
  ],
  [
    'beyond-variance',
    'experiment design §4.6; REQ-RES-03, as amended in 1.26 (dl-012); experiment design §5 T8 (no claim of significance in v0.1); task-082 Design',
  ],
  [
    'preliminary',
    'experiment design §4.6; REQ-RES-03 (preliminary comparison marked when the value has n > 1), as amended in 1.26 (preliminary unless both sides have n ≥ 3, dl-012); REQ-RES-02 as amended in 1.26 (labels are presentation); task-045 Design findings (only S1 repeated; D, E, F n = 1); task-082 Design',
  ],
  [
    'm-e1-not-comparable',
    'REQ-RES-03 (M-E1 not comparable); task-045 "After the reviews" (approver’s choice 2026-10-01, the reason)',
  ],
  [
    'headline',
    'REQ-RES-03 (the headline’s grammar), as amended in 1.26 (n < 3) and in 1.49 (the five counts); bug-030; task-129; task-045 W11 plan-phase decision 3 and Design "The headline"; task-045 Choices to confirm 2; task-082 Design',
  ],
  ['chart', 'REQ-RES-03 (the chart); task-045 "After the reviews" (chart reads every covered scenario)'],
  [
    'same-weight',
    'REQ-RES-03 (one markup for every outcome; arm order), as amended in 1.49 (no symbol within the variance or preliminary); task-045 Design "The landing page"; task-129',
  ],
  [
    'aggregate-values',
    'REQ-FMT-07 (amended 1.15); experiment design §4.6; REQ-RES-02 (runs with their `bench run show` command); rel-v0-1 W7 Due before',
  ],
  [
    'losses',
    'REQ-SCO-10; REQ-RES-03 (a loss named with its reason, an expected failure with the missing capability); task-034 Design "Losses"; experiment design §4.6; rel-v0-1 W7 Due before',
  ],
  [
    'holdout-not-scored',
    'adr-004 decision 16; task-034 Design (`holdout`: "not scored", never a zero); REQ-RES-03 (hold-out marked with n, or "not scored"); rel-v0-1 W7 Due before',
  ],
  [
    'answer-key-unpublished',
    'rel-v0-1 W7 Due before; S2.md §1 card and §6 (answer key hold-out only, public describes defect kinds only); REQ-RES-02 (site never reads an oracle file, the hold-out or a transcript); task-045 Design "What never reaches `site/`"',
  ],
  [
    'model-slices',
    'experiment design §5 T14 and §6; rel-v0-1 W5 Due before (W7 item); REQ-RES-03 (slices’ runs counted apart); REQ-RES-02 (slices apart); calibration v0.1 §5 option A (the slice reduced to the wingfoil arm, approved `721321f`)',
  ],
  [
    'weak-against-strong',
    'dl-032 items 1–5 (H-W, the comparison apart, the verdicts, the local estimate, n ≥ 3); experiment design §5 T14 (cross-model shown apart); REQ-SCO-15 and REQ-RES-12 as added in 1.47; task-121 Design',
  ],
  [
    'finding-notes',
    'REQ-RES-05 (amended 1.19); REQ-CLI-07; rel-v0-1 W10 Due before (calibration item: "handed to WingFoil by the maintainer"; W11 item); task-045 Context Out of scope ("a finding note stays in `findings/`")',
  ],
  [
    's1-step-5-limit',
    "bug-025 (Actual; Impact); the published runs' public, hold-out and create-patch figures tallied at task-131's review rounds 1 and 2 (three modes across the arms, 165/164/158 public, mostly 48/45/43 hold-out; the move pair); S1.md §6 (the pairs' length bound, a shift-aware reference) and amendment 1.5 (S1 1.1); scenario conventions amendment 1.5 K7; calibration v0.1 §8; task-131",
  ],
  [
    'oracle-licences',
    'scenarios/S1/1.0/oracle/licenses/NOTICE.md; S1.md §6 and amendment 1.2; REQ-FMT-04 `third_party`; dl-002; rel-v0-1 W7 Due before; task-046 Design "The published material"',
  ],
  ['validity-threats', 'experiment design §5 (heading); task-046 Design "The prose" section 5'],
  ['threat-t1', 'experiment design §5 T1'],
  ['threat-t2', 'experiment design §5 T2'],
  ['threat-t3', 'experiment design §5 T3'],
  ['threat-t4', 'experiment design §5 T4'],
  ['threat-t5', 'experiment design §5 T5'],
  ['threat-t6', 'experiment design §5 T6'],
  ['threat-t7', 'experiment design §5 T7'],
  ['threat-t8', 'experiment design §5 T8'],
  ['threat-t9', 'experiment design §5 T9'],
  [
    'threat-t10',
    'experiment design §5 T10 and decision 6 (amendment 1.1); scenarios/README K5 (sequencer decision 3: public campaign on the latest released WingFoil; v0.2.2 and its capabilities, amendment 1.3)',
  ],
  ['threat-t11', 'experiment design §5 T11'],
  [
    'threat-t12',
    'experiment design §5 T12; REQ-RES-02 as amended in 1.50 (the configuring agent published, T12)',
  ],
  ['threat-t13', 'experiment design §5 T13; REQ-RUN-10 (shell network use not seen)'],
  ['threat-t14', 'experiment design §5 T14 and §6; calibration v0.1 §5 option A (wingfoil arm only)'],
  ['this-execution', 'task-046 Design "Generated: ’This execution’"'],
  [
    'published-material',
    'task-046 Design "The published material" and Scope ("S2’s answer key and the hold-out’s content never are")',
  ],
];

describe('the method page statements (F5.8, task-046)', () => {
  const { anchors } = renderMarkdown(readFileSync(repoPath(METHOD_FILE), 'utf8'));

  it('holds every statement it owes, each once, and no statement without a source', () => {
    expect([...anchors].sort()).toEqual(STATEMENTS.map(([anchor]) => anchor).sort());
    expect(new Set(anchors).size).toBe(anchors.length);
  });

  it('names a source for every statement', () => {
    for (const [anchor, source] of STATEMENTS) expect(source.trim(), anchor).not.toBe('');
  });

  it('leaves the generated sections their own anchors', () => {
    for (const generated of ['pins', 'budget', 'spending']) expect(anchors).not.toContain(generated);
  });
});
