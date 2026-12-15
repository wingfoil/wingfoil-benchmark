import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { z } from 'zod';

import { fail, ok, parseWith } from '../core/index.js';
import type { Issue, Result } from '../core/index.js';
import { executionRuns } from '../results/index.js';
import { privatePath } from '../scenario/held-out.js';

import { attributeRun } from './attribution.js';
import type { TranscriptFormat } from './attribution.js';
import {
  COMPONENTS,
  attributeCost,
  compareComponents,
  estimateBase,
  meanCost,
  stepCacheFigures,
} from './cost-components.js';
import type {
  AttributedCost,
  CacheFigures,
  ComponentComparison,
  ComponentLabels,
} from './cost-components.js';
import type { CostScore } from './cost.js';

/**
 * An execution's cost by component (REQ-SCO-13 as amended in 1.62, dl-033, task-175): each arm of a scenario against
 * the baseline, from the stored runs' `score.json` and their transcripts. Transcripts are git-ignored (REQ-RES-06), so
 * this is its own file beside `aggregate.json`, never part of it: the aggregate stays what the committed records give.
 * A step whose transcript is not on this machine stays `unattributed`; the file says how many steps were attributed.
 */
export const COST_COMPONENTS_FILE = 'cost-components.json';

/** The arm every other is compared with. */
const BASELINE = 'baseline';

/** The file's version. */
export const COST_COMPONENTS_VERSION = 1;

const NONE = { kind: 'base', direction: 'none' } as const;

/**
 * Each arm's labels (dl-033 point 2), written here before the runs, as the hypotheses of the experiment design (§4.2,
 * M-K5): a harness arm pays for its role's context, its setup, its records and its gates, and is expected to explore
 * less; its docs control pays for the every-role rendering (dl-021) and nothing it does not choose to do; the baseline
 * expects nothing of any component. A configured variant (F7.5) is its harness's arm. A label is the arm's own
 * expectation: the other arm is labelled by its own, never by this one.
 */
export function armLabels(arm: string): ComponentLabels {
  const name = arm.replace(/-configured$/, '');
  const control = name.endsWith('-docs');
  const baseline = name === BASELINE || name === `${BASELINE}-docs`;
  if (baseline) {
    return {
      'fixed-context': control ? { kind: 'base', direction: 'disadvantage' } : NONE,
      setup: NONE,
      exploration: { kind: 'specific', direction: 'none' },
      'the-work': NONE,
      'process-recording': { kind: 'specific', direction: 'none' },
      'gates-and-approvals': { kind: 'specific', direction: 'none' },
      recovery: { kind: 'specific', direction: 'none' },
    };
  }
  return {
    'fixed-context': { kind: 'base', direction: 'disadvantage' },
    setup: control ? NONE : { kind: 'base', direction: 'disadvantage' },
    exploration: control
      ? { kind: 'specific', direction: 'none' }
      : { kind: 'specific', direction: 'advantage' },
    'the-work': NONE,
    'process-recording': control
      ? { kind: 'specific', direction: 'none' }
      : { kind: 'specific', direction: 'disadvantage' },
    'gates-and-approvals': control
      ? { kind: 'specific', direction: 'none' }
      : { kind: 'specific', direction: 'disadvantage' },
    recovery: { kind: 'specific', direction: 'none' },
  };
}

/** One arm against the baseline on one scenario version and model. */
export interface ComponentsEntry extends ComponentComparison {
  readonly scenario: string;
  readonly version: string;
  readonly model: string;
  readonly arm: string;
  readonly against: string;
  /** The runs of each side whose means were compared. */
  readonly runs: { readonly arm: number; readonly against: number };
  /** Steps of both sides: those whose transcript attributed them, and all of them. */
  readonly coverage: { readonly attributed_steps: number; readonly steps: number };
  /** Each side's mean cost by component. */
  readonly cost: Readonly<Record<string, AttributedCost>>;
}

/** The base difference of an arm against the baseline, from the scenarios whose specific part is small (point 4). */
export interface BaseEstimateEntry {
  readonly arm: string;
  readonly against: string;
  readonly model: string;
  readonly base_difference_eur: number | null;
  readonly scenarios: readonly string[];
}

/** One run's prompt-cache figures per step (criterion 3a), a low-cache step flagged against its run's own rate. */
export interface CacheEntry extends CacheFigures {
  /** The run's folder, relative to the execution. */
  readonly run: string;
  readonly scenario: string;
  readonly version: string;
  readonly model: string;
  readonly arm: string;
}

/**
 * Why every step's `rules_share` is null: a transcript records the tokens of a message, not of each file a call read,
 * so the share of input tokens spent reading an arm's rules and decisions cannot be told apart from the records (an
 * estimate from file sizes would be an invented figure, REQ-SCO-13).
 */
export const RULES_SHARE_NOTE =
  'rules_share is null: the usage records give tokens per message, not per file read, so the rules and decisions share cannot be told apart';

/** `cost-components.json`: no timestamp, entries in a fixed order (REQ-SCO-03). */
export interface CostComponentsFile {
  readonly cost_components_version: number;
  readonly campaign: string;
  readonly execution: number;
  readonly components: readonly string[];
  readonly comparisons: readonly ComponentsEntry[];
  readonly base_estimates: readonly BaseEstimateEntry[];
  readonly cache: readonly CacheEntry[];
  readonly cache_notes: readonly string[];
}

const scoreSchema = z.object({
  cost: z.object({
    usd_to_eur: z.number(),
    steps: z.array(
      z.union([
        z.object({ n: z.number().int(), not_reached: z.literal(true) }),
        z
          .object({ n: z.number().int(), outcome: z.string(), cost_eur: z.number(), tokens: z.any() })
          .passthrough(),
      ]),
    ),
    run: z.object({ cost_eur: z.number() }).passthrough(),
    setup: z.union([
      z.object({ not_recorded: z.literal(true) }),
      z.object({ cost_eur: z.number() }).passthrough(),
    ]),
  }),
});

const recordSchema = z.object({
  scenario: z.string(),
  version: z.string(),
  arm: z.string(),
  model: z.string(),
  agent: z.object({ name: z.string() }).passthrough().optional(),
  held_out: z.array(z.string()).optional(),
});

/** The transcript format of an agent, or none when no reader exists for it. */
function formatOf(agent: string | undefined): TranscriptFormat | undefined {
  return agent === 'claude-code' || agent === 'codex' ? agent : undefined;
}

interface RunCost {
  readonly scenario: string;
  readonly version: string;
  readonly arm: string;
  readonly model: string;
  readonly cost: AttributedCost;
  readonly cache: CacheEntry;
  readonly attributed: number;
  readonly steps: number;
}

/** Where a run's step transcripts are read from, and what makes a held-out run's unreadable (task-201). */
export interface TranscriptSource {
  readonly campaign: string;
  readonly execution: number;
  /** The hold-out path, when the command has one: a full hold-out run's files are read from its private copy. */
  readonly holdout?: string;
}

function readRun(executionDir: string, runDir: string, source: TranscriptSource): Result<RunCost> {
  const at = relative(executionDir, runDir).split(sep).join('/');
  let record: unknown;
  let score: unknown;
  try {
    record = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
    score = JSON.parse(readFileSync(join(runDir, 'score.json'), 'utf8'));
  } catch (error) {
    return fail([{ path: at, message: `cannot be read: ${(error as Error).message}` }]);
  }
  const run = parseWith(recordSchema, record, `${at}/run.json`);
  if (!run.ok) return run;
  const scored = parseWith(scoreSchema, score, `${at}/score.json`);
  if (!scored.ok) return scored;
  const cost = scored.value.cost as unknown as CostScore;
  const format = formatOf(run.value.agent?.name);
  let attributed = 0;
  // A full hold-out run's transcript is a held-out file: read from the private copy only (REQ-RES-06 as amended in 1.70),
  // so that with no hold-out path, or no file there, the step stays unattributed.
  const heldOut = run.value.held_out !== undefined;
  const transcriptOf = (n: number): readonly string[] | undefined => {
    const inRun = join('steps', String(n).padStart(2, '0'), 'transcript.jsonl');
    let file: string | undefined = join(runDir, inRun);
    if (heldOut) {
      try {
        file =
          source.holdout === undefined
            ? undefined
            : privatePath(source.holdout, `results/${source.campaign}/${source.execution}/${at}/${inRun}`);
      } catch {
        file = undefined;
      }
    }
    if (format === undefined || file === undefined || !existsSync(file)) return undefined;
    attributed += 1;
    return readFileSync(file, 'utf8').split('\n');
  };
  const attribution = attributeRun(cost, format ?? 'claude-code', transcriptOf);
  return ok({
    scenario: run.value.scenario,
    version: run.value.version,
    arm: run.value.arm,
    model: run.value.model,
    cost: attributeCost(cost, attribution),
    cache: {
      run: at,
      scenario: run.value.scenario,
      version: run.value.version,
      model: run.value.model,
      arm: run.value.arm,
      ...stepCacheFigures(cost, {}),
    },
    attributed,
    steps: cost.steps.filter((step) => 'cost_eur' in step).length,
  });
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * An execution's cost by component: each arm against the baseline of its scenario version and model, the repetitions
 * of a group averaged, and the base estimated per arm across scenarios (dl-033 points 3 and 4). Refused when a run's
 * record or score cannot be read; an execution with no baseline or no other arm has no comparison.
 */
export function componentsOfExecution(
  executionDir: string,
  identity: TranscriptSource,
): Result<CostComponentsFile> {
  const runs: RunCost[] = [];
  const issues: Issue[] = [];
  for (const runDir of executionRuns(executionDir)) {
    const read = readRun(executionDir, runDir, identity);
    if (read.ok) runs.push(read.value);
    else issues.push(...read.issues);
  }
  if (issues.length > 0) return fail(issues);

  const groups = new Map<string, RunCost[]>();
  for (const run of runs) {
    const key = [run.scenario, run.version, run.model, run.arm].join('\u0000');
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  const at = (scenario: string, version: string, model: string, arm: string) =>
    groups.get([scenario, version, model, arm].join('\u0000'));
  const keys = [...new Set(runs.map((run) => [run.scenario, run.version, run.model].join('\u0000')))].sort(
    byCodeUnit,
  );
  const arms = [...new Set(runs.map((run) => run.arm))].filter((arm) => arm !== BASELINE).sort(byCodeUnit);

  const comparisons: ComponentsEntry[] = [];
  for (const key of keys) {
    const [scenario = '', version = '', model = ''] = key.split('\u0000');
    const base = at(scenario, version, model, BASELINE);
    if (base === undefined) continue;
    for (const arm of arms) {
      const own = at(scenario, version, model, arm);
      if (own === undefined) continue;
      const compared = compareComponents(
        { arm, cost: meanCost(own.map((run) => run.cost)) },
        { arm: BASELINE, cost: meanCost(base.map((run) => run.cost)) },
        { [arm]: armLabels(arm), [BASELINE]: armLabels(BASELINE) },
      );
      if (!compared.ok) return compared;
      const both = [...own, ...base];
      comparisons.push({
        scenario,
        version,
        model,
        arm,
        against: BASELINE,
        ...compared.value,
        runs: { arm: own.length, against: base.length },
        coverage: {
          attributed_steps: both.reduce((sum, run) => sum + run.attributed, 0),
          steps: both.reduce((sum, run) => sum + run.steps, 0),
        },
        cost: {
          [arm]: meanCost(own.map((run) => run.cost)),
          [BASELINE]: meanCost(base.map((run) => run.cost)),
        },
      });
    }
  }

  const estimates: BaseEstimateEntry[] = [];
  const models = [...new Set(comparisons.map((entry) => entry.model))].sort(byCodeUnit);
  for (const arm of arms) {
    for (const model of models) {
      const own = comparisons.filter((entry) => entry.arm === arm && entry.model === model);
      if (own.length === 0) continue;
      const estimate = estimateBase(
        own.map((entry) => ({ scenario: `${entry.scenario}@${entry.version}`, comparison: entry })),
      );
      estimates.push({ arm, against: BASELINE, model, ...estimate });
    }
  }
  return ok({
    cost_components_version: COST_COMPONENTS_VERSION,
    campaign: identity.campaign,
    execution: identity.execution,
    components: [...COMPONENTS],
    comparisons,
    base_estimates: estimates,
    cache: runs.map((run) => run.cache).sort((a, b) => byCodeUnit(a.run, b.run)),
    cache_notes: [RULES_SHARE_NOTE],
  });
}

/** Write `file` beside the execution's runs. */
export function writeCostComponents(executionDir: string, file: CostComponentsFile): void {
  writeFileSync(join(executionDir, COST_COMPONENTS_FILE), `${JSON.stringify(file, undefined, 2)}\n`);
}
