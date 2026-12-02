import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { baseArmOf, readYamlFile } from '../core/index.js';

import { readLoop } from './review.js';
import type { StoredLoop } from './review.js';
import { executionRate } from './runs.js';

/**
 * Where dry runs are stored, under `results/` (REQ-RES-01): numbered like a campaign's executions,
 * and never a campaign's identity, which is 12 hex characters (REQ-FMT-02).
 */
export const DRY_RUNS = 'dry-runs';

/** What a dry-run cost is keyed by (W5 plan-phase decision 2): the version by its hash, the arm, the model. */
export interface DryRunKey {
  readonly id: string;
  readonly version: string;
  readonly hash: string;
  readonly arm: string;
  readonly model: string;
  /** The effort the campaign pins for the model (dl-015); absent, or `none`, matches a dry run that recorded none. */
  readonly effort?: string;
  /**
   * The arm's digest the campaign pins (12 hex, REQ-FMT-13): a dry run that recorded another ran another arm and does
   * not count (task-095); one that recorded none, stored before arm digests, still does.
   */
  readonly armDigest?: string;
  /**
   * The harness the key's arm runs on, as the campaign pins it (an arm that requires one, or the docs control generated
   * from it): a dry run whose stored profile pinned another version of it does not count (task-095 review round 2).
   */
  readonly harness?: { readonly tool: string; readonly pin: HarnessPin };
  /**
   * The agent the campaign pins (REQ-CLI-02 as amended in 1.59, task-152): a dry run that recorded another agent, or
   * another version of it, is another measure and does not count, as the review loop's pins already require; one that
   * recorded no version still does, as one stored without an arm digest.
   */
  readonly agent?: { readonly name: string; readonly version: string };
  /**
   * Set by a dry run quoting its own key (bug-033): its skip reasons say what the profile pins, and name every kind of
   * dry run that does not count. An estimate's reasons stay as they are.
   */
  readonly pinnedBy?: string;
}

/** A stored dry run: where it is, what it cost per step and in total (USD), and what it ran with. */
export interface DryRunRecord {
  readonly execution: number;
  /** `results/dry-runs/<n>`, the execution's directory. */
  readonly dir: string;
  readonly costUsd: number;
  readonly stepCostsUsd: readonly number[];
  /** The agent it ran, when its record names both the agent and its version. */
  readonly agent?: { readonly name: string; readonly version: string };
  /** The harness commit the arm ran, for an arm that requires one. */
  readonly harnessCommit?: string;
}

const EXECUTION = /^[1-9]\d*$/;

/** The part of a dry run's `run.json` its cost is read from. */
interface StoredRun {
  readonly dry_run?: unknown;
  readonly scenario_hash?: unknown;
  readonly outcome?: unknown;
  readonly agent?: { readonly name?: unknown; readonly version?: unknown };
  readonly harness?: { readonly commit?: unknown };
  readonly effort?: unknown;
  readonly arm_digest?: unknown;
  readonly steps?: readonly {
    readonly usage?: { readonly costUsd?: unknown };
    readonly models?: Readonly<Record<string, { readonly costBasis?: unknown }>>;
  }[];
}

/** What {@link findDryRun} found for a key: the dry run that counts, or why the latest candidate did not. */
export interface DryRunLookup {
  readonly record?: DryRunRecord;
  /** For the latest completed dry run of the version that was skipped: `dry run <n> …`, why. */
  readonly skipped?: string;
  /** Why a dry run newer than `record` does not count (bug-033). */
  readonly newerSkipped?: string;
}

/**
 * The dry run that counts for `key` (task-021 Design): the latest — highest execution — whose run is
 * marked a dry run, **completed**, and ran the version with the key's hash. A failed run did not do
 * the scenario's work, and a run of other content is not this version's cost. `undefined` when none.
 */
export function latestDryRun(resultsRoot: string, key: DryRunKey): DryRunRecord | undefined {
  return findDryRun(resultsRoot, key).record;
}

/**
 * {@link latestDryRun}, with why the latest candidate did not count when none does. A candidate also has to have run
 * at the key's effort (dl-015) and have a cost the agent could price (bug-016): another effort is another measure, and
 * an unpriced cost is not one (task-069).
 */
export function findDryRun(resultsRoot: string, key: DryRunKey): DryRunLookup {
  const { records, skipped, newerSkipped } = findDryRuns(resultsRoot, key);
  const [record] = records;
  if (record !== undefined) return { record, ...(newerSkipped === undefined ? {} : { newerSkipped }) };
  return skipped === undefined ? {} : { skipped };
}

/** Every dry run that counts for a key (task-081), newest first, and why the newest candidate did not, if it did not. */
export interface DryRunsLookup {
  readonly records: readonly DryRunRecord[];
  /** For the newest completed dry run of the version that was skipped: `dry run <n> …`, why. */
  readonly skipped?: string;
  /** Why a dry run newer than the first that counts does not count (bug-033). */
  readonly newerSkipped?: string;
}

/**
 * Every dry run that counts for `key` (REQ-CLI-02 as amended in 1.26, task-081), newest first, by
 * {@link findDryRun}'s rules: marked a dry run, completed, the key's hash, its effort and a priced cost. The model is
 * part of a dry run's path, so a key is never priced from another model's.
 */
export function findDryRuns(resultsRoot: string, key: DryRunKey): DryRunsLookup {
  const root = join(resultsRoot, DRY_RUNS);
  if (!existsSync(root)) return { records: [] };
  const executions = readdirSync(root)
    .filter((name) => EXECUTION.test(name))
    .map(Number)
    .sort((a, b) => b - a);
  const records: DryRunRecord[] = [];
  let skipped: string | undefined;
  const pinnedBy = key.pinnedBy ?? 'the campaign';
  const explains = key.pinnedBy !== undefined;
  for (const execution of executions) {
    const dir = join(root, String(execution));
    const file = join(dir, 'runs', `${key.id}@${key.version}`, key.arm, key.model, 'r1', 'run.json');
    const run = readRun(file);
    if (run === undefined) continue;
    if (run.dry_run !== true || run.outcome !== 'completed' || run.scenario_hash !== key.hash) {
      if (explains && records.length === 0) {
        skipped ??=
          run.dry_run !== true
            ? `dry run ${execution} is not marked a dry run`
            : run.outcome !== 'completed'
              ? run.outcome === undefined
                ? `dry run ${execution} records no outcome`
                : `dry run ${execution} ended ${String(run.outcome)}`
              : `dry run ${execution} ran other content of this scenario version`;
      }
      continue;
    }
    const ran = typeof run.effort === 'string' ? run.effort : 'none';
    if (ran !== (key.effort ?? 'none')) {
      if (records.length === 0) {
        skipped ??= `dry run ${execution} ran at effort ${ran}${explains ? `, ${pinnedBy} pins ${key.effort ?? 'none'}` : ''}`;
      }
      continue;
    }
    if (
      key.armDigest !== undefined &&
      typeof run.arm_digest === 'string' &&
      !run.arm_digest.startsWith(key.armDigest)
    ) {
      if (records.length === 0) {
        const ranAt = `dry run ${execution} ran arm ${key.arm} at digest ${run.arm_digest.slice(0, 12)}`;
        skipped ??= explains
          ? `${ranAt}, the arm that runs is at ${key.armDigest.slice(0, 12)}; a dry run always keys on the arm's digest, ` +
            `which an unpinned campaign's estimate does not`
          : `${ranAt}, ${pinnedBy} pins ${key.armDigest}`;
      }
      continue;
    }
    const agentName = typeof run.agent?.name === 'string' ? run.agent.name : undefined;
    const agentVersion = typeof run.agent?.version === 'string' ? run.agent.version : undefined;
    // Another agent never counts; another version of it only when the record names one (one stored without counts).
    if (
      key.agent !== undefined &&
      ((agentName !== undefined && agentName !== key.agent.name) ||
        (agentVersion !== undefined && agentVersion !== key.agent.version))
    ) {
      if (records.length === 0) {
        const ran = [agentName, agentVersion].filter((part) => part !== undefined).join(' ');
        skipped ??= `dry run ${execution} ran agent ${ran}, ${pinnedBy} pins ${key.agent.name} ${key.agent.version}`;
      }
      continue;
    }
    const ranOn = key.harness === undefined ? undefined : profileHarnessPin(dir, key.harness.tool);
    if (key.harness !== undefined && ranOn !== undefined && !samePin(ranOn, key.harness.pin)) {
      if (records.length === 0) {
        skipped ??= `dry run ${execution} ran ${key.harness.tool} ${pinText(ranOn)}, ${pinnedBy} pins ${pinText(key.harness.pin)}`;
      }
      continue;
    }
    const unpriced = unpricedModels(run);
    if (unpriced.length > 0) {
      if (records.length === 0)
        skipped ??= `dry run ${execution}: its cost was not priced by the agent, ${unpriced.join(', ')}`;
      continue;
    }
    const stepCostsUsd = (run.steps ?? []).map((step) => numberOf(step.usage?.costUsd));
    const commit = run.harness?.commit;
    records.push({
      execution,
      dir,
      costUsd: stepCostsUsd.reduce((total, cost) => total + cost, 0),
      stepCostsUsd,
      ...(agentName !== undefined && agentVersion !== undefined
        ? { agent: { name: agentName, version: agentVersion } }
        : {}),
      ...(typeof commit === 'string' ? { harnessCommit: commit } : {}),
    });
  }
  if (skipped === undefined) return { records };
  return records.length === 0 ? { records, skipped } : { records, newerSkipped: skipped };
}

/**
 * A campaign's review loop pins as a dry run's loop is matched by (REQ-CLI-02 as amended in 1.58): the reviewer's agent
 * and version, model and effort, both prompts' SHA-256 and the round cap. The caps are not matched: they bound a loop,
 * they do not change what a loop that stayed under them cost.
 */
export interface LoopPins {
  readonly agent: { readonly name: string; readonly version: string };
  readonly model: string;
  readonly effort: string;
  readonly promptSha256: string;
  readonly fixerPromptSha256: string;
  readonly maxRounds: number;
}

/** One dry run whose loop prices a key: its execution, directory, the loop's cost in USD and its outcome. */
export interface LoopDryRun {
  readonly execution: number;
  readonly dir: string;
  readonly costUsd: number;
  readonly outcome: string;
}

/** Every dry run whose loop prices a key, newest first, and why the newest candidate did not, if none did. */
export interface LoopDryRunsLookup {
  readonly records: readonly LoopDryRun[];
  readonly skipped?: string;
}

/**
 * Whether a loop's outcome is that of a loop that ran its course (task-151's criterion 3): `clean`, `not clean at <n>`,
 * `failed` or `no fix`. A loop stopped from outside (`interrupted`, `quota exhausted`) or that never ran (`no loop`)
 * prices nothing: its cost is not the loop's own.
 */
function ranItsCourse(outcome: string): boolean {
  return ['clean', 'failed', 'no fix'].includes(outcome) || /^not clean at [1-9][0-9]*$/.test(outcome);
}

/**
 * Every dry run whose review loop prices `key` (REQ-CLI-02 as amended in 1.58, task-151), newest first: a dry run that
 * counts for the key's steps ({@link findDryRuns}), whose `review/loop.json` records `pins` and an outcome of a loop
 * that ran its course; its cost in USD from the rounds' usage files, a session at its bound counted at it (task-150's
 * `readLoop`, at the dry run's own rate).
 */
export function findLoopDryRuns(resultsRoot: string, key: DryRunKey, pins: LoopPins): LoopDryRunsLookup {
  const steps = findDryRuns(resultsRoot, key);
  const records: LoopDryRun[] = [];
  let skipped = steps.skipped;
  for (const record of steps.records) {
    const runDir = join(record.dir, 'runs', `${key.id}@${key.version}`, key.arm, key.model, 'r1');
    const loop = readLoop(runDir, () => executionRate(record.dir));
    let why: string | undefined;
    if (!loop.ok) {
      const issues = loop.issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
      why = `has a loop record that cannot be read (${issues})`;
    } else if (loop.value === undefined) why = 'recorded no review loop';
    else {
      const differs = loopPinsDiffer(loop.value, pins);
      if (differs !== undefined) why = `ran the review loop with ${differs}`;
      else if (!ranItsCourse(loop.value.outcome)) {
        why = `has a loop that did not run its course (${loop.value.outcome})`;
      }
      // A loop that failed before its first review (an infrastructure error, no reviewer) spent nothing of its own.
      else if (loop.value.reviewers.length === 0)
        why = `has a loop whose reviewer never ran (${loop.value.outcome})`;
    }
    if (why !== undefined || !loop.ok || loop.value === undefined) {
      if (records.length === 0 && why !== undefined) skipped ??= `dry run ${record.execution} ${why}`;
      continue;
    }
    const sessions = [...loop.value.reviewers, ...loop.value.fixers];
    records.push({
      execution: record.execution,
      dir: record.dir,
      costUsd: sessions.reduce((total, session) => total + session.cost_usd, 0),
      outcome: loop.value.outcome,
    });
  }
  return { records, ...(records.length === 0 && skipped !== undefined ? { skipped } : {}) };
}

/** The first of a loop's pins that differs from the campaign's, as `<pin> <ran>, the campaign pins <pinned>`. */
function loopPinsDiffer(loop: StoredLoop, pins: LoopPins): string | undefined {
  const short = (sha: string) => `sha256:${sha.slice(0, 12)}`;
  const ran = loop.reviewer;
  // Each pin: its name, whether it is the same, and how the ran and the pinned values read.
  const compared: readonly [string, boolean, string, string][] = [
    [
      'agent',
      ran.agent === pins.agent.name && ran.version === pins.agent.version,
      `${ran.agent} ${ran.version}`,
      `${pins.agent.name} ${pins.agent.version}`,
    ],
    ['model', ran.model === pins.model, ran.model, pins.model],
    ['effort', ran.effort === pins.effort, ran.effort, pins.effort],
    ['prompt', loop.promptSha256 === pins.promptSha256, short(loop.promptSha256), short(pins.promptSha256)],
    [
      'fixer prompt',
      loop.fixerPromptSha256 === pins.fixerPromptSha256,
      short(loop.fixerPromptSha256),
      short(pins.fixerPromptSha256),
    ],
    ['max_rounds', loop.maxRounds === pins.maxRounds, String(loop.maxRounds), String(pins.maxRounds)],
  ];
  const differs = compared.find(([, same]) => !same);
  return differs === undefined ? undefined : `${differs[0]} ${differs[2]}, the campaign pins ${differs[3]}`;
}

/** A harness as a campaign or a profile pins it: a version (a release, or a commit), and optionally its full commit. */
export interface HarnessPin {
  readonly version: string;
  readonly commit?: string;
}

/**
 * The harness part of a {@link DryRunKey} for `arm`, as `harnesses` (a campaign's or a dry-run profile's) pins it: the
 * arm's own (`requires`), or for a docs control its source arm's (REQ-RUN-11), whose generated rules depend on that
 * harness (task-095 review round 2). The estimate and the dry run's expected cost build it alike (bug-024).
 */
export function harnessKey(
  harnesses: Readonly<Record<string, HarnessPin>>,
  arms: readonly {
    readonly name: string;
    readonly requires?: string;
    readonly docsOf?: string;
    readonly configuredOf?: string;
    readonly stepOf?: string;
  }[],
  arm: string,
): { harness?: { tool: string; pin: HarnessPin } } {
  const own = arms.find((candidate) => candidate.name === arm);
  const source = own?.docsOf === undefined ? own : arms.find((candidate) => candidate.name === own.docsOf);
  if (source?.requires === undefined) return {};
  const pinned = harnesses[baseArmOf(source)];
  if (pinned === undefined) return {};
  const pin = { version: pinned.version, ...(pinned.commit === undefined ? {} : { commit: pinned.commit }) };
  return { harness: { tool: source.requires, pin } };
}

/** A pin that names a commit (REQ-FMT-03): 7 to 40 hex characters. */
const COMMIT_PIN = /^[0-9a-f]{7,40}$/;

/**
 * Whether two pins name the same harness (task-095 review rounds 3 and 4): when both name a commit, the same commit;
 * otherwise the same version, or commits, of either side's
 * `commit` or of a version that is a commit, one a prefix of the other. A release name and a commit with no shared
 * field are not compared: the pins differ.
 */
function samePin(a: HarnessPin, b: HarnessPin): boolean {
  // Both name a commit: the commits decide, whatever the versions say (a re-tagged release; review round 4).
  if (a.commit !== undefined && b.commit !== undefined)
    return a.commit.startsWith(b.commit) || b.commit.startsWith(a.commit);
  if (a.version === b.version) return true;
  const commits = (pin: HarnessPin) =>
    [pin.commit, COMMIT_PIN.test(pin.version) ? pin.version : undefined].filter(
      (c): c is string => c !== undefined,
    );
  return commits(a).some((x) => commits(b).some((y) => x.startsWith(y) || y.startsWith(x)));
}

function pinText(pin: HarnessPin): string {
  return pin.commit === undefined ? pin.version : `${pin.version} (${pin.commit.slice(0, 12)})`;
}

/**
 * The harness `tool` as the profile a dry run ran with pinned it (its stored copy, `dry-run.yaml`); undefined when it
 * stored none or pinned no such tool, as a dry run made before profiles were stored, which then counts.
 */
function profileHarnessPin(dir: string, tool: string): HarnessPin | undefined {
  const file = join(dir, 'dry-run.yaml');
  if (!existsSync(file)) return undefined;
  const profile = readYamlFile(file);
  if (!profile.ok || profile.value === null || typeof profile.value !== 'object') return undefined;
  const harnesses = (profile.value as { harnesses?: unknown }).harnesses;
  if (harnesses === null || typeof harnesses !== 'object') return undefined;
  for (const entry of Object.values(harnesses as Record<string, unknown>)) {
    const harness = entry as { tool?: unknown; version?: unknown; commit?: unknown };
    if (harness.tool !== tool || typeof harness.version !== 'string') continue;
    // Only a commit-shaped value counts as a commit: an empty one would match every commit (review round 5).
    const commit =
      typeof harness.commit === 'string' && COMMIT_PIN.test(harness.commit) ? harness.commit : undefined;
    return { version: harness.version, ...(commit === undefined ? {} : { commit }) };
  }
  return undefined;
}

/** The basis of a cost the benchmark priced itself (Codex, task-094). */
const PRICE_TABLE = 'price-table';

/**
 * `<model> (<basis>)` for each model of any step priced at a basis other than `list` (bug-016), sorted. `price-table`
 * is the benchmark's own pricing from a pinned list-price table (REQ-RUN-09 as amended in 1.32): flagged in the
 * results, but a price, so it does not keep a dry run out of the estimate.
 */
function unpricedModels(run: StoredRun): string[] {
  const found = new Set<string>();
  for (const step of run.steps ?? []) {
    for (const [model, usage] of Object.entries(step.models ?? {})) {
      const basis = usage.costBasis;
      if (typeof basis === 'string' && basis !== 'list' && basis !== PRICE_TABLE)
        found.add(`${model} (${basis})`);
    }
  }
  return [...found].sort();
}

function readRun(file: string): StoredRun | undefined {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as StoredRun;
  } catch {
    return undefined;
  }
}

function numberOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
