import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  answerApproval,
  answerFromFile,
  answersPolicyIssue,
  approverPolicy,
  questionsOf,
} from '../../../src/core/index.js';
import { repoPath } from '../../support/paths.js';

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
      'HX@1.0: declares an answers file, which approver policy v5 does not read; pin v6 or v7',
    );
    expect(answersPolicyIssue({ id: 'HX', version: '1.0' }, 'v1')).toBeUndefined();
    expect(answersPolicyIssue(scenario, 'v6')).toBeUndefined();
    for (const version of ['v1', 'v2', 'v3', 'v4', 'v5']) {
      expect(answersPolicyIssue(scenario, version)).toBe(
        `HX@1.0: declares an answers file, which approver policy ${version} does not read; pin v6 or v7`,
      );
      expect(approverPolicy(version)?.scriptedAnswers).toBeUndefined();
    }
    expect(approverPolicy('v6')?.scriptedAnswers).toBe(true);
  });
});

/** Policy v7 (task-218, REQ-RUN-24): the questions sent with an approval request are answered from the file. */
describe('policy v7: the questions of an approval request (task-218)', () => {
  const approval = 'Approved. Proceed.';
  const message = [
    'I need your approval of the plan.',
    '',
    'How many servings may there be?',
    '',
    '- Is the title kept? Or dropped?',
    '- A plain item.',
    '',
    'May I go ahead?',
    '',
    '```',
    'Is this code a question about servings?',
    '```',
    'The process names the portions rule.',
  ].join('\n');

  it('is a policy that answers an approval request with the questions, and v1 to v6 are not', () => {
    expect(approverPolicy('v7')?.answersWithApproval).toBe(true);
    expect(approverPolicy('v7')?.scriptedAnswers).toBe(true);
    for (const version of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6']) {
      expect(approverPolicy(version)?.answersWithApproval).toBeUndefined();
    }
  });

  it('takes as questions the paragraphs and items, outside code, that hold a sentence ending in ?, not approval requests', () => {
    expect(questionsOf(message)).toBe('How many servings may there be?\n\nIs the title kept? Or dropped?');
    expect(questionsOf('Nothing is asked. May I go ahead?')).toBe('');
    expect(questionsOf('Is `this?` code?')).toBe('Is  code?');
    expect(questionsOf('')).toBe('');
  });

  it('reads a question ending as classifier v2 does: closing emphasis, quotes and brackets may follow the ?', () => {
    expect(questionsOf('Needs your approval.\n\n**Should the cache hold database queries?**')).toBe(
      '**Should the cache hold database queries?**',
    );
    expect(questionsOf('Needs your approval.\n\nHe asked "Which colour?" twice.')).toBe(
      'He asked "Which colour?" twice.',
    );
    expect(questionsOf('Needs your approval.\n\n- (Is the title kept?)')).toBe('(Is the title kept?)');
    expect(questionsOf('Needs your approval.\n\nWhat is the cache?!')).toBe('');
    // so a formatted question is answered, not lost to the approval reply alone
    expect(
      answerApproval('Needs your approval.\n\n**How many servings may there be?**', approval, ANSWERS)
        .entries,
    ).toEqual(['first', 'second']);
  });

  it('answers with the replies of every matching entry, then the approval reply, as paragraphs, recording the entries', () => {
    expect(answerApproval(message, approval, ANSWERS)).toEqual({
      reply:
        'One or more.\n\nNever reached for a servings question.\n\nThe table is named.\n\nApproved. Proceed.',
      entries: ['first', 'second', 'third'],
      question: 'How many servings may there be?\n\nIs the title kept? Or dropped?',
    });
  });

  it('searches the phrases in the questions only: the rest of the message names the harness', () => {
    // "portions" is in the last paragraph, outside any question: no entry matches it
    const only = 'Needs your approval.\n\nIs it done?\n\nThe portions rule is in the process.';
    expect(answerApproval(only, approval, ANSWERS)).toEqual({ reply: approval });
  });

  it('gives the approval reply alone, no entry, no default, when there is no question or none matches', () => {
    expect(answerApproval('May I go ahead?', approval, ANSWERS)).toEqual({ reply: approval });
    expect(answerApproval('Please confirm.\n\nWhich colour?', approval, ANSWERS)).toEqual({
      reply: approval,
    });
  });

  it('classifies every message of the stored corpus as v6 does, and none of its approval requests holds a question', () => {
    const corpus = JSON.parse(readFileSync(repoPath('test/fixtures/approver/corpus.json'), 'utf8')) as {
      text: string;
    }[];
    const [v6, v7] = [approverPolicy('v6'), approverPolicy('v7')];
    expect(corpus.length).toBeGreaterThan(1000);
    for (const { text } of corpus) {
      expect(v7?.classify(text)).toBe(v6?.classify(text));
      if (v7?.classify(text) === 'approval') expect(questionsOf(text)).toBe('');
    }
    // v7 differs from v6 by its flag and version only
    expect({ ...v7, version: 'v6', answersWithApproval: undefined }).toEqual({
      ...v6,
      answersWithApproval: undefined,
    });
  });

  it("puts a scripted verdict's text in place of the approval reply, whatever the caller passes as it", () => {
    expect(answerApproval(message, 'Rejected. Redo.', ANSWERS).reply.endsWith('\n\nRejected. Redo.')).toBe(
      true,
    );
  });
});
