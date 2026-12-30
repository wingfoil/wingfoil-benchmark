import { describe, expect, it } from 'vitest';

import { buildSessionRecord, extractSteps } from '../../../src/agents/session-record.js';

const event = (value: unknown) => JSON.stringify(value);

const assistant = (...content: unknown[]) => event({ type: 'assistant', message: { content } });

/** A step's transcript: thinking, two messages, a command, a file read, and a tool result that must stay out. */
const transcript = (tag: string): string[] => [
  event({ type: 'system', subtype: 'init' }),
  assistant(
    { type: 'thinking', thinking: 'SECRET-THOUGHT' },
    { type: 'text', text: `message one ${tag}\nwith two lines` },
    { type: 'tool_use', id: 't1', name: 'Bash', input: { command: `echo ${'x'.repeat(300)}` } },
  ),
  event({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'TOOL-OUTPUT' }] },
  }),
  assistant(
    { type: 'tool_use', id: 't2', name: 'Read', input: { file_path: `/work/${tag}.ts` } },
    { type: 'text', text: `message two ${tag}` },
  ),
];

describe('the record of earlier sessions: the extract (task-224, dl-039)', () => {
  it('gives, per step in order, the prompt, the messages whole and one line per tool call', () => {
    const [step] = extractSteps([{ number: 1, prompt: 'Do A', transcript: transcript('a') }]);
    expect(step!.prompt).toBe('Do A');
    expect(step!.items.map((item) => item.kind)).toEqual(['message', 'tool', 'tool', 'message']);
    expect(step!.items[0]!.text).toBe('message one a\nwith two lines');
    expect(step!.items[2]!.text).toBe('Read /work/a.ts');
  });

  it('cuts a tool call to its name and the first 200 characters of its command or path', () => {
    const [step] = extractSteps([{ number: 1, prompt: 'p', transcript: transcript('a') }]);
    expect(step!.items[1]!.text).toBe(`Bash ${`echo ${'x'.repeat(300)}`.slice(0, 200)}`);
  });

  it('leaves tool output and thinking out', () => {
    const { text } = buildSessionRecord([{ number: 1, prompt: 'p', transcript: transcript('a') }], {
      step: 2,
      cap: 100_000,
    });
    expect(text).not.toContain('TOOL-OUTPUT');
    expect(text).not.toContain('SECRET-THOUGHT');
  });

  it('gives the same bytes from the same transcripts', () => {
    const steps = [{ number: 1, prompt: 'p', transcript: transcript('a') }];
    const a = buildSessionRecord(steps, { step: 2, cap: 100_000 });
    const b = buildSessionRecord(structuredClone(steps), { step: 2, cap: 100_000 });
    expect(a.text).toBe(b.text);
  });

  it('says at the first step that no session came before', () => {
    const { text, steps } = buildSessionRecord([], { step: 1, cap: 100 });
    expect(text).toMatch(/no session came before/i);
    expect(steps).toEqual([]);
  });

  it('keeps only the steps before the one that is about to run', () => {
    const steps = [
      { number: 1, prompt: 'first', transcript: transcript('a') },
      { number: 2, prompt: 'second', transcript: transcript('b') },
    ];
    const { text } = buildSessionRecord(steps, { step: 2, cap: 100_000 });
    expect(text).toContain('first');
    expect(text).not.toContain('second');
  });
});

describe('the record of earlier sessions: the cap (task-224, dl-039)', () => {
  const steps = [
    { number: 1, prompt: 'PROMPT-ONE', transcript: transcript('a') },
    { number: 2, prompt: 'PROMPT-TWO', transcript: transcript('b') },
  ];
  const whole = buildSessionRecord(steps, { step: 3, cap: 1_000_000 });

  it('drops nothing when the record fits', () => {
    expect(whole.steps.map((s) => s.dropped)).toEqual([
      { tools: 0, messages: 0 },
      { tools: 0, messages: 0 },
    ]);
    expect(whole.size).toBe(whole.text.length);
    expect(whole.excess).toBe(0);
  });

  it('drops whole tool-call lines first, the oldest first, then messages', () => {
    const oneTool = buildSessionRecord(steps, { step: 3, cap: whole.size - 1 });
    expect(oneTool.steps.map((s) => s.dropped)).toEqual([
      { tools: 1, messages: 0 },
      { tools: 0, messages: 0 },
    ]);
    expect(oneTool.size).toBeLessThanOrEqual(whole.size - 1);

    const noTools = buildSessionRecord(steps, { step: 3, cap: 0 });
    expect(noTools.steps.map((s) => s.dropped)).toEqual([
      { tools: 2, messages: 2 },
      { tools: 2, messages: 2 },
    ]);
  });

  it('drops messages only once every tool-call line is gone', () => {
    const noTools = buildSessionRecord(steps, { step: 3, cap: 0 });
    // The size with every tool line gone and every message kept is the first size a message is dropped under.
    const toolsGone = buildSessionRecord(steps, { step: 3, cap: noTools.size + 300 });
    const firstMessageDropped = buildSessionRecord(steps, { step: 3, cap: toolsGone.size - 1 });
    expect(firstMessageDropped.steps.map((s) => s.dropped.tools)).toEqual([2, 2]);
    expect(firstMessageDropped.steps.map((s) => s.dropped.messages)).toEqual([1, 0]);
  });

  it('never drops a prompt, and records the excess when the prompts alone pass the cap', () => {
    const record = buildSessionRecord(steps, { step: 3, cap: 5 });
    expect(record.text).toContain('PROMPT-ONE');
    expect(record.text).toContain('PROMPT-TWO');
    expect(record.steps.every((s) => s.dropped.tools === 2 && s.dropped.messages === 2)).toBe(true);
    expect(record.size).toBeGreaterThan(5);
    expect(record.excess).toBe(record.size - 5);
  });

  it('says in the file how many items each step lost', () => {
    const record = buildSessionRecord(steps, { step: 3, cap: whole.size - 1 });
    expect(record.text).toMatch(/1 tool call.*dropped/i);
  });
});
