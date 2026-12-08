#!/usr/bin/env node
/* global process, console */
// task-173 (from task-172's spike; R2, T1, T12), task-191 (bug-063): the thin wrapper that answers the external runner
// as the Benchmark's fixed approver. It reads the waiting.json a container run leaves in its --record-dir (exit 12),
// and rules each item with the command the runner itself hands out (gate.mjs --container …, its argv and cwd: never
// shell text), adding the ruling as one more argument. It approves every gate, as the fixed approver approves every
// request it is asked to approve in a step-A run, and it answers a decision with the question reply of the campaign's
// approver policy, which its caller gives it, as many times as the caller's allowance has room. Anything else (a block,
// an element notice, a notice the runner did not sign, a decision past the allowance) it does not answer: it names it
// and exits 3, so the caller stops the run there.
// Usage: node gate-wrapper.mjs <waiting.json> [<question reply> <interventions left>]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const USAGE = 'usage: gate-wrapper.mjs <waiting.json> [<question reply> <interventions left>]';

/** The ruling the fixed approver gives a gate, citing what the runner said of it. */
export const ruling = (item) =>
  `Approved by the Benchmark's fixed approver (container run): ${item.reason}`.replace(/\s+/g, ' ').trim();

/** Why the item cannot be ruled, whatever there is to rule it with; nothing when it can. */
function refusal(item) {
  if (item.kind !== 'gate' && item.kind !== 'decision')
    return `a ${item.kind} notice: the fixed approver rules gates and decisions only`;
  if (!item.verified) return 'not signed by the runner (verified: false)';
  if (
    !Array.isArray(item.argv) ||
    item.argv[1] !== 'scripts/runner/gate.mjs' ||
    !item.argv.includes('--container') ||
    typeof item.cwd !== 'string'
  )
    return 'no gate.mjs --container command to rule it with';
  return undefined;
}

/**
 * What the wrapper does with a waiting.json: the items it rules (argv with the ruling added, and cwd), and those it
 * leaves to the caller, with why. `approver` holds the question reply and how many more interventions the request has
 * room for: a gate is always ruled and takes one, a decision is ruled only while one is left. Pure: nothing is run.
 */
export function planRulings(waiting, approver) {
  const rule = [];
  const leave = [];
  let left = approver?.left ?? 0;
  for (const item of waiting?.items ?? []) {
    let why = refusal(item);
    if (why === undefined && item.kind === 'decision') {
      if (!approver) why = 'no reply was given to answer it with';
      else if (left <= 0) why = 'past the intervention cap of the request';
    }
    if (why !== undefined) {
      leave.push({ id: item.id, kind: item.kind, why });
      continue;
    }
    // Approved, never --reject: a decision's reply tells the step to choose and go on.
    const reply = item.kind === 'decision' ? approver.question : ruling(item);
    rule.push({ id: item.id, kind: item.kind, cwd: item.cwd, argv: [...item.argv, reply] });
    left -= 1;
  }
  return { rule, leave };
}

function main() {
  const [file, question, left] = process.argv.slice(2);
  // The reply and the allowance come together, or neither does.
  if (!file || (question !== undefined && (question.trim() === '' || !/^\d+$/.test(left ?? '')))) {
    console.error(USAGE);
    process.exit(2);
  }
  const approver = question === undefined ? undefined : { question, left: Number(left) };
  const { rule, leave } = planRulings(JSON.parse(readFileSync(file, 'utf8')), approver);
  for (const r of rule) {
    const command = r.argv.map((a) => JSON.stringify(a)).join(' ');
    console.log(`wrapper: ruling ${r.id} (${r.kind}): ${command} (in ${r.cwd})`);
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
