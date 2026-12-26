#!/usr/bin/env node
// S5's spike (task-210): how many characters one token holds, by model, measured on the stored transcripts, so that a
// judge's input is sized in each vendor's tokens with no call and no tokenizer. No network, nothing written.
// - Claude Code reports the context of every request: between two requests it grows by the tokens of the first one's
//   message and of the tool result after it. Read on results of one command that shows a document (`.md`) and holds at
//   least 3,000 characters, after a message with no thinking and under 300 characters, whose own part is small.
// - Codex reports a turn's output tokens, reasoning apart, and no context: the characters of the messages and commands
//   it wrote over those tokens, in turns that changed no file (a change's text is not in the transcript).
// Both are ratios on this benchmark's English and code; a judge's input is English prose.
//
//   node scripts/tokens-per-character.mjs <results folder>...
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { quantile } from './judge-input-size.mjs';

/** What a request's framing adds around a tool result and its call, in tokens: read on the short results. */
const FRAMING = 90;

/** @param {string} text @returns {any[]} */
function records(text) {
  return text.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

/**
 * Characters per token of each document a Claude Code transcript shows.
 *
 * @param {string} text
 * @returns {number[]}
 */
export function claudeRatios(text) {
  /** @type {{ id: string, context: number, thinks: boolean, written: number, calls: any[], results: string[] }[]} */
  const requests = [];
  for (const { type, message } of records(text)) {
    if (!Array.isArray(message?.content)) continue;
    if (type === 'assistant') {
      const { usage = {} } = message;
      if (requests.at(-1)?.id !== message.id) {
        const context =
          (usage.input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0);
        requests.push({ id: message.id, context, thinks: false, written: 0, calls: [], results: [] });
      }
      const request = requests.at(-1);
      if (request === undefined) continue;
      for (const part of message.content) {
        if (part.type === 'thinking') request.thinks = true;
        else request.written += JSON.stringify(part.input ?? part.text ?? '').length;
        if (part.type === 'tool_use') request.calls.push(part.input);
      }
    } else if (type === 'user') {
      for (const part of message.content) {
        if (part.type !== 'tool_result') continue;
        const { content } = part;
        requests
          .at(-1)
          ?.results.push(
            typeof content === 'string'
              ? content
              : (content ?? []).map((/** @type {{ text?: string }} */ piece) => piece.text ?? '').join(''),
          );
      }
    }
  }
  return requests.slice(0, -1).flatMap((request, index) => {
    const [call, result] = [request.calls[0], request.results[0]];
    if (request.thinks || request.calls.length !== 1 || request.results.length !== 1) return [];
    const target = String(call?.file_path ?? call?.command ?? '');
    if (result === undefined || result.length < 3000 || request.written > 300) return [];
    if (!/\.md\b/.test(target) || /src\/|\.ts\b|\.json\b/.test(target)) return [];
    const tokens = (requests[index + 1]?.context ?? 0) - request.context - FRAMING;
    return tokens > 200 ? [result.length / tokens] : [];
  });
}

/**
 * Characters per token of what a Codex transcript wrote, one value for its turns, or none when a turn changed a file.
 *
 * @param {string} text
 * @returns {number[]}
 */
export function codexRatios(text) {
  const all = records(text);
  const items = all.filter(({ type }) => type === 'item.completed').map(({ item }) => item);
  if (items.some(({ type }) => type === 'file_change')) return [];
  const written = items
    .filter(({ type }) => type === 'agent_message' || type === 'command_execution')
    .reduce((sum, item) => sum + String(item.text ?? item.command ?? '').length, 0);
  const tokens = all
    .filter(({ type }) => type === 'turn.completed')
    .reduce((sum, { usage }) => sum + usage.output_tokens - (usage.reasoning_output_tokens ?? 0), 0);
  return tokens > 200 && written > 0 ? [written / tokens] : [];
}

/** @param {string} dir @returns {string[]} */
function transcripts(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return transcripts(path);
    return entry.name === 'transcript.jsonl' ? [path] : [];
  });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folders = process.argv.slice(2);
  if (folders.length === 0) {
    process.stderr.write('usage: node scripts/tokens-per-character.mjs <results folder>...\n');
    process.exit(2);
  }
  /** @type {Map<string, number[]>} */
  const byModel = new Map();
  for (const path of folders.flatMap(transcripts)) {
    const model = /[\\/]((?:claude|gpt)-[a-z0-9.-]+)[\\/]/.exec(path)?.[1];
    if (model === undefined) continue;
    const ratios = (model.startsWith('claude') ? claudeRatios : codexRatios)(readFileSync(path, 'utf8'));
    byModel.set(model, [...(byModel.get(model) ?? []), ...ratios]);
  }
  for (const [model, ratios] of [...byModel].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (ratios.length === 0) continue;
    const at = [0.1, 0.5, 0.9].map((share) => quantile(ratios, share)?.toFixed(2));
    process.stdout.write(
      `${model}: ${ratios.length} samples; characters per token p10 ${at[0]}, median ${at[1]}, p90 ${at[2]}\n`,
    );
  }
}
