import { describe, expect, it } from 'vitest';

import { answerFromFile, answersPolicyIssue, approverPolicy } from '../../../src/core/index.js';

/** An invented answers file (task-211, REQ-RUN-24): no content of any scenario. */
const ANSWERS = {
  entries: [
    { id: 'first', match: ['Servings', 'portions'], reply: 'One or more.' },
    { id: 'second', match: ['servings'], reply: 'Never reached for a servings question.' },
    { id: 'third', match: ['title'], reply: 'The table is named.' },
  ],
  default: 'Nothing more is known.',
};

describe('the answers file rule (task-211, task-215, REQ-RUN-24)', () => {
  it('answers with the reply of every matching entry, in file order, each once, as separate paragraphs', () => {
    // "first" and "second" both match "servings", "third" matches "title": file order, not the message's order
    expect(answerFromFile('And the title? How many SERVINGS may there be?', ANSWERS)).toEqual({
      reply: 'One or more.\n\nNever reached for a servings question.\n\nThe table is named.',
      entries: ['first', 'second', 'third'],
    });
    // An entry with two phrases that both match replies once
    expect(answerFromFile('portions or servings?', ANSWERS)).toEqual({
      reply: 'One or more.\n\nNever reached for a servings question.',
      entries: ['first', 'second'],
    });
  });

  it('joins the replies with one blank line, whatever newlines a block reply ends with', () => {
    const block = {
      entries: [
        { id: 'a', match: ['one'], reply: '  First.\n' },
        { id: 'b', match: ['two'], reply: 'Second.\n\n' },
      ],
      default: 'd',
    };
    expect(answerFromFile('one and two', block).reply).toBe('  First.\n\nSecond.');
  });

  it('answers with the one reply of the one entry that matches, without the default', () => {
    expect(answerFromFile('And the title?', ANSWERS)).toEqual({
      reply: 'The table is named.',
      entries: ['third'],
    });
  });

  it('answers with the default alone when no phrase is in the question, whatever the question', () => {
    expect(answerFromFile('Which colour?', ANSWERS)).toEqual({
      reply: ANSWERS.default,
      entries: ['default'],
    });
    expect(answerFromFile('', ANSWERS)).toEqual({ reply: ANSWERS.default, entries: ['default'] });
    expect(answerFromFile('anything', { entries: [], default: 'Only this.' })).toEqual({
      reply: 'Only this.',
      entries: ['default'],
    });
  });

  it('is read by policy v6 and no earlier one', () => {
    const scenario = { id: 'HX', version: '1.0', answers: {} };
    // A card-only load declares the file's name and holds no entries: the same check applies
    expect(answersPolicyIssue({ id: 'HX', version: '1.0', answersFile: 'a.yaml' }, 'v5')).toBe(
      'HX@1.0: declares an answers file, which approver policy v5 does not read; pin v6',
    );
    expect(answersPolicyIssue({ id: 'HX', version: '1.0' }, 'v1')).toBeUndefined();
    expect(answersPolicyIssue(scenario, 'v6')).toBeUndefined();
    for (const version of ['v1', 'v2', 'v3', 'v4', 'v5']) {
      expect(answersPolicyIssue(scenario, version)).toBe(
        `HX@1.0: declares an answers file, which approver policy ${version} does not read; pin v6`,
      );
      expect(approverPolicy(version)?.scriptedAnswers).toBeUndefined();
    }
    expect(approverPolicy('v6')?.scriptedAnswers).toBe(true);
  });
});
