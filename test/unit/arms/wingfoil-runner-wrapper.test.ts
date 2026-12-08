// task-191 (bug-063; REQ-RUN-22): the wingfoil-runner arm's wrapper answers a verified decision with the reply it is
// given, within the allowance it is given, and leaves every other item to its caller.
import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';
import { armWrapper, decision, gate } from '../../support/workflow-runner-fixture.js';

interface Plan {
  readonly rule: { id: string; kind: string; cwd: string; argv: string[] }[];
  readonly leave: { id: string; kind: string; why: string }[];
}

const { planRulings } = (await import(repoPath('arms/wingfoil-runner/gate-wrapper.mjs'))) as {
  planRulings: (waiting: unknown, approver?: { question: string; left: number }) => Plan;
};

const REPLY = 'Make the most reasonable choice.';
const approver = { question: REPLY, left: 3 };
const element = { ...decision('N-009'), kind: 'element' };
const block = { ...decision('N-008'), kind: 'block' };

/** The wrapper run as a program, with the arguments after waiting.json. */
const run = (items: unknown[], ...args: string[]) =>
  armWrapper(['node', '/home/node/arm/gate-wrapper.mjs', 'waiting.json', ...args], { items });

describe('planRulings on a decision (task-191 AC1)', () => {
  it('rules a verified decision with its own argv and cwd, the ruling being the reply, and approves it', () => {
    const item = decision('N-002');

    const plan = planRulings({ items: [item] }, approver);

    expect(plan).toEqual({
      rule: [{ id: 'N-002', kind: 'decision', cwd: item.cwd, argv: [...item.argv, REPLY] }],
      leave: [],
    });
    expect(plan.rule[0]?.argv).not.toContain('--reject');
  });

  it('leaves a decision past the allowance, which the gates ruled before it have used too', () => {
    const plan = planRulings(
      { items: [gate('N-001'), decision('N-002'), decision('N-003'), gate('N-004')] },
      { question: REPLY, left: 2 },
    );

    expect(plan.rule.map((r) => r.id)).toEqual(['N-001', 'N-002', 'N-004']);
    expect(plan.leave).toEqual([
      { id: 'N-003', kind: 'decision', why: 'past the intervention cap of the request' },
    ]);
  });

  it('leaves a decision when it was given no reply', () => {
    expect(planRulings({ items: [decision('N-002')] }).leave).toEqual([
      { id: 'N-002', kind: 'decision', why: 'no reply was given to answer it with' },
    ]);
  });
});

describe('what the wrapper still leaves to its caller (task-191 AC2)', () => {
  it('leaves an unverified decision, a block and any other kind, each with why', () => {
    const unsigned = { ...decision('N-007'), verified: false };
    const bare = { ...decision('N-006'), argv: undefined };

    const plan = planRulings({ items: [unsigned, bare, block, element] }, approver);

    expect(plan.rule).toEqual([]);
    expect(plan.leave.map((l) => [l.id, l.why])).toEqual([
      ['N-007', 'not signed by the runner (verified: false)'],
      ['N-006', 'no gate.mjs --container command to rule it with'],
      ['N-008', 'a block notice: the fixed approver rules gates and decisions only'],
      ['N-009', 'a element notice: the fixed approver rules gates and decisions only'],
    ]);
  });

  it.each([
    ['an unverified decision', { ...decision('N-007'), verified: false }],
    ['a block', block],
    ['an element notice', element],
  ])('exits 3 for %s', (_what, item) => {
    expect(run([item], REPLY, '3').code).toBe(3);
  });

  it('exits 0 once it has ruled a decision, naming its kind', () => {
    const ran = run([decision('N-002')], REPLY, '3');

    expect(ran.code).toBe(0);
    expect(ran.stdout).toContain('wrapper: ruling N-002 (decision): ');
    expect(ran.stdout).toContain(JSON.stringify(REPLY));
  });

  it('exits 3 for a decision past the allowance', () => {
    expect(run([decision('N-002')], REPLY, '0').code).toBe(3);
  });

  it.each([[[REPLY]], [[REPLY, 'many']], [['', '3']]])('refuses the arguments %j (exit 2)', (args) => {
    const ran = run([decision('N-002')], ...args);

    expect(ran.code).toBe(2);
    expect(ran.stdout).toBe('');
  });
});
