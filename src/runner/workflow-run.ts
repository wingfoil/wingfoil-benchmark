// task-185 (REQ-FMT-05 and REQ-FMT-06 as amended in 1.67; REQ-RUN-17 applied): the run of an arm whose steps an
// external workflow runner launches, step B. The Benchmark writes the scenario's prompts as the runner's requests, calls
// `run.mjs --container --until-idle`, answers each stop for a gate or a decision with the arm's gate-wrapper.mjs
// (task-191), and records what was launched. It selects no step and writes no prompt (dl-021 option A stays rejected).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { agentProfile, foldModels, readSession, scrub } from '../agents/index.js';
import type { ModelsUsage, SessionUsage } from '../agents/index.js';
import type { ApproverPolicy, InterventionKind, ProcessResult, Scenario } from '../core/index.js';
import { writeStepLaunches } from '../results/index.js';
import type { LaunchEntry } from '../results/index.js';

import {
  NO_USAGE,
  secretsNow,
  stepNumber,
  stepUsage,
  writeCommits,
  writeTranscript,
  writeUsage,
} from './records.js';
import type {
  Intervention,
  RunnerOptions,
  RunOutcomeKind,
  RunPins,
  StepOutcomeKind,
  StepResult,
} from './run.js';

/** Where the arm's setup installs the runner, and where the Benchmark has it keep its state and records. */
const RUNNER_HOME = '/home/node/runner-home';
const STATE_DIR = '/home/node/runner-state';
const RECORD_DIR = '/home/node/runner-records';
const REQUESTS_DIR = '/home/node/runner-requests';
const WAITING = `${RECORD_DIR}/waiting.json`;
const GATE_WRAPPER = '/home/node/arm/gate-wrapper.mjs';
const ENVIRONMENT = ['env', '-C', RUNNER_HOME, 'WINGFOIL_RUNNER_CONTAINER=1'];
const RUNNER_ENV = [...ENVIRONMENT, `WINGFOIL_RUNNER_STATE=${STATE_DIR}`];

/** The one model the runner's pinned adapter (claude-sonnet) launches with Claude Code. */
const ADAPTER_MODEL = 'claude-sonnet-5-5';

/** Print the launch records of the record directory as one JSON array; waiting.json is not one. */
const READ_RECORDS = [
  'const fs=require("node:fs"),d=process.argv[1];',
  'const names=fs.existsSync(d)?fs.readdirSync(d).filter(n=>n.endsWith(".json")&&n!=="waiting.json").sort():[];',
  'process.stdout.write(JSON.stringify(names.map(n=>JSON.parse(fs.readFileSync(d+"/"+n,"utf8")))))',
].join('');

/** A session's own file and its subagents', wherever Claude Code filed the project. */
const READ_SESSION =
  'cat "$HOME"/.claude/projects/*/"$1".jsonl "$HOME"/.claude/projects/*/"$1"/subagents/*.jsonl 2>/dev/null; true';

/** `timeout`'s exit codes, and how long it waits after its TERM before it kills. */
const TIMED_OUT = 124;
const KILLED = 137;
const KILL_AFTER_S = 10;

/** `run.mjs`'s exit codes in container mode. */
const ACTED = 0;
const IDLE = 10;
const HALTED = 11;
const WAITING_FOR_CALLER = 12;

export interface WorkflowContext {
  readonly container: string;
  readonly workspace: string;
  readonly outputDir: string;
  readonly scenario: Scenario;
  readonly model: string;
  readonly pins: Pick<RunPins, 'agent' | 'caps' | 'currency'>;
  /** The campaign's pinned approver policy: the reply to a decision, and the cap on a request's interventions. */
  readonly policy: Pick<ApproverPolicy, 'replies' | 'maxInterventions'>;
  /** The setup's snapshot, which the first request's patch and commits start from. */
  readonly previousTree: string;
  readonly previousCommit: string;
}

export interface WorkflowResult {
  /** One step per request the runner started, numbered as the scenario's steps are. */
  readonly steps: readonly StepResult[];
  readonly outcome: RunOutcomeKind;
  readonly error?: string;
}

/** What the runner says in a launch record, as far as it is read here. */
interface LaunchRecord {
  readonly record: {
    readonly role?: string;
    readonly agent?: string;
    readonly session?: string;
    readonly notes?: string;
  };
  readonly instance: string;
  readonly step: string;
  readonly request?: { readonly index: number };
  readonly exit_status?: number | string;
  readonly result?: string;
  readonly stdout?: string;
}

interface Waiting {
  readonly items?: readonly { readonly id: string; readonly element?: string }[];
  readonly requests?: {
    readonly count: number;
    readonly started: number;
    readonly current: { readonly index: number; readonly instance: string } | null;
    readonly done: boolean;
  };
}

/** Why the loop ended: the run's outcome, the last step's, and what failed. */
interface End {
  readonly outcome: RunOutcomeKind;
  readonly step: StepOutcomeKind;
  readonly error?: string;
  /** Whether a launch may have been killed before it could report its cost. */
  readonly unreported?: boolean;
}

const failed = (error: string): End => ({ outcome: 'failed', step: 'failed', error });

const notes = (launch: LaunchRecord): string => launch.record.notes ?? '';

const startedAt = (launch: LaunchRecord): string => /\bstarted=(\S+)/.exec(notes(launch))?.[1] ?? '';

/** A launch's own result, read as the adapter reads a session's stream. */
function sessionOf(launch: LaunchRecord, usdToEur: number) {
  const lines = (launch.stdout ?? '').split('\n').filter((line) => line.trim() !== '');
  const session = readSession(lines, usdToEur);
  return { ...session, lines, id: session.sessionId || (launch.record.session ?? '') };
}

type Session = ReturnType<typeof sessionOf>;

/**
 * The usage and models of several launches. Those of one session report its running totals, folded as one step's
 * invocations are; different sessions are different spend, and everything of them is added, cost included.
 */
function totals(sessions: readonly Session[]): { usage: SessionUsage; models: ModelsUsage } {
  let usage = NO_USAGE;
  let models: Record<string, ModelsUsage[string]> = {};
  for (const id of [...new Set(sessions.map((session) => session.id))]) {
    const own = sessions.filter((session) => session.id === id);
    const one = stepUsage(own);
    usage = {
      inputTokens: usage.inputTokens + one.inputTokens,
      outputTokens: usage.outputTokens + one.outputTokens,
      cacheCreationInputTokens: usage.cacheCreationInputTokens + one.cacheCreationInputTokens,
      cacheReadInputTokens: usage.cacheReadInputTokens + one.cacheReadInputTokens,
      costUsd: usage.costUsd + one.costUsd,
      costEur: usage.costEur + one.costEur,
      turns: usage.turns + one.turns,
      durationMs: usage.durationMs + one.durationMs,
    };
    const folded = own.map((session) => session.models ?? {}).reduce(foldModels, {});
    for (const [key, value] of Object.entries(folded)) {
      const so = models[key];
      models = {
        ...models,
        [key]:
          so === undefined
            ? value
            : {
                ...value,
                inputTokens: so.inputTokens + value.inputTokens,
                outputTokens: so.outputTokens + value.outputTokens,
                cacheCreationInputTokens: so.cacheCreationInputTokens + value.cacheCreationInputTokens,
                cacheReadInputTokens: so.cacheReadInputTokens + value.cacheReadInputTokens,
                costUsd: so.costUsd + value.costUsd,
              },
      };
    }
  }
  const sorted = Object.keys(models)
    .sort()
    .map((key) => [key, models[key] as ModelsUsage[string]] as const);
  return { usage, models: Object.fromEntries(sorted) };
}

/**
 * Each item the wrapper ruled, a gate as an approval and a decision as a question: the reply is the last argument of
 * the command it printed.
 */
function rulings(output: ProcessResult): { id: string; kind: InterventionKind; reply: string }[] {
  const ruled = output.stdout.split('\n').flatMap((line) => {
    const found = /^wrapper: ruling (\S+) \((gate|decision)\): (.*)$/.exec(line);
    const last = found?.[3]?.match(/"(?:[^"\\]|\\.)*"/g)?.at(-1);
    if (found?.[1] === undefined || last === undefined) return [];
    const kind: InterventionKind = found[2] === 'decision' ? 'question' : 'approval';
    return [{ id: found[1], kind, reply: JSON.parse(last) as string }];
  });
  // Exit 1: gate.mjs refused the last one it printed.
  return output.code === 1 ? ruled.slice(0, -1) : ruled;
}

/**
 * Run the scenario's requests through the workflow runner, then write what it launched as the run's steps. Whatever
 * stops it, what was launched is recorded.
 */
export async function executeWorkflow(
  context: WorkflowContext,
  options: RunnerOptions,
): Promise<WorkflowResult> {
  const { container, scenario, model, pins } = context;
  if (pins.agent.name !== 'fake' && !(pins.agent.name === 'claude-code' && model === ADAPTER_MODEL)) {
    throw new Error(
      `the workflow runner's adapter launches ${ADAPTER_MODEL} with claude-code, not ${model} ` +
        `(agent ${pins.agent.name})`,
    );
  }
  // The campaign's check refuses it; the guard covers a dry run, which that check does not read.
  if (scenario.approver !== undefined) {
    throw new Error(`${scenario.id} has a separate approver, whom the workflow runner's gate wrapper is not`);
  }
  const exec = (command: string[]) => options.docker.exec(container, command);
  const checked = async (command: string[], what: string): Promise<string> => {
    const result = await exec(command);
    if (result.code !== 0) throw new Error(`could not ${what}: ${result.stderr.trim()}`);
    return result.stdout;
  };

  // Nothing the setup left in the agent's own memory reaches the first launch (bug-006). Between launches the
  // Benchmark is not there to clear it: the container's environment keeps auto-memory off.
  const profile = agentProfile(pins.agent.name);
  await checked([...profile.clearBeforeStep], `clear ${profile.cleared}`);
  await checked(['mkdir', '-p', REQUESTS_DIR], 'create the requests directory');
  for (const step of scenario.steps) {
    // The prompt's bytes as every arm gets them (F2.7), one request each, in the scenario's order.
    await options.docker.copyTo(container, step.promptPath, `${REQUESTS_DIR}/${stepNumber(step.n)}.md`);
  }

  let launches: readonly LaunchRecord[] = [];
  let waiting: Waiting = {};
  const interventions: Intervention[] = [];
  const instances = new Map<number, string>();
  const spent = () => totals(launches.map((launch) => sessionOf(launch, pins.currency.usd_to_eur))).usage;
  const interrupted = () => options.signal?.aborted === true;
  const stopped: End = { outcome: 'interrupted', step: 'interrupted', unreported: true };

  const collect = async (): Promise<void> => {
    const records = JSON.parse(
      (await checked(['node', '-e', READ_RECORDS, RECORD_DIR], 'read the launch records')) || '[]',
    ) as LaunchRecord[];
    // A scripted step is the runner's own work, no agent's: nothing of it is measured.
    launches = records
      .filter((launch) => launch.record.agent !== 'runner')
      .sort((a, b) => startedAt(a).localeCompare(startedAt(b)));
    const said = await exec(['cat', WAITING]);
    if (said.code === 0 && said.stdout.trim() !== '') waiting = JSON.parse(said.stdout) as Waiting;
    for (const launch of launches) {
      if (launch.request !== undefined) instances.set(launch.request.index, launch.instance);
    }
    const current = waiting.requests?.current;
    if (current !== null && current !== undefined) instances.set(current.index, current.instance);
  };

  // The caps are the campaign's, applied to the whole: the Benchmark launches no session to give them to.
  const deadline = Date.now() + pins.caps.step_time_s * scenario.steps.length * 1000;
  // A bound against a loop that never reaches idle: far above what the requests' workflow instances need.
  const calls = 50 + 20 * scenario.steps.length;

  const idle = (): End =>
    failed(
      `the runner is idle with request ${waiting.requests?.started ?? 0} of ${scenario.steps.length} unserved`,
    );

  const loop = async (): Promise<End> => {
    // How far the runner has got, and how many calls in a row left it there.
    let reached = '';
    let quiet = 0;
    for (let call = 0; call < calls; call += 1) {
      if (interrupted()) return stopped;
      if (spent().costEur >= pins.caps.run_cost_eur) return { outcome: 'cap reached', step: 'cap reached' };
      const secondsLeft = Math.ceil((deadline - Date.now()) / 1000);
      const timedOut: End = { outcome: 'cap reached', step: 'time cap reached', unreported: true };
      if (secondsLeft <= 0) return timedOut;
      const result = await exec([
        ...RUNNER_ENV,
        'timeout',
        '-k',
        String(KILL_AFTER_S),
        String(secondsLeft),
        'node',
        `${RUNNER_HOME}/scripts/runner/run.mjs`,
        '--container',
        '--line',
        'trunk',
        '--record-dir',
        RECORD_DIR,
        '--requests',
        REQUESTS_DIR,
        '--until-idle',
      ]);
      if (interrupted()) return stopped;
      await collect();
      if (result.code === TIMED_OUT || result.code === KILLED) return timedOut;
      if (launches.some((launch) => /\blimit=1\b/.test(notes(launch)))) {
        return { outcome: 'quota exhausted', step: 'quota exhausted' };
      }
      const requests = waiting.requests;
      if (result.code === WAITING_FOR_CALLER) {
        const current = requests?.current?.index ?? 1;
        // What the policy's cap leaves the request, its approvals and questions counted together as a step's are.
        const given = interventions.filter((intervention) => intervention.step === current).length;
        const wrapper = await exec([
          ...RUNNER_ENV,
          'node',
          GATE_WRAPPER,
          WAITING,
          context.policy.replies.question,
          String(Math.max(0, context.policy.maxInterventions - given)),
        ]);
        for (const { id, kind, reply } of rulings(wrapper)) {
          const element = waiting.items?.find((item) => item.id === id)?.element ?? '';
          const asked = [...instances].find(([, instance]) => element.endsWith(`:${instance}`))?.[0];
          interventions.push({ step: asked ?? current, kind, reply });
        }
        if (wrapper.code !== 0) {
          const why = scrub(wrapper.stderr.trim(), secretsNow(options));
          return failed(`gate-wrapper.mjs ended with exit ${wrapper.code}: ${why}`);
        }
      } else if (result.code === ACTED || result.code === IDLE) {
        // The runner's idle. With --until-idle a call exits 0, not 10, when it said or did anything, "all requests
        // served" included: what waiting.json says of the requests decides.
        if (requests?.done === true) return { outcome: 'completed', step: 'completed' };
        const now = `${launches.length}/${requests?.started ?? 0}/${interventions.length}`;
        quiet = now === reached ? quiet + 1 : 0;
        reached = now;
        if (result.code === IDLE || quiet === 2) return idle();
      } else {
        const said = `${result.stderr}${result.stdout}`.trim().split('\n').slice(-5).join('\n');
        const what =
          result.code === HALTED
            ? 'run.mjs halted the line (exit 11)'
            : `run.mjs ended with exit ${result.code}`;
        return failed(said === '' ? what : `${what}: ${scrub(said, secretsNow(options))}`);
      }
    }
    return failed(`the runner did not reach idle in ${calls} calls`);
  };

  let end: End;
  try {
    end = await loop();
  } catch (error) {
    // What was collected is still recorded; the interrupt is what removed the container.
    end = interrupted() ? stopped : failed(error instanceof Error ? error.message : String(error));
  }

  const steps = await writeSteps(context, options, { launches, instances, interventions, waiting, end });
  return { steps, outcome: end.outcome, ...(end.error === undefined ? {} : { error: end.error }) };
}

/**
 * One step per request started: its launches' usage, models and transcripts, and its part of the workspace's history,
 * cut at the commit that opened the next request's instance.
 */
async function writeSteps(
  context: WorkflowContext,
  options: RunnerOptions,
  ran: {
    readonly launches: readonly LaunchRecord[];
    readonly instances: ReadonlyMap<number, string>;
    readonly interventions: readonly Intervention[];
    readonly waiting: Waiting;
    readonly end: End;
  },
): Promise<StepResult[]> {
  const { container, workspace, outputDir, pins, previousTree, previousCommit } = context;
  const { launches, instances, interventions, waiting, end } = ran;
  const requestOf = (launch: LaunchRecord): number =>
    launch.request?.index ?? [...instances].find(([, instance]) => instance === launch.instance)?.[0] ?? 1;
  const started = Math.max(0, waiting.requests?.started ?? 0, ...launches.map(requestOf));
  if (started === 0) return [];

  // Read before the runner's own commit, which is never among a step's (task-035).
  const messages = await options.git.messagesSince(workspace, previousCommit);
  const authors = await options.git.commitsSince(workspace, previousCommit);
  await options.git.commitAll(workspace, `step ${stepNumber(started)}`, { allowEmpty: true });
  const head = await options.git.head(workspace);

  const opening = (n: number): number => {
    const instance = instances.get(n);
    return messages.findIndex((message) => message.split('\n')[0] === `wf(plan): add ${instance ?? ''}`);
  };

  const secrets = secretsNow(options);
  const costCap = pins.caps.run_cost_eur / pins.currency.usd_to_eur;
  const steps: StepResult[] = [];
  let from = 0;
  let tree = previousTree;
  let spentUsd = 0;
  for (let n = 1; n <= started; n += 1) {
    const last = n === started;
    const next = last ? -1 : opening(n + 1);
    // Where the next request's instance cannot be found, this request's part runs to the end.
    const to = next === -1 ? messages.length : next;
    const cut = next === -1 ? undefined : `${authors[next]?.sha ?? ''}^`;
    const commit = cut === undefined ? head : ((await options.git.resolveCommit(workspace, cut)) ?? head);
    const nextTree = await options.git.tree(workspace, cut ?? 'HEAD');

    const own = launches.filter((launch) => requestOf(launch) === n);
    const sessions = own.map((launch) => sessionOf(launch, pins.currency.usd_to_eur));
    const { usage, models } = totals(sessions);

    const transcript: string[] = [];
    for (const id of [...new Set(sessions.map((session) => session.id))]) {
      let file: ProcessResult | undefined;
      try {
        file = await options.docker.exec(container, ['sh', '-c', READ_SESSION, 'sh', id]);
      } catch (error) {
        options.logError?.(`could not read session ${id}: ${(error as Error).message}`);
      }
      const results = sessions.filter((session) => session.id === id).flatMap((session) => session.lines);
      transcript.push(
        ...[...(file?.stdout ?? '').split('\n').filter((line) => line !== ''), ...results].map((line) =>
          scrub(line, secrets),
        ),
      );
    }

    const stepDir = join(outputDir, 'steps', stepNumber(n));
    mkdirSync(stepDir, { recursive: true });
    writeCommits(stepDir, messages.slice(from, to), authors.slice(from, to), secrets);
    const patch = await options.git.patchOf(workspace, tree, nextTree);
    writeFileSync(join(stepDir, 'diff.patch'), scrub(patch, secrets));
    writeUsage(stepDir, usage);
    writeTranscript(join(stepDir, 'transcript.jsonl'), transcript);
    writeStepLaunches(
      stepDir,
      own.map((launch, i): LaunchEntry => {
        const one = totals([sessions[i] as Session]);
        return {
          request: n,
          instance: launch.instance,
          step: launch.step,
          role: launch.record.role ?? '',
          session: (sessions[i] as Session).id,
          exit_status: launch.exit_status ?? 'not reported',
          result: scrub(launch.result ?? '', secrets),
          usage: {
            inputTokens: one.usage.inputTokens,
            outputTokens: one.usage.outputTokens,
            cacheCreationInputTokens: one.usage.cacheCreationInputTokens,
            cacheReadInputTokens: one.usage.cacheReadInputTokens,
            costUsd: one.usage.costUsd,
          },
          models: Object.keys(one.models),
        };
      }),
    );

    steps.push({
      n,
      sessionId: sessions[0]?.id ?? '',
      usage,
      ...(Object.keys(models).length === 0 ? {} : { models }),
      transcript,
      interventions: interventions.filter((intervention) => intervention.step === n),
      tree: nextTree,
      commit,
      outcome: last ? end.step : 'completed',
      ...(last && end.error !== undefined ? { error: end.error } : {}),
      // What the budget counts when a killed launch reported nothing: all the run's cap had left.
      ...(last && end.unreported === true ? { costBoundUsd: Math.max(0, costCap - spentUsd) } : {}),
    });
    spentUsd += usage.costUsd;
    from = to;
    tree = nextTree;
  }
  return steps;
}
