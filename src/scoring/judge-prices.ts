/**
 * The vendors' list prices for the models a judge may pin (REQ-SCO-20, REQ-NFR-06, task-217), in USD per million
 * tokens. A model without a row is refused before any call. Pinned: a price that changes is a new row with its own
 * source and date, never an edit. The agents' table (`src/agents/openai-prices.ts`) is Codex's own and stays apart.
 */
export interface JudgePrice {
  readonly vendor: 'anthropic' | 'openai';
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly output: number;
  readonly source: string;
}

const ANTHROPIC = 'platform.claude.com/docs/en/about-claude/pricing, read 2026-12-26';
const OPENAI = 'developers.openai.com/api/docs/pricing, Standard tier, short context, read 2026-12-26';

export const JUDGE_PRICES: Readonly<Record<string, JudgePrice>> = {
  'claude-opus-5-6': {
    vendor: 'anthropic',
    input: 4,
    cacheRead: 0.2,
    cacheWrite: 5,
    output: 20,
    source: ANTHROPIC,
  },
  'claude-sonnet-5-6': {
    vendor: 'anthropic',
    input: 2,
    cacheRead: 0.1,
    cacheWrite: 2.5,
    output: 10,
    source: ANTHROPIC,
  },
  'claude-fable-5-2': {
    vendor: 'anthropic',
    input: 8,
    cacheRead: 0.2,
    cacheWrite: 10,
    output: 40,
    source: ANTHROPIC,
  },
  'gpt-6.2-sol': {
    vendor: 'openai',
    input: 2,
    cacheRead: 0.1,
    cacheWrite: 2.5,
    output: 10,
    source: OPENAI,
  },
  'gpt-6.3-astra': {
    vendor: 'openai',
    input: 8,
    cacheRead: 0.4,
    cacheWrite: 10,
    output: 40,
    source: OPENAI,
  },
  'gpt-6.1-terra': {
    vendor: 'openai',
    input: 1,
    cacheRead: 0.05,
    cacheWrite: 1.25,
    output: 5,
    source: OPENAI,
  },
};

/** The longest input, in tokens, these prices hold for: OpenAI's long-context rates start above it. */
export const PRICED_INPUT_TOKENS = 272_000;

/** The price row of `model` under `vendor`, none when the table has no such row. */
export function judgePriceOf(vendor: string, model: string): JudgePrice | undefined {
  const row = Object.hasOwn(JUDGE_PRICES, model) ? JUDGE_PRICES[model] : undefined;
  return row?.vendor === vendor ? row : undefined;
}
