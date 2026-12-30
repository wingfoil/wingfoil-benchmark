import { isAbsolute } from 'node:path';
import { z } from 'zod';

import { globIssue } from './glob.js';

/** An arm's name: its directory under `arms/` (REQ-ARC-03). */
export const ARM_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** The one external workflow runner the Benchmark can drive, as a `harnesses` entry names its tool (task-185). */
export const WORKFLOW_RUNNER = 'wingfoil-runner';

/** A path relative to the arm's directory that cannot leave it. */
const relativePath = z
  .string()
  .min(1)
  .refine((path) => !isAbsolute(path) && !path.split(/[\\/]/).includes('..'), {
    message: 'must be a relative path inside the arm directory',
  });

/**
 * A configuration or state place (REQ-FMT-05 as amended in 1.50): a glob relative to the workspace, and the tool's
 * documentation it is read from.
 */
const placeSchema = z.strictObject({
  glob: z.string().superRefine((glob, context) => {
    const issue = globIssue(glob);
    if (issue !== undefined) context.addIssue({ code: 'custom', message: `'${glob}' ${issue}` });
  }),
  source: z.string().min(1, 'names the documentation the glob is read from'),
});

/** A configuration or state place, as declared. */
export type Place = z.infer<typeof placeSchema>;

/** REQ-FMT-05: the `arm.yaml` of `arms/<arm>/`. Unknown keys are rejected. */
export const armSchema = z.strictObject({
  name: z.string().regex(ARM_NAME, 'must be kebab-case, such as baseline-docs'),
  /** The script the runner runs in the container before step 1 (REQ-RUN-03). */
  setup: relativePath,
  /** The operating manual (F2.7). */
  manual: relativePath,
  /** Files copied into the workspace before the setup. */
  environment: relativePath.optional(),
  /** The arm's MCP configuration, for Claude Code's `--mcp-config`. */
  mcp: relativePath.optional(),
  /** The harness tool the arm needs; absent for an arm that runs the plain agent. */
  requires: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/, 'must be a lower-case tool name')
    .optional(),
  /**
   * The harness capabilities the arm offers (REQ-FMT-10, F3.6): `true` provided, `false` a known gap;
   * an undeclared capability is not provided. Only an arm with a harness is checked against a scenario's
   * `capabilities` (task-030).
   */
  provides: z
    .record(z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'must be kebab-case'), z.boolean())
    .default({}),
  /** REQ-FMT-05 as amended: a docs control names the harness arm it is generated from, and requires no tool. */
  docs_of: z.string().regex(ARM_NAME, 'must be an arm name').optional(),
  /**
   * REQ-RUN-11 as amended in 1.41 (dl-021 step A): a docs control that renders every role's directives, each labelled
   * with its roles, declares `every-role`; absent, it renders the developer's and the global ones, as before, so that a
   * digest pinned before the choice renders as it ran (REQ-FMT-13).
   */
  docs_directives: z.literal('every-role').optional(),
  /**
   * REQ-FMT-05 as amended, REQ-RUN-18: the environment settings, `NAME=value`, that turn a harness's telemetry off,
   * set in the arm's container; `[]` states the tool has none. Required of an arm that requires a harness.
   */
  telemetry_off: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*=.*$/, 'must be NAME=value')).optional(),
  /**
   * REQ-FMT-05 as amended in 1.44 (task-118): the script that carries a scripted verdict out through the tool's own
   * approval mechanism, under the scenario's approver. The runner runs it as `bash <hook> <approve|reject> <name>
   * <email> <reason>`; it prints one JSON line `{"outcome": …, "target"?: …}`. Absent: verdicts reach the arm as
   * text only.
   */
  verdict_hook: relativePath.optional(),
  /**
   * REQ-FMT-05 as amended in 1.50 (F7.5): where a harness arm's tool and agent keep their configuration in the
   * workspace, the only paths a configuring session may write (REQ-RUN-20).
   */
  configuration: z.array(placeSchema).optional(),
  /** Where the tool keeps its state and records: state even inside a configuration place. Required beside it. */
  state: z.array(placeSchema).optional(),
  /**
   * dl-039 (task-224): the control arm that gives each session a bounded record of the run's earlier sessions. The cap
   * is one number of characters per scenario version (`<id>@<version>`), with the first 12 hex digits of the SHA-256 of
   * the `PROJECT_RULES.md` it was measured on (what `baseline-docs` renders for that version).
   */
  session_record: z
    .strictObject({
      caps: z
        .record(
          z.string().regex(/^[A-Z][A-Za-z0-9]*@\d+\.\d+$/, 'must be <scenario>@<version>, such as S2@1.1'),
          z.strictObject({
            characters: z.number().int().positive(),
            rules_sha256: z.string().regex(/^[0-9a-f]{12}$/, 'must be 12 lower-case hex digits'),
          }),
        )
        .refine((caps) => Object.keys(caps).length > 0, 'must hold at least one scenario version'),
    })
    .optional(),
});

/**
 * REQ-FMT-05 as amended in 1.50 (F7.5): a configured arm's `arm.yaml`, its name and the harness arm it runs, nothing
 * else. Every other field is its base arm's, and declaring one is refused.
 */
export const configuredArmSchema = z.strictObject({
  name: z.string().regex(ARM_NAME, 'must be kebab-case, such as wingfoil-configured'),
  configured_of: z.string().regex(ARM_NAME, 'must be an arm name'),
});

/**
 * task-173 (review F2): a step-of arm's `arm.yaml`: its name, the harness arm whose step it is, and its own setup and
 * manual (a step has its own way to start and its own rules). Every other field (the MCP configuration, the tool, the
 * capabilities, the telemetry settings, the verdict hook, the places) is that harness arm's, and declaring one is
 * refused by name. Its own directory may hold other files (the step's own configuration and wrapper).
 */
export const stepArmSchema = z.strictObject({
  name: z.string().regex(ARM_NAME, 'must be kebab-case, such as wingfoil-runner'),
  step_of: z.string().regex(ARM_NAME, 'must be an arm name'),
  setup: relativePath,
  manual: relativePath,
  /**
   * task-185: the external workflow runner that launches the arm's steps in the run's container, a second tool with its
   * own `harnesses` entry. It, never the arm's name, chooses how a run is driven.
   */
  workflow_runner: z.literal(WORKFLOW_RUNNER).optional(),
});

/** The fields a step-of arm declares. */
export const STEP_ARM_FIELDS: readonly string[] = ['name', 'step_of', 'setup', 'manual', 'workflow_runner'];

/** The fields a configured arm declares. */
export const CONFIGURED_ARM_FIELDS: readonly string[] = ['name', 'configured_of'];

/** An `arm.yaml` as parsed, with relative paths. */
export type ArmFile = z.infer<typeof armSchema>;

/** An arm's session record: the cap in characters per scenario version, with the digest it was measured on. */
export interface SessionRecordSpec {
  readonly caps: Readonly<Record<string, { readonly characters: number; readonly rules_sha256: string }>>;
}

/** A loaded arm, with every path resolved to an absolute one. */
export interface Arm {
  readonly name: string;
  readonly dir: string;
  /** The setup script, relative to {@link dir}: where it sits once the directory is copied. */
  readonly setup: string;
  readonly setupPath: string;
  readonly manualPath: string;
  readonly environmentDir?: string;
  readonly mcpPath?: string;
  readonly requires?: string;
  /** The harness capabilities the arm offers, by name (REQ-FMT-10). */
  readonly provides: Readonly<Record<string, boolean>>;
  /** The harness arm a docs control is generated from (REQ-FMT-05 as amended). */
  readonly docsOf?: string;
  /**
   * The harness arm a configured arm runs (REQ-FMT-05 as amended in 1.50): every field above is that arm's, {@link dir}
   * included, and the scenario's configuration for it is copied after its setup (REQ-RUN-03 as amended in 1.50).
   */
  readonly configuredOf?: string;
  /**
   * The harness arm a step-of arm reuses (task-173): its MCP configuration, tool, capabilities, telemetry settings,
   * verdict hook and places are that arm's. Its directory ({@link stepOfDir}) is copied beside this arm's, under its
   * name, so that {@link verdictHook} and the setup reach its files there.
   */
  readonly stepOf?: string;
  readonly stepOfDir?: string;
  /** The external workflow runner that launches the arm's steps (task-185); absent for every other arm. */
  readonly workflowRunner?: typeof WORKFLOW_RUNNER;
  /** The directives a docs control renders: every role's, labelled, or, absent, the developer's and global ones. */
  readonly docsDirectives?: 'every-role';
  /** The record of earlier sessions the arm writes before each session, and its cap per scenario version (dl-039). */
  readonly sessionRecord?: SessionRecordSpec;
  /** The settings that turn the arm's tool's telemetry off, `NAME=value` (REQ-RUN-18). */
  readonly telemetryOff?: readonly string[];
  /** The verdict hook, relative to {@link dir} (task-118); absent for an arm with no approval mechanism. */
  readonly verdictHook?: string;
  /** The configuration places (REQ-FMT-05 as amended in 1.50); absent for an arm that declares none. */
  readonly configuration?: readonly Place[];
  /** The state places, declared beside {@link configuration}. */
  readonly state?: readonly Place[];
  /**
   * Where the arm was read when the working tree no longer holds its pinned digest (REQ-FMT-13 as amended in 1.33):
   * the commit, and the repository-shaped root it was written under. Absent for an arm read from the working tree.
   */
  readonly from?: { readonly commit: string; readonly root: string };
}

/**
 * The arm whose `harnesses` entry and scenario configuration an arm reads (REQ-FMT-01 and REQ-RUN-03): a step-of
 * arm's or a configured arm's base arm, any other arm itself. Every reader that keys by an arm's harness asks here.
 */
export function baseArmOf(arm: {
  readonly name: string;
  readonly configuredOf?: string;
  readonly stepOf?: string;
}): string {
  return arm.stepOf ?? arm.configuredOf ?? arm.name;
}
