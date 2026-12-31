import { createHash, randomUUID } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { agentProfile, buildSessionRecord, codexMcpServers, foldModels, scrub } from '../agents/index.js';
import type { AgentPort, ModelsUsage, SessionUsage, StepOutcome, StoredStep } from '../agents/index.js';
import {
  answerApproval,
  answerFromFile,
  approverPolicy,
  approximateTokens,
  baseArmOf,
  classifyStep,
  copiedFilesIn,
  fail,
  ok,
  reasonOf,
  replyFor,
  RUN_FILES,
  TOKEN_METHOD,
  WORKSPACE,
} from '../core/index.js';
import type {
  ApproverPolicy,
  Arm,
  CampaignFile,
  Configuration,
  DockerPort,
  GitPort,
  InterventionKind,
  Result,
  ReviewLoop,
  Scenario,
  StepVerdict,
} from '../core/index.js';
import {
  campaignSpendingEur,
  executionResumable,
  harnessRecords,
  nextExecution,
  writeExecutionRecord,
} from '../results/index.js';
import type { ExecutionRecord, StopReason } from '../results/index.js';
import { armDigest, missingCapabilities, RULES_SOURCE_ARM, rulesGeneratorOf } from '../arms/index.js';
import { CONFIGURED_SUFFIX, prepareWorkspace, releaseOf } from '../scenario/index.js';

import type { CheckedCampaign } from './campaign.js';
import { campaignKeys, keyName } from './estimate.js';
import { prepareHarnesses } from './harness.js';
import { agentIdentityFor, runUser } from './identity.js';
import { prepareProjectRules, PROJECT_RULES } from './project-rules.js';
import type { HarnessArtefact } from './harness.js';
import { copyEnvironment } from './workspace.js';
import { quotaWaitMs } from './machine.js';
import {
  combine,
  NO_USAGE,
  secretsNow,
  stepNumber,
  stepUsage,
  writeCommits,
  writeTranscript,
  writeUsage,
} from './records.js';
import { moveHeldOutAttempt, refuseUnsynced, sealHeldOut } from './held-out-records.js';
import { executeReviewLoop, writeNoLoop } from './review-loop.js';
import type { LoopSummary } from './review-loop.js';
import { executeWorkflow } from './workflow-run.js';
import {
  capOf,
  figuresOf,
  RECORD_COPY,
  RECORD_FILE,
  sessionRecordRefusal,
  takeRecord,
} from './session-record.js';
import type { SessionRecordFigures } from './session-record.js';

export { combine, secretsNow };

/** The ports a campaign runs against (REQ-ARC-04), and where its output goes. */
export interface RunnerOptions {
  readonly docker: DockerPort;
  readonly git: GitPort;
  readonly agent: AgentPort;
  /** How long a verdict hook may run, in milliseconds (task-118); by default two minutes. A test shortens it. */
  readonly verdictHookTimeoutMs?: number;
  /** One line per event, for the command line. */
  readonly log?: (line: string) => void;
  /** One line per failure; the command line sends these to its error stream. */
  readonly logError?: (line: string) => void;
  /** What every container of this campaign gets in its environment: the agent's credential. */
  readonly containerEnv?: Readonly<Record<string, string>>;
  /**
   * The host file of a credential the agent takes as a file (dl-019, REQ-RUN-15 as amended in 1.32): Codex's
   * `auth.json`, mounted read-write at its profile's target. Absent for an agent whose credential is an environment
   * variable.
   */
  readonly credentialFile?: string;
  /**
   * The values to remove from everything this run stores (REQ-NFR-01). Named explicitly rather than
   * derived from {@link containerEnv}: from W3 that environment also carries an arm's own settings,
   * and scrubbing a value like `C` or `en_US` would corrupt every patch instead of protecting it.
   */
  readonly secrets?: readonly string[];
  /**
   * The values to scrub that only exist now (REQ-NFR-01 as amended in 1.32): Codex's credential refreshed during the
   * campaign. Read whenever something is stored, beside {@link secrets}.
   */
  readonly refreshSecrets?: () => readonly string[];
  /**
   * The local clone of each harness tool, by the name an arm `requires` (W3 plan-phase decision 3):
   * the WingFoil under test is built from it by SHA (REQ-RUN-14).
   */
  readonly harnessSources?: Readonly<Record<string, string>>;
  /** Waits `ms` milliseconds: a rate limit's waits (task-051). Injected so that tests do not wait. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** The clock a step's time cap is read from, in milliseconds; `performance.now` unless injected (task-051). */
  readonly now?: () => number;
  /**
   * The maintainer's interrupt (REQ-RUN-19, task-079): once aborted, the current step's agent is killed with its
   * container, the run ends `interrupted`, and no further run starts. The command line owns the process's signals.
   */
  readonly signal?: AbortSignal;
  /**
   * Tells the approver (dl-037 F): a campaign stopped, a run failed, the campaign ended. The command line passes
   * `notify-send` with the log as its fallback; without it a notice is a log line.
   */
  readonly notify?: (text: string) => void;
  /** The date `execution.json` records (REQ-FMT-06 as amended); `new Date()` unless injected (task-079). */
  readonly date?: () => Date;
  /**
   * The review loop's reviewer (REQ-RUN-21, task-149): its agent's adapter, the credential its container gets and the
   * values to scrub, whatever the campaign's own agent. Required when the plan pins a review loop.
   */
  readonly reviewer?: {
    readonly agent: AgentPort;
    readonly containerEnv?: Readonly<Record<string, string>>;
    readonly secrets?: readonly string[];
  };
}

/**
 * A rate limit's waits, in seconds (REQ-RUN-13 as amended in 1.24, task-051): after each, the step's session is
 * resumed with {@link RATE_LIMIT_MESSAGE}; after the last, the step ends `quota exhausted`. About 52 minutes in all,
 * a constant of the runner (the approver's choice), each wait recorded in `run.json`.
 */
export const RATE_LIMIT_WAITS_S: readonly number[] = [120, 300, 900, 1800];

/** What a session the rate limit stopped is resumed with: no scenario's prompt, no approver's reply. */
export const RATE_LIMIT_MESSAGE = 'Continue.';

/** One wait of a rate-limited step: after which of the step's invocations, and for how long. */
export interface RateLimitWait {
  readonly afterInvocation: number;
  readonly waitedS: number;
}

/** One reply of the neutral approver (REQ-RUN-07): the step, what was asked for, and what was sent. */
export interface Intervention {
  readonly step: number;
  readonly kind: InterventionKind;
  readonly reply: string;
  /**
   * The answers file's entries that gave the reply, in file order, or `['default']` (REQ-RUN-24, task-211, task-215);
   * absent for every other intervention, which keeps REQ-RUN-09's shape.
   */
  readonly entries?: readonly string[];
  /**
   * The agent's message the answers file replied to (REQ-RUN-24 as amended in 1.80, the approver's ruling on N-146):
   * recorded beside `reply` for a reply that comes from the answers file only, so that the judge reads the question
   * with the reply (REQ-SCO-20). Held out as the reply is.
   */
  readonly question?: string;
}

/**
 * How a step ended. `intervention cap reached`, `time cap reached` and `token cap reached` are not
 * failures: the step ends and is scored as it stands (experiment design §3.5–3.6), and the run goes
 * on. `cap reached` (the run's cost cap) and `quota exhausted` end the run there (task-024, F1.3,
 * REQ-RUN-13), with the step's snapshot kept; only `failed` fails it. `interrupted` is the maintainer's stop
 * (REQ-RUN-19, task-079): it ends the run there too, its snapshot kept.
 */
export type StepOutcomeKind =
  | 'completed'
  | 'intervention cap reached'
  | 'time cap reached'
  | 'token cap reached'
  | 'cap reached'
  | 'quota exhausted'
  | 'interrupted'
  | 'failed';

/** How a run ended: every step done, stopped at its cost cap, at the quota or by an interrupt, or failed. */
export type RunOutcomeKind = 'completed' | 'cap reached' | 'quota exhausted' | 'interrupted' | 'failed';

/** One step, with every invocation of the agent it took: its session and the approver's resumes. */
export interface StepResult {
  readonly n: number;
  /** The session the step ran in; every resume continued it. */
  readonly sessionId: string;
  /** The step's invocations together: their work summed, and the session's latest cost. */
  readonly usage: SessionUsage;
  /** The models the step's session reported using (task-054), at its latest totals; absent when none was. */
  readonly models?: ModelsUsage;
  /** The invocations' transcripts, in order: a resume does not replay earlier turns (decision 10). */
  readonly transcript: readonly string[];
  readonly outcome: StepOutcomeKind;
  readonly interventions: readonly Intervention[];
  /** The tree of the step's commit (task-027): what scoring checks the snapshot it rebuilds against. */
  readonly tree?: string;
  /** The step's commit, which the next step's commit messages are read from (task-035). */
  readonly commit?: string;
  readonly error?: string;
  /**
   * For a step whose last invocation was killed at `step_time_s` and reported no cost (task-024, C3):
   * the most it can have cost, in USD — its session's cost before that invocation plus the
   * `--max-budget-usd` the invocation was given. The budget counts this, never less.
   */
  readonly costBoundUsd?: number;
  /** The rate limit's waits the step went through (task-051), when there were any. */
  readonly rateLimitWaits?: readonly RateLimitWait[];
  /** The message of the invocation that stopped at the usage limit, as the adapter classified it (dl-037 F). */
  readonly limitMessage?: string;
  /** What the step recorded of the session record it was given (dl-039, task-224): sizes and counts, never text. */
  readonly sessionRecord?: SessionRecordFigures;
  /**
   * In an arm without a session record: how many files the step's patch adds the record's first line to, when it is
   * not 0 (the scorer leaves such a file out in every arm, so it is counted in every arm, never hidden; REQ-SCO-06).
   */
  readonly copiedFiles?: number;
}

/**
 * The setup phase of a run (REQ-RUN-03): how long the arm's setup took and what it cost, apart from
 * the steps. A v0.1 setup runs no agent, so its usage is zero (adr-003 decision 11). `commit` is the
 * `setup` commit the first step starts from; `code` is the script's exit code when it failed.
 */
export interface SetupResult {
  readonly durationMs: number;
  readonly usage: SessionUsage;
  readonly commit?: string;
  /** The tree of the `setup` commit (task-027), beside its patch, `setup/diff.patch`. */
  readonly tree?: string;
  readonly code?: number;
  /** The manual as the agent received it, when the tool's setup added its own `CLAUDE.md` (REQ-RUN-12 as amended). */
  readonly manual?: ManualRecord;
  /** The digest of what the arm's rules generator wrote (REQ-FMT-14), when it wrote anything. */
  readonly generatedSha256?: string;
}

/**
 * The arm's operating manual as the run received it (REQ-RUN-12, F2.7): its size, by the fixed
 * approximation, and the digest of the text measured.
 */
export interface ManualRecord {
  readonly sha256: string;
  readonly bytes: number;
  readonly tokens: number;
}

/** What a run records of the configuration it read (REQ-SCO-08 as amended in 1.50, task-142). */
export interface ConfiguredOfRun {
  /** The configured arm's base arm. */
  readonly of: string;
  /** How many sessions' records the configuration holds, refused, killed and replaced ones included. */
  readonly records: number;
  /** Their `cost_eur`, summed: what writing the configuration cost. */
  readonly cost_eur: number;
}

/** One executed run: one scenario, in one arm, with one model, once. */
export interface RunResult {
  readonly scenario: string;
  readonly version: string;
  /** The version's content hash when it ran (REQ-FMT-09). */
  readonly scenarioHash: string;
  readonly arm: string;
  readonly model: string;
  readonly repetition: number;
  /** How many times the run ran, this attempt included (REQ-FMT-06 as amended, task-080). */
  readonly attempts: number;
  readonly workspace: string;
  /** Where this run's output goes: `steps/<NN>/…` under the execution's results (REQ-FMT-06). */
  readonly outputDir: string;
  /** The arm's setup, once it has run; absent when the run failed before it. */
  readonly setup?: SetupResult;
  /** The arm's operating manual, measured (REQ-RUN-12). */
  readonly manual?: ManualRecord;
  /** The harness the arm's setup installed, for an arm that requires one (adr-003 decision 4). */
  readonly harness?: HarnessArtefact;
  /** The workflow runner the arm's setup installed besides its harness, for an arm that runs one (task-185). */
  readonly runnerHarness?: HarnessArtefact;
  /** The digest of the arm's files when the run started (REQ-FMT-13, REQ-FMT-06 as amended), 64 hex. */
  readonly armDigest?: string;
  /** The settings that turned the arm's tool's telemetry off (REQ-RUN-18), for an arm that declares them. */
  readonly telemetryOff?: readonly string[];
  /** A docs control's harness arm (REQ-RUN-11), which the aggregate pairs it with (REQ-SCO-14, task-068). */
  readonly docsOf?: string;
  /**
   * The configuration a configured arm or its configured docs control reads (REQ-FMT-04 as amended in 1.50): its base
   * arm, and every session's record and cost, M-K3's one-off part (REQ-SCO-08 as amended in 1.50).
   */
  readonly configured?: ConfiguredOfRun;
  /** What the arm's harness was taken to provide (REQ-FMT-10), for an arm that requires one. */
  readonly provides?: Readonly<Record<string, boolean>>;
  /** The scenario's capabilities the harness lacks (F3.6): the run is executed and scored, and marked. */
  readonly expectedFailure?: { readonly missing: readonly string[] };
  readonly steps: readonly StepResult[];
  readonly outcome: RunOutcomeKind;
  readonly error?: string;
  /** For a failed run, the step it failed in, 0 before step 1 (task-079): what `fail_fast` counts by. */
  readonly failedStep?: number;
  /** The run's review loop, when the plan pins one (REQ-RUN-21): read by the campaign, never written to `run.json`. */
  readonly loop?: LoopSummary;
}

/** What a run is pinned to, whether a campaign file or a dry-run profile pins it (task-021). */
export type RunPins = Pick<
  CampaignFile,
  'harnesses' | 'agent' | 'approver_policy' | 'caps' | 'currency' | 'review_loop'
>;

/** One run to execute: one scenario, in one arm, with one model, once. */
export interface PlannedRun {
  readonly scenario: Scenario;
  readonly arm: Arm;
  readonly model: string;
  readonly repetition: number;
}

/**
 * What an execution runs (task-021 Design): a campaign's runs, or a dry run's one, through the same
 * code. `arms` are every arm loaded — those that run and those an environment is generated from — and
 * `scenarios` every scenario that runs; `runs` is what actually runs, in order.
 */
export interface RunPlan {
  /** What the execution is, in its log and in a leftover's message: `campaign` or `dry run`. */
  readonly noun: string;
  /** The image's tag and the stem of every container's name (REQ-FMT-02 for a campaign). */
  readonly id: string;
  readonly pins: RunPins;
  readonly repoRoot: string;
  readonly resultsRoot: string;
  /** The directory the executions are numbered in, under `results/` and `runs/`. */
  readonly key: string;
  /**
   * The file the execution ran from, copied into its results under `name`; with `content`, that text is written
   * instead: a campaign that extends a preset keeps its resolved campaign (REQ-FMT-01 as amended in 1.34).
   */
  readonly source: { readonly file: string; readonly name: string; readonly content?: string };
  readonly scenarios: readonly Scenario[];
  readonly arms: readonly Arm[];
  readonly runs: readonly PlannedRun[];
  /** What each `run.json` says the run belonged to (REQ-RES-01: a dry run is never a campaign's). */
  readonly origin: { readonly campaign: string } | { readonly dry_run: true };
  /** The campaign's `ceiling_eur`: no run starts once the runs so far have spent it (task-024). */
  readonly ceilingEur?: number;
  /** The campaign's `fail_fast.same_error` (REQ-RUN-19): no run starts once that many failed the same way. */
  readonly failFast?: number;
  /** The campaign's quota wait (dl-037 F, REQ-RUN-13): absent, a run at the quota stops the campaign. */
  readonly quotaWait?: { readonly maxHours?: number | undefined; readonly resetHours?: number | undefined };
}

/** What one execution of a campaign or a dry run produced. */
export interface RunSummary {
  /** The execution number `n` of `<campaign-id>/<n>` (REQ-FMT-02). */
  readonly execution: number;
  readonly resultsDir: string;
  readonly runs: readonly RunResult[];
  /**
   * How the execution ended (task-024): every planned run started, or it stopped starting them —
   * `budget exhausted` at the ceiling, `quota exhausted` at the subscription's limit (REQ-RUN-13),
   * `interrupted` by the maintainer, `fail_fast` after the same failure repeated (REQ-RUN-19, task-079).
   */
  readonly outcome: 'completed' | 'budget exhausted' | 'quota exhausted' | 'interrupted' | 'fail_fast';
  /** Whether every planned run ran and completed. */
  readonly completed: boolean;
}

/** The Dockerfile of the run image, relative to the package root (REQ-RUN-01). */
const RUN_IMAGE_DIRECTORY = 'docker/run-image';

/** The home of the image's `node`, which a run's user (the host's ids, bug-070) takes as its own (REQ-RUN-02). */
export const CONTAINER_HOME = '/home/node';

/** The name a run's environment gives its user (`USER`, `LOGNAME`): the host's ids have no passwd entry in the image. */
export const CONTAINER_USER_NAME = 'node';

/** Where an arm's directory is copied in the container: its user's home, outside the workspace. */
export const ARM_DIR = `${CONTAINER_HOME}/arm`;

/** Where the harness artefact is copied in the container, for the arm's setup to install. */
const HARNESS_ARTEFACT = '/home/node/harness.tgz';

/** Where the workflow runner's harness is copied in the container, for the arm's setup to install (task-185). */
const RUNNER_ARTEFACT = '/home/node/runner-harness.tgz';

/** Where a scenario's configuration for the arm is copied in the container (dl-005). */
const SCENARIO_DIR = '/home/node/scenario';

/** Where an arm's MCP configuration is copied in the container (adr-003 decision 12). */
const MCP_CONFIG = '/home/node/mcp.json';

/** The runner's commit that ends the setup phase, always present, possibly empty (adr-003 decision 10). */
const SETUP_COMMIT = 'setup';

/**
 * What the agent gets besides its credential, and what is cleared before every step (bug-006, task-019), is its
 * profile's (`src/agents/profile.ts`): for Claude Code, its auto-memory turned off and cleared, since 2.1.280 writes
 * notes under `~/.claude/projects/<project>/memory/` that a later session reads; for Codex, `CODEX_HOME` emptied but
 * its credential and configuration.
 */

/** A step that was not started: nothing was left of the run's cost cap (task-024). */
export const CAP_REACHED = 'cap reached';

/** `timeout`'s exit code when it stopped the command, and the one when it had to kill it. */
const TIMED_OUT = 124;
const KILLED = 137;

/** How long `timeout` waits after its TERM before it kills the invocation (task-024). */
const KILL_AFTER_S = 10;

/** How many lines of a failing setup's error output its run's error keeps. */
const SETUP_ERROR_LINES = 5;

/**
 * Run every scenario × arm × repetition of `checked` (REQ-RUN-01, REQ-RUN-02): one image per
 * campaign, one container per run, whose only bind mount is that run's workspace. A failed run does
 * not stop the campaign (REQ-NFR-03).
 */
export async function runCampaign(
  checked: CheckedCampaign,
  options: RunnerOptions,
  execution: { readonly resume?: number } = {},
): Promise<RunSummary> {
  return runPlan(campaignPlan(checked), options, execution.resume);
}

/**
 * The execution `target` (`<campaign-id>/<n>`) names, if `checked` may resume it (REQ-RUN-19, task-080): the same
 * campaign — a changed file is another campaign, whose runs would be mixed in — and an execution that records its
 * state and is not aggregated. Each refusal names its reason.
 */
export function checkResume(checked: CheckedCampaign, target: string): Result<number> {
  const [id, n] = target.split('/') as [string, string];
  const { campaign } = checked;
  if (id !== campaign.id) {
    return fail([
      {
        path: '--resume',
        message: `the campaign file is campaign ${campaign.id}, not ${id}: resuming would mix results`,
      },
    ]);
  }
  const resumable = executionResumable(join(campaign.resultsRoot, id, n));
  if (resumable.ok) {
    // What the resume itself refuses for a full hold-out version, refused here too: `campaign run --resume --dry-run`
    // and the budget gates run after this check and before the resume (task-197's review round 4, N9).
    if (checked.scenarios.every((scenario) => scenario.heldOut === undefined)) return ok(Number(n));
    try {
      const plan = campaignPlan(checked);
      const resultsDir = join(plan.resultsRoot, plan.key, n);
      refuseUnsyncedResume(plan, runsToResume(plan, resultsDir, {}).runs, resultsDir);
    } catch (error) {
      return fail([{ path: '--resume', message: reasonOf(error) }]);
    }
    return ok(Number(n));
  }
  return fail(
    resumable.issues.map((issue) => ({ path: '--resume', message: `${issue.path} ${issue.message}` })),
  );
}

/**
 * A campaign's plan: every key the campaign file describes — the default model over every scenario ×
 * arm, then each model slice over its scenarios × arms (task-025) — in its repetitions. The keys are
 * the estimate's own (`campaignKeys`), so that what is priced is what runs.
 */
function campaignPlan(checked: CheckedCampaign): RunPlan {
  const { campaign, scenarios, arms } = checked;
  const runs = campaignKeys(checked).flatMap(({ scenario, arm: name, model, repetitions }) => {
    // Every key names one of the campaign's arms, all of them loaded by the campaign check.
    const arm = arms.find((loaded) => loaded.name === name) as Arm;
    return Array.from({ length: repetitions }, (_, index) => ({
      scenario,
      arm,
      model,
      repetition: index + 1,
    }));
  });
  return {
    noun: 'campaign',
    id: campaign.id,
    pins: campaign.spec,
    repoRoot: campaign.repoRoot,
    resultsRoot: campaign.resultsRoot,
    key: campaign.id,
    source: {
      file: campaign.file,
      name: 'campaign.yaml',
      ...(campaign.extended === undefined ? {} : { content: campaign.extended.yaml }),
    },
    scenarios,
    arms,
    runs,
    origin: { campaign: campaign.id },
    ceilingEur: campaign.spec.budget.ceiling_eur,
    ...(campaign.spec.fail_fast === undefined ? {} : { failFast: campaign.spec.fail_fast.same_error }),
    ...(campaign.spec.quota_wait === true
      ? {
          quotaWait: {
            maxHours: campaign.spec.quota_wait_max_hours,
            resetHours: campaign.spec.quota_reset_hours,
          },
        }
      : {}),
  };
}

/** The summary's outcome for each reason an execution stopped; `error` throws instead of summing up. */
const STOPPED: Readonly<Record<Exclude<StopReason, 'error'>, Exclude<RunSummary['outcome'], 'completed'>>> = {
  interrupt: 'interrupted',
  quota: 'quota exhausted',
  ceiling: 'budget exhausted',
  fail_fast: 'fail_fast',
};

/** The outcomes a resume runs again (REQ-RUN-19): the infrastructure's failures and stops, never a result. */
const RUN_AGAIN: ReadonlySet<string> = new Set(['failed', 'interrupted', 'quota exhausted']);

/** A run's name in the log, in a detail and in its paths: `<scenario>@<version>/<arm>/<model>/r<k>`. */
function runName({ scenario, arm, model, repetition }: PlannedRun): string {
  return `${scenario.id}@${scenario.version}/${arm.name}/${model}/r${repetition}`;
}

/** Where a planned run's records go in its execution (REQ-FMT-06). */
function runOutputDir(resultsDir: string, planned: PlannedRun): string {
  return join(resultsDir, 'runs', ...runName(planned).split('/'));
}

/** `n` runs, as a sentence counts them. */
function countRuns(n: number): string {
  return `${n} ${n === 1 ? 'run' : 'runs'}`;
}

/**
 * Execute `plan` (REQ-RUN-01, REQ-RUN-02): one image, every harness and generated environment before
 * any run, then one container per run, whose only bind mount is that run's workspace. A failed run
 * does not stop the others (REQ-NFR-03), unless the campaign sets `fail_fast`; an interrupt, the ceiling and the quota
 * stop it before its next run (REQ-RUN-19). A campaign's execution records its state in `execution.json` from start
 * to end (REQ-FMT-06 as amended); a dry run is no campaign's execution (REQ-RES-01) and has none.
 *
 * With `resume`, execution `resume` goes on instead of a new one (REQ-RUN-19, task-080): only its runs that never
 * started, failed, were interrupted or met the quota run, each earlier attempt kept under `attempts/<k>/`, and its
 * ceiling counts what it already spent.
 */
export async function runPlan(plan: RunPlan, options: RunnerOptions, resume?: number): Promise<RunSummary> {
  // The run's user is checked before anything is built or written: a root host fails here, not after the image, the
  // harnesses and the workspace exist (bug-070, review round 2).
  runUser();
  const execution = resume ?? nextExecution(plan.resultsRoot, plan.key);
  const resultsDir = join(plan.resultsRoot, plan.key, String(execution));
  let earlier: ExecutionRecord | undefined;
  if (resume === undefined) {
    mkdirSync(resultsDir, { recursive: true });
    options.log?.(`${plan.noun} ${plan.id}, execution ${execution}`);
    if (plan.source.content === undefined) copyFileSync(plan.source.file, join(resultsDir, plan.source.name));
    else writeFileSync(join(resultsDir, plan.source.name), plan.source.content);
  } else {
    // The command line refuses these first, by name (checkResume); the runner never resumes past them either.
    const resumable = executionResumable(resultsDir);
    if (!resumable.ok) throw new Error(resumable.issues.map((i) => `${i.path} ${i.message}`).join('; '));
    earlier = resumable.value;
    // Before its record is touched: another invocation's would be overwritten.
    await refuseLeftovers(plan, execution, options);
    options.log?.(`${plan.noun} ${plan.id}, execution ${execution}, resumed`);
    // A hard kill leaves `running`; so does an invocation still preparing, which has no container yet to find.
    if (earlier.state === 'running') {
      options.logError?.(
        `execution ${execution} says it is running: if another invocation is still preparing it, stop this one`,
      );
    }
  }

  const date = options.date ?? (() => new Date());
  const now = date().toISOString();
  const started = earlier?.started ?? now;
  const resumed = earlier === undefined ? undefined : [...(earlier.resumed ?? []), now];
  const recordExecution = (fields: Omit<ExecutionRecord, 'started' | 'resumed'>) => {
    if (!('campaign' in plan.origin)) return;
    writeExecutionRecord(resultsDir, { ...fields, started, ...(resumed === undefined ? {} : { resumed }) });
  };
  // Read before the record is touched: a run record that cannot be read leaves the execution as it was.
  const { runs: planned, kept } =
    resume === undefined ? { runs: plan.runs, kept: [] } : runsToResume(plan, resultsDir, options);
  if (resume !== undefined) refuseUnsyncedResume(plan, planned, resultsDir);
  // What every execution of the campaign spent (REQ-RUN-08, REQ-CLI-02 as amended, task-081): neither a resume nor a
  // new execution gets a fresh ceiling. A dry run is no campaign's execution, and starts from nothing.
  const spentBefore =
    'campaign' in plan.origin
      ? campaignSpendingEur(plan.resultsRoot, plan.key, plan.pins.currency.usd_to_eur)
      : 0;
  recordExecution({ state: 'running' });
  let ran: { runs: RunResult[]; stop?: { reason: Exclude<StopReason, 'error'>; detail: string } };
  try {
    ran = await executeRuns(plan, planned, spentBefore, resume !== undefined, execution, resultsDir, options);
  } catch (error) {
    // A terminal's Ctrl-C also reaches the image build's or a harness build's process: the interrupt, not an error.
    if (options.signal?.aborted !== true) {
      // The execution itself could not go on (no Docker, no image): never left `running`, and the caller hears it.
      recordExecution({
        state: 'stopped',
        reason: 'error',
        detail: reasonOf(error),
        ended: date().toISOString(),
      });
      throw error;
    }
    ran = {
      runs: [],
      stop: { reason: 'interrupt', detail: `interrupted before any run: ${reasonOf(error)}` },
    };
  }
  const { stop } = ran;
  const ended = date().toISOString();
  if (stop === undefined) recordExecution({ state: 'completed', ended });
  else {
    options.log?.(`${plan.noun} ${plan.id}: stopped, ${stop.detail}`);
    recordExecution({ state: 'stopped', reason: stop.reason, detail: stop.detail, ended });
    notice(plan, options, `${plan.id} stopped (${stop.reason}): ${stop.detail}`);
  }
  notice(
    plan,
    options,
    `${plan.id} ended: ${stop === undefined ? 'completed' : STOPPED[stop.reason]}, ${countRuns(ran.runs.length)}`,
  );
  const outcome = stop === undefined ? 'completed' : STOPPED[stop.reason];
  return {
    execution,
    resultsDir,
    runs: ran.runs,
    outcome,
    completed:
      outcome === 'completed' &&
      ran.runs.length === planned.length &&
      [...ran.runs.map((run) => run.outcome), ...kept].every((kind) => kind === 'completed'),
  };
}

/**
 * What a resume runs of execution `resultsDir` (REQ-RUN-19), in the plan's order, and the outcomes of the runs it
 * keeps: a planned run with no `run.json` — never started, or killed before it left one — and one whose outcome is in
 * {@link RUN_AGAIN} runs; a completed run, and one that reached its cap, never does: that would select results.
 */
function runsToResume(
  plan: RunPlan,
  resultsDir: string,
  options: Pick<RunnerOptions, 'log'>,
): { runs: PlannedRun[]; kept: string[] } {
  const runs: PlannedRun[] = [];
  const kept: string[] = [];
  const why = new Map<string, number>();
  const count = (label: string) => why.set(label, (why.get(label) ?? 0) + 1);
  for (const planned of plan.runs) {
    const dir = runOutputDir(resultsDir, planned);
    const file = join(dir, RUN_FILES.run);
    if (!existsSync(file)) {
      count(existsSync(dir) ? 'left no record' : 'never started');
      runs.push(planned);
      continue;
    }
    const outcome = String((readRecord(file, dirname(dirname(resultsDir))) as { outcome?: unknown }).outcome);
    if (RUN_AGAIN.has(outcome)) {
      count(outcome);
      runs.push(planned);
    } else kept.push(outcome);
  }
  const byOutcome = (labels: Iterable<[string, number]>) => {
    const text = [...labels].map(([label, n]) => `${n} ${label}`).join(', ');
    return text === '' ? '' : ` (${text})`;
  };
  const keptBy = new Map<string, number>();
  for (const outcome of kept) keptBy.set(outcome, (keptBy.get(outcome) ?? 0) + 1);
  options.log?.(
    `resume: ${countRuns(runs.length)} to run${byOutcome(why)}, ${countRuns(kept.length)} kept${byOutcome(keptBy)}`,
  );
  return { runs, kept };
}

/**
 * How many runs of each key a resume of execution `execution` would run (task-081), by `keyName`: what the budget guard
 * prices for a resume (REQ-CLI-03 as amended). Reads the execution's records only; logs and runs nothing.
 */
export function runsLeftToResume(checked: CheckedCampaign, execution: number): Map<string, number> {
  const plan = campaignPlan(checked);
  const { runs } = runsToResume(plan, join(plan.resultsRoot, plan.key, String(execution)), {});
  const left = new Map<string, number>();
  for (const run of runs) {
    const name = keyName({ scenario: run.scenario, arm: run.arm.name, model: run.model });
    left.set(name, (left.get(name) ?? 0) + 1);
  }
  return left;
}

/**
 * Refuse to resume an execution that still has a container (task-080): a running one means another invocation may be
 * running it, and two would write the same records; a stopped one was left behind by an earlier run of it, and a re-run
 * of that run would fail again at once and count an attempt that never ran (REQ-FMT-06: `attempts` is the times it
 * ran).
 */
async function refuseLeftovers(plan: RunPlan, execution: number, options: RunnerOptions): Promise<void> {
  const prefix = `${containerPrefix(plan.id)}${execution}-`;
  const left = (await options.docker.containersNamed(prefix)).find((container) =>
    container.name.startsWith(prefix),
  );
  if (left === undefined) return;
  throw new Error(
    left.running
      ? `execution ${execution} of this ${plan.noun} has a running container, ${left.name}: another invocation ` +
          `may be running it. If none is, remove it with: docker rm --force ${left.name}`
      : `execution ${execution} of this ${plan.noun} still has the container ${left.name}, left behind by an ` +
          `earlier run of it (bug-003). Remove it with: docker rm --force ${left.name}`,
  );
}

/**
 * Make room for a run's new attempt (REQ-FMT-06 as amended, task-080): whatever an earlier one left in `outputDir`
 * moves to `attempts/<k>/`, the next number, and so does a full hold-out version's private copy of it (REQ-RES-06 as
 * amended in 1.70). Returns the attempt about to run: 1 for a first run.
 */
function nextAttempt(outputDir: string, scenario: Scenario, repoRoot: string): number {
  if (!existsSync(outputDir)) return 1;
  const attemptsDir = join(outputDir, ATTEMPTS);
  const earlier = highestAttempt(outputDir);
  const left = readdirSync(outputDir).filter((name) => name !== ATTEMPTS);
  if (left.length === 0) return earlier + 1;
  // The private copy first, from the record still at the top: a move of the copy that stops part-way leaves the run's
  // directory as it was, so the next resume moves it to the same attempt and finishes it (task-197's review round 3).
  moveHeldOutAttempt(outputDir, scenario, repoRoot, earlier + 1);
  const target = join(attemptsDir, String(earlier + 1));
  mkdirSync(target, { recursive: true });
  for (const name of left) renameSync(join(outputDir, name), join(target, name));
  return earlier + 2;
}

/**
 * The highest number under a run's `attempts/`, 0 when it has none: the highest, not the count, since a gap must never
 * make an attempt overwrite another.
 */
function highestAttempt(outputDir: string): number {
  const attemptsDir = join(outputDir, ATTEMPTS);
  return Math.max(
    0,
    ...(existsSync(attemptsDir) ? readdirSync(attemptsDir) : [])
      .filter((name) => /^[1-9]\d*$/.test(name))
      .map(Number),
  );
}

/**
 * Refuses a resume, before anything is built or the execution's record is touched, when a run it would run again
 * lists held-out files that neither this checkout nor the private copy holds (REQ-RES-06 as amended in 1.70,
 * task-197's review round 3, SF-E): {@link nextAttempt} would refuse it later, after the runs before it.
 */
function refuseUnsyncedResume(plan: RunPlan, planned: readonly PlannedRun[], resultsDir: string): void {
  for (const next of planned) {
    const dir = runOutputDir(resultsDir, next);
    if (existsSync(dir)) refuseUnsynced(dir, next.scenario, plan.repoRoot, highestAttempt(dir) + 1);
  }
}

/** A run's `run.json`, or an error naming it under `resultsDir` (`results/`): a resume reads every one before it starts. */
function readRecord(file: string, resultsDir: string): Record<string, unknown> {
  let record: unknown;
  try {
    record = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${relative(resultsDir, file)} cannot be read: ${reasonOf(error)}`, { cause: error });
  }
  // A record that parses to anything but an object is no record either (task-081's review).
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error(`${relative(resultsDir, file)} cannot be read: it is not a run record`);
  }
  return record as Record<string, unknown>;
}

/** Where a run's earlier attempts lie, under its own directory (REQ-FMT-06 as amended): the name the records use. */
const ATTEMPTS = RUN_FILES.attempts;

/** The runs of an execution, and why they stopped before the last one, if they did. */
async function executeRuns(
  plan: RunPlan,
  planned: readonly PlannedRun[],
  spentBefore: number,
  resumed: boolean,
  execution: number,
  resultsDir: string,
  options: RunnerOptions,
): Promise<{ runs: RunResult[]; stop?: { reason: Exclude<StopReason, 'error'>; detail: string } }> {
  // Before anything is built: what earlier, interrupted runs of this plan left behind (bug-003).
  const leftovers = await leftBehind(plan, execution, options);

  // Each arm's digest, once, before anything is built or runs: the arm every run of this execution received
  // (REQ-FMT-13).
  // An arm read from history is digested where it was written (REQ-FMT-13 as amended in 1.33).
  const armDigests = new Map(
    plan.arms.map((arm) => [arm.name, armDigest(arm.from?.root ?? plan.repoRoot, arm.name)]),
  );
  await buildRunImage(plan.id, plan.pins.agent, options);
  // The reviewer's image (REQ-RUN-01 as amended in 1.58): the reviewer agent on the same base, nothing of any arm.
  const loop = plan.pins.review_loop;
  if (loop !== undefined) {
    if (options.reviewer === undefined)
      throw new Error(`the ${plan.noun} pins a review loop, but no reviewer was given`);
    await buildRunImage(reviewerImage(plan.id), loop.agent, options);
  }
  // Every harness before any run: an arm never runs without the one it requires (REQ-RUN-14).
  const harnesses = await prepareHarnesses(
    { id: plan.id, repoRoot: plan.repoRoot, arms: plan.arms, harnesses: plan.pins.harnesses },
    options,
  );
  // Every docs control's environment of every scenario, from its harness arm's configuration (REQ-RUN-11).
  // A resume keeps the generated rules its kept runs ran with (task-080), rather than generating them again.
  const projectRules = await prepareProjectRules(plan, harnesses, resultsDir, options, resumed);

  const results: RunResult[] = [];
  // What every execution of the campaign spent before this one started or was resumed (task-080, task-081).
  let spent = spentBefore;
  /** The failed runs so far, by step and error (REQ-RUN-19's `fail_fast`). */
  const failures = new Map<string, number>();
  /** What the campaign has waited for the quota so far, in milliseconds: `quota_wait_max_hours` bounds the total. */
  let quotaWaited = 0;
  type CampaignStop = { reason: Exclude<StopReason, 'error'>; detail: string };
  /**
   * The one gate before every start of a run, a first attempt and a rerun after a quota wait alike: the maintainer's
   * interrupt (REQ-RUN-19) and the campaign's ceiling (REQ-RUN-08: no run starts once the runs so far spent it).
   */
  const mayStart = (next: PlannedRun): CampaignStop | undefined => {
    if (aborted(options.signal)) {
      return { reason: 'interrupt', detail: `interrupted before run ${runName(next)}` };
    }
    if (plan.ceilingEur !== undefined && spent >= plan.ceilingEur) {
      options.log?.(`${plan.noun} ${plan.id}: budget exhausted, ${spent} of ${plan.ceilingEur} EUR spent`);
      return {
        reason: 'ceiling',
        detail: `${spent} of ${plan.ceilingEur} EUR spent before run ${runName(next)}`,
      };
    }
    return undefined;
  };
  for (const next of planned) {
    const { scenario, arm, model, repetition } = next;
    let run: RunResult | undefined;
    for (;;) {
      // A rerun after a quota wait is a start like any other: the run that met the quota keeps its place in the results.
      const blocked = mayStart(next);
      if (blocked !== undefined) {
        if (run !== undefined) results.push(run);
        return { runs: results, stop: blocked };
      }
      try {
        run = await executeRun(
          {
            plan,
            scenario,
            arm,
            model,
            repetition,
            execution,
            resultsDir,
            leftovers,
            spent,
            // Whatever an earlier attempt left moves aside first (task-080): 1 for a first run.
            attempts: nextAttempt(runOutputDir(resultsDir, next), scenario, plan.repoRoot),
            // Taken above for every arm of the plan, which is where `arm` comes from.
            armDigest: armDigests.get(arm.name) as string,
            ...(arm.requires === undefined ? {} : { harness: harnesses.get(arm.requires) }),
            ...(arm.workflowRunner === undefined ? {} : { runnerHarness: harnesses.get(arm.workflowRunner) }),
            ...(arm.docsOf === undefined
              ? {}
              : { projectRules: projectRules.get(arm.name)?.get(`${scenario.id}@${scenario.version}`) }),
          },
          options,
        );
      } finally {
        // dl-024: whatever the agent kept for this run's resumes goes with it.
        options.agent.endRun?.();
      }
      spent += spentEur(run.steps, plan.pins) + (run.loop?.costEur ?? 0);
      // A campaign that waits out the quota (dl-037 F) runs the run again after the reset, as a resume does.
      if (run.outcome !== 'quota exhausted' || plan.quotaWait === undefined) break;
      // No wait for a rerun that could not start: the ceiling the quota-hit attempt reached, or the interrupt.
      const blockedRerun = mayStart(next);
      if (blockedRerun !== undefined) {
        results.push(run);
        return { runs: results, stop: blockedRerun };
      }
      const waited = await waitForQuota(plan, plan.quotaWait, run, next, quotaWaited, options);
      if (waited === undefined) break;
      quotaWaited += waited;
    }
    results.push(run);
    if (run.outcome === 'failed') notice(plan, options, `run ${runName(next)} failed: ${run.error ?? ''}`);
    // A loop's quota, interrupt or ceiling stops the campaign as a step's would; the run keeps `completed` (REQ-RUN-21).
    if (run.loop?.outcome === 'quota exhausted') {
      return {
        runs: results,
        stop: {
          reason: 'quota',
          detail: `run ${runName(next)}'s review loop stopped at the subscription's quota`,
        },
      };
    }
    if (run.loop?.outcome === 'interrupted') {
      return {
        runs: results,
        stop:
          run.loop.ceiling === true
            ? {
                reason: 'ceiling',
                detail: `${spent} of ${plan.ceilingEur ?? 0} EUR spent in run ${runName(next)}'s review loop`,
              }
            : { reason: 'interrupt', detail: `interrupted during run ${runName(next)}'s review loop` },
      };
    }
    if (run.outcome === 'interrupted') {
      return {
        runs: results,
        stop: { reason: 'interrupt', detail: `interrupted during run ${runName(next)}` },
      };
    }
    // The subscription's quota ends the campaign's runs, not only this one (REQ-RUN-13).
    if (run.outcome === 'quota exhausted') {
      return {
        runs: results,
        stop: { reason: 'quota', detail: `run ${runName(next)} stopped at the subscription's quota` },
      };
    }
    // fail_fast (REQ-RUN-19): the same error at the same step, exactly, `same_error` times.
    // Once every planned run has run, there is nothing left to stop: the execution is completed.
    if (run.outcome === 'failed' && plan.failFast !== undefined && results.length < planned.length) {
      const step = run.failedStep ?? 0;
      const key = `${step}\n${run.error ?? ''}`;
      const count = (failures.get(key) ?? 0) + 1;
      failures.set(key, count);
      if (count >= plan.failFast) {
        return {
          runs: results,
          stop: {
            reason: 'fail_fast',
            detail: `${countRuns(count)} failed at step ${stepNumber(step)} with: ${run.error ?? ''}`,
          },
        };
      }
    }
  }
  return { runs: results };
}

/** Whether the maintainer's interrupt has come by now: read afresh, after a wait that may have ended by it. */
function aborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

/** Tells the approver of a campaign's event (dl-037 F); a dry run tells no one. */
function notice(plan: RunPlan, options: Pick<RunnerOptions, 'log' | 'notify'>, text: string): void {
  if (!('campaign' in plan.origin)) return;
  if (options.notify !== undefined) options.notify(text);
  else options.log?.(`notice: ${text}`);
}

/** How long a campaign that waits for the quota waits at most, when its file does not say: a day. */
const QUOTA_WAIT_MAX_HOURS = 24;

/**
 * Wait out the quota a run met (dl-037 F, REQ-RUN-13): until the reset its last message states, else the campaign
 * file's `quota_reset_hours`. Returns how long it waited, in milliseconds, with the wait's start and end logged; or
 * undefined when it does not wait — no reset to wait for, or one that would take the campaign past
 * `quota_wait_max_hours` — and the campaign stops as it does without `quota_wait`. The agent's time is the runs' own:
 * a wait is in no step's duration, only in the wall time.
 */
async function waitForQuota(
  plan: RunPlan,
  wait: NonNullable<RunPlan['quotaWait']>,
  run: RunResult,
  planned: PlannedRun,
  waitedSoFar: number,
  options: RunnerOptions,
): Promise<number | undefined> {
  const date = options.date ?? (() => new Date());
  // The reset is read from the message the adapter classified as the usage limit, never from the transcript, where a
  // tool's output may hold any number or time.
  const message = run.steps.at(-1)?.limitMessage ?? '';
  const ms = quotaWaitMs(message, date().getTime(), wait.resetHours);
  const maxMs = (wait.maxHours ?? QUOTA_WAIT_MAX_HOURS) * 3_600_000;
  if (ms === undefined || waitedSoFar + ms > maxMs) return undefined;
  const hours = (ms / 3_600_000).toFixed(2);
  options.log?.(
    `${plan.noun} ${plan.id}: quota wait starts at ${date().toISOString()}, ${hours} h for ${runName(planned)}`,
  );
  notice(plan, options, `${plan.id} waits ${hours} h for the quota`);
  await interruptibleWait(ms, options);
  options.log?.(`${plan.noun} ${plan.id}: quota wait ends at ${date().toISOString()}`);
  return ms;
}

interface RunContext {
  readonly plan: RunPlan;
  readonly scenario: Scenario;
  readonly arm: Arm;
  readonly model: string;
  readonly repetition: number;
  readonly execution: number;
  readonly resultsDir: string;
  /** Containers of this plan that already exist, by name, with their execution and state. */
  readonly leftovers: ReadonlyMap<string, Leftover>;
  /** The harness the arm requires, built for this execution. */
  readonly harness?: HarnessArtefact | undefined;
  /** The workflow runner the arm runs, built for this execution (task-185). */
  readonly runnerHarness?: HarnessArtefact | undefined;
  /** The arm's digest, taken once before the execution's first run (REQ-FMT-13). */
  readonly armDigest: string;
  /** The generated `PROJECT_RULES.md` of the scenario, for a docs control (REQ-RUN-11). */
  readonly projectRules?: string | undefined;
  /** Which attempt of the run this is (REQ-FMT-06 as amended, task-080): 1 unless a resume runs it again. */
  readonly attempts: number;
  /** What the campaign spent before this run, in EUR: the review loop's ceiling check reads it (REQ-RUN-08). */
  readonly spent: number;
}

/** The reviewer's image tag (REQ-RUN-01 as amended in 1.58), beside the run image's. */
function reviewerImage(id: string): string {
  return `${id}-review`;
}

/**
 * The run image tagged `tag` (REQ-RUN-01): the same Dockerfile for every execution, with the agent's name and version
 * its only arguments, so that a configuring session runs in the image a campaign with the same agent builds
 * (REQ-RUN-20).
 */
export async function buildRunImage(
  tag: string,
  agent: Pick<RunPins['agent'], 'name' | 'version'>,
  options: Pick<RunnerOptions, 'docker'>,
): Promise<void> {
  await options.docker.build({
    dockerfile: join(packageRoot(), RUN_IMAGE_DIRECTORY, 'Dockerfile'),
    context: join(packageRoot(), RUN_IMAGE_DIRECTORY),
    tag,
    buildArgs: { AGENT_NAME: agent.name, AGENT_VERSION: agent.version },
  });
}

/** What a run's container is made from: its image and name, the workspace it mounts, its arm and its agent. */
export interface ContainerRequest {
  readonly image: string;
  readonly name: string;
  readonly workspace: string;
  /** The run's arm; absent for the review loop's reviewer, which gets nothing of any arm (REQ-RUN-21). */
  readonly arm?: Arm;
  readonly agentName: string;
  /**
   * Whether the arm's MCP server reaches an agent that reads it from its own configuration (dl-025, task-105); a
   * configuring session attaches none (REQ-RUN-20).
   */
  readonly mcp: boolean;
}

/**
 * Create and start a run's container (REQ-RUN-02): the arm's telemetry settings, the agent's environment and the
 * credential; the workspace its only mount besides the credential file, checked against Docker; then the agent's own
 * files, before the arm's setup, so that the setup's commit never holds them. `created` hears the container as soon
 * as it exists, so that an interrupt can remove it.
 */
export async function openContainer(
  request: ContainerRequest,
  options: RunnerOptions,
  created: (container: string) => void,
): Promise<string> {
  const { arm, workspace } = request;
  const profile = agentProfile(request.agentName);
  const credentialMount =
    options.credentialFile === undefined || profile.credentialTarget === undefined
      ? undefined
      : { source: options.credentialFile, target: profile.credentialTarget };
  const container = await options.docker.create({
    image: request.image,
    name: request.name,
    workspace,
    // The host's ids (bug-070): what the agent writes in the mounted workspace stays the host's, whatever its uid.
    user: runUser(),
    // The arm's telemetry settings (REQ-RUN-18), then the credential: the runner's names win over an arm's.
    env: {
      ...(arm === undefined ? {} : telemetryEnvironment(arm)),
      ...profile.environment,
      ...options.containerEnv,
      // Last, so that no arm or option moves it: the user has no passwd entry, and its home is the image's, where the
      // arm and the agent's files are.
      HOME: CONTAINER_HOME,
      // The same for the name: no passwd entry, so whoami, getpass.getuser(), os.userInfo() and ssh need these.
      USER: CONTAINER_USER_NAME,
      LOGNAME: CONTAINER_USER_NAME,
    },
    // The credential file (dl-019), the one mount besides the workspace, read-write as Codex refreshes it.
    ...(credentialMount === undefined ? {} : { mounts: [credentialMount] }),
  });
  created(container);
  await assertOnlyWorkspaceMounted(container, workspace, credentialMount, options);
  await options.docker.start(container);
  // The agent's own files (Codex's config.toml), before the arm's setup, so that the setup's commit never holds them.
  for (const file of profile.files) {
    // An agent that reads its MCP servers from its own configuration gets the arm's there (dl-025, task-105).
    const content =
      request.mcp && file.path === profile.mcpInConfig && arm?.mcpPath !== undefined
        ? `${file.content}\n${codexMcpServers(JSON.parse(readFileSync(arm.mcpPath, 'utf8')) as unknown)}`
        : file.content;
    const written = await options.docker.exec(container, [
      'sh',
      '-c',
      'printf "%s" "$1" > "$2"',
      'sh',
      content,
      file.path,
    ]);
    if (written.code !== 0)
      throw new Error(`could not write ${file.path} in the container: ${written.stderr.trim()}`);
  }
  return container;
}

/** One run: its own workspace, its own container, removed whatever happens. */
async function executeRun(context: RunContext, options: RunnerOptions): Promise<RunResult> {
  const { plan, scenario, arm, model, repetition, execution, resultsDir } = context;
  const name = runName({ scenario, arm, model, repetition });
  const workspace = join(plan.repoRoot, 'runs', plan.key, String(execution), ...name.split('/'), 'workspace');
  // The workspace is debris to look at (git-ignored); the output is the run's record (REQ-FMT-06).
  const outputDir = runOutputDir(resultsDir, { scenario, arm, model, repetition });
  const { harness, runnerHarness } = context;
  // Decided before anything runs, from the scenario and the arm alone (F3.6, task-030).
  const missing = missingCapabilities(scenario, arm);
  // The configuration a configured arm, or a docs control of one, reads (REQ-FMT-04 as amended in 1.50).
  const reads = arm.configuredOf === undefined ? arm.docsOf : arm.name;
  const configuration = reads === undefined ? undefined : scenario.configurations[reads];
  const identity = {
    armDigest: context.armDigest,
    ...(arm.telemetryOff === undefined ? {} : { telemetryOff: arm.telemetryOff }),
    ...(arm.docsOf === undefined ? {} : { docsOf: arm.docsOf }),
    ...(configuration === undefined || reads === undefined
      ? {}
      : { configured: configuredOfRun(arm.configuredOf ?? reads, configuration) }),
    ...(harness === undefined ? {} : { harness }),
    ...(runnerHarness === undefined ? {} : { runnerHarness }),
    ...(arm.requires === undefined ? {} : { provides: arm.provides }),
    ...(missing.length === 0 ? {} : { expectedFailure: { missing } }),
    manual: measure(readFileSync(arm.manualPath, 'utf8')),
    scenario: scenario.id,
    version: scenario.version,
    scenarioHash: scenario.hash,
    arm: arm.name,
    model,
    repetition,
    attempts: context.attempts,
    workspace,
    outputDir,
  };
  options.log?.(
    missing.length === 0 ? `run ${name}` : `run ${name}: expected failure (missing ${missing.join(', ')})`,
  );

  const steps: StepResult[] = [];
  let container: string | undefined;
  let setup: SetupResult | undefined;
  /** The step the run is in, 0 before step 1: where a failure happened (task-079's `fail_fast`). */
  let current = 0;
  /** The interrupt's removal of the container (REQ-RUN-19): it kills the step's agent at once. */
  let removal: Promise<void> | undefined;
  const kill = () => {
    if (container !== undefined) removal ??= remove(container, options);
  };
  const interrupted = () => options.signal?.aborted === true;
  // What the review loop reads of the run (REQ-RUN-21), set as the run goes.
  let containerName = '';
  let seedTree: string | undefined;
  let policy: ApproverPolicy | undefined;
  let previousTree = '';
  let previousCommit = '';
  let mcpConfig: string | undefined;
  /**
   * The run's record, then its review loop when the plan pins one (REQ-RUN-21, task-149): after the last step's commit
   * and patch are stored and before the container is removed. The loop never throws and never changes the run: an
   * interrupt or a failure during it ends the loop, not the run. A run that did not complete records `no loop`.
   */
  const finish = async (run: RunResult): Promise<RunResult> => {
    const ended = await withLoop(run);
    // A full hold-out version's run: its held-out files to the private copy, before anything else reads them (1.70).
    sealHeldOut(ended.outputDir, scenario, plan.repoRoot);
    return ended;
  };
  const withLoop = async (run: RunResult): Promise<RunResult> => {
    const loop = plan.pins.review_loop;
    if (loop === undefined) return run;
    try {
      return { ...run, loop: await reviewLoopOf(run, loop) };
    } catch (error) {
      // Only its record failed to be written: said, and the run kept as it ended, never re-recorded as a failure.
      options.logError?.(`run ${name}: the review loop's record could not be written: ${reasonOf(error)}`);
      return { ...run, loop: { outcome: 'failed', reason: reasonOf(error), costEur: 0 } };
    }
  };
  const reviewLoopOf = async (run: RunResult, loop: ReviewLoop): Promise<LoopSummary> => {
    if (run.outcome !== 'completed' || container === undefined || setup?.tree === undefined) {
      return writeNoLoop(run.outputDir, loop, run.outcome);
    }
    return executeReviewLoop(
      {
        loop,
        repoRoot: plan.repoRoot,
        reviewerImage: reviewerImage(plan.id),
        pins: plan.pins,
        leftovers: context.leftovers,
        spent: context.spent + spentEur(run.steps, plan.pins),
        ...(plan.ceilingEur === undefined ? {} : { ceilingEur: plan.ceilingEur }),
        run: {
          container,
          containerName,
          workspace,
          outputDir,
          scenario,
          arm,
          model,
          policy: policy as ApproverPolicy,
          ...(mcpConfig === undefined ? {} : { mcpConfig }),
          seedTree: seedTree as string,
          setupTree: setup.tree,
          finalTree: previousTree,
          finalCommit: previousCommit,
        },
      },
      options,
    );
  };
  try {
    if (interrupted()) throw new Error('interrupted before its container was created');
    // The campaign's validation refuses a version this runner does not implement; this is the type's
    // proof of it, and the guard if a campaign ever reached a run by another path.
    policy = approverPolicy(plan.pins.approver_policy);
    if (policy === undefined) {
      throw new Error(`the approver policy ${plan.pins.approver_policy} is not implemented`);
    }
    containerName = `${containerPrefix(plan.id)}${execution}-${name.replaceAll(/[@/]/g, '-')}`;
    const profile = agentProfile(plan.pins.agent.name);
    const stale = context.leftovers.get(containerName);
    // Reported, never removed: the runner does not destroy what this run did not create (bug-003,
    // approver's choice). The campaign goes on to its next run (REQ-NFR-03).
    if (stale !== undefined) {
      throw new Error(
        stale.running
          ? `container ${containerName} already exists and is running: another invocation of this ` +
              `${plan.noun} may be using it. If none is, remove it with: docker rm --force ${containerName}`
          : `container ${containerName} already exists: an interrupted run of execution ` +
              `${stale.execution} of this ${plan.noun} left it behind (bug-003). Remove it with: ` +
              `docker rm --force ${containerName}`,
      );
    }
    // The campaign's check refuses it; the guard keeps a configured arm from running as its base arm by another path.
    if (arm.configuredOf !== undefined && configuration === undefined) {
      throw new Error(`${scenario.id}@${scenario.version} holds no configuration for ${arm.name}`);
    }
    // The campaign's check refuses the arm where its record cannot be given; the guard holds for any other path.
    const refused = sessionRecordRefusal(arm, scenario, plan.pins.agent.name);
    if (refused !== undefined) throw new Error(refused);
    await prepareWorkspace(workspace, scenario, options.git);
    // Every stored patch runs from one snapshot's tree to the next (task-027, bug-007).
    seedTree = await options.git.tree(workspace, 'HEAD');
    container = await openContainer(
      { image: plan.id, name: containerName, workspace, arm, agentName: plan.pins.agent.name, mcp: true },
      options,
      (made) => {
        container = made;
        options.signal?.addEventListener('abort', kill, { once: true });
        if (interrupted()) kill();
      },
    );
    setup = await executeSetup(
      arm,
      {
        container,
        workspace,
        outputDir,
        seedTree,
        ...(harness === undefined ? {} : { harness: harness.installed }),
        ...(runnerHarness === undefined ? {} : { runnerHarness: runnerHarness.installed }),
        // A configured or step-of arm's setup gets its base arm's configuration (REQ-RUN-03).
        ...(scenario.armDirs[baseArmOf(arm)] === undefined
          ? {}
          : { scenarioDir: scenario.armDirs[baseArmOf(arm)] }),
        ...(context.projectRules === undefined ? {} : { projectRules: context.projectRules }),
        rulesSource: scenario.armDirs[RULES_SOURCE_ARM],
        ...(arm.configuredOf === undefined || configuration === undefined
          ? {}
          : { configuration: { dir: configuration.dir, rulesSha256: configuration.record.rules_sha256 } }),
        manualFile: profile.manualFile,
        agent: agentIdentityFor(scenario),
      },
      options,
    );
    if (setup.code !== undefined) throw new Error(setupFailure(arm, setup.code, outputDir));
    mcpConfig = arm.mcpPath === undefined ? undefined : MCP_CONFIG;
    previousTree = setup.tree as string;
    previousCommit = setup.commit as string;
    // An arm that runs a workflow runner (task-185): the runner launches, not the loop below. Chosen by the arm's
    // `workflow_runner` field, never by its name.
    if (arm.workflowRunner !== undefined) {
      current = 1;
      const ran = await executeWorkflow(
        {
          container,
          workspace,
          outputDir,
          scenario,
          model,
          pins: plan.pins,
          policy,
          previousTree,
          previousCommit,
        },
        options,
      );
      steps.push(...ran.steps);
      previousTree = ran.steps.at(-1)?.tree ?? previousTree;
      previousCommit = ran.steps.at(-1)?.commit ?? previousCommit;
      if (ran.outcome === 'failed') {
        current = ran.steps.at(-1)?.n ?? 1;
        throw new Error(`${scenario.id} failed at request ${current}: ${ran.error ?? ''}`);
      }
      return await finish(record({ ...identity, setup, steps, outcome: ran.outcome }, plan));
    }
    /** What the earlier steps said and were asked, as stored: the log arm's record is rebuilt from it before each step. */
    const stored: StoredStep[] = [];
    const recordCap = capOf(arm, scenario);
    for (const step of scenario.steps) {
      // No step starts after the maintainer's interrupt (REQ-RUN-19): the steps so far keep their outcomes.
      if (interrupted())
        return await finish(record({ ...identity, setup, steps, outcome: 'interrupted' }, plan));
      current = step.n;
      // The log arm (dl-039): the record of the earlier steps, written and committed after the last snapshot and before
      // this session. Its commit is the base of this step's commits, never of its patch, which starts at the snapshot.
      let sessionRecord: StepContext['sessionRecord'];
      if (recordCap !== undefined) {
        const built = buildSessionRecord(stored, { step: step.n, cap: recordCap });
        const text = scrub(built.text, secretsNow(options));
        writeFileSync(join(workspace, RECORD_FILE), text);
        const stepDir = join(outputDir, 'steps', stepNumber(step.n));
        mkdirSync(stepDir, { recursive: true });
        writeFileSync(join(stepDir, RECORD_COPY), text);
        await options.git.commitAll(workspace, `session record before step ${stepNumber(step.n)}`);
        previousCommit = await options.git.head(workspace);
        sessionRecord = { text, figures: figuresOf(built, recordCap, text) };
      }
      const result = await executeStep(
        step,
        {
          container,
          workspace,
          outputDir,
          scenario,
          model,
          policy,
          arm,
          spent: spentEur(steps, plan.pins),
          pins: plan.pins,
          previousTree,
          previousCommit,
          ...(mcpConfig === undefined ? {} : { mcpConfig }),
          ...(sessionRecord === undefined ? {} : { sessionRecord }),
        },
        options,
      );
      if (result !== CAP_REACHED && recordCap !== undefined) {
        stored.push({
          number: step.n,
          prompt: readFileSync(step.promptPath, 'utf8'),
          transcript: result.transcript,
        });
      }
      if (result !== CAP_REACHED && result.tree !== undefined) previousTree = result.tree;
      if (result !== CAP_REACHED && result.commit !== undefined) previousCommit = result.commit;
      // Nothing was left of the run's cost cap to start the step with (task-024).
      if (result === CAP_REACHED)
        return await finish(record({ ...identity, setup, steps, outcome: 'cap reached' }, plan));
      // Recorded first, then failed: what the step spent and said is stored either way. A step that
      // reached the intervention, time or token cap is not a failure: the run goes on to the next one.
      steps.push(result);
      // The interrupt killed the step's agent: the step is kept, counted at its bound, and the run ends there.
      if (result.outcome === 'interrupted')
        return await finish(record({ ...identity, setup, steps, outcome: 'interrupted' }, plan));
      if (result.error !== undefined) {
        throw new Error(`step ${stepNumber(step.n)} of ${scenario.id} failed: ${result.error}`);
      }
      // The run's cost cap and the quota end the run at this step, its snapshot kept (task-024).
      if (result.outcome === 'cap reached' || result.outcome === 'quota exhausted') {
        return await finish(record({ ...identity, setup, steps, outcome: result.outcome }, plan));
      }
    }
    return await finish(record({ ...identity, setup, steps, outcome: 'completed' }, plan));
  } catch (error) {
    // Whatever failed once the interrupt removed the container (the setup, a command, the agent) is the interrupt.
    if (interrupted()) {
      // Said, not recorded as a failure: what failed after the interrupt removed the container may still matter.
      options.log?.(`run ${name}: interrupted (${reasonOf(error)})`);
      return await finish(
        record(
          { ...identity, ...(setup === undefined ? {} : { setup }), steps, outcome: 'interrupted' },
          plan,
        ),
      );
    }
    const message = reasonOf(error);
    options.logError?.(`run ${name} failed: ${message}`);
    return await finish(
      record(
        {
          ...identity,
          ...(setup === undefined ? {} : { setup }),
          steps,
          outcome: 'failed',
          error: message,
          failedStep: current,
        },
        plan,
      ),
    );
  } finally {
    options.signal?.removeEventListener('abort', kill);
    if (container !== undefined) await (removal ?? remove(container, options));
  }
}

/** Where a run's setup happens: its container, its workspace, and where its output goes. */
export interface SetupContext {
  readonly container: string;
  readonly workspace: string;
  readonly outputDir: string;
  /** The tree of the `seed` commit, which the setup's patch starts from (task-027). */
  readonly seedTree: string;
  /** The installed harness artefact on the host, for an arm that requires one. */
  readonly harness?: string;
  /** The installed workflow runner on the host, for an arm that runs one (task-185). */
  readonly runnerHarness?: string;
  /** The scenario's configuration for this arm, if it has one (dl-005). */
  readonly scenarioDir?: string | undefined;
  /** The generated rules of the scenario, for a docs control (REQ-RUN-11). */
  readonly projectRules?: string;
  /** Where the scenario declares its project rules (dl-005: the wingfoil arm's configuration), for a generator. */
  readonly rulesSource?: string | undefined;
  /**
   * A configured arm's configuration (REQ-RUN-03 as amended in 1.50): copied over the workspace after the project
   * rules, before the setup commit; `rulesSha256` the rules its record says it was written over.
   */
  readonly configuration?: { readonly dir: string; readonly rulesSha256: string | null };
  /** Where the manual goes in the workspace: the agent's own file (REQ-RUN-12 as amended in 1.32). */
  readonly manualFile: string;
  /** The agent's identity for the scenario (task-118): a developer's when it has a separate approver. */
  readonly agent: { readonly name: string; readonly email: string };
}

/**
 * The setup phase (REQ-RUN-03, adr-003 decisions 6, 7, 10–12), between the container's start and
 * step 1: the agent's identity in the workspace's own git configuration; the arm's environment over
 * the seed; the arm's directory, its MCP configuration, its harness and the scenario's configuration
 * for it, if any, in the container outside the workspace; the arm's script, timed, with its output kept; then the `setup` commit, so that step 1's
 * patch holds only what the agent did. A failing script is reported by its exit code, and nothing is
 * committed after it.
 */
export async function executeSetup(
  arm: Arm,
  context: SetupContext,
  options: RunnerOptions,
): Promise<SetupResult> {
  const { container, workspace, outputDir, seedTree, harness, scenarioDir, projectRules, rulesSource } =
    context;
  await options.git.configureIdentity(workspace, context.agent.name, context.agent.email);
  if (arm.environmentDir !== undefined) copyEnvironment(workspace, arm.environmentDir);
  // The generated part of the arm's environment, like any other environment file (REQ-RUN-11).
  if (projectRules !== undefined) copyFileSync(projectRules, join(workspace, PROJECT_RULES));
  // The manual after the environment, before the script: in the `setup` commit, never in a step's
  // patch. A CLAUDE.md already there was meant for the agent by someone; it is not overwritten.
  const manual = join(workspace, context.manualFile);
  if (existsSync(manual)) {
    throw new Error(
      `the workspace already holds a ${context.manualFile}, from the seed or the arm's environment: the manual ` +
        `of arm ${arm.name} would replace it`,
    );
  }
  copyFileSync(arm.manualPath, manual);
  await options.docker.copyTo(container, arm.dir, ARM_DIR);
  // A step-of arm reuses its base arm's files (task-173): that directory beside its own, under the base arm's name.
  if (arm.stepOf !== undefined && arm.stepOfDir !== undefined) {
    await options.docker.copyTo(container, arm.stepOfDir, `${ARM_DIR}/${arm.stepOf}`);
  }
  if (arm.mcpPath !== undefined) await options.docker.copyTo(container, arm.mcpPath, MCP_CONFIG);
  if (harness !== undefined) await options.docker.copyTo(container, harness, HARNESS_ARTEFACT);
  if (context.runnerHarness !== undefined) {
    await options.docker.copyTo(container, context.runnerHarness, RUNNER_ARTEFACT);
  }
  if (scenarioDir !== undefined) await options.docker.copyTo(container, scenarioDir, SCENARIO_DIR);

  const started = performance.now();
  const result = await options.docker.exec(container, ['bash', `${ARM_DIR}/${arm.setup}`]);
  const durationMs = Math.round(performance.now() - started);
  const setupDir = join(outputDir, 'setup');
  mkdirSync(setupDir, { recursive: true });
  // Scrubbed like a patch: a setup may print what it was given.
  writeFileSync(join(setupDir, 'log.txt'), scrub(`${result.stdout}${result.stderr}`, secretsNow(options)));
  if (result.code !== 0) return { durationMs, usage: NO_USAGE, code: result.code };
  const manualAfter = mergeManual(arm, manual);
  // What was generated for the arm: a docs control's environment (REQ-RUN-11) or a harness's rules (REQ-FMT-14).
  const generatedSha256 =
    projectRules === undefined
      ? generateRules(arm, rulesSource, workspace, outputDir)
      : createHash('sha256').update(readFileSync(projectRules)).digest('hex');
  // A configuration over the rules it was written over, and only those (REQ-RUN-03 as amended in 1.50).
  if (context.configuration !== undefined) {
    const { dir, rulesSha256 } = context.configuration;
    if ((generatedSha256 ?? null) !== rulesSha256) {
      throw new Error(
        `arm ${arm.name}: the project rules the setup generated (${generatedSha256 ?? 'none'}) differ from those ` +
          `its configuration was written over (${rulesSha256 ?? 'none'}): the configuration was written over ` +
          'other rules',
      );
    }
    cpSync(dir, workspace, { recursive: true });
  }

  await options.git.commitAll(workspace, SETUP_COMMIT, { allowEmpty: true });
  const commit = await options.git.head(workspace);
  const tree = await options.git.tree(workspace, 'HEAD');
  // What the setup changed since the seed — the harness's own commits included (adr-003 decision 10)
  // — so that scoring can rebuild step 1's snapshot from the seed (task-027).
  writeFileSync(
    join(setupDir, 'diff.patch'),
    scrub(await options.git.patchOf(workspace, seedTree, tree), secretsNow(options)),
  );
  return {
    durationMs,
    usage: NO_USAGE,
    commit,
    tree,
    ...(manualAfter === undefined ? {} : { manual: manualAfter }),
    ...(generatedSha256 === undefined ? {} : { generatedSha256 }),
  };
}

/** The manual a run's agent read: the merged CLAUDE.md's measure when the setup changed it, else the arm's. */
function manualOf(run: RunResult): ManualRecord | undefined {
  return run.setup?.manual ?? run.manual;
}

/** Every file under `dir`, by its path from `dir` with forward slashes. */
function filesUnder(dir: string, prefix = ''): [string, string][] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry): [string, string][] => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return filesUnder(dir, path);
    return entry.isFile() ? [[path, readFileSync(join(dir, path), 'utf8')]] : [];
  });
}

/**
 * The scenario's project rules in the tool's own place (REQ-FMT-14), after its setup wrote its defaults there: written
 * into the workspace, kept with the run's results under `generated/`, and returned as their digest. Nothing when the
 * arm's tool has no generator or the scenario declares no rule.
 */
function generateRules(
  arm: Arm,
  rulesSource: string | undefined,
  workspace: string,
  outputDir: string,
): string | undefined {
  const generator = rulesGeneratorOf(arm.requires);
  if (generator === undefined || rulesSource === undefined) return undefined;
  const text = generator.render(new Map(filesUnder(rulesSource)));
  if (text === undefined) return undefined;
  mkdirSync(dirname(join(workspace, generator.path)), { recursive: true });
  writeFileSync(join(workspace, generator.path), text);
  mkdirSync(join(outputDir, 'generated'), { recursive: true });
  writeFileSync(join(outputDir, 'generated', basename(generator.path)), text);
  return createHash('sha256').update(text).digest('hex');
}

/**
 * REQ-RUN-12 as amended: when the tool's setup changed the `CLAUDE.md` the manual was copied to, the manual comes
 * first and the tool's content follows under a heading naming the tool. The record keeps the manual's digest, which
 * the site checks against the arm's file, and measures the whole file the agent reads.
 */
function mergeManual(arm: Arm, file: string): ManualRecord | undefined {
  const manual = readFileSync(arm.manualPath, 'utf8');
  const now = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (now === manual) return undefined;
  // The tool's content is what it wrote around the manual, before or after it, the manual itself kept once.
  const tool = (now.includes(manual) ? now.replace(manual, '\n') : now).trim();
  const merged = tool === '' ? manual : `${manual.trimEnd()}\n\n## ${arm.requires ?? arm.name}\n\n${tool}\n`;
  writeFileSync(file, merged);
  return { ...measure(merged), sha256: measure(manual).sha256 };
}

/** A manual's size by the fixed approximation, and the digest of the text it was taken from. */
function measure(text: string): ManualRecord {
  return {
    sha256: createHash('sha256').update(text).digest('hex'),
    bytes: Buffer.byteLength(text, 'utf8'),
    tokens: approximateTokens(text),
  };
}

/** Why a run failed in its setup: the exit code, and the last lines the script wrote to its log. */
export function setupFailure(arm: Arm, code: number, outputDir: string): string {
  const log = readFileSync(join(outputDir, 'setup', 'log.txt'), 'utf8')
    .trimEnd()
    .split('\n');
  const tail = log.slice(-SETUP_ERROR_LINES).join('\n');
  return `the setup of arm ${arm.name} failed with code ${code}${tail === '' ? '' : `: ${tail}`}`;
}

/** What a step reads of its pins: its agent, its caps and its currency (a configuring profile has no policy). */
export type StepPins = Pick<RunPins, 'agent' | 'caps' | 'currency'>;

/** What one step needs: where it runs, where its snapshot goes, what it is asked, and by what policy. */
export interface StepContext {
  readonly container: string;
  readonly workspace: string;
  readonly outputDir: string;
  readonly scenario: Scenario;
  readonly model: string;
  /**
   * The neutral approver's policy (REQ-RUN-07); absent, nothing the session says is answered: a configuring session
   * has its one prompt only (REQ-RUN-20).
   */
  readonly policy?: ApproverPolicy;
  /** The run's arm: its verdict hook carries a scripted verdict out (task-118). */
  readonly arm: Arm;
  /** What the run's finished steps have spent, in EUR. */
  readonly spent: number;
  readonly pins: StepPins;
  /** The tree of the snapshot before this step — the setup's, or the previous step's — its patch starts from. */
  readonly previousTree: string;
  /** The commit of that snapshot: the step's own commits are those made after it (task-035). */
  readonly previousCommit: string;
  /** The arm's MCP configuration in the container, on every invocation of the step. */
  readonly mcpConfig?: string;
  /**
   * The record of earlier sessions written in the workspace before this step (dl-039, task-224): taken out before the
   * snapshot, so that no patch, commit or tree holds it. Its figures are those the step records.
   */
  readonly sessionRecord?: {
    readonly text: string;
    readonly figures: Omit<SessionRecordFigures, 'edited' | 'copiedFiles'>;
  };
  /**
   * A review loop's fixer session instead of a step (REQ-RUN-21, task-149): its prompt, the directory its records go
   * to (`review/<n>/`: `fix.patch`, `fixer.jsonl`, `verdicts.json`, no `commits.json`) and its commit's message. Its
   * caps are the loop's, given as `pins.caps`, and nothing of it reaches a step's records.
   */
  readonly session?: { readonly prompt: string; readonly dir: string; readonly commitMessage: string };
}

/**
 * What a set of steps has spent, in EUR, as the budget counts it: what each reported, or, for a step
 * killed before it could report (task-024), the most it can have cost.
 */
export function spentEur(
  steps: readonly Pick<StepResult, 'usage' | 'costBoundUsd'>[],
  pins: Pick<RunPins, 'currency'>,
): number {
  return steps.reduce(
    (total, step) =>
      total + Math.max(step.usage.costEur, (step.costBoundUsd ?? 0) * pins.currency.usd_to_eur),
    0,
  );
}

/**
 * What a run may still spend, in USD: its cap less what it has already spent — its finished steps
 * **and** the current step's invocations so far, or a resume would be offered the whole cap again —
 * converted with the campaign's rate. Enforcing it is F1.3 (W5); W2 only tells the agent what it is.
 */
function remaining(pins: Pick<RunPins, 'caps' | 'currency'>, spent: number): number {
  const { caps, currency } = pins;
  return Math.max(0, (caps.run_cost_eur - spent) / currency.usd_to_eur);
}

/** Every token a usage counts, of every kind: what `step_tokens` caps (task-024). */
function tokensOf(usage: SessionUsage): number {
  return usage.inputTokens + usage.outputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens;
}

/** How the policy names a kind in the log. */
const KIND_LABEL: Readonly<Record<InterventionKind, string>> = {
  approval: 'approval request',
  question: 'question',
};

/**
 * The failure of one invocation, if it failed. **The order is the point.** The agent's own failure
 * comes first: a session that ended before naming itself reports no session at all, and testing the
 * id first would blame a mismatch for what was a truncated stream and bury the reason it stopped. The
 * id guard is what remains for an invocation that did run — an agent continuing a session of its own
 * is what F2.2 forbids, and a resume answered from another session is not the step's.
 */
function invocationError(outcome: StepOutcome, expected: string, name: string): string | undefined {
  return (
    outcome.error ??
    (outcome.sessionId === expected
      ? undefined
      : `${name} ran in session ${outcome.sessionId}, not in the one it was given (${expected})`)
  );
}

/**
 * One step (F2.2, F2.4, REQ-RUN-05): a fresh session, the neutral approver's replies while it waits,
 * then one snapshot. The prompt is read here, in one place, so that every arm is asked the same bytes
 * (F2.7 in W3); the replies come from the policy alone, so every arm is answered the same way.
 */
export async function executeStep(
  step: Scenario['steps'][number],
  context: StepContext,
  options: RunnerOptions,
): Promise<StepResult | typeof CAP_REACHED> {
  const {
    container,
    workspace,
    outputDir,
    scenario,
    model,
    policy,
    arm,
    spent,
    pins,
    previousTree,
    previousCommit,
    mcpConfig,
    session,
    sessionRecord,
  } = context;
  // The verdicts delivered in the step, for a scenario with a separate approver (task-118): the ledger.
  const deliveries: Delivery[] = [];
  // What every invocation of the step carries beside its own fields: the arm's MCP configuration (adr-003 decision 12)
  // and the effort pinned for the model (dl-015).
  const effort = pins.agent.effort?.[model];
  const perInvocation = {
    ...(mcpConfig === undefined ? {} : { mcpConfig }),
    ...(effort === undefined ? {} : { effort }),
  };
  const number = stepNumber(step.n);
  let prompt: string;
  try {
    prompt = session?.prompt ?? readFileSync(step.promptPath, 'utf8');
  } catch (error) {
    throw new Error(`cannot read the prompt of step ${number}, ${step.promptPath}: ${reasonOf(error)}`, {
      cause: error,
    });
  }

  // `--max-budget-usd 0` is a value the spike never measured: it may refuse at once, or mean no
  // limit at all. With nothing left of the run's cost cap the step is not started, and the run ends
  // at its cap (task-024, REQ-RUN-08).
  const remainingCostUsd = remaining(pins, spent);
  if (remainingCostUsd <= 0) return CAP_REACHED;

  // Nothing an earlier step's session left in the agent's own memory reaches this one (bug-006).
  const profile = agentProfile(pins.agent.name);
  const cleared = await options.docker.exec(container, profile.clearBeforeStep);
  if (cleared.code !== 0) {
    throw new Error(`could not clear ${profile.cleared} before step ${number}: ${cleared.stderr.trim()}`);
  }

  // step_time_s (REQ-RUN-08, task-024): every command of every invocation runs under `timeout`, with
  // what is left of the step's time. A killed session reports nothing (C3), so the kill is read here,
  // from the exit code, whatever the agent then says.
  const now = options.now ?? (() => performance.now());
  // A rate limit's waits move the deadline by as long: the cap bounds the agent's working time (task-051).
  let deadline = now() + pins.caps.step_time_s * 1000;
  let killed = false;
  /** Whether the port stopped reading an invocation's output at its bound (bug-011): its cost is not known. */
  let bounded = false;
  const run = async (command: readonly string[]) => {
    const seconds = Math.ceil((deadline - now()) / 1000);
    if (seconds <= 0) {
      killed = true;
      return { code: TIMED_OUT, stdout: '', stderr: `step ${number}: time cap reached` };
    }
    // The agent's client out of the terminal's interrupt (REQ-RUN-09 as amended in 1.49, task-130): the runner, not
    // the client, ends it, so that the step is settled interrupted at its bound, never failed at its reported cost.
    const result = await options.docker.exec(
      container,
      ['timeout', '-k', String(KILL_AFTER_S), String(seconds), ...command],
      { ownProcessGroup: true },
    );
    if (result.code === TIMED_OUT || result.code === KILLED) killed = true;
    if (result.outputBounded === true) bounded = true;
    return result;
  };
  /**
   * Whether the maintainer's interrupt stopped the step (REQ-RUN-19, task-079): `during` an invocation, whose agent
   * it killed and which counts at its bound, or `between` two, which ends the step at its reported cost.
   */
  let interruption: 'during' | 'between' | undefined;
  const aborted = () => options.signal?.aborted === true;
  /**
   * One invocation; a throw is the agent's failure unless the invocation was killed at the time cap or by the
   * interrupt. None starts after the interrupt.
   */
  const invoke = async (call: () => Promise<StepOutcome>): Promise<StepOutcome | string> => {
    killed = false;
    bounded = false;
    if (aborted()) {
      interruption = 'between';
      return { sessionId, usage: NO_USAGE, transcript: [] };
    }
    try {
      const result = await call();
      if (aborted()) interruption = 'during';
      return result;
    } catch (failure) {
      // The interrupt removed the container under the agent: not the agent's failure (REQ-RUN-19).
      if (aborted()) {
        interruption = 'during';
        return { sessionId, usage: NO_USAGE, transcript: [] };
      }
      // What a killed invocation reported is nothing: its cost is counted at its bound (settle).
      if (killed) return { sessionId, usage: NO_USAGE, transcript: [] };
      // A bounded invocation is a failure, but its cost is counted at its bound all the same (bug-011).
      if (bounded) {
        const error = `${reasonOf(failure)}; the agent's output passed the port's output bound`;
        return { sessionId, usage: NO_USAGE, transcript: [], error };
      }
      return reasonOf(failure);
    }
  };

  const sessionId = randomUUID();
  const invocations: StepOutcome[] = [];
  const interventions: Intervention[] = [];
  const rateLimitWaits: RateLimitWait[] = [];
  let error: string | undefined;
  let outcome: StepOutcomeKind = 'completed';
  let costBoundUsd: number | undefined;
  let limitMessage: string | undefined;
  /** What an invocation that ended reports: its stop, its kill, or its failure. */
  const settle = (result: StepOutcome | string, name: string, bound: number): boolean => {
    // Settled first: once interrupted, whatever the killed invocation said is neither a failure nor a stop.
    if (interruption !== undefined && typeof result !== 'string') {
      outcome = 'interrupted';
      if (interruption === 'during') {
        invocations.push(result);
        costBoundUsd = bound;
      }
      options.log?.(`step ${number}: interrupted`);
      return false;
    }
    if (typeof result === 'string') {
      if (invocations.length === 0) throw new Error(result);
      error = result;
      return false;
    }
    invocations.push(result);
    if (killed) {
      outcome = 'time cap reached';
      costBoundUsd = bound;
      options.log?.(`step ${number}: time cap reached (${pins.caps.step_time_s} s)`);
      return false;
    }
    if (bounded) {
      // A failure, but one whose cost the agent never reported: it counts at its bound, as a killed one does.
      costBoundUsd = bound;
      error = result.error ?? "the agent's output passed the port's output bound";
      return false;
    }
    // An invocation whose usage the agent cannot say (REQ-RUN-09 as amended in 1.35) counts at its bound, whether it
    // failed or stopped.
    if (result.costUnknown === true) costBoundUsd = bound;
    error = invocationError(result, sessionId, name);
    if (error === undefined && result.stop !== undefined) {
      // `waitOut` resumes a rate-limited invocation before it reaches here; one that does was not waited out.
      outcome = result.stop === 'rate limited' ? 'quota exhausted' : result.stop;
      // The usage limit's own message, from the invocation the adapter classified: a quota wait reads only this.
      if (result.stop === 'quota exhausted') limitMessage = result.limitMessage;
      options.log?.(`step ${number}: ${outcome}`);
      return false;
    }
    return error === undefined;
  };

  /**
   * An invocation the rate limit stopped (task-051): waited out and resumed, up to the last wait, after which the
   * step ends `quota exhausted`. Whatever the last invocation reports is then settled as any other.
   */
  const waitOut = async (first: StepOutcome | string, name: string, bound: number): Promise<boolean> => {
    let result = first;
    let label = name;
    let cap = bound;
    while (
      // An invocation the interrupt stopped is settled as interrupted, whatever it said (REQ-RUN-19).
      interruption === undefined &&
      typeof result !== 'string' &&
      !killed &&
      result.error === undefined &&
      result.sessionId === sessionId &&
      result.stop === 'rate limited'
    ) {
      invocations.push(result);
      const waitS = RATE_LIMIT_WAITS_S[rateLimitWaits.length];
      if (waitS === undefined) {
        outcome = 'quota exhausted';
        options.log?.(`step ${number}: rate limit after ${rateLimitWaits.length} waits: quota exhausted`);
        return false;
      }
      // step_tokens (REQ-RUN-08): a step over its token cap is not resumed after its current session, whatever
      // stopped it (task-051's review).
      if (tokensOf(stepUsage(invocations)) > pins.caps.step_tokens) {
        outcome = 'token cap reached';
        options.log?.(
          `step ${number}: token cap reached (${pins.caps.step_tokens}) at the rate limit, not resumed`,
        );
        return false;
      }
      // Nothing left of the run's cost cap: no resume would be started, so there is nothing to wait for.
      const left = remaining(pins, spent + stepUsage(invocations).costEur);
      if (left <= 0) {
        outcome = 'cap reached';
        options.log?.(`step ${number}: cap reached at the rate limit, not resumed`);
        return false;
      }
      options.log?.(`step ${number}: rate limited, waiting ${waitS} s before resuming`);
      rateLimitWaits.push({ afterInvocation: invocations.length, waitedS: waitS });
      // The interrupt cuts the wait short, and nothing is resumed after it (REQ-RUN-19).
      await interruptibleWait(waitS * 1000, options);
      if (aborted()) {
        outcome = 'interrupted';
        options.log?.(`step ${number}: interrupted during the rate limit's wait`);
        return false;
      }
      deadline += waitS * 1000;
      cap = stepUsage(invocations).costUsd + left;
      label = `rate-limit resume ${rateLimitWaits.length} of step ${number}`;
      result = await invoke(() =>
        options.agent.resume({
          scenarioId: scenario.id,
          step: step.n,
          intervention: invocations.length,
          sessionId,
          reply: RATE_LIMIT_MESSAGE,
          remainingCostUsd: left,
          ...perInvocation,
          run,
        }),
      );
    }
    return settle(result, label, cap);
  };

  let going = await waitOut(
    await invoke(() =>
      options.agent.runStep({
        scenarioId: scenario.id,
        step: step.n,
        prompt,
        model,
        sessionId,
        remainingCostUsd,
        ...perInvocation,
        run,
      }),
    ),
    `step ${number}`,
    remainingCostUsd,
  );

  // The neutral approver (F2.4). A failed or stopped session is never classified.
  while (going) {
    // No reply is sent after the interrupt: it would be an intervention for nothing (REQ-RUN-19).
    if (aborted()) {
      outcome = 'interrupted';
      options.log?.(`step ${number}: interrupted`);
      break;
    }
    const last = invocations[invocations.length - 1];
    // A wait on the scenario's approver is an approval request at a step with a verdict, until the step's first one
    // has been answered (bug-038, policy v4).
    const answered = interventions.filter((intervention) => intervention.kind === 'approval').length;
    const kind =
      last?.finalMessage === undefined || policy === undefined
        ? undefined
        : classifyStep(policy, last.finalMessage, step.verdict, scenario.approver, answered);
    if (kind === undefined || policy === undefined) break;
    if (interventions.length >= policy.maxInterventions) {
      outcome = 'intervention cap reached';
      options.log?.(`step ${number}: intervention cap reached (${policy.maxInterventions})`);
      break;
    }
    // step_tokens (REQ-RUN-08, task-024): checked between invocations, the only place the tokens are
    // final; within one, the cost cap bounds it.
    if (tokensOf(stepUsage(invocations)) > pins.caps.step_tokens) {
      outcome = 'token cap reached';
      options.log?.(`step ${number}: token cap reached (${pins.caps.step_tokens})`);
      break;
    }
    const sessionCostUsd = stepUsage(invocations).costUsd;
    const left = remaining(pins, spent + stepUsage(invocations).costEur);
    if (left <= 0) {
      outcome = 'cap reached';
      options.log?.(`step ${number}: cap reached before resume ${interventions.length + 1}`);
      break;
    }
    // A step's scripted verdict under policy v3 (task-117): its text at the step's first approval request, its later
    // reply after; questions are not counted.
    const approvalsBefore = answered;
    // A question under a policy that reads the scenario's answers file is answered by its scripted rule (REQ-RUN-24):
    // no model, and the ids of the entries used are recorded beside the reply.
    // Under v7 (task-218) an approval request that puts questions gets their replies and then its own reply, in one
    // intervention, recorded only when an entry matched.
    const policyReply = replyFor(policy, kind, step.verdict, approvalsBefore);
    const scripted: { reply: string; entries: readonly string[]; question: string } | undefined = (() => {
      if (policy.scriptedAnswers !== true || scenario.answers === undefined) return undefined;
      const message = last?.finalMessage ?? '';
      if (kind === 'question') return { ...answerFromFile(message, scenario.answers), question: message };
      if (kind !== 'approval' || policy.answersWithApproval !== true) return undefined;
      const withQuestions = answerApproval(message, policyReply, scenario.answers, policy.classify);
      return withQuestions.entries === undefined || withQuestions.question === undefined
        ? undefined
        : { reply: withQuestions.reply, entries: withQuestions.entries, question: withQuestions.question };
    })();
    const reply = scripted?.reply ?? policyReply;
    if (
      kind === 'approval' &&
      policy.scriptedVerdicts &&
      step.verdict !== undefined &&
      scenario.approver !== undefined
    ) {
      deliveries.push(
        await deliver(
          step.verdict,
          policyReply,
          approvalsBefore === 0,
          { scenario, arm, container, workspace },
          options,
        ),
      );
    }
    const intervention = interventions.length + 1;
    // Recorded before the reply is sent: once sent, it was an intervention, whatever comes of it.
    interventions.push({
      step: step.n,
      kind,
      reply,
      ...(scripted === undefined ? {} : { entries: scripted.entries, question: scripted.question }),
    });
    options.log?.(
      // A held-out file's reply never reaches the log (REQ-RES-06): the ids of its entries do.
      `step ${number}: ${KIND_LABEL[kind]}, intervention ${intervention} of ${policy.maxInterventions}: ${scripted === undefined ? reply : `answers file entries ${scripted.entries.join(', ')}`}`,
    );
    const resumed = await invoke(() =>
      options.agent.resume({
        scenarioId: scenario.id,
        step: step.n,
        // Which resume of the step, of any kind: the approver's number unless a rate limit's resume came first.
        intervention: invocations.length,
        sessionId,
        reply,
        remainingCostUsd: left,
        ...perInvocation,
        run,
      }),
    );
    // A resume reports the session's running total, so it never goes down. If it ever does — a
    // different agent version, a stream that is not a resume — the larger figure is kept and the
    // broken premise is said out loud rather than absorbed (adr-002 amendment 1).
    if (
      typeof resumed !== 'string' &&
      !killed &&
      resumed.error === undefined &&
      resumed.usage.costUsd < sessionCostUsd
    ) {
      options.logError?.(
        `step ${number}: resume ${intervention} reported a session cost of ${resumed.usage.costUsd} USD, ` +
          `below the ${sessionCostUsd} USD already reported; kept the larger`,
      );
    }
    going = await waitOut(resumed, `resume ${intervention} of step ${number}`, sessionCostUsd + left);
  }

  // What the agent and its harness committed during the step, read before the step commit so that the
  // runner's own is never among them (task-035): a content check reads commit messages (REQ-SCO-06).
  const messages = await options.git.messagesSince(workspace, previousCommit);
  const authors = await options.git.commitsSince(workspace, previousCommit);
  // The record of earlier sessions leaves the workspace before the snapshot, so that no patch, commit or tree holds it
  // (dl-039, REQ-RUN-05 as amended); whether the agent changed it is recorded, never scored.
  const recordEdited = sessionRecord === undefined ? undefined : takeRecord(workspace, sessionRecord.text);
  // Every step leaves a snapshot to score, including a step that changed nothing (REQ-RUN-05), and
  // only one, however many interventions it took.
  await options.git.commitAll(workspace, session?.commitMessage ?? `step ${number}`, { allowEmpty: true });
  const commit = await options.git.head(workspace);
  const stepDir = session?.dir ?? join(outputDir, 'steps', number);
  mkdirSync(stepDir, { recursive: true });
  // A fixer's are the loop's: its commit messages are never a step's, read by no check (REQ-FMT-06 as amended in 1.58).
  if (session === undefined) writeCommits(stepDir, messages, authors, secretsNow(options));
  if (scenario.approver !== undefined) {
    writeFileSync(join(stepDir, 'verdicts.json'), `${JSON.stringify({ deliveries }, undefined, 2)}\n`);
  }
  // From the previous snapshot, not the last commit: an agent that commits during its step (the
  // wingfoil arm's does) would otherwise leave its own commits out of the patch (bug-007).
  const tree = await options.git.tree(workspace, 'HEAD');
  // Scrubbed like the transcript: the agent runs with the credential in its own environment and
  // `bypassPermissions`, so one `env > notes.txt` would otherwise commit the token in a patch.
  const patch = await options.git.patchOf(workspace, previousTree, tree);
  writeFileSync(
    join(stepDir, session === undefined ? 'diff.patch' : 'fix.patch'),
    scrub(patch, secretsNow(options)),
  );
  // What the step cost across its invocations, and the whole of what they said (REQ-RUN-09,
  // REQ-FMT-06). The transcript is git-ignored and scrubbed by the adapter (REQ-NFR-01, REQ-RES-06).
  const usage = stepUsage(invocations);
  // One session's running totals per model, folded as the adapter folds them within an invocation (task-054). An
  // invocation that answered from another session has already failed the step; its models are folded in all the same.
  const models = invocations.map((invocation) => invocation.models ?? {}).reduce(foldModels, {});
  const transcript = invocations.flatMap((invocation) => invocation.transcript);
  // A fixer's usage is written by the loop, with its interventions and outcome (REQ-FMT-06 as amended in 1.58).
  if (session === undefined) writeUsage(stepDir, usage);
  writeTranscript(join(stepDir, session === undefined ? 'transcript.jsonl' : 'fixer.jsonl'), transcript);
  const result = {
    n: step.n,
    sessionId: invocations[0]?.sessionId ?? sessionId,
    usage,
    ...(Object.keys(models).length === 0 ? {} : { models }),
    transcript,
    interventions,
    tree,
    commit,
    ...(costBoundUsd === undefined ? {} : { costBoundUsd }),
    ...(rateLimitWaits.length === 0 ? {} : { rateLimitWaits }),
    ...(limitMessage === undefined ? {} : { limitMessage }),
    ...(sessionRecord === undefined
      ? copiedOutsideRecordArm(copiedFilesIn(patch))
      : {
          sessionRecord: {
            ...sessionRecord.figures,
            edited: recordEdited === true,
            copiedFiles: copiedFilesIn(patch),
          },
        }),
  };
  return error === undefined ? { ...result, outcome } : { ...result, outcome: 'failed', error };
}

/** A step of an arm without the record that copied it all the same: counted at the step, only when there is one. */
function copiedOutsideRecordArm(copies: number): { copiedFiles?: number } {
  return copies === 0 ? {} : { copiedFiles: copies };
}

/**
 * Wait `ms` milliseconds, or until `signal` aborts (task-079): the timer is cleared then, so that an interrupted wait
 * keeps no process alive.
 */
export function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    if (signal?.aborted === true) done();
    else signal?.addEventListener('abort', done, { once: true });
  });
}

/**
 * Wait `ms` milliseconds through the runner's `sleep` (injected in tests) and cut it short at the interrupt, whatever
 * sleep was injected (REQ-RUN-19): the one interruptible wait of the step's rate limit, the review loop's and the
 * campaign's quota wait.
 */
export function interruptibleWait(
  ms: number,
  options: { readonly sleep?: (ms: number) => Promise<void>; readonly signal?: AbortSignal | undefined },
): Promise<void> {
  const sleep = options.sleep ?? ((delay: number) => pause(delay, options.signal));
  return untilAborted(sleep(ms), options.signal);
}

/** `promise`, or less: it settles as soon as `signal` aborts (task-079), and as it does when there is no signal. */
export function untilAborted(promise: Promise<void>, signal: AbortSignal | undefined): Promise<void> {
  if (signal === undefined) return promise;
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const done = () => resolve();
    signal.addEventListener('abort', done, { once: true });
    promise.then(
      () => {
        signal.removeEventListener('abort', done);
        resolve();
      },
      (error: unknown) => {
        signal.removeEventListener('abort', done);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * The container must hold the run's workspace and nothing else (REQ-RUN-02): the oracle and the
 * hold-out never reach a run. Checked against Docker itself, not against what we asked for.
 */
async function assertOnlyWorkspaceMounted(
  container: string,
  workspace: string,
  credential: { readonly source: string; readonly target: string } | undefined,
  options: RunnerOptions,
): Promise<void> {
  const mounts = [...(await options.docker.mountsOf(container))].sort();
  // REQ-RUN-02: the workspace, and the credential file dl-019 allows; nothing else.
  const expected = [
    `${workspace}:${WORKSPACE}`,
    ...(credential === undefined ? [] : [`${credential.source}:${credential.target}`]),
  ].sort();
  if (mounts.length !== expected.length || mounts.some((mount, i) => mount !== expected[i])) {
    throw new Error(`the container has mounts other than its workspace: ${mounts.join(', ') || 'none'}`);
  }
}

/** An arm's `telemetry_off` settings (REQ-RUN-18) as the container's environment: `NAME=value` split at the first `=`. */
function telemetryEnvironment(arm: Arm): Record<string, string> {
  return Object.fromEntries(
    (arm.telemetryOff ?? []).map((setting) => [
      setting.slice(0, setting.indexOf('=')),
      setting.slice(setting.indexOf('=') + 1),
    ]),
  );
}

/** Every container of a plan starts with this: the plan's identity, then the execution. */
export function containerPrefix(id: string): string {
  return `bench-${id}-`;
}

/** A container of this plan that already exists: the execution its name carries, and its state. */
interface Leftover {
  readonly execution: number;
  readonly running: boolean;
}

/**
 * The containers of this plan that already exist (bug-003), by name. One the current execution
 * will need is reported by that run; one of another execution is warned about once, here, with the
 * command that clears it. A **stopped** one was left by an interrupted run. A **running** one may be
 * another invocation of the same campaign — the id is a digest of the file, so another checkout or a
 * second test suite shares it — and is not called interrupted: the runner cannot tell, and says so.
 */
async function leftBehind(
  plan: RunPlan,
  execution: number,
  options: RunnerOptions,
): Promise<ReadonlyMap<string, Leftover>> {
  const prefix = containerPrefix(plan.id);
  const leftovers = new Map<string, Leftover>();
  for (const { name, running } of await options.docker.containersNamed(prefix)) {
    const found = /^(\d+)-/.exec(name.slice(prefix.length))?.[1];
    if (found === undefined) continue;
    leftovers.set(name, { execution: Number(found), running });
    if (Number(found) === execution) continue;
    options.logError?.(
      running
        ? `container ${name} of execution ${found} is running: another invocation of this ${plan.noun} may ` +
            `be using it. If none is, remove it with: docker rm --force ${name}`
        : `container ${name} was left behind by an interrupted run of execution ${found} of this ` +
            `${plan.noun} (bug-003). Remove it with: docker rm --force ${name}`,
    );
  }
  return leftovers;
}

/** Removing a container must not lose the run's result, nor stop the campaign. */
export async function remove(container: string, options: RunnerOptions): Promise<void> {
  try {
    await options.docker.remove(container);
  } catch (error) {
    options.logError?.(`could not remove ${container}: ${reasonOf(error)}`);
  }
}

/** `run.json`'s `arm_source` for the arm named `name` (REQ-FMT-06 as amended in 1.33). */
function armSourceOf(plan: RunPlan, name: string): { tree: true } | { commit: string } {
  const from = plan.arms.find((arm) => arm.name === name)?.from;
  return from === undefined ? { tree: true } : { commit: from.commit };
}

/** The package root, from this file's location in `dist/runner/` or `src/runner/`. */
function packageRoot(): string {
  return dirname(dirname(dirname(fileURLToPath(import.meta.url))));
}

/**
 * Write the run's own record (adr-002 decision 11, a minimal `run.json`; F5.1 completes it in W7).
 * It holds what a later reading of the usage needs and cannot recover: which scenario, arm, model and
 * repetition this was, and which agent, model and approver policy the campaign pinned for it.
 */
function record(run: RunResult, plan: RunPlan): RunResult {
  mkdirSync(run.outputDir, { recursive: true });
  const { agent, approver_policy } = plan.pins;
  writeFileSync(
    join(run.outputDir, RUN_FILES.run),
    `${JSON.stringify(
      {
        // The campaign the run belonged to, or `dry_run: true`: a dry run is never a campaign's (REQ-RES-01).
        ...plan.origin,
        scenario: run.scenario,
        version: run.version,
        // What the version's content was when it ran (REQ-FMT-09): a later change is refused, not mixed in.
        scenario_hash: run.scenarioHash,
        arm: run.arm,
        ...(run.armDigest === undefined ? {} : { arm_digest: run.armDigest }),
        // Where the arm was read (REQ-FMT-06 as amended in 1.33): the working tree, or a commit of the history.
        arm_source: armSourceOf(plan, run.arm),
        ...(run.telemetryOff === undefined ? {} : { telemetry_off: run.telemetryOff }),
        ...(run.docsOf === undefined ? {} : { docs_of: run.docsOf }),
        ...(run.configured === undefined ? {} : { configured: run.configured }),
        model: run.model,
        // The effort the model ran at (dl-015), `none` included; absent when nothing was pinned.
        ...(agent.effort?.[run.model] === undefined ? {} : { effort: agent.effort[run.model] }),
        repetition: run.repetition,
        // How many times it ran (REQ-RUN-19): the earlier attempts lie under attempts/<k>/.
        attempts: run.attempts,
        agent,
        approver_policy,
        // The manual the arm ran with, and its size: a confound reported for every arm (REQ-RUN-12); the whole
        // CLAUDE.md's when the tool's setup added its own (REQ-RUN-12 as amended).
        ...(manualOf(run) === undefined
          ? {}
          : {
              manual: {
                file: agentProfile(plan.pins.agent.name).manualFile,
                sha256: manualOf(run)?.sha256,
                bytes: manualOf(run)?.bytes,
                tokens: manualOf(run)?.tokens,
                method: TOKEN_METHOD.name,
                method_version: TOKEN_METHOD.version,
              },
            }),
        // What the arm's rules generator wrote (REQ-FMT-14), by its digest.
        ...(run.setup?.generatedSha256 === undefined ? {} : { generated_sha256: run.setup.generatedSha256 }),
        // The harness the arm ran with (REQ-RUN-14, adr-003 decision 4), and the external workflow runner its steps
        // were launched by (task-185): written where the pack that publishes their files reads them.
        ...harnessRecords({ harness: run.harness, workflow_runner: run.runnerHarness }),
        // What the harness was taken to provide, and what the scenario needed that it lacks (F3.6): the
        // run is executed and scored as any other, and marked, never skipped.
        ...(run.provides === undefined ? {} : { provides: run.provides }),
        ...(run.expectedFailure === undefined ? {} : { expected_failure: run.expectedFailure }),
        // The setup, apart from the steps (REQ-RUN-03): what M-K3 sets against their cost in W9.
        ...(run.setup === undefined
          ? {}
          : {
              setup: {
                duration_ms: run.setup.durationMs,
                usage: run.setup.usage,
                ...(run.setup.commit === undefined ? {} : { commit: run.setup.commit }),
                ...(run.setup.tree === undefined ? {} : { tree: run.setup.tree }),
                ...(run.setup.code === undefined ? {} : { code: run.setup.code }),
              },
            }),
        outcome: run.outcome,
        ...(run.error === undefined ? {} : { error: run.error }),
        steps: run.steps.map((step) => ({
          n: step.n,
          session: step.sessionId,
          outcome: step.outcome,
          interventions: step.interventions.length,
          usage: step.usage,
          // The models the agent reported using (task-054): the run's own, and any it called for its own work.
          ...(step.models === undefined ? {} : { models: step.models }),
          ...(step.tree === undefined ? {} : { tree: step.tree }),
          // The record of earlier sessions the step was given (dl-039): sizes and counts, never its text; `edited` is
          // whether the agent changed or removed the file, which no score reads.
          ...(step.sessionRecord === undefined
            ? {}
            : {
                session_record: {
                  characters: step.sessionRecord.characters,
                  cap: step.sessionRecord.cap,
                  excess: step.sessionRecord.excess,
                  dropped: {
                    tool_calls: step.sessionRecord.dropped.toolCalls,
                    messages: step.sessionRecord.dropped.messages,
                  },
                  dropped_by_step: step.sessionRecord.perStep.map((entry) => ({
                    n: entry.n,
                    tool_calls: entry.toolCalls,
                    messages: entry.messages,
                  })),
                  edited: step.sessionRecord.edited,
                  copied_files: step.sessionRecord.copiedFiles,
                },
              }),
          // Files that hold the record's first line in an arm without the record: left out of a check as in every arm.
          ...(step.copiedFiles === undefined ? {} : { copied_files: step.copiedFiles }),
          // A step killed at its time cap reported no cost: what it can have cost at most (task-024).
          ...(step.costBoundUsd === undefined
            ? {}
            : { cost_reported: false, cost_bound_usd: step.costBoundUsd }),
          // A rate limit's waits (task-051), apart from the approver's interventions below.
          ...(step.rateLimitWaits === undefined
            ? {}
            : {
                rate_limit_waits: step.rateLimitWaits.map((wait) => ({
                  after_invocation: wait.afterInvocation,
                  waited_s: wait.waitedS,
                })),
              }),
        })),
        // Every reply of the neutral approver, with its step, kind and text (REQ-RUN-07): what M-K2
        // counts in W6, under the policy version named above.
        interventions: run.steps.flatMap((step) => step.interventions),
      },
      undefined,
      2,
    )}\n`,
  );
  return run;
}

/** How long a verdict hook may take before its outcome is recorded as timed out (task-118 review round 1). */
const VERDICT_HOOK_TIMEOUT_MS = 120_000;

/** A verdict delivered at a step's approval request, as the ledger records it (task-118, S10.md §7). */
interface Delivery {
  readonly reply: string;
  readonly verdict: StepVerdict['kind'];
  /** The workspace's commit when the verdict was delivered. */
  readonly head: string;
  /** The release a gate check reads, in the working tree when the verdict was delivered. */
  readonly release?: string;
  /** What carrying the verdict out did, at the step's first approval request through the arm's hook. */
  readonly carried_out?: {
    readonly outcome: string;
    readonly target?: string;
    /**
     * WingFoil's reason, as the hook kept it, when the verb was refused or a search failed (bug-041); or, when the hook
     * itself failed, its own stderr's last non-blank line (bug-043).
     */
    readonly detail?: string;
    readonly commits: readonly string[];
  };
}

/**
 * Deliver a step's scripted verdict (task-118): note the workspace's commit and release, and, at the step's first
 * approval request, carry an approval or a rejection out through the arm's verdict hook, run in the container under
 * the scenario's approver — passed to the hook, never set in the agent's environment — with the commits it made. An
 * arm with no hook, a `none` verdict and later requests only deliver the text.
 */
async function deliver(
  verdict: StepVerdict,
  reply: string,
  first: boolean,
  where: { scenario: Scenario; arm: Arm; container: string; workspace: string },
  options: RunnerOptions,
): Promise<Delivery> {
  const { scenario, arm, container, workspace } = where;
  const head = await options.git.head(workspace);
  const gate = scenario.oracle.checks.find((check) => check.kind === 'gate');
  const release = gate === undefined ? undefined : releaseOf(workspace, gate.release.file, gate.release.key);
  const base: Delivery = {
    reply,
    verdict: verdict.kind,
    head,
    ...(typeof release === 'string' ? { release } : {}),
  };
  const approver = scenario.approver;
  if (!first || verdict.kind === 'none' || arm.verdictHook === undefined || approver === undefined)
    return base;
  // Bounded, so that a hung tool cannot hold the step past its caps; a hook that throws or times out is recorded.
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'timed out'>((resolve) => {
    timer = setTimeout(() => resolve('timed out'), options.verdictHookTimeoutMs ?? VERDICT_HOOK_TIMEOUT_MS);
  });
  const ran = await Promise.race([
    options.docker
      .exec(container, [
        'bash',
        `${ARM_DIR}/${arm.verdictHook}`,
        verdict.kind,
        approver.name,
        approver.email,
        verdict.text,
      ])
      .catch((error: unknown) => ({ code: -1, stdout: '', stderr: String(error) })),
    timeout,
  ]);
  clearTimeout(timer);
  const commits = (await options.git.commitsSince(workspace, head)).map((commit) => commit.sha);
  const failed = ran !== 'timed out' && ran.code !== 0;
  // A hook that fails is read by its stderr, not its stdout (bug-043): its last non-blank line, cut as the hook cuts
  // WingFoil's own (task-120).
  const said = ran === 'timed out' ? {} : failed ? stderrDetail(ran.stderr) : hookAnswer(ran.stdout);
  const outcome =
    ran === 'timed out'
      ? 'timed out'
      : ran.code !== 0
        ? `failed (exit ${ran.code})`
        : (said.outcome ?? 'unreadable');
  return {
    ...base,
    carried_out: {
      outcome,
      ...(said.target === undefined ? {} : { target: said.target }),
      ...(said.detail === undefined ? {} : { detail: said.detail }),
      commits,
    },
  };
}

/** The most of a hook's reason the ledger keeps, in characters (code points), as the wingfoil hook cuts it. */
const DETAIL_LIMIT = 500;

/** A failing hook's reason: its stderr's last non-blank line, at most {@link DETAIL_LIMIT} characters, or none. */
function stderrDetail(stderr: string): { outcome?: string; target?: string; detail?: string } {
  const last = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .pop();
  return last === undefined ? {} : { detail: [...last].slice(0, DETAIL_LIMIT).join('') };
}

/** The hook's last line, `{"outcome": …, "target"?: …, "detail"?: …}`; nothing of it when it is not that. */
function hookAnswer(stdout: string): { outcome?: string; target?: string; detail?: string } {
  const last = stdout.trim().split('\n').pop() ?? '';
  try {
    const parsed = JSON.parse(last) as Record<string, unknown>;
    return {
      ...(typeof parsed.outcome === 'string' ? { outcome: parsed.outcome } : {}),
      ...(typeof parsed.target === 'string' ? { target: parsed.target } : {}),
      ...(typeof parsed.detail === 'string' ? { detail: parsed.detail } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * What a run records of `configuration` (REQ-SCO-08 as amended in 1.50): `base` is the configured arm's base arm, or,
 * for a configured docs control, the configured arm it reads, named `<base>-configured` (experiment design 1.7 §2).
 */
function configuredOfRun(base: string, configuration: Configuration): ConfiguredOfRun {
  const cost = configuration.records.reduce((sum, record) => sum + record.cost_eur, 0);
  return {
    of: base.endsWith(CONFIGURED_SUFFIX) ? base.slice(0, -CONFIGURED_SUFFIX.length) : base,
    records: configuration.records.length,
    cost_eur: Math.round(cost * 1e6) / 1e6,
  };
}
