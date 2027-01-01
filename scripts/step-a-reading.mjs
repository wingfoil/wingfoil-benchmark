#!/usr/bin/env node
// Step A read from what was already run (task-137, dl-021 step A): how each wingfoil run went through WingFoil's
// workflow cycle, read from its transcripts, and the hypotheses H1, H2 and H8 restated on the engine, read from the
// executions' aggregates. It writes nothing under results/, runs no agent and spends nothing.
//
// The cycle, per run: the requests (steps), the `wingfoil` commands of each kind (every sub-command of a chained
// shell command counts; a loop counts once), the workflow instances started, the finalizes, the sessions that ended
// asking for an approval with "Please approve", the approver's replies (run.json), and the agent's `wingfoil memory
// approve` commands (a loop over several documents counts once): after "Approved. Proceed.", after another reply (a
// question's, a scenario approver's), or in a session no reply in its step preceded.
//
// The ratios, per execution, scenario and model: wingfoil ÷ baseline in cost (H1) and turns (H2), wingfoil ÷
// baseline-docs in cost (H8), the means of each group's runs, and the comparison as every page reports it (REQ-RES-03
// as amended in 1.49: better or worse only beyond the variance).
//
//   node scripts/step-a-reading.mjs <results-dir> <execution-or-dry-run>… > reading.json
//   node scripts/step-a-reading.mjs --markdown <results-dir> <execution-or-dry-run>…
//
// An execution is `<campaign-id>/<n>`, a dry run `dry-runs/<n>`. The transcripts are git-ignored: the results
// directory must be a checkout that holds them.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

/**
 * @typedef {import('../src/results/aggregate.js').Group} Group
 * @typedef {{ type?: string, text?: unknown, input?: { command?: unknown } }} Block
 * @typedef {{ type?: string, command?: unknown, text?: unknown }} Item
 * @typedef {{ type?: string, subtype?: string, result?: unknown, message?: { content?: Block[] }, item?: Item }} TranscriptEvent
 * @typedef {{
 *   scenario: string, version: string, model: string, repetition: number, approver_policy: unknown, arm_digest: unknown,
 *   interventions?: { step?: number, reply?: unknown }[], steps?: { n: number }[],
 *   agent?: { name?: string, version?: string }, harness?: { commit?: unknown },
 * }} StoredRunRecord
 * @typedef {ReturnType<typeof runCycle>} RunCycle
 * @typedef {ReturnType<typeof ratios>} Ratios
 * @typedef {ReturnType<typeof reading>} Reading
 */

// The built module is loaded when the script runs, not when it is type-checked: dist/ may not exist then, so the
// types come from src/.
/** @type {typeof import('../src/results/compare.js')} */
const { compare, reported } = await import(new URL('../dist/results/compare.js', import.meta.url).href);

/** Every `wingfoil <group> <verb>` of a shell command, in order. */
const WINGFOIL =
  /(?:^|[\s;&|('"])wingfoil\s+(?:--\S+\s+\S+\s+)*(workflow|memory|directives)\s+([a-z][a-z-]*)/g;

/** The verbs the cycle counts, in the order the tables print them. */
export const VERBS = [
  'workflow status',
  'workflow next',
  'workflow start',
  'workflow finalize',
  'memory add',
  'memory submit',
  'memory approve',
  'directives list',
];

/**
 * The `wingfoil` verbs of one shell command.
 * @param {unknown} command
 */
export function verbsOf(command) {
  return [...String(command ?? '').matchAll(WINGFOIL)].map((m) => `${m[1]} ${m[2]}`);
}

const ASKS = /\bplease approve\b/i;
const APPROVED = 'Approved. Proceed.';

/**
 * @param {string} path
 * @returns {TranscriptEvent[]}
 */
function events(path) {
  /** @type {TranscriptEvent[]} */
  const out = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (line.trim() === '') continue;
    try {
      out.push(/** @type {TranscriptEvent} */ (JSON.parse(line)));
    } catch {
      // A partial last line of a killed session: nothing to read.
    }
  }
  return out;
}

/**
 * One step's sessions, from its transcript (Claude Code's stream-json or Codex's events): each session's `wingfoil`
 * verbs and whether its last message asks for an approval.
 * @param {readonly TranscriptEvent[]} list
 */
export function stepSessions(list) {
  /** @typedef {{ verbs: string[], last: string }} Session */
  /** @type {Session[]} */
  const sessions = [];
  /** @type {Session | undefined} */
  let current;
  const open = () => {
    /** @type {Session} */
    const session = { verbs: [], last: '' };
    sessions.push(session);
    return session;
  };
  for (const event of list) {
    if ((event.type === 'system' && event.subtype === 'init') || event.type === 'thread.started') {
      current = open();
      continue;
    }
    if (current === undefined) current = open();
    if (event.type === 'assistant') {
      for (const block of event.message?.content ?? []) {
        if (block.type === 'tool_use' && typeof block.input?.command === 'string')
          current.verbs.push(...verbsOf(block.input.command));
        else if (block.type === 'text' && typeof block.text === 'string') current.last = block.text;
      }
    } else if (event.type === 'result' && typeof event.result === 'string') {
      current.last = event.result;
    } else if (event.type === 'item.completed') {
      const item = event.item ?? {};
      if (item.type === 'command_execution') current.verbs.push(...verbsOf(item.command));
      else if (item.type === 'agent_message' && typeof item.text === 'string') current.last = item.text;
    }
  }
  return sessions.map((s) => ({ verbs: s.verbs, asks: ASKS.test(s.last) }));
}

/**
 * @param {string} dir
 * @returns {Generator<string, void, undefined>}
 */
function* runDirs(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    if (existsSync(join(path, 'run.json'))) yield path;
    else yield* runDirs(path);
  }
}

/**
 * One wingfoil run's cycle, summed over its steps.
 * @param {string} dir
 */
export function runCycle(dir) {
  const run = /** @type {StoredRunRecord} */ (JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')));
  const replies = Array.isArray(run.interventions) ? run.interventions : [];
  const counts = Object.fromEntries(VERBS.map((verb) => [verb, 0]));
  const cycle = {
    steps: 0,
    asked: 0,
    replies: replies.length,
    approvedOnApproval: 0,
    approvedOnOtherReply: 0,
    approvedWithoutReply: 0,
  };
  for (const step of run.steps ?? []) {
    const file = join(dir, 'steps', String(step.n).padStart(2, '0'), 'transcript.jsonl');
    if (!existsSync(file)) continue;
    cycle.steps += 1;
    const stepReplies = replies.filter((r) => r.step === step.n).map((r) => String(r.reply ?? ''));
    stepSessions(events(file)).forEach((session, index) => {
      if (session.asks) cycle.asked += 1;
      for (const verb of session.verbs) {
        const seen = counts[verb];
        if (seen !== undefined) counts[verb] = seen + 1;
        // A resumed session (index > 0) follows the step's reply number index - 1; the first one had none in this
        // step. An approval counts as given only by "Approved. Proceed." (the arm's manual).
        if (verb === 'memory approve') {
          if (index === 0) cycle.approvedWithoutReply += 1;
          else if (stepReplies[index - 1]?.startsWith(APPROVED)) cycle.approvedOnApproval += 1;
          else cycle.approvedOnOtherReply += 1;
        }
      }
    });
  }
  return {
    scenario: `${run.scenario}@${run.version}`,
    model: run.model,
    repetition: run.repetition,
    agent: `${run.agent?.name ?? '?'} ${run.agent?.version ?? '?'}`,
    approver_policy: run.approver_policy,
    arm_digest: run.arm_digest,
    ...cycle,
    replies_text: [...new Set(replies.map((r) => r.reply))].sort(),
    verbs: counts,
  };
}

/**
 * Every wingfoil run of an execution or a dry run, with a transcript.
 * @param {string} resultsDir
 * @param {string} source
 */
export function cycles(resultsDir, source) {
  /** @type {(RunCycle & { source: string })[]} */
  const out = [];
  for (const dir of runDirs(join(resultsDir, source, 'runs'))) {
    if (!dir.split('/').includes('wingfoil')) continue;
    const cycle = runCycle(dir);
    if (cycle.steps > 0) out.push({ source, ...cycle });
  }
  return out;
}

/** @param {readonly number[]} values */
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
/**
 * @param {number} a
 * @param {number} b
 */
const ratio = (a, b) => (b === 0 ? null : Math.round((a / b) * 100) / 100);

/**
 * An execution's groups, its slices' included, keyed by scenario, model and arm.
 * @param {string} resultsDir
 * @param {string} execution
 */
function groupsOf(resultsDir, execution) {
  const aggregate = /** @type {{ groups?: Group[], slices?: Group[] }} */ (
    JSON.parse(readFileSync(join(resultsDir, execution, 'aggregate.json'), 'utf8'))
  );
  /** @type {Map<string, Group>} */
  const groups = new Map();
  for (const group of [...(aggregate.groups ?? []), ...(aggregate.slices ?? [])])
    groups.set(`${group.scenario}@${group.version}|${group.model}|${group.arm}`, group);
  return groups;
}

/**
 * @param {Group} group
 * @param {'cost_eur' | 'turns'} metric
 */
function side(group, metric) {
  const figures = group.metrics.cost[metric];
  return { runs: figures.runs, values: figures.values };
}

/**
 * wingfoil against `other` on one cost metric: the means' ratio and the comparison as pages report it.
 * @param {Group} wingfoil
 * @param {Group} other
 * @param {'cost_eur' | 'turns'} metric
 */
function against(wingfoil, other, metric) {
  const base = side(other, metric);
  const arm = side(wingfoil, metric);
  return {
    ratio: ratio(mean(arm.values), mean(base.values)),
    n: `${arm.values.length}/${base.values.length}`,
    reported: reported(compare('lower', base, arm)),
  };
}

/**
 * The ratios of an execution's wingfoil groups: H1 (cost, baseline), H2 (turns, baseline), H8 (cost, docs).
 * @param {string} resultsDir
 * @param {string} execution
 */
export function ratios(resultsDir, execution) {
  const groups = groupsOf(resultsDir, execution);
  /** @type {{ execution: string, scenario: string, model: string, h1: ReturnType<typeof against> | null, h2: ReturnType<typeof against> | null, h8: ReturnType<typeof against> | null }[]} */
  const out = [];
  for (const [key, group] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (group.arm !== 'wingfoil') continue;
    const [scenario, model] = key.split('|');
    if (scenario === undefined || model === undefined)
      throw new Error(`the group key "${key}" is not <scenario>@<version>|<model>|<arm>`);
    const baseline = groups.get(`${scenario}|${model}|baseline`);
    const docs = groups.get(`${scenario}|${model}|baseline-docs`);
    out.push({
      execution,
      scenario,
      model,
      h1: baseline === undefined ? null : against(group, baseline, 'cost_eur'),
      h2: baseline === undefined ? null : against(group, baseline, 'turns'),
      h8: docs === undefined ? null : against(group, docs, 'cost_eur'),
    });
  }
  return out;
}

/**
 * H8's reading (v0.1.md §11): the mean of the per-scenario ratios over S1, S2, S3 and S8, per execution and model.
 * @param {Ratios} rows
 */
export function h8Means(rows) {
  /** @type {Map<string, number[]>} */
  const out = new Map();
  for (const r of rows) {
    if (r.h8 === null || r.h8.ratio === null || !/^S(1|2|3|8)@/.test(r.scenario)) continue;
    const key = `${r.execution}|${r.model}`;
    let ratiosOfKey = out.get(key);
    if (ratiosOfKey === undefined) {
      ratiosOfKey = [];
      out.set(key, ratiosOfKey);
    }
    ratiosOfKey.push(r.h8.ratio);
  }
  return [...out.entries()].map(([key, values]) => {
    const [execution, model] = key.split('|');
    return { execution, model, scenarios: values.length, mean: Math.round(mean(values) * 100) / 100, values };
  });
}

/**
 * What an execution pins that a reading across two executions must state: from its campaign file, and the WingFoil
 * commit its first wingfoil run installed (`run.json`'s `harness`).
 * @param {string} resultsDir
 * @param {string} execution
 */
export function pins(resultsDir, execution) {
  const campaign = parse(readFileSync(join(resultsDir, execution, 'campaign.yaml'), 'utf8'));
  /** @type {unknown} */
  let commit = null;
  for (const dir of runDirs(join(resultsDir, execution, 'runs'))) {
    if (!dir.split('/').includes('wingfoil')) continue;
    commit =
      /** @type {StoredRunRecord} */ (JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'))).harness
        ?.commit ?? null;
    break;
  }
  return {
    execution,
    approver_policy: campaign.approver_policy ?? null,
    wingfoil: campaign.harnesses?.wingfoil?.version ?? null,
    wingfoil_commit: commit === null ? null : String(commit).slice(0, 12),
    wingfoil_digest: campaign.arm_digests?.wingfoil ?? null,
    agent: `${campaign.agent?.name ?? '?'} ${campaign.agent?.version ?? '?'}`,
  };
}

/**
 * The reading of every source: the cycles of all, and the ratios and pins of the executions.
 * @param {string} resultsDir
 * @param {string[]} sources
 */
export function reading(resultsDir, sources) {
  const executions = sources.filter((source) => !source.startsWith('dry-runs/'));
  return {
    cycles: sources.flatMap((source) => cycles(resultsDir, source)),
    ratios: executions.flatMap((execution) => ratios(resultsDir, execution)),
    h8: h8Means(executions.flatMap((execution) => ratios(resultsDir, execution))),
    pins: executions.map((execution) => pins(resultsDir, execution)),
  };
}

/** @param {ReturnType<typeof against> | null} r */
const cell = (r) => (r === null ? '—' : `${r.ratio}× (${r.n}, ${r.reported})`);

/**
 * One verb's count of a run's cycle: every verb of VERBS has one.
 * @param {RunCycle} cycle
 * @param {string} verb
 */
function countOf(cycle, verb) {
  const count = cycle.verbs[verb];
  if (count === undefined) throw new Error(`the cycle of ${cycle.scenario} counts no "${verb}"`);
  return count;
}

/**
 * The reading as Markdown tables: the cycle's means per source, scenario and model; the ratios; the pins.
 * @param {Reading} result
 */
export function markdown(result) {
  /** @type {string[]} */
  const lines = [];
  lines.push('**The cycle per wingfoil run** (means over the runs of each source, scenario and model)', '');
  lines.push(
    '| Source | Scenario | Model | Runs | Requests | `workflow start` | `finalize` | `next` | `status` | ' +
      'Asked "Please approve" | Replies | `memory approve` commands after "Approved. Proceed." | ' +
      'after another reply | with no reply in the step |',
  );
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  /** @type {Map<string, Reading['cycles']>} */
  const groups = new Map();
  for (const c of result.cycles) {
    const key = `${c.source}|${c.scenario}|${c.model}`;
    let list = groups.get(key);
    if (list === undefined) {
      list = [];
      groups.set(key, list);
    }
    list.push(c);
  }
  /**
   * @param {Reading['cycles']} list
   * @param {(c: Reading['cycles'][number]) => number} pick
   */
  const m = (list, pick) => Math.round(mean(list.map(pick)) * 10) / 10;
  for (const [key, list] of groups) {
    const [source, scenario, model] = key.split('|');
    lines.push(
      `| ${source} | ${scenario} | ${model} | ${list.length} | ${m(list, (c) => c.steps)} | ` +
        `${m(list, (c) => countOf(c, 'workflow start'))} | ${m(list, (c) => countOf(c, 'workflow finalize'))} | ` +
        `${m(list, (c) => countOf(c, 'workflow next'))} | ${m(list, (c) => countOf(c, 'workflow status'))} | ` +
        `${m(list, (c) => c.asked)} | ${m(list, (c) => c.replies)} | ${m(list, (c) => c.approvedOnApproval)} | ` +
        `${m(list, (c) => c.approvedOnOtherReply)} | ${m(list, (c) => c.approvedWithoutReply)} |`,
    );
  }
  lines.push(
    '',
    '**H1, H2 and H8 on the engine** (wingfoil ÷ its comparison; n wingfoil/other; as pages report it)',
    '',
  );
  lines.push(
    '| Execution | Scenario | Model | H1 cost ÷ baseline | H2 turns ÷ baseline | H8 cost ÷ baseline-docs |',
  );
  lines.push('|---|---|---|---|---|---|');
  for (const r of result.ratios)
    lines.push(
      `| ${r.execution} | ${r.scenario} | ${r.model} | ${cell(r.h1)} | ${cell(r.h2)} | ${cell(r.h8)} |`,
    );
  lines.push(
    '',
    "**H8's mean** (wingfoil ÷ baseline-docs in cost, the mean of S1, S2, S3 and S8's ratios)",
    '',
  );
  lines.push('| Execution | Model | Scenarios | Mean | Per scenario |');
  lines.push('|---|---|---|---|---|');
  for (const h of result.h8)
    lines.push(`| ${h.execution} | ${h.model} | ${h.scenarios} | ${h.mean}× | ${h.values.join(', ')} |`);
  lines.push('', '**What each execution pins**', '');
  lines.push('| Execution | Approver policy | WingFoil | WingFoil commit | wingfoil arm digest | Agent |');
  lines.push('|---|---|---|---|---|---|');
  for (const p of result.pins)
    lines.push(
      `| ${p.execution} | ${p.approver_policy} | ${p.wingfoil} | ${p.wingfoil_commit} | ${p.wingfoil_digest} | ${p.agent} |`,
    );
  return `${lines.join('\n')}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const md = args[0] === '--markdown';
  const [resultsDir, ...sources] = md ? args.slice(1) : args;
  if (resultsDir === undefined || sources.length === 0) {
    process.stderr.write('usage: step-a-reading.mjs [--markdown] <results-dir> <execution-or-dry-run>…\n');
    process.exit(2);
  }
  const result = reading(resultsDir, sources);
  process.stdout.write(md ? markdown(result) : `${JSON.stringify(result, null, 2)}\n`);
}
