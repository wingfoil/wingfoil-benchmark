// task-172: the gate wrapper's policy, without a runner. Run with: node --test spikes/task-172/gate-wrapper.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planRulings, ruling } from './gate-wrapper.mjs';

const gate = (over = {}) => ({
  id: 'N-001', key: 'gate-trunk-p-1-kanban-delivery.review', kind: 'gate', verified: true, element: 'trunk:plan:p-1',
  reason: 'kanban-delivery.review waits for the approver', cwd: '/home/node/runner-home',
  argv: ['node', 'scripts/runner/gate.mjs', '--container', '--line', 'trunk', 'N-001', '--reason'], ...over,
});

test('a gate the runner signed is ruled with its own argv, the ruling added as one argument', () => {
  const { rule, leave } = planRulings({ line: 'trunk', items: [gate()] });
  assert.deepEqual(leave, []);
  assert.equal(rule.length, 1);
  assert.equal(rule[0].cwd, '/home/node/runner-home');
  assert.deepEqual(rule[0].argv, [...gate().argv, ruling(gate())]);
  assert.match(rule[0].argv.at(-1), /^Approved by the Benchmark's fixed approver \(container run\): kanban-delivery\.review waits/);
});

test('a ruling with shell characters stays one argument, never shell text', () => {
  const item = gate({ reason: "x'; rm -rf / #$(id)" });
  const { rule } = planRulings({ items: [item] });
  assert.equal(rule[0].argv.length, gate().argv.length + 1);
  assert.ok(rule[0].argv.at(-1).endsWith("x'; rm -rf / #$(id)"));
});

test('decisions, blocks, unsigned notices and commands that are not gate.mjs --container are left to the caller', () => {
  const { rule, leave } = planRulings({ items: [
    gate({ id: 'N-002', kind: 'decision', argv: ['node', 'scripts/runner/gate.mjs', '--container', '--line', 'trunk', 'N-002', '--reason'] }),
    gate({ id: 'N-003', kind: 'blocked', argv: ['node', 'scripts/runner/run.mjs', '--container', '--line', 'trunk', '--close', 'N-003', '--how'] }),
    gate({ id: 'N-004', verified: false }),
    gate({ id: 'N-005', argv: ['node', 'scripts/runner/gate.mjs', '--line', 'trunk', 'N-005', '--reason'] }),
    gate({ id: 'N-006', argv: ['sh', '-c', 'anything'] }),
  ] });
  assert.deepEqual(rule, []);
  assert.deepEqual(leave.map((l) => l.id), ['N-002', 'N-003', 'N-004', 'N-005', 'N-006']);
});

test('an empty or missing waiting list rules nothing', () => {
  assert.deepEqual(planRulings({ items: [] }), { rule: [], leave: [] });
  assert.deepEqual(planRulings(null), { rule: [], leave: [] });
});
