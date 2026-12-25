import { existsSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { canonicalJson } from '../core/index.js';
import type { Issue, JudgedItem } from '../core/index.js';
import { inputOf, judgeRun } from '../scoring/index.js';
import type { AskedQuestion, Judgment, JudgeClient, JudgedFile } from '../scoring/index.js';

import { HOLDOUT_OPTION, HOLDOUT_VARIABLE } from './scenario.js';
import { EXIT, report, SPENDING_FLAG } from './shared.js';
import type { Io } from './shared.js';

/**
 * What `bench judge` and `bench judge sample` share (REQ-CLI-15, REQ-CLI-03): the spending guard, the `--dry` listing
 * and the loop that judges each run under the ceiling. One code, so the two commands cannot guard differently.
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

/** `--dry`: what each run to judge would be sent and the most calls it makes; nothing is called. */
export function listDry(runs: readonly JudgedRun[], io: Io): number {
  for (const run of runs) {
    const items = [...run.expected, ...run.ambiguities];
    const inputs = items.flatMap((item) => inputOf(item, run.file, run.questions) ?? []);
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

/** The spent cost of a judgment, in euros. */
function costOf(judgment: Judgment): number {
  return judgment.usage.reduce((sum, entry) => sum + entry.usage.cost_eur, 0);
}

/** Where a stopped judgment's spent usage is kept: beside the judgment it would have been, never read as one. */
export function stoppedPath(directory: string, name: string, also: readonly string[] = []): string {
  // The number is free in `directory` and in each directory of `also` (a held-out run's private copy)
  const taken = (file: string) => [directory, ...also].some((where) => existsSync(join(where, file)));
  let attempt = 1;
  let file = `${name}.stopped`;
  while (taken(file)) {
    attempt += 1;
    file = `${name}-${attempt}.stopped`;
  }
  return join(directory, file);
}

/**
 * Judges each run in turn under the ceiling (REQ-CLI-15). `write` stores a finished judgment and returns its name;
 * `keep` stores the usage of one the ceiling stopped, so that what was spent is not lost and a re-run is not a surprise.
 */
export async function judgeRuns<R extends JudgedRun>(
  runs: readonly R[],
  context: { readonly version: string; readonly ceilingEur: number; readonly clients: JudgeClients },
  store: {
    readonly write: (run: R, judgment: Judgment) => string;
    readonly keep: (run: R, judgment: Judgment) => void;
  },
  io: Io,
): Promise<number> {
  let spent = 0;
  for (const run of runs) {
    const remaining = context.ceilingEur - spent;
    if (remaining <= 0) {
      return report(
        [{ path: run.label, message: `not judged: the ceiling of ${context.ceilingEur} EUR is spent` }],
        io,
      );
    }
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
    });
    spent += costOf(judgment);
    if (judgment.stopped !== undefined) {
      store.keep(run, judgment);
      return report(
        [
          {
            path: run.label,
            message:
              `not judged: the ceiling of ${context.ceilingEur} EUR stopped it, ${spent} EUR spent ` +
              '(its usage is kept in a .stopped file)',
          },
        ],
        io,
      );
    }
    io.stdout(`${run.label}: ${store.write(run, judgment)}\n`);
  }
  return EXIT.ok;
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
