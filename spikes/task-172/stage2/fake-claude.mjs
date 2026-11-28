#!/usr/bin/env node
// task-172 stage 2: the scripted stand-in for `claude` that the external runner launches through its adapter, on the
// model of the Benchmark's own fake agent (src/agents/fake.ts): it runs the shell commands its script declares for the
// step it is given, and nothing else, then answers with a recorded session. No model is called.
//
// The script (FAKE_CLAUDE_SCRIPT, JSON): { "<step key>": { "commands": ["…"], "events": "<file>", "result": "RESULT: …" } }.
// The step key and the instance are read from the runner's bootstrap prompt (`Step: <key> (workflow …, instance …).`);
// each command runs with `sh -c` in the launch's folder, with FAKE_INSTANCE and FAKE_STEP set. The recorded session is
// one Claude Code `--output-format json` result object, its result line replaced by the script's.
// Every launch is appended to FAKE_CLAUDE_LOG (JSON lines): argv without the prompt, the folder, the step.
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--version')) {
  // The version the adapter was verified with (.wingfoil/agents/custom/claude-sonnet.yaml).
  console.log('2.1.322 (Claude Code)');
  process.exit(0);
}
const prompt = args[args.indexOf('-p') + 1] ?? '';
const at = /^Step: (\S+) \(workflow \S+, phase \S+, instance ([^)]+)\)\./m.exec(prompt);
const sessionId = args.includes('--session-id') ? args[args.indexOf('--session-id') + 1] : null;
const log = (entry) => {
  if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify(entry)}\n`);
};
const answer = (session) => process.stdout.write(`${JSON.stringify(session)}\n`);

const scriptFile = process.env.FAKE_CLAUDE_SCRIPT;
const script = JSON.parse(readFileSync(scriptFile, 'utf8'));
const entry = at ? script[at[1]] : undefined;
log({ at: new Date().toISOString(), cwd: process.cwd(), step: at?.[1] ?? null, instance: at?.[2] ?? null, scripted: Boolean(entry), argv: args.map((a) => (a === prompt ? '<prompt>' : a)) });
if (!entry) {
  // An unscripted step is an error, as in the Benchmark's fake: the runner must be heard, not answered.
  answer({ type: 'result', subtype: 'error', is_error: true, session_id: sessionId, result: `the fake has no script for ${at?.[1] ?? 'a prompt without a Step line'}` });
  process.exit(1);
}
for (const command of entry.commands ?? []) {
  const run = spawnSync('sh', ['-c', command], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, FAKE_INSTANCE: at[2], FAKE_STEP: at[1] } });
  // The commands' own output goes to stderr: stdout is the session the runner parses.
  if (run.status !== 0) {
    answer({ type: 'result', subtype: 'error', is_error: true, session_id: sessionId, result: `RESULT: blocked the scripted command failed (exit ${run.status}): ${command}` });
    process.exit(0);
  }
}
const session = JSON.parse(readFileSync(join(dirname(scriptFile), entry.events), 'utf8'));
answer({ ...session, session_id: sessionId ?? session.session_id, result: entry.result ?? 'RESULT: completed' });
