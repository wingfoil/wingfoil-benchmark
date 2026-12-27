import { createServer } from 'node:http';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A local stand-in for a judge's vendor (task-217): it records each request and answers with a script, as server-sent
 * events in the shape the vendors' pages describe (read 2026-12-26). No test calls a vendor.
 */

export interface SeenRequest {
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly text: string;
  readonly body: Record<string, unknown>;
}

export type Reply = (response: ServerResponse, request: SeenRequest) => void;

export async function vendorServer(...replies: Reply[]) {
  const seen: SeenRequest[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      const entry = {
        path: request.url ?? '',
        headers: request.headers,
        text,
        body: JSON.parse(text) as Record<string, unknown>,
      };
      seen.push(entry);
      const reply = replies[Math.min(seen.length, replies.length) - 1];
      if (reply === undefined) response.destroy();
      else reply(response, entry);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export const status =
  (code: number, body: unknown = {}, headers: Record<string, string> = {}): Reply =>
  (response) => {
    response.writeHead(code, { 'content-type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
  };

export function events(response: ServerResponse, list: readonly Record<string, unknown>[], end = true): void {
  if (!response.headersSent) response.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const event of list)
    response.write(`event: ${String(event['type'])}\ndata: ${JSON.stringify(event)}\n\n`);
  if (end) response.end();
}

/** The two words of an item, from the request's own schema: the positive one first. */
function wordsOf(request: SeenRequest): Record<string, string> {
  const body = request.body as {
    output_config?: { format: { schema: unknown } };
    text?: { format: { schema: unknown } };
  };
  const schema = (body.output_config?.format.schema ?? body.text?.format.schema) as {
    properties: Record<string, { properties: { verdict: { enum: string[] } } }>;
  };
  return Object.fromEntries(
    Object.entries(schema.properties).map(([id, entry]) => [id, entry.properties.verdict.enum[0] as string]),
  );
}

/** An answer that gives every item asked its positive verdict. */
export const positive = (request: SeenRequest): string =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(wordsOf(request)).map(([id, verdict]) => [id, { reason: 'It says so.', verdict }]),
    ),
  );

export interface AnthropicUsage {
  readonly input_tokens?: number;
  readonly cache_creation_input_tokens?: number;
  readonly cache_read_input_tokens?: number;
  readonly output_tokens?: number;
}

/** The Messages API's stream: the text split over two deltas, the final usage in `message_delta`. */
export const anthropic =
  (
    text: string | ((request: SeenRequest) => string) = positive,
    over: {
      readonly stop?: string;
      readonly usage?: AnthropicUsage;
      readonly details?: unknown;
      readonly model?: string;
    } = {},
  ): Reply =>
  (response, request) => {
    const answer = typeof text === 'string' ? text : text(request);
    const usage = {
      input_tokens: 1000,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      ...over.usage,
    };
    const half = Math.floor(answer.length / 2);
    events(response, [
      {
        type: 'message_start',
        message: {
          model: over.model ?? request.body['model'],
          content: [],
          usage: { ...usage, output_tokens: 1 },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'x' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'ping' },
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: answer.slice(0, half) } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: answer.slice(half) } },
      { type: 'content_block_stop', index: 1 },
      {
        type: 'message_delta',
        delta: {
          stop_reason: over.stop ?? 'end_turn',
          ...(over.details === undefined ? {} : { stop_details: over.details }),
        },
        usage: { output_tokens: over.usage?.output_tokens ?? 200 },
      },
      // The page allows more than one: the reason given before stays
      { type: 'message_delta', delta: {}, usage: {} },
      { type: 'message_stop' },
    ]);
  };

/** The Responses API's stream: its last event holds the whole response. */
export const openai =
  (
    text: string | ((request: SeenRequest) => string) = positive,
    over: {
      readonly status?: string;
      readonly model?: string;
      readonly reason?: string;
      readonly refusal?: boolean;
      readonly usage?: unknown;
    } = {},
  ): Reply =>
  (response, request) => {
    const answer = typeof text === 'string' ? text : text(request);
    const state = over.status ?? 'completed';
    const usage =
      over.usage === undefined
        ? {
            input_tokens: 1000,
            input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
            output_tokens: 200,
            output_tokens_details: { reasoning_tokens: 150 },
          }
        : over.usage;
    events(response, [
      { type: 'response.created', response: { status: 'in_progress', usage: null } },
      { type: 'response.output_text.delta', delta: answer },
      {
        type: `response.${state}`,
        response: {
          status: state,
          model: over.model ?? request.body['model'],
          error: state === 'failed' ? { code: 'server_error', message: 'x' } : null,
          incomplete_details: over.reason === undefined ? null : { reason: over.reason },
          output: [
            { type: 'reasoning', summary: [] },
            {
              type: 'message',
              content: [
                over.refusal === true
                  ? { type: 'refusal', refusal: 'I cannot help with that.' }
                  : { type: 'output_text', text: answer },
              ],
            },
          ],
          usage,
        },
      },
    ]);
  };
