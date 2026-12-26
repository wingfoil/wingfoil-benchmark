import { fail, ok } from '../core/index.js';
import type { Result } from '../core/index.js';

import { judgePriceOf, PRICED_INPUT_TOKENS } from './judge-prices.js';
import type { JudgePrice } from './judge-prices.js';
import {
  judgeAnswerSchema,
  JUDGE_EFFORT,
  JUDGE_MAX_OUTPUT_TOKENS,
  JUDGE_SYSTEM,
  judgeUserPart,
  verdictsOf,
} from './judge-prompt.js';
import { JudgeCallError } from './judge.js';
import type { ItemAnswer, JudgeClient, JudgeRequest, JudgeUsage } from './judge.js';

/**
 * The judge's real clients (REQ-SCO-20, REQ-NFR-01, REQ-NFR-06, task-217): the vendors' HTTP APIs, called with Node's
 * `fetch`. A call is made once: the one repeat is REQ-SCO-20's, in `judge.ts`, so a judgment makes six calls at most.
 * Both answers are streamed, since a whole one can take longer than `fetch` waits for a response's headers.
 *
 * Read on 2026-12-26: platform.claude.com/docs/en/build-with-claude (structured outputs, effort, streaming, refusals)
 * and /api/errors; developers.openai.com/api/docs/guides (structured outputs, reasoning, streaming responses).
 */

/** The most time one call may take. */
export const JUDGE_CALL_TIMEOUT_MS = 15 * 60_000;

/** The longest a busy vendor's `retry-after` is waited for before the failure is reported. */
const MOST_WAIT_MS = 120_000;

/** Failures of the connection itself: no request reached the vendor, so nothing can be billed. */
const NOT_SENT = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'];

export interface JudgeClientOptions {
  /** The vendor's API key: it goes in the `Authorization` header, and nowhere else. */
  readonly key: string;
  readonly usdToEur: number;
  /** Another address than the vendor's, for the tests' local servers: set by code only, never by a variable. */
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** The tokens of a call, each kind once: `input` holds neither the cached nor the cache-written ones. */
interface Tokens {
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly output: number;
}

/** What a finished stream says: its text or why it has none, and its tokens when it gave them. */
interface Finished {
  readonly text?: string;
  readonly problem?: string;
  /** Whose the problem is: the model's answer by default, the vendor's when it says that it failed. */
  readonly origin?: JudgeCallError['origin'];
  readonly tokens?: Tokens;
  /** The model the vendor says answered. */
  readonly model?: unknown;
}

type StreamEvent = Readonly<Record<string, unknown>>;

/** What differs between the vendors. */
interface VendorApi {
  readonly baseUrl: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: (model: string, request: JudgeRequest) => Record<string, unknown>;
  /** Reads a stream's events; `undefined` when the stream ended before its last one. */
  readonly read: (events: AsyncIterable<StreamEvent>) => Promise<Finished | undefined>;
}

const objectOf = (value: unknown): StreamEvent =>
  typeof value === 'object' && value !== null ? (value as StreamEvent) : {};

/** The counts, when each is one; `undefined` when any is not. An absent optional count is given as 0. */
function tokensOf(counts: Record<keyof Tokens, unknown>): Tokens | undefined {
  return Object.values(counts).every((count) => Number.isInteger(count) && (count as number) >= 0)
    ? (counts as unknown as Tokens)
    : undefined;
}

const ANTHROPIC_API: VendorApi = {
  baseUrl: 'https://api.anthropic.com',
  path: '/v1/messages',
  headers: { 'anthropic-version': '2026-10-21' },
  // No tool, and no `fallbacks`: another model would judge in the place of the pinned one.
  body: (model, request) => ({
    model,
    max_tokens: JUDGE_MAX_OUTPUT_TOKENS,
    system: JUDGE_SYSTEM,
    messages: [{ role: 'user', content: judgeUserPart(request) }],
    output_config: {
      effort: JUDGE_EFFORT,
      format: { type: 'json_schema', schema: judgeAnswerSchema(request) },
    },
    stream: true,
  }),
  read: async (events) => {
    let text = '';
    let usage: StreamEvent = {};
    let stop: unknown;
    let category: unknown;
    let model: unknown;
    let ended = false;
    for await (const event of events) {
      if (event['type'] === 'message_start') {
        const message = objectOf(event['message']);
        usage = objectOf(message['usage']);
        model = message['model'];
      } else if (event['type'] === 'content_block_delta') {
        const delta = objectOf(event['delta']);
        if (delta['type'] === 'text_delta' && typeof delta['text'] === 'string') text += delta['text'];
      } else if (event['type'] === 'message_delta') {
        const delta = objectOf(event['delta']);
        // More than one may come: the last reason given is the answer's
        stop = delta['stop_reason'] ?? stop;
        category = objectOf(delta['stop_details'])['category'] ?? category;
        usage = { ...usage, ...objectOf(event['usage']) };
      } else if (event['type'] === 'message_stop') {
        // The answer is whole: how the connection closes after it changes nothing
        ended = true;
        break;
      } else if (event['type'] === 'error') return undefined;
    }
    if (!ended || stop == null) return undefined;
    const tokens = tokensOf({
      input: usage['input_tokens'],
      cacheRead: usage['cache_read_input_tokens'] ?? 0,
      cacheWrite: usage['cache_creation_input_tokens'] ?? 0,
      output: usage['output_tokens'],
    });
    return {
      model,
      ...(stop === 'end_turn'
        ? { text }
        : { problem: `it ended with ${word(stop)}${category == null ? '' : ` (${word(category)})`}` }),
      ...(tokens === undefined ? {} : { tokens }),
    };
  },
};

const OPENAI_API: VendorApi = {
  baseUrl: 'https://api.openai.com',
  path: '/v1/responses',
  headers: {},
  // `store: false`: the items are held out, so the vendor is asked not to keep the response.
  body: (model, request) => ({
    model,
    max_output_tokens: JUDGE_MAX_OUTPUT_TOKENS,
    instructions: JUDGE_SYSTEM,
    input: [{ role: 'user', content: judgeUserPart(request) }],
    reasoning: { effort: JUDGE_EFFORT },
    text: {
      format: { type: 'json_schema', name: 'verdicts', strict: true, schema: judgeAnswerSchema(request) },
    },
    store: false,
    stream: true,
  }),
  read: async (events) => {
    let response: StreamEvent | undefined;
    for await (const event of events) {
      if (event['type'] === 'error') return undefined;
      if (['response.completed', 'response.incomplete', 'response.failed'].includes(String(event['type']))) {
        response = objectOf(event['response']);
        break;
      }
    }
    if (response === undefined) return undefined;
    const usage = objectOf(response['usage']);
    const details = objectOf(usage['input_tokens_details']);
    const cacheRead = details['cached_tokens'] ?? 0;
    const cacheWrite = details['cache_write_tokens'] ?? 0;
    const tokens = tokensOf({
      input: Number(usage['input_tokens'] ?? Number.NaN) - Number(cacheRead) - Number(cacheWrite),
      cacheRead,
      cacheWrite,
      output: usage['output_tokens'],
    });
    const parts = (Array.isArray(response['output']) ? response['output'] : [])
      .map(objectOf)
      .filter((item) => item['type'] === 'message')
      .flatMap((item) => (Array.isArray(item['content']) ? item['content'].map(objectOf) : []));
    // A response that failed is the vendor's outage, not the model's answer: its code says which
    const outage = response['status'] !== 'completed' && response['status'] !== 'incomplete';
    const reason = objectOf(response['incomplete_details'])['reason'] ?? objectOf(response['error'])['code'];
    const problem =
      response['status'] !== 'completed'
        ? `it ended with ${word(response['status'])}${reason == null ? '' : ` (${word(reason)})`}`
        : parts.some((part) => part['type'] === 'refusal')
          ? 'it ended with a refusal'
          : undefined;
    return {
      model: response['model'],
      ...(problem === undefined
        ? { text: parts.map((part) => (typeof part['text'] === 'string' ? part['text'] : '')).join('') }
        : { problem, ...(outage ? { origin: 'vendor' as const } : {}) }),
      ...(tokens === undefined ? {} : { tokens }),
    };
  },
};

const APIS = { anthropic: ANTHROPIC_API, openai: OPENAI_API } as const;

/** A vendor's own short word, as a message may show it: never a sentence, which could quote the request. */
function word(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : 'an unknown reason';
}

/** The events of a stream of server-sent events; one that is not JSON ends the stream as cut. */
async function* eventsOf(body: AsyncIterable<Uint8Array>): AsyncGenerator<StreamEvent> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    // An event ends with an empty line; its `data` lines are one text (the vendors send one line).
    const complete = buffer.split(/\r?\n\r?\n/);
    buffer = complete.pop() ?? '';
    for (const event of complete) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (data === '' || data === '[DONE]') continue;
      yield objectOf(JSON.parse(data));
    }
  }
}

/** Whether `answered` is the pinned model, or a dated version of it; a vendor that does not say is taken at its word. */
function isModel(answered: unknown, pinned: string): boolean {
  if (typeof answered !== 'string') return true;
  return (
    answered === pinned ||
    (answered.startsWith(`${pinned}-`) && /^[\d-]+$/.test(answered.slice(pinned.length)))
  );
}

/** How long a busy vendor asks to wait: `retry-after` in seconds or as a date, two minutes at most. */
function waitOf(header: string | null): number {
  if (header === null) return 0;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), MOST_WAIT_MS) : 0;
}

const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
    if (signal?.aborted === true) done();
  });

/** The answers of a finished text: an item left out, or given a word that is not its kind's, is not in them. */
function answersOf(text: string, request: JudgeRequest): ItemAnswer[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const given = value as Record<string, unknown>;
  return request.items.flatMap((item) => {
    if (!Object.hasOwn(given, item.id)) return [];
    const { reason, verdict } = objectOf(given[item.id]);
    const known = verdictsOf(item.kind).find((candidate) => candidate === verdict);
    return known === undefined || typeof reason !== 'string' ? [] : [{ id: item.id, verdict: known, reason }];
  });
}

/** A judge's client for the pin's vendor and model; a model with no price row is refused. */
export function judgeClient(
  judge: { readonly vendor: 'anthropic' | 'openai'; readonly model: string },
  options: JudgeClientOptions,
): Result<JudgeClient> {
  const price = judgePriceOf(judge.vendor, judge.model);
  if (price === undefined) return fail([noPrice(judge)]);
  const api = APIS[judge.vendor];
  const { key, usdToEur } = options;
  const sleep = options.sleep ?? pause;
  const bodyOf = (request: JudgeRequest) => JSON.stringify(api.body(judge.model, request));
  // Every token is at least one byte of the request, so its bytes are the most input tokens it can hold.
  const mostEurOf = (body: string) =>
    ((Buffer.byteLength(body) * Math.max(price.input, price.cacheWrite) +
      JUDGE_MAX_OUTPUT_TOKENS * price.output) /
      1e6) *
    usdToEur;
  const usageOf = (tokens: Tokens): JudgeUsage => ({
    input_tokens: tokens.input + tokens.cacheRead + tokens.cacheWrite,
    output_tokens: tokens.output,
    cost_eur: usdOf(tokens, price) * usdToEur,
  });

  const call: JudgeClient['call'] = async (request, signal) => {
    const body = bodyOf(request);
    const most: JudgeUsage = {
      input_tokens: 0,
      output_tokens: 0,
      cost_eur: mostEurOf(body),
      counted_at_most: true,
    };
    const failed = (message: string, usage: JudgeUsage, origin?: JudgeCallError['origin']) =>
      new JudgeCallError(`${judge.model}: ${message.replaceAll(key, '***')}`, usage, origin);
    const time = AbortSignal.timeout(options.timeoutMs ?? JUDGE_CALL_TIMEOUT_MS);
    const stop = signal === undefined ? time : AbortSignal.any([time, signal]);
    let response: Response;
    try {
      response = await fetch(`${options.baseUrl ?? api.baseUrl}${api.path}`, {
        method: 'POST',
        headers: { ...api.headers, 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body,
        // The key goes to the vendor's host only
        redirect: 'error',
        signal: stop,
      });
    } catch (error) {
      const code = objectOf(objectOf(error)['cause'])['code'];
      if (NOT_SENT.includes(String(code)))
        throw failed(`cannot be reached (${word(code)})`, NOTHING, 'vendor');
      throw failed(time.aborted ? 'gave no answer in time' : 'the connection was cut', most, 'vendor');
    }
    if (response.status !== 200) {
      const type = await errorTypeOf(response);
      const busy = [408, 409, 429].includes(response.status) || response.status >= 500;
      if (busy) await sleepIf(waitOf(response.headers.get('retry-after')), sleep, signal);
      throw failed(`answered ${response.status}${type}`, NOTHING, busy ? 'vendor' : 'fatal');
    }
    let finished: Finished | undefined;
    try {
      finished = await api.read(eventsOf((response.body ?? []) as AsyncIterable<Uint8Array>));
    } catch {
      finished = undefined;
    }
    if (finished === undefined)
      throw failed(time.aborted ? 'did not end its answer in time' : 'its answer was cut', most, 'vendor');
    const usage = finished.tokens === undefined ? most : usageOf(finished.tokens);
    if (!isModel(finished.model, judge.model)) throw failed('another model answered', usage, 'fatal');
    if (finished.text === undefined)
      throw failed(finished.problem ?? 'gave no answer', usage, finished.origin);
    const answers = answersOf(finished.text, request);
    if (answers === undefined) throw failed('its answer is not the JSON asked for', usage);
    return { answers, usage };
  };

  return ok({
    model: judge.model,
    call,
    mostEur: (request) => mostEurOf(bodyOf(request)),
    refusal: (request) => {
      const bytes = Buffer.byteLength(bodyOf(request));
      return bytes > PRICED_INPUT_TOKENS
        ? `the request to ${judge.model} is ${bytes} bytes long: above ${PRICED_INPUT_TOKENS} the short-context prices may not hold`
        : undefined;
    },
  });
}

const NOTHING: JudgeUsage = { input_tokens: 0, output_tokens: 0, cost_eur: 0 };

/** The refusal of a judge whose model has no price row under its vendor. */
export function noPrice(judge: { readonly vendor: string; readonly model: string }) {
  return {
    path: 'judge',
    message: `'${judge.model}' of vendor '${judge.vendor}' has no row in the judges' price table: its cost cannot be counted`,
  };
}

function usdOf(tokens: Tokens, price: JudgePrice): number {
  return (
    (tokens.input * price.input +
      tokens.cacheRead * price.cacheRead +
      tokens.cacheWrite * price.cacheWrite +
      tokens.output * price.output) /
    1e6
  );
}

const sleepIf = (
  ms: number,
  sleep: NonNullable<JudgeClientOptions['sleep']>,
  signal: AbortSignal | undefined,
): Promise<void> => (ms > 0 ? sleep(ms, signal) : Promise.resolve());

/** The error's type or code as the vendor names it; its message is not read (it can hold part of the key). */
async function errorTypeOf(response: Response): Promise<string> {
  try {
    const error = objectOf(objectOf(await response.json())['error']);
    const named = [error['type'], error['code']].filter((value) => typeof value === 'string').map(word);
    return named.length === 0 ? '' : ` (${[...new Set(named)].join(', ')})`;
  } catch {
    return '';
  }
}
