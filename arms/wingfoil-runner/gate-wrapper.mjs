#!/usr/bin/env node
/* global process, console */
// task-173 (from task-172's spike; R2, T1, T12): the thin wrapper that answers the external runner's gates as the Benchmark's fixed
// approver. It reads the waiting.json a container run leaves in its --record-dir (exit 12), and rules each gate with
// the command the runner itself hands out (gate.mjs --container …, its argv and cwd: never shell text), adding the
// ruling as one more argument. It approves every gate, as the fixed approver approves every request it is asked to
// approve in a step-A run; anything else (a decision, a block, a notice the runner did not sign) it does not answer:
// it names it and exits 3, so the caller stops the run there.
// Usage: node gate-wrapper.mjs <waiting.json>
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The ruling the fixed approver gives a gate, citing what the runner said of it. */
export const ruling = (item) =>
  `Approved by the Benchmark's fixed approver (container run): ${item.reason}`.replace(/\s+/g, ' ').trim();

/**
 * What the wrapper does with a waiting.json: the gates it rules (argv with the ruling added, and cwd), and the items it
 * leaves to the caller, with why. Pure: nothing is run.
 */
export function planRulings(waiting) {
  const rule = [];
  const leave = [];
  for (const item of waiting?.items ?? []) {
    if (item.kind !== 'gate')
      leave.push({
        id: item.id,
        kind: item.kind,
        why: `a ${item.kind} notice: the fixed approver rules gates only`,
      });
    else if (!item.verified)
      leave.push({ id: item.id, kind: item.kind, why: 'not signed by the runner (verified: false)' });
    else if (
      !Array.isArray(item.argv) ||
      item.argv[1] !== 'scripts/runner/gate.mjs' ||
      !item.argv.includes('--container') ||
      typeof item.cwd !== 'string'
    ) {
      leave.push({ id: item.id, kind: item.kind, why: 'no gate.mjs --container command to rule it with' });
    } else rule.push({ id: item.id, cwd: item.cwd, argv: [...item.argv, ruling(item)] });
  }
  return { rule, leave };
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: gate-wrapper.mjs <waiting.json>');
    process.exit(2);
  }
  const { rule, leave } = planRulings(JSON.parse(readFileSync(file, 'utf8')));
  for (const r of rule) {
    console.log(`wrapper: ruling ${r.id}: ${r.argv.map((a) => JSON.stringify(a)).join(' ')} (in ${r.cwd})`);
    const run = spawnSync(r.argv[0], r.argv.slice(1), { cwd: r.cwd, stdio: 'inherit' });
    if (run.status !== 0) {
      console.error(`wrapper: ${r.id} was not ruled (exit ${run.status})`);
      process.exit(1);
    }
  }
  for (const l of leave) console.error(`wrapper: left to the caller: ${l.id} (${l.kind}): ${l.why}`);
  process.exit(leave.length ? 3 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
