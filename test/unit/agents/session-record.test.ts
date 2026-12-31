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
    expect(step?.prompt).toBe('Do A');
    expect(step?.items.map((item) => item.kind)).toEqual(['message', 'tool', 'tool', 'message']);
    expect(step?.items.map((item) => item.text)).toEqual([
      'message one a\nwith two lines',
      expect.stringMatching(/^Bash echo /),
      'Read /work/a.ts',
      'message two a',
    ]);
  });

  it('cuts a tool call to its name and the first 200 characters of its command or path', () => {
    const [step] = extractSteps([{ number: 1, prompt: 'p', transcript: transcript('a') }]);
    expect(step?.items[1]?.text).toBe(`Bash ${`echo ${'x'.repeat(300)}`.slice(0, 200)}`);
  });

  it('cuts at 200 characters, never in the middle of one (a surrogate pair is one character)', () => {
    const command = `${'a'.repeat(199)}😀tail`;
    const [step] = extractSteps([
      {
        number: 1,
        prompt: 'p',
        transcript: [assistant({ type: 'tool_use', id: 't', name: 'Bash', input: { command } })],
      },
    ]);
    expect(step?.items[0]?.text).toBe(`Bash ${'a'.repeat(199)}😀`);
  });

  it("leaves a subagent's own turns out: the call that started it is the session's line", () => {
    const [step] = extractSteps([
      {
        number: 1,
        prompt: 'p',
        transcript: [
          assistant({ type: 'tool_use', id: 'task', name: 'Task', input: { prompt: 'look' } }),
          event({
            type: 'assistant',
            parent_tool_use_id: 'task',
            message: { content: [{ type: 'text', text: 'SUBAGENT-SAYS' }] },
          }),
          assistant({ type: 'text', text: 'main says' }),
        ],
      },
    ]);
    expect(step?.items.map((item) => item.text)).toEqual([expect.stringMatching(/^Task /), 'main says']);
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
    for (let cap = whole.size; cap >= 0; cap--) {
      const record = buildSessionRecord(steps, { step: 3, cap });
      if (record.steps.some((s) => s.dropped.messages > 0)) {
        expect(record.steps.map((s) => s.dropped.tools)).toEqual([2, 2]);
        expect(record.steps.map((s) => s.dropped.messages)).toEqual([1, 0]);
        return;
      }
    }
    throw new Error('no cap dropped a message');
  });

  it('never drops a prompt, and records the excess when the prompts alone pass the cap', () => {
    const record = buildSessionRecord(steps, { step: 3, cap: 5 });
    expect(record.text).toContain('PROMPT-ONE');
    expect(record.text).toContain('PROMPT-TWO');
    expect(record.steps.every((s) => s.dropped.tools === 2 && s.dropped.messages === 2)).toBe(true);
    expect(record.size).toBeGreaterThan(5);
    // The prompts alone (REQ-FMT-06): not the headers and the notes of what was dropped.
    expect(record.excess).toBe('PROMPT-ONE'.length + 'PROMPT-TWO'.length - 5);
  });

  it('records no excess while the prompts alone fit, though the file with its headers does not', () => {
    const record = buildSessionRecord(steps, { step: 3, cap: 25 });
    expect(record.size).toBeGreaterThan(25);
    expect(record.excess).toBe(0);
  });

  it('says in the file how many items each step lost', () => {
    const record = buildSessionRecord(steps, { step: 3, cap: whole.size - 1 });
    expect(record.text).toMatch(/1 tool call.*dropped/i);
  });
});
