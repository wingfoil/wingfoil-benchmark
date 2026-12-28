import { accessSync, constants, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { fail, ok } from '../core/index.js';
import type { Issue, Result } from '../core/index.js';
import type { CheckedCampaign } from '../runner/index.js';
import { checkHoldoutRoot } from '../scenario/index.js';

/** Where the agent's long-lived token is read from (REQ-RUN-15, requirements 1.3). */
export const TOKEN_VARIABLE = 'BENCH_AGENT_TOKEN_FILE';

/**
 * Where Codex's credential file is (dl-019, REQ-RUN-15 as amended in 1.32): the ChatGPT subscription's `auth.json`,
 * which the runner mounts read-write and never reads but to scrub its values.
 */
export const CODEX_AUTH_VARIABLE = 'BENCH_CODEX_AUTH_FILE';

/** The file that holds each judge vendor's API key (REQ-CLI-15, REQ-NFR-01, task-217). */
export const JUDGE_KEY_VARIABLES = {
  anthropic: 'BENCH_JUDGE_ANTHROPIC_KEY_FILE',
  openai: 'BENCH_JUDGE_OPENAI_KEY_FILE',
} as const;

/** Where the scripted fake agent reads its script. */
export const FAKE_SCRIPT_VARIABLE = 'BENCH_FAKE_SCRIPT';

/** Where scoring finds the hold-out when no `--holdout` is given (REQ-CLI-10). */
export const HOLDOUT_VARIABLE = 'BENCH_HOLDOUT_PATH';

/**
 * The local clone each harness tool is built from (REQ-RUN-14), by tool. The preflight and the spending checks read
 * this one table, so that they cannot name different variables; v0.1 builds WingFoil only, and each competitor arm
 * adds its row. A tool without a row is not listed by the preflight (its build then fails on its own), so a new
 * harness arm adds its row with its builder: test/unit/cli/preflight.test.ts pins the table.
 */
export const HARNESS_SOURCE_VARIABLES = {
  wingfoil: 'BENCH_WINGFOIL_REPO',
  speckit: 'BENCH_SPECKIT_REPO',
} as const;

/** The variable of `tool`'s clone, if this runner builds it. */
function harnessSourceVariable(tool: string): string | undefined {
  return (HARNESS_SOURCE_VARIABLES as Readonly<Record<string, string | undefined>>)[tool];
}

/** One thing a campaign's runs need from the machine they run on (bug-014, task-060). */
export interface Requirement {
  readonly variable: string;
  /** What the variable names, as a maintainer reads it. */
  readonly kind: string;
  /** The command that cannot work without it. */
  readonly neededBy: 'run' | 'score' | 'judge';
  readonly state: 'set' | 'missing' | 'invalid';
  /** Why a set variable is invalid: a path and what is wrong with it, never a file's content. */
  readonly problem?: string;
}

type Check = (path: string) => string | undefined;

const readableFile: Check = (path) => {
  try {
    if (!statSync(path).isFile()) return `${path} is not a readable file`;
    accessSync(path, constants.R_OK);
    return undefined;
  } catch {
    return existsSync(path) ? `${path} is not a readable file` : `${path} does not exist`;
  }
};

/**
 * Whether `dir` is the top of a git checkout: a `.git` directory holding `HEAD` (a repository), or a `.git` file
 * starting with `gitdir:` (a linked worktree). Any other `.git`, such as an empty directory, makes none (bug-022).
 */
function isCheckout(dir: string): boolean {
  const git = join(dir, '.git');
  try {
    const stat = statSync(git);
    if (stat.isDirectory()) return existsSync(join(git, 'HEAD'));
    return stat.isFile() && readFileSync(git, 'utf8').startsWith('gitdir:');
  } catch {
    return false;
  }
}

/** The nearest directory at or above `dir` that is a git checkout (a repository or a linked worktree), if any. */
function checkoutOf(dir: string): string | undefined {
  let current = resolve(dir);
  for (;;) {
    if (isCheckout(current)) return current;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

/**
 * A credential file of the maintainer's, Codex's (dl-019 bounds 2 and 7) or a judge's key (task-217): a readable
 * regular file, mode 600, in a directory of mode 700, outside every git checkout — the repository, a worktree, a run's
 * workspace — wherever a link to it is. Its content is never read here.
 */
export const privateCredentialFile: Check = (path) => {
  const readable = readableFile(path);
  if (readable !== undefined) return readable;
  // Where the file really is: a link outside every checkout to a file inside one is inside it.
  const real = realpathSync(path);
  const mode = statSync(real).mode & 0o777;
  if (mode !== 0o600) return `${path} must be mode 600, not ${mode.toString(8)}`;
  if (checkoutOf(dirname(real)) !== undefined) return `${path} is inside a git checkout`;
  const dirMode = statSync(dirname(real)).mode & 0o777;
  if (dirMode !== 0o700) return `${path} must be in a directory of mode 700, not ${dirMode.toString(8)}`;
  return undefined;
};

/** Codex's credential file, checked as {@link privateCredentialFile} says. */
export const codexAuthFile = privateCredentialFile;

const directory: Check = (path) =>
  !existsSync(path)
    ? `${path} does not exist`
    : statSync(path).isDirectory()
      ? undefined
      : `${path} is not a directory`;

/** The hold-out check against the repository at `root`: the path must not be, or hold, that repository (REQ-CLI-10). */
const holdoutRootOf =
  (root: string): Check =>
  (path) => {
    const checked = checkHoldoutRoot(path, root);
    return checked.ok
      ? undefined
      : checked.issues.map((issue) => `${issue.path} ${issue.message}`).join('; ');
  };

function requirement(
  env: NodeJS.ProcessEnv,
  variable: string,
  kind: string,
  neededBy: Requirement['neededBy'],
  check: Check,
): Requirement {
  const value = env[variable];
  if (value === undefined || value === '') return { variable, kind, neededBy, state: 'missing' };
  const problem = check(value);
  return problem === undefined
    ? { variable, kind, neededBy, state: 'set' }
    : { variable, kind, neededBy, state: 'invalid', problem };
}

/** A `bench` command as {@link USAGE} names it, without its arguments. */
export type BenchCommand =
  | 'campaign validate'
  | 'campaign estimate'
  | 'campaign run'
  | 'campaign compare'
  | 'campaign presets'
  | 'scenario validate'
  | 'scenario dry-run'
  | 'scenario configure'
  | 'score'
  | 'run show'
  | 'run compare'
  | 'finding'
  | 'site build'
  | 'site publish'
  | 'transcripts pack'
  | 'cost-components'
  | 'images prune'
  | 'judge'
  | 'judge calibrate'
  | 'judge sample'
  | 'judge reference';

/**
 * One row of what a machine provides through a variable (bug-014): the variable, what it names (`kind`, as `validate`
 * prints it; `names`, as README's table says it), every command that reads it, what each of them does without it
 * (`without`), the command a campaign's `validate` line names (`neededBy`), and when a campaign needs it. The preflight
 * builds its requirements from these rows, README's table is checked against them, and a table-driven test runs every
 * command of every row without the variable (test/unit/cli/requirement-rows.test.ts, task-197's review round 3): a
 * row that names a command that does not do what `without` says fails it.
 */
export interface RequirementRow {
  readonly variable: string;
  readonly kind: string;
  readonly names: string;
  /** Every command that reads the variable, each through {@link variableValue} (task-197's review round 4, N11). */
  readonly commands: readonly BenchCommand[];
  /** `refused`: each command refuses without it, naming it; `additions not scored`: `score` scores the rest. */
  readonly without: 'refused' | 'additions not scored';
  readonly neededBy: Requirement['neededBy'];
  readonly when: string;
}

/** The commands that run an agent: each refuses without the agent's credential or script and the clones it builds. */
const AGENT_COMMANDS: readonly BenchCommand[] = ['campaign run', 'scenario dry-run', 'scenario configure'];

/**
 * What each harness clone names, by tool: every tool of {@link HARNESS_SOURCE_VARIABLES} has its entry, so a tool added
 * there without its row does not compile (task-197's review round 3, N6).
 */
const HARNESS_CLONES: Readonly<
  Record<keyof typeof HARNESS_SOURCE_VARIABLES, { readonly names: string; readonly purpose: string }>
> = {
  wingfoil: {
    names: 'the local WingFoil clone the harness is built from',
    purpose: 'it names the local WingFoil clone the WingFoil under test is built from',
  },
  speckit: {
    names: 'the local Spec Kit clone (`github/spec-kit`) the harness is built from',
    purpose: 'it names the local Spec Kit clone the Spec Kit under test is built from',
  },
};

const harnessTools = Object.keys(HARNESS_CLONES) as (keyof typeof HARNESS_SOURCE_VARIABLES)[];

/** The judges' vendors as a reader names them. */
const JUDGE_VENDORS = { anthropic: 'Anthropic', openai: 'OpenAI' } as const;

/** The rows, in README's order. */
export const REQUIREMENT_ROWS: readonly RequirementRow[] = [
  {
    variable: TOKEN_VARIABLE,
    kind: 'credential file',
    names: "the file holding the agent's token",
    commands: AGENT_COMMANDS,
    without: 'refused',
    neededBy: 'run',
    when: 'a real agent other than Codex',
  },
  {
    variable: CODEX_AUTH_VARIABLE,
    kind: 'Codex credential file',
    names: "Codex's `auth.json`, outside every git checkout (dl-019)",
    commands: AGENT_COMMANDS,
    without: 'refused',
    neededBy: 'run',
    when: 'the Codex agent',
  },
  {
    variable: FAKE_SCRIPT_VARIABLE,
    kind: 'fake agent script',
    names: "the fake agent's script",
    commands: AGENT_COMMANDS,
    without: 'refused',
    neededBy: 'run',
    when: 'the fake agent',
  },
  ...harnessTools.map((tool): RequirementRow => ({
    variable: HARNESS_SOURCE_VARIABLES[tool],
    kind: `harness clone of ${tool}`,
    names: HARNESS_CLONES[tool].names,
    commands: AGENT_COMMANDS,
    without: 'refused',
    neededBy: 'run',
    when: `a \`${tool}\` harness`,
  })),
  {
    variable: HOLDOUT_VARIABLE,
    kind: 'hold-out',
    names: 'the hold-out (or `--holdout`)',
    commands: ['score'],
    without: 'additions not scored',
    neededBy: 'score',
    when: 'a scenario that declares hold-out additions, which are not scored without it',
  },
  {
    variable: HOLDOUT_VARIABLE,
    kind: 'hold-out',
    names: 'the hold-out (or `--holdout`)',
    // REQ-CLI-10 as amended in 1.70: a run and a dry run read the hold-out's inputs there (REQ-FMT-04), validate and
    // scoring the whole hold-out, and `campaign validate` refuses a campaign that runs the version without it.
    // `campaign estimate` reads the card alone (task-201), so it runs without the path and is not in this row.
    // task-213 (requirements 1.81): `judge`, `judge calibrate` and `judge sample` read the hold-out's items, the stored
    // runs' private copies, the ratings and the calibration's judgments, from `--holdout` or the variable.
    commands: [
      'campaign validate',
      'scenario validate',
      'campaign run',
      'scenario dry-run',
      'score',
      'judge',
      'judge calibrate',
      'judge sample',
      'judge reference',
    ],
    without: 'refused',
    neededBy: 'run',
    when: 'a scenario held out in full (`holdout: full`)',
  },
  ...(['anthropic', 'openai'] as const).map((vendor): RequirementRow => ({
    variable: JUDGE_KEY_VARIABLES[vendor],
    kind: `${JUDGE_VENDORS[vendor]} API key file`,
    names: `the file holding the ${JUDGE_VENDORS[vendor]} API key, mode 600, outside every git checkout`,
    commands: ['judge', 'judge sample', 'judge reference'],
    without: 'refused',
    neededBy: 'judge',
    when: `a judge of vendor \`${vendor}\`, except with \`--dry\``,
  })),
];

/** The one row `pick` chooses: every requirement is built from a row, never written apart. */
function rowOf(pick: (row: RequirementRow) => boolean): RequirementRow {
  const row = REQUIREMENT_ROWS.find(pick);
  if (row === undefined) throw new Error('no requirement row matches');
  return row;
}

/** A row's requirement, with its state in `env`. */
function fromRow(env: NodeJS.ProcessEnv, row: RequirementRow, check: Check): Requirement {
  return requirement(env, row.variable, row.kind, row.neededBy, check);
}

/**
 * What the runs of `campaign` need from the machine, and whether `env` provides it (bug-014): the agent's credential
 * file (or the fake agent's script), the clone of each pinned harness tool, and the hold-out when a scenario declares
 * one. In that order, each from its row of {@link REQUIREMENT_ROWS}; a set variable is checked for the kind of path
 * it must name.
 */
export function campaignRequirements(
  campaign: CheckedCampaign,
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Requirement[] {
  const spec = campaign.campaign.spec;
  const requirements =
    spec.agent.name === 'fake'
      ? [
          fromRow(
            env,
            rowOf((row) => row.variable === FAKE_SCRIPT_VARIABLE),
            readableFile,
          ),
        ]
      : spec.agent.name === 'codex'
        ? [
            fromRow(
              env,
              rowOf((row) => row.variable === CODEX_AUTH_VARIABLE),
              codexAuthFile,
            ),
          ]
        : [
            fromRow(
              env,
              rowOf((row) => row.variable === TOKEN_VARIABLE),
              readableFile,
            ),
          ];
  const tools = [...new Set(Object.values(spec.harnesses).map((harness) => harness.tool))];
  for (const tool of tools) {
    const variable = harnessSourceVariable(tool);
    if (variable !== undefined)
      requirements.push(
        fromRow(
          env,
          rowOf((row) => row.variable === variable),
          directory,
        ),
      );
  }
  // A full hold-out version's run reads its inputs there (REQ-FMT-04, REQ-CLI-10 as amended in 1.70): the run needs it.
  const holdout = (needed: string) =>
    rowOf((row) => row.variable === HOLDOUT_VARIABLE && row.neededBy === needed);
  if (campaign.scenarios.some((scenario) => scenario.holdout === 'full'))
    requirements.push(fromRow(env, holdout('run'), holdoutRootOf(root)));
  else if (campaign.scenarios.some((scenario) => scenario.holdout === 'additions'))
    requirements.push(fromRow(env, holdout('score'), holdoutRootOf(root)));
  return requirements;
}

/** The commands the rows of `variable` name, in a sentence: `` `validate`, `run` and `score` ``. */
function commandsOf(variable: string): string {
  const commands = [
    ...new Set(REQUIREMENT_ROWS.filter((row) => row.variable === variable).flatMap((row) => row.commands)),
  ].map((command) => `\`${command}\``);
  return commands.length < 2
    ? (commands[0] ?? '')
    : `${commands.slice(0, -1).join(', ')} and ${commands.at(-1) ?? ''}`;
}

/** What each variable is for, as a refusal explains it. */
export const PURPOSES: Readonly<Record<string, string>> = {
  [TOKEN_VARIABLE]: "it names the file holding the agent's token",
  [CODEX_AUTH_VARIABLE]: "it names Codex's auth.json, outside any git checkout (dl-019)",
  [FAKE_SCRIPT_VARIABLE]: "it holds the fake agent's script",
  ...Object.fromEntries(
    harnessTools.map((tool) => [HARNESS_SOURCE_VARIABLES[tool], HARNESS_CLONES[tool].purpose]),
  ),
  [JUDGE_KEY_VARIABLES.anthropic]:
    "it names the file holding the judges' Anthropic API key, outside any git checkout",
  [JUDGE_KEY_VARIABLES.openai]:
    "it names the file holding the judges' OpenAI API key, outside any git checkout",
  [HOLDOUT_VARIABLE]: `it names the hold-out that ${commandsOf(HOLDOUT_VARIABLE)} read`,
};

/** The refusal of an unmet requirement: `is not set: <purpose>`, or `is invalid: <problem>`. */
export function refusalOf(r: Requirement): Issue {
  return r.state === 'invalid'
    ? { path: r.variable, message: `is invalid: ${r.problem ?? ''}` }
    : notSetRefusal(r.variable, r.kind);
}

/**
 * The value of `variable` in `env`, none when it is unset or empty: every source but this file reads a row's variable
 * through it, so that an empty one is refused as not set everywhere, as the preflight refuses it (task-197's review
 * round 3: `scenario dry-run` read an empty `BENCH_FAKE_SCRIPT` as a path). test/unit/cli/requirement-rows.test.ts
 * fails a direct read of the environment (round 4, N11).
 */
export function variableValue(variable: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env[variable];
  return value === undefined || value === '' ? undefined : value;
}

/**
 * The hold-out path a reader was given (REQ-CLI-10 as amended in 1.70): the variable, when it is set, checked as a
 * hold-out of the repository at `root` (task-201's review round 1: every reader checks it, as `score` does, so that a
 * path that is the repository itself cannot make the run's own directory its private copy). These readers run without
 * it, so unset is `undefined`, not a refusal.
 */
export function readerHoldout(root: string): Result<string | undefined> {
  const path = variableValue(HOLDOUT_VARIABLE);
  if (path === undefined) return ok(undefined);
  const checked = checkHoldoutRoot(path, root);
  return checked.ok
    ? ok(path)
    : fail(
        checked.issues.map((issue) => ({
          path: HOLDOUT_VARIABLE,
          message: `${issue.path} ${issue.message}`,
        })),
      );
}

/** The refusal of a variable that is not set, the one wording every command gives: `is not set: <purpose>`. */
export function notSetRefusal(variable: string, kind?: string): Issue {
  return {
    path: variable,
    message: `is not set: ${PURPOSES[variable] ?? (kind === undefined ? '' : `it names the ${kind}`)}`,
  };
}

/** A requirement as `campaign validate` prints it. */
export function formatRequirement(r: Requirement): string {
  const state = r.state === 'invalid' ? `invalid, ${r.problem ?? ''}` : r.state;
  return `requires ${r.variable} (${r.kind}, for ${r.neededBy}): ${state}`;
}
