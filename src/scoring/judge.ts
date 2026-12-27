import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson } from '../core/index.js';
import type { JudgedItem } from '../core/index.js';

/**
 * The blind rubric judge (REQ-SCO-20, F4.6, task-213): the input of a judgment, the two judges' first pass, the third
 * pass on what they dispute and the stored `judgment.json`. The vendors' clients are injected ({@link JudgeClient}), so
 * nothing here calls a model: the tests give it scripted fakes, and `judge-clients.ts` holds the real ones (task-217).
 */

/** A verdict a judge gives an item: `covered` or `not covered` for a requirement, `flagged` or `not flagged`. */
export type Verdict = 'covered' | 'not covered' | 'flagged' | 'not flagged';

/** What a judge call costs, as REQ-RUN-09 records a call's usage. */
export interface JudgeUsage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cost_eur: number;
  /** The call's usage never arrived: its cost is the highest it can have been, its tokens are not known (task-217). */
  readonly counted_at_most?: true;
}

/** The state of the one file the judge reads (REQ-SCO-20's table). */
export type FileState = 'read' | 'absent' | 'stripped';

/** A question the agent put to the approver, with the answers file's reply (REQ-RUN-24). */
export interface AskedQuestion {
  readonly question: string;
  readonly reply: string;
}

/** What one item is judged on: its text and the evidence it has. Never a name, an id of a model or a transcript. */
export interface ItemInput {
  readonly id: string;
  readonly kind: 'requirement' | 'ambiguity';
  readonly text: string;
  /** The judged file's content, when the item is judged on it. */
  readonly file?: string;
  /** The questions and replies, when the item is a counting ambiguity the agent asked about. */
  readonly questions?: readonly AskedQuestion[];
}

/** One call's request: the items with an input, and nothing of any other judge. */
export interface JudgeRequest {
  readonly items: readonly ItemInput[];
}

/** One item's answer: a verdict and a reason of one sentence. */
export interface ItemAnswer {
  readonly id: string;
  readonly verdict: Verdict;
  readonly reason: string;
}

/** What a client returns; a client throws when its call fails, a {@link JudgeCallError} when it knows the call's usage. */
export interface JudgeResponse {
  readonly answers: readonly ItemAnswer[];
  readonly usage: JudgeUsage;
}

/** A call that gave no usable answer, with what it cost all the same (REQ-NFR-06, task-217). */
export class JudgeCallError extends Error {
  constructor(
    message: string,
    readonly usage: JudgeUsage,
    /**
     * Whose the failure is. `answer`: the model answered with no usable verdict (a refusal, a cut or malformed answer),
     * so its items may end `unanswered`. `vendor`: no answer came at all; when the repeat ends the same way the judging
     * stops, since an outage or a spent credit says nothing of the output. `fatal`: a repeat cannot mend it (the key,
     * the account or the request is refused), so the judging stops at once.
     */
    readonly origin: 'answer' | 'vendor' | 'fatal' = 'answer',
  ) {
    super(message);
    this.name = 'JudgeCallError';
  }
}

/** A judge's vendor client, injected: one call with all the items given. */
export interface JudgeClient {
  readonly model: string;
  readonly call: (request: JudgeRequest, signal?: AbortSignal) => Promise<JudgeResponse>;
  /** The highest cost a call with this request can have, in euros; a client without it is not bounded before a call. */
  readonly mostEur?: (request: JudgeRequest) => number;
  /** Why this request cannot be sent at all, if so: read for every run before the first call. */
  readonly refusal?: (request: JudgeRequest) => string | undefined;
}

/** The run's judged file, as the stripped copy holds it. */
export interface JudgedFile {
  readonly state: FileState;
  /** Present when `state` is `read`, even empty. */
  readonly content?: string;
}

/** What a judgment of one run is made from. */
export interface JudgeRun {
  readonly version: string;
  readonly expected: readonly JudgedItem[];
  readonly ambiguities: readonly JudgedItem[];
  readonly file: JudgedFile;
  readonly questions: readonly AskedQuestion[];
  /** The leak scan's names (REQ-FMT-08): the arm's, the harnesses' and the models', searched in the input. */
  readonly leakNames: readonly string[];
  readonly panel: readonly [JudgeClient, JudgeClient];
  readonly third: JudgeClient;
  /** Stops the judgment before a call when the calls so far have cost this much (REQ-CLI-15's ceiling), in euros. */
  readonly ceilingEur?: number;
  /** The maintainer's interrupt: the call in progress is ended and no other is made. */
  readonly signal?: AbortSignal;
  /**
   * Called with every call so far, before each call (the one about to start at its highest possible cost) and after it:
   * what is spent is on disk before it is spent. When it throws, the call is not made.
   */
  readonly progress?: (usage: Judgment['usage']) => void;
}

/** A verdict as stored: a judge's, `unanswered`, or `no input` for an item the table settles. */
export type StoredVerdict = Verdict | 'unanswered' | 'no input';

/** One item of a stored judgment. */
export interface JudgmentItem {
  readonly id: string;
  readonly kind: 'requirement' | 'ambiguity';
  readonly verdicts: readonly [StoredVerdict, StoredVerdict];
  readonly reasons: readonly [string | null, string | null];
  readonly third?: { readonly verdict: Verdict; readonly reason: string } | 'unanswered';
  readonly settled: Verdict | 'unsettled';
}

/** What can stop a judgment before its end. */
export type JudgmentStop = 'ceiling' | 'vendor' | 'interrupt';

/** `judgment.json` (REQ-SCO-20), held out in full. */
export interface Judgment {
  readonly judge_version: string;
  readonly judges: readonly [{ readonly model: string }, { readonly model: string }];
  readonly third: { readonly model: string };
  readonly judged_file: FileState;
  readonly items: readonly JudgmentItem[];
  readonly disputed: number;
  readonly unsettled: number;
  readonly leaked: readonly string[];
  readonly usage: readonly {
    readonly judge: string;
    /** 1: a first-pass judge, 3: the third pass (REQ-SCO-20). */
    readonly pass: 1 | 2 | 3;
    /** 2 for the repeat of a call that failed or left an item without a verdict. */
    readonly attempt: 1 | 2;
    readonly usage: JudgeUsage;
    /** Why the call gave no usable answer, when its client says it. */
    readonly failure?: string;
  }[];
  /**
   * Set when the ceiling, a vendor that gives no answer (`vendor`) or an interrupt stopped the judgment: the items left
   * without a verdict are `unanswered`, and it is kept as a `.stopped` file, never as a judgment.
   */
  readonly stopped?: JudgmentStop;
}

/** The verdict an item takes when nothing settles it positively: not covered or not flagged. */
export function negativeOf(kind: 'requirement' | 'ambiguity'): Verdict {
  return kind === 'requirement' ? 'not covered' : 'not flagged';
}

function allowed(kind: 'requirement' | 'ambiguity'): readonly Verdict[] {
  return kind === 'requirement' ? ['covered', 'not covered'] : ['flagged', 'not flagged'];
}

const ZERO: JudgeUsage = { input_tokens: 0, output_tokens: 0, cost_eur: 0 };

/**
 * REQ-SCO-20's table: what an item is judged on, from the file's state and the questions asked. Nothing when the item
 * has no input (settled with no call).
 */
export function inputOf(
  item: JudgedItem,
  file: JudgedFile,
  questions: readonly AskedQuestion[],
): ItemInput | undefined {
  const base = { id: item.id, kind: item.kind, text: item.text ?? '' };
  const asked = item.kind === 'ambiguity' && item.questionCounts === true && questions.length > 0;
  const hasFile = file.state === 'read';
  if (!hasFile && !asked) return undefined;
  return {
    ...base,
    ...(hasFile ? { file: file.content ?? '' } : {}),
    ...(asked ? { questions } : {}),
  };
}

/** The inputs of a run's items, in the oracle's order: what the first pass's calls hold (REQ-SCO-20's table). */
export function inputsOf(
  run: Pick<JudgeRun, 'expected' | 'ambiguities' | 'file' | 'questions'>,
): ItemInput[] {
  return [...run.expected, ...run.ambiguities].flatMap(
    (item) => inputOf(item, run.file, run.questions) ?? [],
  );
}

/** Whether `name` is in `text`, case-insensitively, on word boundaries. */
function mentions(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i').test(text);
}

/** The leak names found in the inputs (REQ-SCO-20): their names are recorded, never the text around them. */
export function leakedNames(inputs: readonly ItemInput[], names: readonly string[]): string[] {
  const text = inputs
    .flatMap((input) => [
      input.text,
      input.file ?? '',
      ...(input.questions ?? []).flatMap((q) => [q.question, q.reply]),
    ])
    .join('\n');
  return names.filter((name) => name.trim() !== '' && mentions(text, name));
}

/** The calls made so far in a judgment and what they cost. */
interface Ledger {
  readonly usage: { judge: string; pass: 1 | 2 | 3; attempt: 1 | 2; usage: JudgeUsage; failure?: string }[];
  stopped?: JudgmentStop;
}

function spent(ledger: Ledger): number {
  return ledger.usage.reduce((sum, entry) => sum + entry.usage.cost_eur, 0);
}

/**
 * One judge's answers to `items`: one call, repeated once when it fails or leaves an item without a valid verdict; an
 * item still without one stays absent from the result (REQ-SCO-20). No call is made once the judgment is stopped, the
 * ceiling is reached or the call's highest possible cost does not fit in what is left of it.
 */
async function answersFrom(
  client: JudgeClient,
  items: readonly ItemInput[],
  pass: 1 | 2 | 3,
  ledger: Ledger,
  { ceilingEur, signal, progress }: Pick<JudgeRun, 'ceilingEur' | 'signal' | 'progress'>,
): Promise<Map<string, ItemAnswer>> {
  const got = new Map<string, ItemAnswer>();
  if (items.length === 0) return got;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const todo = attempt === 0 ? items : items.filter((item) => !got.has(item.id));
    if (signal?.aborted === true) ledger.stopped ??= 'interrupt';
    if (ledger.stopped !== undefined || todo.length === 0) break;
    const before = spent(ledger);
    const most = client.mostEur?.({ items: todo }) ?? 0;
    if (ceilingEur !== undefined && (before >= ceilingEur || before + most > ceilingEur)) {
      ledger.stopped = 'ceiling';
      break;
    }
    const entry = { judge: client.model, pass, attempt: attempt === 0 ? (1 as const) : (2 as const) };
    const bound = { input_tokens: 0, output_tokens: 0, cost_eur: most, counted_at_most: true } as const;
    progress?.([...ledger.usage, { ...entry, usage: bound }]);
    try {
      const response = await client.call({ items: todo }, signal);
      ledger.usage.push({ ...entry, usage: response.usage });
      for (const answer of response.answers) {
        const item = todo.find((candidate) => candidate.id === answer.id);
        if (item !== undefined && allowed(item.kind).includes(answer.verdict) && !got.has(answer.id)) {
          got.set(answer.id, answer);
        }
      }
    } catch (error) {
      // A failed call is repeated once; what stays without a verdict is `unanswered`, never guessed. What it cost counts.
      if (error instanceof JudgeCallError) {
        ledger.usage.push({ ...entry, usage: error.usage, failure: error.message });
        const again = error.origin === 'vendor' && attempt === 1;
        // An interrupt ends the call like a vendor that gives no answer: it is named as what it is
        if ((error.origin === 'fatal' || again) && signal?.aborted !== true) ledger.stopped = 'vendor';
      }
    }
    progress?.(ledger.usage);
    if (items.every((item) => got.has(item.id))) break;
  }
  // An interrupt during the last call leaves items without a verdict that no judge withheld: never a judgment
  if (signal?.aborted === true && items.some((item) => !got.has(item.id))) ledger.stopped ??= 'interrupt';
  return got;
}

/**
 * The judgment of one run (REQ-SCO-20): the two judges read the items with an input, an item they differ on or that
 * either left `unanswered` goes to the third model in a fresh call, with the disputed items only and neither verdict,
 * and an item the third pass fails twice is `unsettled`.
 */
export async function judgeRun(run: JudgeRun): Promise<Judgment> {
  const declared = [...run.expected, ...run.ambiguities];
  const given = inputsOf(run);
  const inputs = new Map(given.map((input) => [input.id, input]));
  const ledger: Ledger = { usage: [] };
  const base = {
    judge_version: run.version,
    judges: [{ model: run.panel[0].model }, { model: run.panel[1].model }] as const,
    third: { model: run.third.model },
    judged_file: run.file.state,
  };
  if (given.length === 0) {
    return {
      ...base,
      items: declared.map((item) => ({
        id: item.id,
        kind: item.kind,
        verdicts: ['no input', 'no input'] as const,
        reasons: [null, null] as const,
        settled: negativeOf(item.kind),
      })),
      disputed: 0,
      unsettled: 0,
      leaked: [],
      usage: [{ judge: run.panel[0].model, pass: 1, attempt: 1, usage: ZERO }],
    };
  }
  const leaked = leakedNames(given, run.leakNames);
  // One judge after the other, in the panel's order: each call checks the ceiling against what the one before it spent,
  // and the usage is stored in an order that does not depend on which call returns first (REQ-SCO-03).
  const first: Map<string, ItemAnswer>[] = [];
  for (const client of run.panel) first.push(await answersFrom(client, given, 1, ledger, run));
  const verdictOf = (judge: 0 | 1, id: string): StoredVerdict =>
    inputs.has(id) ? (first[judge]?.get(id)?.verdict ?? 'unanswered') : 'no input';
  const disputedIds = given
    .filter(
      (input) => verdictOf(0, input.id) !== verdictOf(1, input.id) || verdictOf(0, input.id) === 'unanswered',
    )
    .map((input) => input.id);
  const disputedInputs = disputedIds.map((id) => inputs.get(id) as ItemInput);
  const thirdAnswers = await answersFrom(run.third, disputedInputs, 3, ledger, run);
  const items: JudgmentItem[] = declared.map((item) => {
    const id = item.id;
    const verdicts = [verdictOf(0, id), verdictOf(1, id)] as const;
    const reasons = [first[0]?.get(id)?.reason ?? null, first[1]?.get(id)?.reason ?? null] as const;
    if (!inputs.has(id)) return { id, kind: item.kind, verdicts, reasons, settled: negativeOf(item.kind) };
    if (!disputedIds.includes(id)) {
      return { id, kind: item.kind, verdicts, reasons, settled: verdicts[0] as Verdict };
    }
    const third = thirdAnswers.get(id);
    return {
      id,
      kind: item.kind,
      verdicts,
      reasons,
      third: third === undefined ? 'unanswered' : { verdict: third.verdict, reason: third.reason },
      settled: third === undefined ? 'unsettled' : third.verdict,
    };
  });
  return {
    ...base,
    items,
    disputed: disputedIds.length,
    unsettled: items.filter((item) => item.settled === 'unsettled').length,
    leaked,
    usage: ledger.usage,
    ...(ledger.stopped === undefined ? {} : { stopped: ledger.stopped }),
  };
}

const JUDGMENT_NAME = /^judgment(?:-([2-9]|[1-9]\d+))?\.json$/;

/**
 * Writes `judgment` as the run's next judgment file and returns its name: `judgment.json` first, then
 * `judgment-<n>.json`; an earlier one is never overwritten (REQ-SCO-20). The number is free in `runDir` and in each
 * directory of `also` (a held-out run's private copy, which may hold a judgment the run's directory does not).
 */
export function writeJudgment(runDir: string, judgment: Judgment, also: readonly string[] = []): string {
  const numbers = [runDir, ...also].flatMap((directory) =>
    existsSync(directory)
      ? readdirSync(directory).flatMap((name) => {
          const match = JUDGMENT_NAME.exec(name);
          return match === null ? [] : [match[1] === undefined ? 1 : Number(match[1])];
        })
      : [],
  );
  const next = numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
  const name = next === 1 ? 'judgment.json' : `judgment-${next}.json`;
  writeFileSync(join(runDir, name), `${canonicalJson(judgment)}\n`, { flag: 'wx' });
  return name;
}
