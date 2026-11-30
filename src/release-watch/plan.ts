import { parse, stringify } from 'yaml';

import type { Kind, Tool } from './version.js';

/**
 * What the watch prepares for one newer release (task-176, dl-034): the files of its branch, as text. Pure: the
 * preset and `package.json` come in as text, nothing is read or written here.
 */

export interface PlanInput {
  tool: Tool;
  kind: Exclude<Kind, 'none'>;
  pinned: string;
  latest: string;
  /** The tag range's log, read by the caller. */
  changelog: string;
  date: string;
  /** campaigns/presets/reference.yaml */
  reference: string;
  /** package.json */
  packageJson: string;
}

export interface Plan {
  branch: string;
  files: Map<string, string>;
  /** What the approver's consent runs: nothing here starts it. */
  commands: string[];
}

export type CampaignShape = 'full' | 'partial' | 'none';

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
export const FULL_SCENARIOS = ['S1', 'S2', 'S3', 'S8'] as const;

interface Reference {
  harnesses: Record<string, { tool: string; version: string }>;
  scenarios: { id: string; version: string }[];
  arms: string[];
  agent: { name: string; version: string; effort: Record<string, string> };
  models: unknown;
  repetitions: Record<string, number>;
  approver_policy: string;
  caps: { step_time_s: number; step_tokens: number; run_cost_eur: number };
  currency: unknown;
  arm_digests: Record<string, string>;
  review_loop?: { agent: { name: string; version: string }; caps: { session_cost_eur: number } };
}

const WINGFOIL_LINE = /npm:wingfoil@\d+\.\d+\.\d+/;

/** The dry runs' and the campaign's upper bounds in EUR, from the caps alone (the estimate path prices them later). */
export function upperBounds(
  ref: Reference,
  shape: Exclude<CampaignShape, 'none'>,
): { dry: number; campaign: number } {
  const arms = shape === 'full' ? ref.arms.length : PARTIAL_ARMS.length;
  const scenarios = shape === 'full' ? FULL_SCENARIOS : PARTIAL_SCENARIOS;
  const perRun =
    ref.caps.run_cost_eur + (shape === 'full' ? (ref.review_loop?.caps.session_cost_eur ?? 0) : 0);
  const reps = scenarios.reduce((sum, id) => sum + (ref.repetitions[id] ?? 1), 0);
  return { dry: arms * scenarios.length * perRun, campaign: arms * reps * perRun };
}

function dryRunProfile(ref: Reference, input: PlanInput, arms: readonly string[]): string {
  const harnesses = structuredClone(ref.harnesses);
  const agent = structuredClone(ref.agent);
  applyPin(harnesses, agent, input);
  const digests = Object.fromEntries(Object.entries(ref.arm_digests).filter(([arm]) => arms.includes(arm)));
  const header =
    `# DRAFT, never landed (task-176, dl-034): the dry-run profile for ${input.tool} ${input.latest}, from\n` +
    "# campaigns/presets/reference.yaml. The arm digests are the reference's: a changed arm changes its digest, and the\n" +
    "# approver's dry run measures it. Nothing runs from this file until the approver consents to spending.\n";
  return (
    header +
    stringify({
      harnesses,
      agent,
      models: ref.models,
      approver_policy: ref.approver_policy,
      caps: ref.caps,
      currency: ref.currency,
      arm_digests: digests,
    })
  );
}

function applyPin(
  harnesses: Record<string, { tool: string; version: string }>,
  agent: { name: string; version: string },
  input: PlanInput,
): void {
  if (input.tool === 'wingfoil') {
    const wingfoil = harnesses.wingfoil;
    if (wingfoil !== undefined) wingfoil.version = `v${input.latest}`;
  } else {
    agent.name = input.tool;
    agent.version = input.latest;
  }
}

function campaignFile(ref: Reference, input: PlanInput, shape: 'full' | 'partial'): string {
  const description = `${shape} campaign for ${input.tool} ${input.latest} (drafted by the release watch)`;
  const harnesses = structuredClone(ref.harnesses);
  const agent = structuredClone(ref.agent);
  applyPin(harnesses, agent, input);
  const header =
    `# DRAFT, never landed (task-176, dl-034): the ${shape} campaign for ${input.tool} ${input.latest}. It spends\n` +
    "# nothing until the approver's consent and the campaign element (REQ-CLI-03); `bench campaign estimate` prices it.\n";
  if (shape === 'full') {
    const body: Record<string, unknown> = { extends: 'presets/reference.yaml', description };
    if (input.tool === 'wingfoil') body.harnesses = { wingfoil: harnesses.wingfoil };
    else {
      body.agent = { name: agent.name, version: agent.version };
      if (ref.review_loop !== undefined && input.tool === 'claude-code')
        body.review_loop = { agent: { name: agent.name, version: agent.version } };
    }
    return header + stringify(body);
  }
  const digests = Object.fromEntries(
    Object.entries(ref.arm_digests).filter(([arm]) => PARTIAL_ARMS.includes(arm as never)),
  );
  const body = {
    extends: 'presets/harness-vs-docs.yaml',
    description,
    harnesses: { wingfoil: harnesses.wingfoil },
    scenarios: PARTIAL_SCENARIOS.map((id) => ({
      id,
      version: ref.scenarios.find((s) => s.id === id)?.version ?? '1.1',
    })),
    arms: [...PARTIAL_ARMS],
    approver_policy: ref.approver_policy,
    caps: ref.caps,
    repetitions: Object.fromEntries(PARTIAL_SCENARIOS.map((id) => [id, ref.repetitions[id] ?? 1])),
    arm_digests: digests,
  };
  return header + stringify(body);
}

function record(
  input: PlanInput,
  shape: CampaignShape,
  moved: string[],
  bounds: { dry: number; campaign: number } | undefined,
): string {
  const tag = `v${input.latest}`;
  const lines = [
    `# Release watch: ${input.tool} ${input.latest}`,
    '',
    `**Date:** ${input.date} · **Pinned:** ${input.pinned} · **Latest:** ${input.latest} · **Kind:** ${input.kind}`,
    '',
    'Prepared by `scripts/release-watch.mjs` (task-176, dl-034) on a branch, never on main. Nothing was spent and no agent session started.',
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
    "- The arm digests: a digest is measured from the built arm; the drafts carry the reference preset's.",
    "- The admission entry, the arm's manual diff, the configurations to re-run (REQ-RUN-20) and the agent image: drafted at the next release's start, from the changelog above.",
    '- The profiles the configured arms read (`configuring/profile.yaml`): moved only when the configuring agent is re-run.',
    '',
    '## Campaign',
    '',
  );
  if (shape === 'full') {
    lines.push(
      `Full: every arm of the reference preset on S1, S2, S3, S8 (\`campaigns/drafts/${input.tool}-${input.latest}.yaml\`), with the admission entry's draft for a new major.`,
    );
  } else if (shape === 'partial') {
    lines.push(
      `Partial: ${PARTIAL_ARMS.join(', ')} on ${PARTIAL_SCENARIOS.join(' and ')} (\`campaigns/drafts/${input.tool}-${input.latest}.yaml\`).`,
    );
  } else {
    lines.push(
      "None: an agent's minor release yields dry runs and their upper bounds only (the approver, N-054).",
    );
  }
  if (bounds !== undefined) {
    lines.push(
      '',
      '## Upper bounds',
      '',
      `- Dry runs (one per arm and scenario): **upper bound ${bounds.dry.toFixed(2)} EUR** (arms x scenarios x the run cap, review loop included for a full campaign; before model slices).`,
      ...(shape === 'none'
        ? []
        : [`- Campaign: **upper bound ${bounds.campaign.toFixed(2)} EUR**, as above with the repetitions.`]),
      '- `bench campaign estimate <file>` prices the draft; `node scripts/dry-run-reading.mjs` reads the dry runs after the approver runs them.',
    );
  }
  return `${lines.join('\n')}\n`;
}

/** The branch, files and commands for one newer release. */
export function planRelease(input: PlanInput): Plan {
  const ref = parse(input.reference) as Reference;
  const shape = campaignShape(input.tool, input.kind);
  const stem = `campaigns/drafts/${input.tool}-${input.latest}`;
  const files = new Map<string, string>();
  const moved: string[] = [];
  if (input.tool === 'wingfoil') {
    files.set('package.json', input.packageJson.replace(WINGFOIL_LINE, `npm:wingfoil@${input.latest}`));
    moved.push('package.json');
  }
  const arms = shape === 'partial' ? PARTIAL_ARMS : ref.arms;
  files.set(`${stem}.dry-run.yaml`, dryRunProfile(ref, input, arms));
  moved.push(`${stem}.dry-run.yaml`);
  const commands: string[] = [];
  if (shape !== 'none') {
    files.set(`${stem}.yaml`, campaignFile(ref, input, shape));
    moved.push(`${stem}.yaml`);
    commands.push(`bench campaign estimate ${stem}.yaml`, `bench campaign run ${stem}.yaml --dry-run`);
  } else {
    commands.push(`bench scenario dry-run S1@1.1 --arm baseline --profile ${stem}.dry-run.yaml`);
  }
  const bounds = upperBounds(ref, shape === 'none' ? 'partial' : shape);
  const recordPath = `docs/release-watch/${input.tool}-${input.latest}.md`;
  moved.push(recordPath);
  files.set(recordPath, record(input, shape, moved, bounds));
  return { branch: `release-watch/${input.tool}-${input.latest}`, files, commands };
}
