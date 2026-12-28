import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { canonicalJson, JUDGE_VERSION } from '../core/index.js';
import type { Issue, JudgedItem } from '../core/index.js';
import { inputsOf, judgeRun } from '../scoring/index.js';
import type {
  AskedQuestion,
  Judgment,
  JudgeClient,
  JudgedFile,
  JudgeUsage,
  JudgmentStop,
} from '../scoring/index.js';

import { appendJudgingLine, judgingLedgerIssue } from './campaign-gates.js';
import { variableValue } from './preflight.js';
import { HOLDOUT_OPTION, HOLDOUT_VARIABLE } from './scenario.js';
import { EXIT, report, SPENDING_FLAG, withInterrupt } from './shared.js';
import type { Io } from './shared.js';

/**
 * What `bench judge`, `bench judge sample` and `bench judge reference` share (REQ-CLI-15, REQ-CLI-03): the spending guard, the `--dry` listing
 * and the loop that judges each run under the ceiling. One code, so the commands cannot guard differently.
 */

/** What a run's judgment is made from: the same for a campaign's run and a calibration sample's. */
export interface JudgedRun {
  readonly label: string;
  readonly expected: readonly JudgedItem[];
  readonly ambiguities: readonly JudgedItem[];
  readonly file: JudgedFile;
  readonly questions: readonly AskedQuestion[];
  readonly leakNames: readonly string[];
}

/** The judge's clients: the panel's two and the third pass's. */
export interface JudgeClients {
  readonly panel: readonly [JudgeClient, JudgeClient];
  readonly third: JudgeClient;
}

/**
 * The calls a run's judgment makes at most: each of the two judges asks twice (the call and its repeat), and the third
 * pass asks twice (REQ-SCO-20).
 */
export const MOST_CALLS = 6;

/**
 * REQ-CLI-15's guard, before any call: `--allow-spending` (or `--dry`), and, once the plan is read, the recorded
 * consent of the element whose spending gate (REQ-CLI-03, dl-022) covers the judging.
 */
export function spendingIssues(
  command: string,
  flags: { readonly allowSpending: boolean; readonly dry: boolean },
  plan?: { readonly element: string; readonly consent: boolean },
): Issue[] {
  if (plan === undefined) {
    return flags.allowSpending || flags.dry
      ? []
      : [
          {
            path: command,
            message: `judging spends money on the vendors' models: pass ${SPENDING_FLAG} (or --dry to list the calls)`,
          },
        ];
  }
  return plan.consent
    ? []
    : [
        {
          path: 'element',
          message: `${plan.element} records no spending consent: its spending gate (pending → approved) must pass first`,
        },
      ];
}

/** The refusal of a judge command that reads the hold-out when neither its option nor the variable gives the path. */
export function holdoutIssue(command: string): Issue {
  return {
    path: HOLDOUT_VARIABLE,
    message: `is not set, and no ${HOLDOUT_OPTION} is given: ${command} reads the hold-out (REQ-CLI-10)`,
  };
}

const SCENARIO_TARGET = /^([A-Za-z0-9]+)@(\d+\.\d+)$/;

/** What `bench judge sample` and `bench judge reference` are given: the same command line. */
export interface CalibrationArguments {
  readonly scenario: string;
  readonly judgeVersion: string;
  /** The option's, or the variable's as for the other commands that read it (REQ-CLI-10); absent when neither is given. */
  readonly holdout?: string;
  readonly allowSpending: boolean;
  readonly dry: boolean;
}

/**
 * `<id>@<version> <judge-version> [--holdout <path>] [--allow-spending] [--dry]`: undefined for anything else. The judge
 * version names a directory under the hold-out and the committed calibration: a path never fits it.
 */
export function calibrationArguments(argv: readonly string[]): CalibrationArguments | undefined {
  const [scenario, judgeVersion, ...rest] = argv;
  if (scenario === undefined || !SCENARIO_TARGET.test(scenario)) return undefined;
  if (judgeVersion === undefined || !JUDGE_VERSION.test(judgeVersion)) return undefined;
  let holdout: string | undefined;
  let allowSpending = false;
  let dry = false;
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === SPENDING_FLAG && !allowSpending) allowSpending = true;
    else if (argument === '--dry' && !dry) dry = true;
    else if (argument === HOLDOUT_OPTION && holdout === undefined && rest[index + 1] !== undefined) {
      holdout = rest[index + 1];
      index += 1;
    } else return undefined;
  }
  holdout ??= variableValue(HOLDOUT_VARIABLE);
  return { scenario, judgeVersion, ...(holdout === undefined ? {} : { holdout }), allowSpending, dry };
}

/** `--dry`: what each run to judge would be sent and the most calls it makes; nothing is called. */
export function listDry(runs: readonly JudgedRun[], io: Io): number {
  for (const run of runs) {
    const items = [...run.expected, ...run.ambiguities];
    const inputs = inputsOf(run);
    const size = inputs.reduce((sum, input) => sum + JSON.stringify(input).length, 0);
    const calls = inputs.length === 0 ? 'no call' : `up to ${MOST_CALLS} calls`;
    io.stdout(
      `${run.label}: ${items.length} items, ${inputs.length} with an input of ${size} characters, ` +
        `judged file ${run.file.state}, ${calls}\n`,
    );
  }
  io.stdout(`${runs.length} run${runs.length === 1 ? '' : 's'} to judge, no call made\n`);
  return EXIT.ok;
}

/** Where a stopped judgment's spent usage is kept: beside the judgment it would have been, never read as one. */
export function stoppedPath(
  directory: string,
  name: string,
  also: readonly string[] = [],
  extension: 'stopped' | 'progress' = 'stopped',
): string {
  // The number is free in `directory` and in each directory of `also` (a held-out run's private copy)
  const taken = (file: string) => [directory, ...also].some((where) => existsSync(join(where, file)));
  let attempt = 1;
  let file = `${name}.${extension}`;
  while (taken(file)) {
    attempt += 1;
    file = `${name}-${attempt}.${extension}`;
  }
  return join(directory, file);
}

/** What a judging is made with, and what its ledger line says of it. */
export interface JudgingContext {
  readonly command: string;
  readonly root: string;
  readonly version: string;
  /** What is judged when it is not runs, as the ledger's line names it (task-220). */
  readonly what?: string;
  readonly ceilingEur: number;
  readonly usdToEur: number;
  /** The element whose recorded consent covers the judging. */
  readonly element: string;
  /** What is judged, as the ledger's Source cell names it. */
  readonly source: string;
  readonly clients: JudgeClients;
}

/** What a judgment is stored with: a finished one, or one stopped before its end. */
export interface JudgmentStore<R> {
  readonly write: (run: R, judgment: Judgment) => string;
  readonly keep: (run: R, judgment: Judgment) => void;
  /** Where the usage of a judgment in progress is kept, so that a killed process loses none of it. */
  readonly progress: (run: R) => { readonly directory: string; readonly name: string };
}

/** What the interrupt prints: the call in progress is ended, and counted at its highest possible cost. */
const JUDGING_INTERRUPT_LINE = 'interrupt: ending the call in progress, no other is made';

const STOPS: Readonly<Record<JudgmentStop, (ceilingEur: number) => string>> = {
  ceiling: (ceilingEur) =>
    `the ceiling of ${eur(ceilingEur)} EUR stopped it: the next call could cost more than what is left`,
  vendor: () => "a vendor's failure stopped it, which says nothing of the output",
  interrupt: () => 'interrupted',
};

const eur = (value: number) => value.toFixed(4);
const runsOf = (n: number) => `${n} run${n === 1 ? '' : 's'}`;
const callsOf = (n: number) => `${n} call${n === 1 ? '' : 's'}`;

/** The highest cost of a run's judgment: every call and its repeat, with all its items, when every client is bounded. */
function mostOf(run: JudgedRun, clients: JudgeClients): number | undefined {
  const items = inputsOf(run);
  if (items.length === 0) return 0;
  let most = 0;
  for (const client of [...clients.panel, clients.third]) {
    if (client.mostEur === undefined) return undefined;
    most += 2 * client.mostEur({ items });
  }
  return most;
}

/**
 * Judges each run in turn under the ceiling (REQ-CLI-15): the highest cost is printed first, the real one last, and a
 * judging that made a call appends its line to the release's ledger, stopped or not (REQ-NFR-06). `write` stores a
 * finished judgment and returns its name; `keep` stores the usage of one stopped before its end, so that what was spent
 * is not lost and a re-run is not a surprise. A failed write ends the judging, and is reported.
 */
export async function judgeRuns<R extends JudgedRun>(
  runs: readonly R[],
  context: JudgingContext,
  store: JudgmentStore<R>,
  io: Io,
): Promise<number> {
  const { clients } = context;
  const refusals = runs.flatMap((run) => {
    const items = inputsOf(run);
    const all = items.length === 0 ? [] : [...clients.panel, clients.third];
    return all.flatMap((client) => {
      const message = client.refusal?.({ items });
      return message === undefined ? [] : [{ path: run.label, message: `not judged: ${message}` }];
    });
  });
  if (refusals.length > 0) return report(refusals, io);
  const bounds = runs.map((run) => mostOf(run, clients));
  if (bounds.every((bound) => bound !== undefined)) {
    const most = bounds.reduce((sum, bound) => sum + bound, 0);
    io.stdout(
      `${context.command}: at most ${most.toFixed(4)} EUR for ${runsOf(runs.length)}, ` +
        `${context.ceilingEur.toFixed(4)} EUR left of the ceiling\n`,
    );
  }
  // What is spent must have a line to be written in: checked before the first call
  const unwritable = judgingLedgerIssue(context.root, context.element);
  if (unwritable !== undefined) return report([unwritable], io);
  const done: Judging = { usage: [], judged: 0 };
  let code: number;
  try {
    code = await withInterrupt(
      io,
      (signal) => judgeEach(runs, context, store, io, done, signal),
      JUDGING_INTERRUPT_LINE,
    );
  } catch (error) {
    code = report([{ path: context.command, message: `stopped: ${(error as Error).message}` }], io);
  }
  if (done.usage.length === 0) return code;
  try {
    closeJudging(runs.length, context, done, io);
  } catch (error) {
    return report([{ path: 'ledger', message: `the line is not written: ${(error as Error).message}` }], io);
  }
  return code;
}

/** What a judging has done so far: every call's usage, the runs judged and what stopped it. */
interface Judging {
  usage: readonly JudgeUsage[];
  judged: number;
  stopped?: JudgmentStop;
}

const eurOf = (usage: readonly JudgeUsage[]) => usage.reduce((sum, call) => sum + call.cost_eur, 0);

async function judgeEach<R extends JudgedRun>(
  runs: readonly R[],
  context: JudgingContext,
  store: JudgmentStore<R>,
  io: Io,
  done: Judging,
  signal: AbortSignal,
): Promise<number> {
  for (const run of runs) {
    const remaining = context.ceilingEur - eurOf(done.usage);
    if (remaining <= 0) {
      done.stopped = 'ceiling';
      return report(
        [{ path: run.label, message: `not judged: the ceiling of ${eur(context.ceilingEur)} EUR is spent` }],
        io,
      );
    }
    const before = done.usage;
    const record = progressFile(store.progress(run));
    const judgment = await judgeRun({
      version: context.version,
      expected: run.expected,
      ambiguities: run.ambiguities,
      file: run.file,
      questions: run.questions,
      leakNames: run.leakNames,
      panel: context.clients.panel,
      third: context.clients.third,
      ceilingEur: remaining,
      signal,
      progress: (usage) => {
        record.write(usage);
        done.usage = [...before, ...usage.map((entry) => entry.usage)];
      },
    });
    if (judgment.stopped !== undefined) {
      done.stopped = judgment.stopped;
      const called = judgment.usage.length > 0;
      if (called) store.keep(run, judgment);
      record.remove();
      const why = judgment.usage.at(-1)?.failure;
      return report(
        [
          {
            path: run.label,
            message:
              `not judged: ${STOPS[judgment.stopped](context.ceilingEur)}` +
              `${judgment.stopped === 'vendor' && why !== undefined ? ` (${why})` : ''}, ` +
              `${eur(eurOf(done.usage))} EUR spent${called ? ' (its usage is kept in a .stopped file)' : ''}`,
          },
        ],
        io,
      );
    }
    io.stdout(`${run.label}: ${store.write(run, judgment)}\n`);
    record.remove();
    done.judged += 1;
  }
  return EXIT.ok;
}

/**
 * The usage of a judgment in progress, `<name>.progress`: written before each call with that call at its highest
 * possible cost, and after it with the real one; removed once the judgment, or its `.stopped` file, is stored. One left
 * behind (a killed process, a store that failed) is counted against the ceiling like a stopped one.
 */
function progressFile(where: { readonly directory: string; readonly name: string }) {
  let path: string | undefined;
  return {
    write: (usage: Judgment['usage']): void => {
      mkdirSync(where.directory, { recursive: true });
      path ??= stoppedPath(where.directory, where.name, [], 'progress');
      // Replaced whole, so that a process killed while it writes leaves the one before
      writeFileSync(`${path}.tmp`, `${canonicalJson({ usage })}\n`);
      renameSync(`${path}.tmp`, path);
    },
    remove: (): void => {
      if (path !== undefined) rmSync(path, { force: true });
    },
  };
}

/** The real cost, printed and appended to the ledger. */
function closeJudging(runs: number, context: JudgingContext, done: Judging, io: Io): void {
  const costEur = eurOf(done.usage);
  const countedAtMost = done.usage.filter((call) => call.counted_at_most === true).length;
  io.stdout(
    `${context.command}: cost ${costEur.toFixed(4)} EUR in ${callsOf(done.usage.length)}` +
      `${countedAtMost === 0 ? '' : `, ${countedAtMost} counted at the highest possible cost`}\n`,
  );
  appendJudgingLine(context.root, {
    date: new Date((io.now ?? Date.now)()).toISOString().slice(0, 10),
    element: context.element,
    kind:
      `judging of ${context.what ?? runsOf(runs)}, judge version ${context.version} (${done.judged} judged, ` +
      `${callsOf(done.usage.length)}${done.stopped === undefined ? '' : `; stopped: ${done.stopped}`})`,
    models: [...context.clients.panel, context.clients.third].map((client) => client.model),
    ceilingEur: context.ceilingEur,
    costUsd: costEur / context.usdToEur,
    costEur,
    countedAtMost,
    source: context.source,
  });
}

/** Writes `judgment` as a `.stopped` record of its usage: canonical JSON, never overwritten. */
export function keepStopped(
  directory: string,
  name: string,
  judgment: Judgment,
  also: readonly string[] = [],
): string {
  const path = stoppedPath(directory, name, also);
  writeFileSync(path, `${canonicalJson(judgment)}\n`, { flag: 'wx' });
  return basename(path);
}
