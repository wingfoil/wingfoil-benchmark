import type { Attribution, Component, ComponentCall } from './cost-components.js';
import type { CostScore } from './cost.js';

/**
 * Builds dl-033's `Attribution` (point 3) from a step's transcript, one reader per agent format. A transcript
 * carries tokens, not prices, so a step's cost (already read from `usage.json`, M-K2) is *apportioned* over its
 * messages by their token weight; it is an apportionment, never a list price. What no message places stays out of
 * the result and so reads `unattributed` (REQ-SCO-13). No clock, no container: the same lines give the same figures.
 */

/** The transcript formats a reader exists for: one per agent (REQ-AGT). */
export type TranscriptFormat = 'claude-code' | 'codex';

/**
 * A token's weight relative to a fresh input token: the list-price ratios of the Anthropic family (cache write 1.25,
 * cache read 0.1, output 5). Only the ratio between messages of one step matters, as the step's own cost is shared.
 */
export const TOKEN_WEIGHTS = { input: 1, cache_creation: 1.25, cache_read: 0.1, output: 5 } as const;

interface Usage {
  readonly input: number;
  readonly cache_creation: number;
  readonly cache_read: number;
  readonly output: number;
}

const NO_USAGE: Usage = { input: 0, cache_creation: 0, cache_read: 0, output: 0 };

function inputUnits(u: Usage): number {
  return (
    u.input * TOKEN_WEIGHTS.input +
    u.cache_creation * TOKEN_WEIGHTS.cache_creation +
    u.cache_read * TOKEN_WEIGHTS.cache_read
  );
}

function units(u: Usage): number {
  return inputUnits(u) + u.output * TOKEN_WEIGHTS.output;
}

function numberOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function parse(line: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Classifying a call: the catalogue read from what a call does, never from one harness's names.
// ---------------------------------------------------------------------------------------------------------------

/** Commands that only look: exploration of the code. */
const LOOKING =
  /^(cat|ls|head|tail|grep|egrep|rg|find|tree|wc|file|stat|sed -n|git (status|log|diff|show|grep|ls-files)|pwd|which|echo)\b/;

/** Where an arm's own records live: writing there is process recording. */
const RECORDS = /(^|\/)docs\/(memory|notices)\b|(^|\/)memory\//;

/** The commands that move a workflow or an approval. */
const GATE = /\bwingfoil\s+(workflow\b|memory\s+(approve|reject|submit|request-review|finalize)\b)/;

/** The commands that record the process. */
const RECORDING = /\bwingfoil\s+memory\b|\bgit\s+(commit|add)\b/;

/** The shell command inside a wrapper such as `bash -lc '…'`, or the command itself. */
function shellCommand(command: string): string {
  const wrapped = /^(?:bash|sh|zsh)\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(command.trim());
  return (wrapped?.[2] ?? command).trim();
}

/** The component a tool call belongs to, from its name and input alone (a failed call is recovery, decided by the reader). */
export function classifyCall(name: string, input: unknown): Exclude<Component, 'setup' | 'fixed-context'> {
  const fields = (input !== null && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (name === 'AskUserQuestion' || name === 'ExitPlanMode') return 'gates-and-approvals';
  if (name === 'Bash' || name === 'command_execution') {
    const command = shellCommand(typeof fields.command === 'string' ? fields.command : '');
    if (GATE.test(command)) return 'gates-and-approvals';
    if (RECORDING.test(command)) return 'process-recording';
    // The first command of a pipeline or a chain says what the call does.
    const first = command.split(/\s*(?:\|\||&&|;|\|)\s*/)[0] ?? '';
    return LOOKING.test(first) ? 'exploration' : 'the-work';
  }
  if (
    name === 'Read' ||
    name === 'Grep' ||
    name === 'Glob' ||
    name === 'LS' ||
    name === 'WebSearch' ||
    name === 'WebFetch'
  ) {
    return 'exploration';
  }
  const path =
    typeof fields.file_path === 'string'
      ? fields.file_path
      : typeof fields.path === 'string'
        ? fields.path
        : '';
  return RECORDS.test(path) ? 'process-recording' : 'the-work';
}

// ---------------------------------------------------------------------------------------------------------------
// One reader per format. Each returns messages: the usage they carry and the calls they made.
// ---------------------------------------------------------------------------------------------------------------

interface Call {
  readonly component: ComponentCall['component'];
  /** True when the call's own result said it failed (recovery). */
  readonly failed: boolean;
}

interface Message {
  readonly usage: Usage;
  readonly calls: readonly Call[];
}

/** Claude Code stream-json: an assistant message is streamed once per content block, its usage repeated. */
function claudeMessages(lines: readonly string[]): Message[] {
  const order: string[] = [];
  const usage = new Map<string, Usage>();
  const calls = new Map<string, { id: string; component: ComponentCall['component'] }[]>();
  const failedIds = new Set<string>();
  for (const line of lines) {
    const event = parse(line);
    const message = event?.message as Record<string, unknown> | undefined;
    if (event === undefined || message === undefined || typeof message !== 'object') continue;
    const content = Array.isArray(message.content) ? (message.content as Record<string, unknown>[]) : [];
    if (event.type === 'assistant' && typeof message.id === 'string') {
      const id = message.id;
      if (!usage.has(id)) {
        order.push(id);
        calls.set(id, []);
      }
      const u = (message.usage ?? {}) as Record<string, unknown>;
      const seen = usage.get(id) ?? NO_USAGE;
      usage.set(id, {
        input: Math.max(seen.input, numberOf(u.input_tokens)),
        cache_creation: Math.max(seen.cache_creation, numberOf(u.cache_creation_input_tokens)),
        cache_read: Math.max(seen.cache_read, numberOf(u.cache_read_input_tokens)),
        output: Math.max(seen.output, numberOf(u.output_tokens)),
      });
      const mine = calls.get(id) ?? [];
      for (const block of content) {
        if (block.type !== 'tool_use' || typeof block.id !== 'string') continue;
        if (mine.some((c) => c.id === block.id)) continue;
        mine.push({ id: block.id, component: classifyCall(String(block.name ?? ''), block.input) });
      }
      calls.set(id, mine);
    } else if (event.type === 'user') {
      for (const block of content) {
        if (
          block.type === 'tool_result' &&
          block.is_error === true &&
          typeof block.tool_use_id === 'string'
        ) {
          failedIds.add(block.tool_use_id);
        }
      }
    }
  }
  return order.map((id) => ({
    usage: usage.get(id) ?? NO_USAGE,
    calls: (calls.get(id) ?? []).map((c) => ({ component: c.component, failed: failedIds.has(c.id) })),
  }));
}

/** Codex exec JSON: items complete within a turn, and a turn's usage is the thread's running total. */
function codexMessages(lines: readonly string[]): Message[] {
  const messages: Message[] = [];
  let pending: Call[] = [];
  let before = { input: 0, cached: 0, written: 0, output: 0 };
  for (const line of lines) {
    const event = parse(line);
    if (event === undefined) continue;
    if (event.type === 'item.completed') {
      const item = (event.item ?? {}) as Record<string, unknown>;
      const failed = item.status === 'failed' || (typeof item.exit_code === 'number' && item.exit_code !== 0);
      if (item.type === 'command_execution') {
        pending.push({ component: classifyCall('command_execution', { command: item.command }), failed });
      } else if (item.type === 'file_change') {
        const changes = Array.isArray(item.changes) ? (item.changes as Record<string, unknown>[]) : [];
        const recording = changes.length > 0 && changes.every((c) => RECORDS.test(String(c.path ?? '')));
        pending.push({ component: recording ? 'process-recording' : 'the-work', failed });
      } else if (item.type === 'mcp_tool_call') {
        pending.push({ component: classifyCall(String(item.tool ?? ''), item.arguments), failed });
      }
    } else if (event.type === 'turn.completed') {
      const u = (event.usage ?? {}) as Record<string, unknown>;
      const now = {
        input: numberOf(u.input_tokens),
        cached: numberOf(u.cached_input_tokens),
        written: numberOf(u.cache_write_input_tokens),
        output: numberOf(u.output_tokens),
      };
      // A total below the thread's earlier one is a resume that restarted its count: that turn's own usage.
      const restarted = (Object.keys(now) as (keyof typeof now)[]).some((key) => now[key] < before[key]);
      const own = restarted
        ? now
        : {
            input: now.input - before.input,
            cached: now.cached - before.cached,
            written: now.written - before.written,
            output: now.output - before.output,
          };
      before = now;
      messages.push({
        usage: {
          input: Math.max(0, own.input - own.cached - own.written),
          cache_creation: own.written,
          cache_read: own.cached,
          output: own.output,
        },
        calls: pending,
      });
      pending = [];
    }
  }
  return messages;
}

/**
 * Money is kept to a millionth of a unit, as `cost.ts` keeps it, but cut down rather than rounded: the parts placed
 * never sum past the step's cost, so rounding alone never reads as over-attribution.
 */
function money(value: number): number {
  return Math.floor(value * 1e6 + 1e-9) / 1e6;
}

/**
 * Whether a transcript opens a session, read from the transcript and never from a step's place in the run: the runner
 * opens a fresh session for every step, and each agent says so in its own stream (Claude Code's `system/init`,
 * Codex's `thread.started`). A transcript that does not say so places no fixed context (it stays unattributed).
 */
export function opensSession(format: TranscriptFormat, lines: readonly string[]): boolean {
  return lines.some((line) => {
    const event = parse(line);
    if (event === undefined) return false;
    return format === 'codex'
      ? event.type === 'thread.started'
      : event.type === 'system' && event.subtype === 'init';
  });
}

/** What a step's transcript places of its cost `eur`; a transcript that opens a session puts its first input in the fixed context. */
export function attributeStep(
  format: TranscriptFormat,
  lines: readonly string[],
  step: { readonly eur: number },
): Attribution {
  const first = opensSession(format, lines);
  const messages = (format === 'codex' ? codexMessages(lines) : claudeMessages(lines)).filter(
    (m) => units(m.usage) > 0,
  );
  const total = messages.reduce((sum, m) => sum + units(m.usage), 0);
  if (total === 0) return { calls: [] };
  const perUnit = step.eur / total;
  const calls: ComponentCall[] = [];
  let fixed = 0;
  messages.forEach((message, index) => {
    // The session's first input is read once, before anything is done: it is the fixed context.
    const opening = first && index === 0 ? inputUnits(message.usage) : 0;
    fixed += opening * perUnit;
    if (message.calls.length === 0) return;
    const share = ((units(message.usage) - opening) * perUnit) / message.calls.length;
    for (const call of message.calls) {
      calls.push({ component: call.failed ? 'recovery' : call.component, cost_eur: money(share) });
    }
  });
  return { ...(first ? { fixed_context_eur: money(fixed) } : {}), calls };
}

/**
 * A run's attribution from its steps' transcripts: `transcriptOf(n)` gives step n's lines, or undefined when they are
 * not on this machine (transcripts are git-ignored): that step's cost then stays `unattributed`.
 */
export function attributeRun(
  cost: CostScore,
  format: TranscriptFormat,
  transcriptOf: (n: number) => readonly string[] | undefined,
): Attribution {
  const calls: ComponentCall[] = [];
  let fixed = 0;
  for (const step of cost.steps) {
    if (!('cost_eur' in step)) continue;
    const lines = transcriptOf(step.n);
    if (lines === undefined) continue;
    const placed = attributeStep(format, lines, { eur: step.cost_eur });
    fixed += placed.fixed_context_eur ?? 0;
    calls.push(...(placed.calls ?? []));
  }
  return { fixed_context_eur: money(fixed), calls };
}
