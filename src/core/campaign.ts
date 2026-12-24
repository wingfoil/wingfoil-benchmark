import { z } from 'zod';

import { approverPolicy, approverPolicyVersions } from './approver.js';
import { baseArmOf } from './arm.js';
import { formatPath } from './result.js';
import type { Issue } from './result.js';
import { SCENARIO_ID, SCENARIO_VERSION } from './scenario.js';

/** REQ-FMT-03: a released version (semver, optionally `v`-prefixed) or a commit SHA (7–40 hex). */
const PINNED =
  /^(v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?|[0-9a-f]{7,40})$/;
/** A released version, as the agent must be pinned (REQ-RUN-16). */
const RELEASE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/;
const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
/**
 * A model id becomes part of a run's path and of its container's name, so it may hold only what is
 * safe in both: letters, digits, dots and dashes, starting with a letter or a digit.
 */
const MODEL_ID = /^[a-z0-9]([a-z0-9]|[.-](?![.-]))*[a-z0-9]$|^[a-z0-9]$/;
/** Long enough for any model name, short enough to keep paths and container names within limits. */
const MODEL_ID_MAX = 64;
const FULL_SHA = /^[0-9a-f]{40}$/;

/** The arm every campaign runs, so that each campaign reruns its own baseline (threat T7). */
const BASELINE_ARM = 'baseline';

/** The agent adapters a campaign may name: `codex` from task-094 (REQ-FMT-01 as amended in 1.32). */
const AGENT_NAMES = ['claude-code', 'codex', 'fake'] as const;

/** Claude Code's `--effort` levels (dl-015), and `none`: a model that takes no effort gets no flag. */
export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max', 'none'] as const;

/**
 * Codex 0.162.1's reasoning efforts (`model_reasoning_effort`), less `persistent` and custom values, and `none` for no
 * setting (REQ-FMT-01 as amended in 1.32).
 */
export const CODEX_EFFORT_LEVELS = [
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
  'none',
] as const;

/** The effort levels of each agent; the fake agent takes Claude Code's, as it always has. */
function effortLevelsOf(agent: string): readonly string[] {
  return agent === 'codex' ? CODEX_EFFORT_LEVELS : EFFORT_LEVELS;
}

/**
 * REQ-FMT-03. A version YAML read as a number (unquoted `0000000` or `12`) is reported as unpinned
 * too, with the same message, rather than as a type error.
 */
const pinnedVersion = z
  .unknown()
  .superRefine((version, ctx) => {
    if (typeof version === 'string' && PINNED.test(version)) return;
    if (version === undefined) {
      ctx.addIssue({ code: 'custom', message: 'is required' });
      return;
    }
    const quoted = typeof version === 'string' ? '' : ', quoted';
    ctx.addIssue({
      code: 'custom',
      message: `'${String(version)}' is not pinned: use a released version or a commit SHA${quoted}`,
    });
  })
  // The value is a pinned string once the check above passes; say so, so that callers read a string.
  .transform((version) => version as string);

const harness = z
  .strictObject({
    tool: z.string().min(1),
    version: pinnedVersion,
    commit: z.string().regex(FULL_SHA, 'must be a 40-character commit SHA').optional(),
  })
  .superRefine((entry, ctx) => {
    // `version` is typed string by the transform, but this check also runs when the version failed
    // its own check, so the value may be anything the file held.
    const version: unknown = entry.version;
    if (typeof version !== 'string' || entry.commit === undefined || !FULL_SHA.test(entry.commit)) return;
    if (FULL_SHA.test(version.padEnd(40, '0')) && !entry.commit.startsWith(version)) {
      ctx.addIssue({ code: 'custom', path: ['commit'], message: `must start with the version '${version}'` });
    }
  });

/** A model id, as a campaign or a dry run names one. */
export const modelId = z
  .string()
  .max(MODEL_ID_MAX)
  .regex(MODEL_ID, 'must be a model id: lower-case letters, digits, single dots and dashes');

const positive = z.number().positive();

function uniqueBy<T>(key: (item: T) => string) {
  return (list: readonly T[]) => new Set(list.map(key)).size === list.length;
}

const scenarioRef = z.strictObject({
  id: z.string().regex(SCENARIO_ID, 'must look like S1, M2 or T0'),
  version: z.string().regex(SCENARIO_VERSION, 'must look like 1.0'),
});

const slice = z.strictObject({
  model: modelId,
  scenarios: z
    .array(z.string())
    .min(1)
    .refine(
      uniqueBy((id: string) => id),
      'must not contain duplicates',
    ),
  arms: z
    .array(z.string())
    .min(1)
    .refine(
      uniqueBy((arm: string) => arm),
      'must not contain duplicates',
    ),
  repetitions: z.number().int().min(1),
});

/**
 * Whether arm `arm` may read the `harnesses` entry `key`, by its name alone: its own, or its base arm's, since a
 * configured arm is named `<base>-configured` (experiment design 1.7 §2) and a step-of arm `<base>-<step>`. For the
 * readers that hold no arm definitions; those that do ask {@link baseArmOf}.
 */
export function readsHarnessEntryByName(key: string, arm: string): boolean {
  return arm === key || arm.startsWith(`${key}-`);
}

/** A review prompt pinned by its file under `review/` and its SHA-256 (REQ-FMT-01 as amended in 1.58). */
const reviewPrompt = z.strictObject({
  file: z.string().regex(/^review\/[a-z0-9][a-z0-9-]*\.md$/, 'must be a Markdown file under review/'),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'must be a SHA-256, 64 hex characters'),
});

/**
 * REQ-FMT-01 as amended in 1.58 (F4.9, REQ-RUN-21): the review loop a campaign or a dry-run profile pins: the
 * reviewer's agent, model and effort, the two prompts, the round cap and each loop session's caps. Optional: without
 * it, no run has a loop.
 */
export const reviewLoopSchema = z
  .strictObject({
    agent: z.strictObject({
      name: z.enum(AGENT_NAMES),
      version: z.string().regex(RELEASE, 'must be a released version such as 2.1.221'),
    }),
    model: modelId,
    effort: z.string(),
    prompt: reviewPrompt,
    fixer_prompt: reviewPrompt,
    max_rounds: z.number().int().min(1).max(10),
    caps: z.strictObject({
      session_time_s: positive,
      session_tokens: positive.int(),
      session_cost_eur: positive,
      fixer_interventions: positive.int(),
    }),
  })
  .superRefine((loop, ctx) => {
    const levels = effortLevelsOf(loop.agent.name);
    if (!levels.includes(loop.effort)) {
      ctx.addIssue({
        code: 'custom',
        path: ['effort'],
        message: `'${loop.effort}' is not an effort ${loop.agent.name} takes: ${levels.join(', ')}`,
      });
    }
  });

/** The vendors a judge may be of (REQ-FMT-15): the panel holds one of each. */
export const JUDGE_VENDORS = ['anthropic', 'openai'] as const;

const judgeModel = z.strictObject({ vendor: z.enum(JUDGE_VENDORS), model: modelId });

/** A judge version's shape (REQ-FMT-15): it names a directory, so a path never fits it. */
export const JUDGE_VERSION = /^[a-z0-9][a-z0-9.-]*$/;

/**
 * REQ-FMT-15 (F4.6): the blind rubric judge a campaign pins: its version, a panel of two models of two vendors, and
 * the third model that settles a difference. The ids' distinctness and their difference from the runs' models are
 * {@link campaignConsistency}'s.
 */
export const judgeSchema = z.strictObject({
  version: z.string().regex(JUDGE_VERSION, 'must be a judge version such as j1'),
  panel: z.tuple([judgeModel, judgeModel]),
  third: judgeModel,
});

/** A campaign's review loop as parsed. */
export type ReviewLoop = z.infer<typeof reviewLoopSchema>;

/** REQ-FMT-01: the campaign file `campaigns/<name>.yaml`. Unknown keys are rejected. */
export const campaignSchema = z.strictObject({
  harnesses: z.record(z.string(), harness),
  scenarios: z
    .array(scenarioRef)
    .min(1)
    .refine(
      uniqueBy((ref: { id: string }) => ref.id),
      'must not name a scenario twice',
    ),
  arms: z
    .array(z.string().regex(KEBAB, 'must be kebab-case'))
    .min(1)
    .refine(
      uniqueBy((arm: string) => arm),
      'must not contain duplicates',
    )
    .refine((arms) => arms.includes(BASELINE_ARM), `must include the ${BASELINE_ARM} arm`),
  agent: z
    .strictObject({
      name: z.enum(AGENT_NAMES),
      version: z.string().regex(RELEASE, 'must be a released version such as 2.1.221'),
      // dl-015, REQ-RUN-16 as amended in 1.27: the effort each model runs at, `none` for no flag; its levels are the
      // agent's (1.32).
      effort: z.record(modelId, z.string()).optional(),
    })
    .superRefine((agent, ctx) => {
      const levels = effortLevelsOf(agent.name);
      for (const [model, level] of Object.entries(agent.effort ?? {})) {
        if (levels.includes(level)) continue;
        ctx.addIssue({
          code: 'custom',
          path: ['effort', model],
          message: `'${level}' is not an effort ${agent.name} takes: ${levels.join(', ')}`,
        });
      }
    }),
  models: z.strictObject({
    default: modelId,
    slices: z.array(slice).optional(),
  }),
  repetitions: z.record(z.string(), z.number().int().min(1)),
  approver_policy: z
    .string()
    .regex(/^v\d+$/, { message: 'must look like v1', abort: true })
    // REQ-RUN-06: the version pins the classifier and the replies. A version the runner does not
    // implement would otherwise run as another, and its interventions could not be reconstructed.
    .refine((version) => approverPolicy(version) !== undefined, {
      error: (issue) =>
        `'${String(issue.input)}' is not an approver policy this runner implements: ${approverPolicyVersions().join(', ')}`,
    }),
  caps: z.strictObject({ step_time_s: positive, step_tokens: positive.int(), run_cost_eur: positive }),
  budget: z
    .strictObject({ warn_eur: positive, ceiling_eur: positive })
    .refine((budget) => budget.warn_eur <= budget.ceiling_eur, 'warn_eur must not exceed ceiling_eur'),
  currency: z.strictObject({ usd_to_eur: positive }),
  // REQ-FMT-01 as amended (REQ-FMT-13): each arm's digest, 12 hex; absent in v0.1's files, which read as before.
  arm_digests: z
    .record(z.string(), z.string().regex(/^[0-9a-f]{12}$/, 'must be 12 hex characters'))
    .optional(),
  // REQ-FMT-01 as amended (REQ-RUN-19): stop starting runs once `same_error` runs failed at the same step with the same
  // error. Optional: without it, a failed run never stops the campaign (REQ-NFR-03).
  fail_fast: z.strictObject({ same_error: z.number().int().min(1) }).optional(),
  // dl-037 F, REQ-RUN-13: a campaign at the subscription's quota waits for its reset instead of stopping. The reset is
  // read from the agent's message, else it is `quota_reset_hours` after the stop; a wait past `quota_wait_max_hours`
  // (the campaign's total) stops the campaign as without `quota_wait`.
  quota_wait: z.boolean().optional(),
  quota_wait_max_hours: positive.optional(),
  quota_reset_hours: positive.optional(),
  // dl-037 F: what the machine must hold before the campaign starts; `--dry-run` prints the same checks.
  machine: z
    .strictObject({
      sleep_inhibited: z.boolean().optional(),
      min_free_memory_mb: positive.optional(),
      min_free_disk_gb: positive.optional(),
    })
    .optional(),
  // REQ-FMT-01 as amended in 1.58 (F4.9): the review loop every completed run ends with; absent, none.
  review_loop: reviewLoopSchema.optional(),
  // REQ-FMT-15 (F4.6): the blind rubric judge; absent, the campaign's judged figures are `not judged`.
  judge: judgeSchema.optional(),
});

/** A campaign file as parsed. */
export type CampaignFile = z.infer<typeof campaignSchema>;

/**
 * Consistency between the fields of a campaign that already matches {@link campaignSchema}: harnesses
 * and slices name the campaign's own arms and scenarios (which arm needs a harness is
 * {@link harnessCoverage}'s, from the arm definitions), and every scenario, and only those, has a
 * repetition count. Checked apart from the schema so that one wrong field does not cascade into
 * issues about the fields that refer to it.
 */
export function campaignConsistency(campaign: CampaignFile): Issue[] {
  const arms = new Set(campaign.arms);
  const scenarios = new Set(campaign.scenarios.map((ref) => ref.id));
  const issues: Issue[] = [];
  const issue = (path: (string | number)[], message: string) =>
    issues.push({ path: formatPath(path), message });

  for (const arm of Object.keys(campaign.harnesses).sort()) {
    // A configured or step-of arm's base arm holds its pin, run or not (REQ-FMT-01). By name only: `checkCampaign`
    // refuses, from the arms' definitions, an entry no arm reads by its name or as its base.
    if (!campaign.arms.some((name) => readsHarnessEntryByName(arm, name))) {
      issue(['harnesses', arm], "is not one of the campaign's arms, nor the base of a configured one");
    }
  }
  if (campaign.arm_digests !== undefined) {
    for (const arm of Object.keys(campaign.arm_digests).sort()) {
      if (!arms.has(arm)) issue(['arm_digests', arm], "is not one of the campaign's arms");
    }
    for (const arm of campaign.arms) {
      if (campaign.arm_digests[arm] === undefined)
        issue(['arm_digests', arm], 'is required: a campaign that pins arm digests pins every arm');
    }
  }
  const covered = new Set<string>();
  campaign.models.slices?.forEach((s, index) => {
    if (s.model === campaign.models.default) {
      issue(['models', 'slices', index, 'model'], 'is the default model, so the slice repeats the campaign');
    }
    for (const id of s.scenarios.filter((id) => scenarios.has(id))) {
      for (const arm of s.arms.filter((arm) => arms.has(arm))) {
        const key = `${s.model}/${id}/${arm}`;
        if (covered.has(key)) issue(['models', 'slices', index], `covers ${key} twice`);
        covered.add(key);
      }
    }
    s.scenarios.forEach((id, i) => {
      if (!scenarios.has(id))
        issue(['models', 'slices', index, 'scenarios', i], "is not one of the campaign's scenarios");
    });
    s.arms.forEach((arm, i) => {
      if (!arms.has(arm)) issue(['models', 'slices', index, 'arms', i], "is not one of the campaign's arms");
    });
  });
  issues.push(...judgeIssues(campaign));
  for (const ref of campaign.scenarios) {
    if (campaign.repetitions[ref.id] === undefined) issue(['repetitions', ref.id], 'is required');
  }
  for (const id of Object.keys(campaign.repetitions).sort()) {
    if (!scenarios.has(id)) issue(['repetitions', id], "is not one of the campaign's scenarios");
  }
  return issues;
}

/**
 * REQ-FMT-15: the judge's panel holds one `anthropic` and one `openai` model, the three ids differ from each other and
 * from every run's model of the campaign (the default and the slices'); each refusal names the field and both ids.
 */
function judgeIssues(campaign: CampaignFile): Issue[] {
  if (campaign.judge === undefined) return [];
  return judgePinIssues(campaign.judge, [
    { at: 'models.default', model: campaign.models.default },
    ...(campaign.models.slices ?? []).map((slice, i) => ({
      at: `models.slices[${i}].model`,
      model: slice.model,
    })),
  ]);
}

/**
 * REQ-FMT-15's refusals for a panel and a third model against the models of the runs they judge: the campaign's
 * (above) and a calibration sample's (REQ-CLI-15, `bench judge sample`).
 */
export function judgePinIssues(
  judge: Readonly<{
    panel: readonly [
      { readonly vendor: string; readonly model: string },
      { readonly vendor: string; readonly model: string },
    ];
    third: { readonly model: string };
  }>,
  runs: readonly { readonly at: string; readonly model: string }[],
): Issue[] {
  const issues: Issue[] = [];
  const vendors = judge.panel.map((entry) => entry.vendor).sort();
  if (vendors[0] !== 'anthropic' || vendors[1] !== 'openai') {
    issues.push({ path: 'judge.panel', message: 'must hold one anthropic model and one openai model' });
  }
  const judges = [
    { at: 'judge.panel[0]', model: judge.panel[0].model },
    { at: 'judge.panel[1]', model: judge.panel[1].model },
    { at: 'judge.third', model: judge.third.model },
  ];
  judges.forEach(({ at, model }, index) => {
    const earlier = judges.slice(0, index).find((other) => other.model === model);
    if (earlier !== undefined) {
      issues.push({
        path: `${at}.model`,
        message: `is '${model}', the model of ${earlier.at}: the three judges differ`,
      });
    }
    const run = runs.find((candidate) => candidate.model === model);
    if (run !== undefined) {
      issues.push({
        path: `${at}.model`,
        message: `is '${model}', the model of a run of this campaign (${run.at} '${run.model}')`,
      });
    }
  });
  return issues;
}

/** What {@link harnessCoverage} needs of an arm definition (REQ-FMT-05). */
export interface ArmRequirement {
  readonly name: string;
  /** The harness tool the arm needs; absent for an arm that runs the plain agent. */
  readonly requires?: string;
  /** A configured arm's base arm, whose `harnesses` entry it shares (REQ-FMT-01 as amended in 1.50). */
  readonly configuredOf?: string;
  /** A step-of arm's base arm, whose `harnesses` entry it shares too. */
  readonly stepOf?: string;
  /** The external workflow runner a step-of arm runs besides its base arm's tool (task-185). */
  readonly workflowRunner?: string;
}

/** The tools fetched from the npm registry by version, with no clone (task-071): their package, by tool. */
export const REGISTRY_PACKAGES: Readonly<Record<string, string>> = { openspec: '@fission-ai/openspec' };

/** A released version, as a registry pin must be (task-071): npm reads anything else as a tag. */
export const RELEASED_VERSION = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * What a registry tool's pin must be (REQ-FMT-12, bug-033): a released version and no commit, refused here and not
 * after an image is built. Only the `arms` checked are read; an arm's pin is its base arm's entry ({@link baseArmOf}).
 */
export function registryPinIssues(
  harnesses: Readonly<
    Record<string, { readonly tool: string; readonly version: string; readonly commit?: string }>
  >,
  arms: readonly ArmRequirement[],
): Issue[] {
  const keys = new Set(arms.flatMap((arm) => (arm.requires === undefined ? [] : [baseArmOf(arm)])));
  return [...keys].sort().flatMap((key) => {
    const harness = Object.hasOwn(harnesses, key) ? harnesses[key] : undefined;
    if (harness === undefined || !Object.hasOwn(REGISTRY_PACKAGES, harness.tool)) return [];
    const { tool, version, commit } = harness;
    return [
      ...(commit === undefined
        ? []
        : [
            {
              path: formatPath(['harnesses', key, 'commit']),
              message: `${tool} is fetched from the npm registry by version: it has no commit to pin`,
            },
          ]),
      ...(RELEASED_VERSION.test(version)
        ? []
        : [
            {
              path: formatPath(['harnesses', key, 'version']),
              message: `'${version}' is not a released version of ${tool}, which the npm registry would read as a tag`,
            },
          ]),
    ];
  });
}

/** task-185: an arm that runs a workflow runner pins it too, under the runner's own name. */
function workflowRunnerIssues(
  campaign: Pick<CampaignFile, 'harnesses'>,
  arms: readonly ArmRequirement[],
): Issue[] {
  return arms.flatMap(({ name, workflowRunner: tool }) => {
    if (tool === undefined) return [];
    const runs = `the arm ${name} runs the workflow runner '${tool}'`;
    const pin = Object.hasOwn(campaign.harnesses, tool) ? campaign.harnesses[tool] : undefined;
    if (pin === undefined)
      return [{ path: formatPath(['harnesses', tool]), message: `is required: ${runs}` }];
    if (pin.tool === tool) return [];
    return [{ path: formatPath(['harnesses', tool, 'tool']), message: `is '${pin.tool}', but ${runs}` }];
  });
}

/**
 * Harness coverage (REQ-FMT-01, dl-003): an arm whose definition requires a tool pins that tool's
 * harness, and an arm that requires none pins nothing. Read from each arm's `requires`, so that a new
 * arm is covered by its own definition rather than by a list of names; this replaces dl-003's
 * interim rule, as it planned. `arms` are the campaign's arm definitions, in the campaign's order.
 */
export function harnessCoverage(
  campaign: Pick<CampaignFile, 'harnesses'>,
  arms: readonly ArmRequirement[],
): Issue[] {
  const issues: Issue[] = workflowRunnerIssues(campaign, arms);
  for (const arm of arms) {
    const { name, requires } = arm;
    const key = baseArmOf(arm);
    // A configured or step-of arm pins its harness under its base arm's entry, which it shares, and has none of its
    // own (REQ-FMT-01).
    // But the entry of its workflow runner, which may be named as it is (task-185).
    if (key !== name && name !== arm.workflowRunner && Object.hasOwn(campaign.harnesses, name)) {
      const kind = arm.stepOf === undefined ? 'configured' : 'step-of';
      issues.push({
        path: formatPath(['harnesses', name]),
        message: `must not be set: a ${kind} arm shares its base arm's entry, harnesses.${key}`,
      });
      continue;
    }
    // Such an arm is named, since its entry is its base arm's.
    const named = key === name ? '' : ` ${name}`;
    const harness = Object.hasOwn(campaign.harnesses, key) ? campaign.harnesses[key] : undefined;
    if (requires === undefined) {
      if (harness !== undefined) {
        issues.push({
          path: formatPath(['harnesses', name]),
          message: 'must not be set: the arm runs the plain agent',
        });
      }
    } else if (harness === undefined) {
      issues.push({
        path: formatPath(['harnesses', key]),
        message: `is required: the arm${named} requires the harness '${requires}'`,
      });
    } else if (harness.tool !== requires) {
      issues.push({
        path: formatPath(['harnesses', key, 'tool']),
        message: `is '${harness.tool}', but the arm${named} requires '${requires}'`,
      });
    }
  }
  return issues;
}

/**
 * The models a real agent would run with no effort pinned (dl-015, REQ-RUN-16 as amended in 1.27): every one of
 * `models` the agent's `effort` does not name, for `claude-code`; none for the fake agent. Not a schema rule, so that
 * a campaign file written before it stays readable as a record; `run` refuses it.
 */
export function missingEffort(agent: CampaignFile['agent'], models: readonly string[]): string[] {
  if (agent.name === 'fake') return [];
  return [...new Set(models)].filter((model) => agent.effort?.[model] === undefined);
}

/** How `run` and `scenario dry-run` refuse a model with no effort. */
export function effortRefusal(model: string, agent = 'claude-code'): Issue {
  return {
    path: `agent.effort.${model}`,
    message: `is required for a real agent: the effort it runs ${model} at (${effortLevelsOf(agent).join(', ')})`,
  };
}
