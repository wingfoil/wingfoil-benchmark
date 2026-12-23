// task-210 — scripts/tokens-per-character.mjs: characters per token, by model, from the stored transcripts.
import { describe, expect, it } from 'vitest';

import { claudeRatios, codexRatios } from '../../../scripts/tokens-per-character.mjs';

const lines = (...records: unknown[]) => records.map((record) => JSON.stringify(record)).join('\n');

const request = (id: string, context: number, content: unknown[]) => ({
  type: 'assistant',
  message: { id, content, usage: { input_tokens: 2, cache_read_input_tokens: context - 2 } },
});
const read = (file: string) => ({ type: 'tool_use', input: { file_path: file } });
const result = (text: string) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', content: text }] },
});

describe('scripts/tokens-per-character.mjs', () => {
  it('reads a document’s tokens from the growth of the context, its framing taken off', () => {
    const text = lines(
      request('a', 1000, [read('docs/guide.md')]),
      result('x'.repeat(6000)),
      request('b', 3090, [{ type: 'text', text: 'Done.' }]),
    );
    expect(claudeRatios(text)).toEqual([3]);
  });

  it('leaves out a short result, code, and a request that thought', () => {
    const after = request('b', 3090, [{ type: 'text', text: 'Done.' }]);
    const long = result('x'.repeat(6000));
    expect(claudeRatios(lines(request('a', 1000, [read('docs/guide.md')]), result('short'), after))).toEqual(
      [],
    );
    expect(claudeRatios(lines(request('a', 1000, [read('src/index.ts')]), long, after))).toEqual([]);
    const thinking = request('a', 1000, [{ type: 'thinking', thinking: '…' }, read('docs/guide.md')]);
    expect(claudeRatios(lines(thinking, long, after))).toEqual([]);
  });

  it('reads what a Codex turn wrote over its output tokens, reasoning apart', () => {
    const message = { type: 'item.completed', item: { type: 'agent_message', text: 'x'.repeat(1200) } };
    const turn = { type: 'turn.completed', usage: { output_tokens: 500, reasoning_output_tokens: 200 } };
    expect(codexRatios(lines(message, turn))).toEqual([4]);
    const change = { type: 'item.completed', item: { type: 'file_change' } };
    expect(codexRatios(lines(message, change, turn))).toEqual([]);
  });
});
