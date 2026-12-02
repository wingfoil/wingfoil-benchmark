import { parse, stringify } from 'yaml';

import { TOOLS, type Base, type Kind, type Tool } from './version.js';

/**
 * What the watch prepares for one newer release (task-176, dl-034): the files of its branch, as text. Pure: the
 * base campaign and `package.json` come in as text read from main, nothing is read or written here.
 *
 * Every draft is built from the base campaign of its tool (`TOOLS[].base`) and from one {@link Selection} of arms and
 * scenarios, which the dry-run profile, the upper bounds, the campaign file and the printed commands all read.
 */

export interface PlanInput {
  tool: Tool;
  kind: Exclude<Kind, 'none'>;
  pinned: string;
  latest: string;
  /** The tag range's log, read by the caller. */
  changelog: string;
  date: string;
  /** The tool's base (`TOOLS[].base`) and its files' text, read from main. */
  base: Base;
  preset: string;
  overrides?: string;
  /** package.json */
  packageJson: string;
}

export interface Plan {
  branch: string;
  files: Map<string, string>;
  /** What the approver's consent runs: nothing here starts it. */
  commands: string[];
  selection: Selection;
  bounds: { dry: number; campaign: number };
}

export type CampaignShape = 'full' | 'partial' | 'none';

/** The arms and scenarios a shape runs: one selection per release, whatever file or number reads it. */
export interface Selection {
  arms: string[];
  scenarios: { id: string; version: string }[];
}

/** The campaign a release calls for (the approver's answers, N-054). */
export function campaignShape(tool: Tool, kind: Exclude<Kind, 'none'>): CampaignShape {
  if (tool === 'wingfoil') return kind === 'major' ? 'full' : 'partial';
  return kind === 'major' ? 'full' : 'none';
}

/** A partial campaign: WingFoil's two arms, their docs controls, the baseline as reference. */
export const PARTIAL_ARMS = [
  'wingfoil',
  'wingfoil-configured',
  'baseline-docs',
  'baseline-docs-configured',
  'baseline',
] as const;
export const PARTIAL_SCENARIOS = ['S1', 'S2'] as const;

interface Pin {
  tool: string;
  version: string;
}

/** A base campaign as resolved (dl-022): the preset with the tool's overriding file laid over it. */
export interface Resolved {
  harnesses: Record<string, Pin>;
  scenarios: { id: string; version: string }[];
  arms: string[];
  agent: { name: string; version: string; effort: Record<string, string> };
  models: { default: string; slices?: { scenarios: string[]; arms: string[]; repetitions: number }[] };
  repetitions: Record<string, number>;
  approver_policy: string;
  caps: { step_time_s: number; step_tokens: number; run_cost_eur: number };
  currency: unknown;
  arm_digests: Record<string, string>;
  budget?: unknown;
  fail_fast?: unknown;
  review_loop?: { agent: { name: string; version: string }; caps: { session_cost_eur: number } };
}

function isMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** dl-022's merge: maps by key at every level, the file winning; a list replaced whole. */
function merge(preset: unknown, file: unknown): unknown {
  if (!isMap(preset) || !isMap(file)) return file;
  const merged: Record<string, unknown> = { ...preset };
  for (const [key, value] of Object.entries(file))
    merged[key] = key in preset ? merge(preset[key], value) : value;
  return merged;
}

function parseMap(text: string): Record<string, unknown> {
  const value: unknown = parse(text);
  if (!isMap(value)) throw new Error('release-watch: a base campaign file is not a map');
  return value;
}

/** The fields of the tool's own campaign file, less `extends`: what it writes over its preset. */
function ownFields(overrides: string | undefined): Record<string, unknown> {
  if (overrides === undefined) return {};
  const own = parseMap(overrides);
  delete own.extends;
  return own;
}

/** The base campaign: the preset (less its description) with the overriding campaign file over it. */
export function resolveBase(preset: string, overrides?: string): Resolved {
  const pins = parseMap(preset);
  delete pins.description;
  return merge(pins, ownFields(overrides)) as unknown as Resolved;
}

const WINGFOIL_LINE = /npm:wingfoil@(\d+\.\d+\.\d+)/;

/** The pins now on main, read through `readMain` (a file of the repository, as main holds it). */
export function readPins(readMain: (path: string) => string): Record<Tool, string> {
  const pins = {} as Record<Tool, string>;
  for (const { tool, base } of TOOLS) {
    pins[tool] =
      tool === 'wingfoil'
        ? (WINGFOIL_LINE.exec(readMain('package.json'))?.[1] ?? '0.0.0')
        : resolveBase(
            readMain(`campaigns/${base.preset}`),
            base.overrides === undefined ? undefined : readMain(`campaigns/${base.overrides}`),
          ).agent.version;
  }
  return pins;
}

/** The one selection a shape runs, from the base campaign. */
export function selectionFor(shape: CampaignShape, base: Resolved): Selection {
  const version = (id: string) => base.scenarios.find((s) => s.id === id)?.version;
  const scenarioOf = (id: string) => ({ id, version: version(id) ?? base.scenarios[0]?.version ?? '1.0' });
  if (shape === 'full') return { arms: [...base.arms], scenarios: base.scenarios.map((s) => ({ ...s })) };
  if (shape === 'partial') {
    return {
      arms: PARTIAL_ARMS.filter((arm) => base.arms.includes(arm)),
      scenarios: PARTIAL_SCENARIOS.filter((id) => version(id) !== undefined).map(scenarioOf),
    };
  }
  // An agent's minor: one dry run, the plain agent on the first scenario.
  return {
    arms: base.arms.includes('baseline') ? ['baseline'] : base.arms.slice(0, 1),
    scenarios: [scenarioOf('S1')],
  };
}

/** The dry runs' and the campaign's upper bounds in EUR, from the caps alone (the estimate path prices them later). */
export function upperBounds(
  base: Resolved,
  shape: CampaignShape,
  selection: Selection,
): { dry: number; campaign: number } {
  const loop = shape === 'full' ? (base.review_loop?.caps.session_cost_eur ?? 0) : 0;
  const perRun = base.caps.run_cost_eur + loop;
  const ids = selection.scenarios.map((s) => s.id);
  const reps = ids.reduce((sum, id) => sum + (base.repetitions[id] ?? 1), 0);
  const slices =
    shape === 'full'
      ? (base.models.slices ?? []).reduce(
          (sum, s) =>
            sum +
            s.scenarios.filter((id) => ids.includes(id)).length *
              s.arms.filter((arm) => selection.arms.includes(arm)).length *
              s.repetitions,
          0,
        )
      : 0;
  return {
    dry: selection.arms.length * ids.length * perRun,
    campaign: (selection.arms.length * reps + slices) * perRun,
  };
}

/** The pinned copies of the base's harnesses and agent with the new release in place. */
function pinned(base: Resolved, input: PlanInput): Pick<Resolved, 'harnesses' | 'agent'> {
  const harnesses = structuredClone(base.harnesses);
  const agent = structuredClone(base.agent);
  if (input.tool === 'wingfoil') {
    const wingfoil = harnesses.wingfoil;
    if (wingfoil !== undefined) wingfoil.version = `v${input.latest}`;
  } else {
    agent.name = input.tool;
    agent.version = input.latest;
  }
  return { harnesses, agent };
}

/**
 * The harnesses the selection runs, by their name or as a configured or step-of arm's base, which such an arm's name
 * starts with (`<base>-…`). The core's `readsHarnessEntryByName`, restated: this module imports none (REQ-ARC-02).
 */
export function harnessesOf(harnesses: Record<string, Pin>, arms: string[]): Record<string, Pin> {
  return Object.fromEntries(
    Object.entries(harnesses).filter(([key]) => arms.some((arm) => arm === key || arm.startsWith(`${key}-`))),
  );
}

function digestsOf(base: Resolved, arms: string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(base.arm_digests).filter(([arm]) => arms.includes(arm)));
}

function dryRunProfile(base: Resolved, input: PlanInput, selection: Selection, from: string): string {
  const { harnesses, agent } = pinned(base, input);
  const header =
    `# DRAFT, never landed (task-176, dl-034): the dry-run profile for ${input.tool} ${input.latest}, from ${from}.\n` +
    "# The arm digests are the base's: a changed arm changes its digest, and the approver's dry run measures it.\n" +
    '# Nothing runs from this file until the approver consents to spending.\n';
  return (
    header +
    yamlText({
      harnesses: harnessesOf(harnesses, selection.arms),
      agent,
      models: { default: base.models.default },
      approver_policy: base.approver_policy,
      caps: base.caps,
      currency: base.currency,
      arm_digests: digestsOf(base, selection.arms),
    })
  );
}

function campaignFile(
  base: Resolved,
  input: PlanInput,
  shape: 'full' | 'partial',
  selection: Selection,
  from: string,
): string {
  const { harnesses, agent } = pinned(base, input);
  const header =
    `# DRAFT, never landed (task-176, dl-034): the ${shape} campaign for ${input.tool} ${input.latest}, from ${from}.\n` +
    "# It spends nothing until the approver's consent and the campaign element (REQ-CLI-03); `bench campaign\n" +
    '# estimate` prices it.\n';
  if (shape === 'full') {
    // The tool's own campaign file (the Codex baseline) over its preset, with the new pin; the Claude reference is
    // its own preset, so its draft names only what moves.
    const own = ownFields(input.overrides);
    const body: Record<string, unknown> = { extends: input.base.preset, ...own };
    if (input.tool === 'wingfoil') body.harnesses = { wingfoil: harnesses.wingfoil };
    else {
      body.agent = { ...(isMap(own.agent) ? own.agent : {}), name: agent.name, version: agent.version };
      if (base.review_loop !== undefined)
        body.review_loop = { agent: { name: agent.name, version: agent.version } };
    }
    return header + yamlText(body);
  }
  // Maps merge by key and a list is replaced whole, so a campaign that narrows the scenarios extends the preset that
  // sets none (dl-022, REQ-FMT-01); the base's pins are written out.
  const ids = selection.scenarios.map((s) => s.id);
  const body = {
    extends: 'presets/repetitions.yaml',
    harnesses: harnessesOf(harnesses, selection.arms),
    scenarios: selection.scenarios,
    arms: selection.arms,
    agent,
    models: { default: base.models.default },
    repetitions: Object.fromEntries(ids.map((id) => [id, base.repetitions[id] ?? 1])),
    approver_policy: base.approver_policy,
    caps: base.caps,
    ...(base.budget === undefined ? {} : { budget: base.budget }),
    ...(base.fail_fast === undefined ? {} : { fail_fast: base.fail_fast }),
    currency: base.currency,
    arm_digests: digestsOf(base, selection.arms),
  };
  return header + yamlText(body);
}

/** YAML as the repository's Prettier writes it (single quotes, no folding), so `prettier --check` passes a draft. */
function yamlText(value: unknown): string {
  return stringify(value, { singleQuote: true, lineWidth: 0 });
}

/** The width pre-review holds a Markdown line to (scripts/markdown-gate.mjs). */
const PROSE_WIDTH = 120;

/**
 * The record's lines with every prose line wrapped within PROSE_WIDTH at a space, a list item's continuation indented
 * under its text. Fenced lines (the changelog, verbatim) and tables stay as they are.
 */
export function wrapProse(lines: readonly string[]): string[] {
  const out: string[] = [];
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence || line.startsWith('|') || [...line].length <= PROSE_WIDTH) {
      out.push(line);
      continue;
    }
    const indent = line.startsWith('- ') ? '  ' : '';
    let current = '';
    for (const word of line.split(' ')) {
      if (current !== '' && [...current].length + 1 + [...word].length > PROSE_WIDTH) {
        out.push(current);
        current = indent + word;
      } else current = current === '' ? word : `${current} ${word}`;
    }
    out.push(current);
  }
  return out;
}

function record(
  input: PlanInput,
  shape: CampaignShape,
  selection: Selection,
  stem: string,
  moved: string[],
  bounds: { dry: number; campaign: number },
): string {
  const tag = `v${input.latest}`;
  const ids = selection.scenarios.map((s) => s.id).join(', ');
  const lines = [
    `# Release watch: ${input.tool} ${input.latest}`,
    '',
    `**Date:** ${input.date} · **Pinned:** ${input.pinned} · **Latest:** ${input.latest} · **Kind:** ${input.kind}`,
    '',
    'Prepared by `scripts/release-watch.mjs` (task-176, dl-034) on a branch cut from main, never on main. Nothing was spent and no agent session started.',
    '',
    '## Changelog read',
    '',
    `Range \`v${input.pinned}..${tag}\` (the clone's tags and the registry's versions):`,
    '',
    '```',
    input.changelog.trim(),
    '```',
    '',
    '## Moved on this branch',
    '',
    ...moved.map((file) => `- \`${file}\``),
    '',
    '## Not moved, and why (dl-034 point 5)',
    '',
  ];
  if (input.tool === 'wingfoil') {
    lines.push(
      '- `package-lock.json`: moved by `npm install`, which needs the registry; run it, then `npx --no-install wingfoil --version`.',
      '- The `--dry-run` checks and the re-check list of the `wingfoil-cli` directive (task-152): they need the installed release.',
      '- The sync (`scripts/wingfoil-sync.mjs`): it reads the clone fetched at the tag.',
    );
  } else {
    lines.push('- `package.json` and the lockfile: this tool is not a dependency of the repository.');
  }
  lines.push(
    "- The arm digests: a digest is measured from the built arm; the drafts carry the base campaign's.",
    "- The admission entry, the arm's manual diff, the configurations to re-run (REQ-RUN-20) and the agent image: drafted at the next release's start, from the changelog above.",
    '- The profiles the configured arms read (`configuring/profile.yaml`): moved only when the configuring agent is re-run.',
    '',
    '## Campaign',
    '',
  );
  if (shape === 'none') {
    lines.push(
      `None: an agent's minor release yields dry runs and their upper bounds only (the approver, N-054): ${selection.arms.join(', ')} on ${ids}.`,
    );
  } else {
    lines.push(
      `${shape === 'full' ? 'Full' : 'Partial'}: ${selection.arms.join(', ')} on ${ids} (\`${stem}.yaml\`), built from the base campaign of ${input.tool}.`,
    );
  }
  lines.push(
    '',
    '## Upper bounds',
    '',
    `- Dry runs (one per arm and scenario of the selection above): **upper bound ${bounds.dry.toFixed(2)} EUR** (arms x scenarios x the run cap, review loop included for a full campaign that has one; on the default model).`,
    ...(shape === 'none'
      ? []
      : [
          `- Campaign: **upper bound ${bounds.campaign.toFixed(2)} EUR**, as above with the repetitions and the model slices.`,
        ]),
    '- `bench campaign estimate <file>` prices the draft; `node scripts/dry-run-reading.mjs` reads the dry runs after the approver runs them.',
  );
  return `${wrapProse(lines).join('\n')}\n`;
}

/** The branch, files and commands for one newer release. */
export function planRelease(input: PlanInput): Plan {
  const base = resolveBase(input.preset, input.overrides);
  const shape = campaignShape(input.tool, input.kind);
  const selection = selectionFor(shape, base);
  const bounds = upperBounds(base, shape, selection);
  // The loader wants a campaign file directly in `campaigns/`, beside `presets/`.
  const stem = `campaigns/release-watch-${input.tool}-${input.latest}`;
  const from = [input.base.preset, input.base.overrides].filter((f) => f !== undefined).join(' and ');
  const files = new Map<string, string>();
  const moved: string[] = [];
  if (input.tool === 'wingfoil') {
    files.set('package.json', input.packageJson.replace(WINGFOIL_LINE, `npm:wingfoil@${input.latest}`));
    moved.push('package.json');
  }
  files.set(`${stem}.dry-run.yaml`, dryRunProfile(base, input, selection, from));
  moved.push(`${stem}.dry-run.yaml`);
  const commands: string[] = [];
  if (shape === 'none') {
    for (const arm of selection.arms)
      for (const { id, version } of selection.scenarios)
        commands.push(`bench scenario dry-run ${id}@${version} --arm ${arm} --profile ${stem}.dry-run.yaml`);
  } else {
    files.set(`${stem}.yaml`, campaignFile(base, input, shape, selection, from));
    moved.push(`${stem}.yaml`);
    commands.push(`bench campaign estimate ${stem}.yaml`, `bench campaign run ${stem}.yaml --dry-run`);
  }
  const recordPath = `docs/release-watch/${input.tool}-${input.latest}.md`;
  moved.push(recordPath);
  files.set(recordPath, record(input, shape, selection, stem, moved, bounds));
  return { branch: `release-watch/${input.tool}-${input.latest}`, files, commands, selection, bounds };
}
