import {
  chmodSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { parse, stringify } from 'yaml';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AgentPort } from '../../../src/agents/index.js';
import { main } from '../../../src/cli/index.js';
import {
  CODEX_AUTH_VARIABLE,
  FAKE_SCRIPT_VARIABLE,
  HARNESS_SOURCE_VARIABLES,
  HOLDOUT_VARIABLE,
  JUDGE_KEY_VARIABLES,
  REQUIREMENT_ROWS,
  TOKEN_VARIABLE,
} from '../../../src/cli/preflight.js';
import type { BenchCommand, RequirementRow } from '../../../src/cli/preflight.js';
import { USAGE } from '../../../src/cli/shared.js';
import { gitCli, systemProcess } from '../../../src/core/index.js';
import type { Ports } from '../../../src/cli/index.js';
import { writeArmsNamed } from '../../support/arm-fixture.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { configurePorts, configureRepo } from '../../support/configure-fixture.js';
import { dryRunProfileYaml, writeDryRunProfile } from '../../support/dry-run-fixture.js';
import {
  HX,
  HX_STEP_1,
  HX_STEP_2,
  hxCampaign,
  hxHoldout,
  hxRepository,
} from '../../support/held-out-fixture.js';
import { ANSWER, judgeFixture, rateSample } from '../../support/judge-fixture.js';
import { repoPath } from '../../support/paths.js';
import { doubles } from '../../support/runner-doubles.js';
import { CANCEL, EXECUTION, scoringDocker, storedRun } from '../../support/score-fixture.js';
import { tempDir } from '../../support/scenario-fixture.js';

/**
 * task-197's review round 3, SF-F: README's table and the refusals' purposes are held to {@link REQUIREMENT_ROWS}; this
 * holds the rows to what the commands do. Every command of every row runs through `main()` without the row's
 * variable, the others set, and must do what the row's `without` says; and every command REQ-CLI-10 as amended in 1.70
 * says runs without the hold-out path for a full hold-out version is not refused for it. A command added to a row with
 * no invocation here fails, and so does a command of the usage that neither list classifies.
 */

afterEach(() => {
  vi.unstubAllEnvs();
});

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('this command runs no agent')),
  resume: () => Promise.reject(new Error('this command runs no agent')),
};

/** Every variable a row names set to a path of the kind it must name, as a machine that holds them all. */
function stubMachine(): void {
  const dir = tempDir('bench-rows-machine-');
  const token = join(dir, 'token');
  writeFileSync(token, 'sk-ant-oat01-NOT-A-TOKEN\n');
  vi.stubEnv(TOKEN_VARIABLE, token);
  const codexDir = tempDir('bench-rows-codex-');
  chmodSync(codexDir, 0o700);
  const auth = join(codexDir, 'auth.json');
  writeFileSync(auth, JSON.stringify({ tokens: { access_token: 'at-fake-value-0000001' } }));
  chmodSync(auth, 0o600);
  vi.stubEnv(CODEX_AUTH_VARIABLE, auth);
  const script = join(dir, 'script.json');
  writeFileSync(script, JSON.stringify({ T0: { '1': { commands: ['true'] } } }));
  vi.stubEnv(FAKE_SCRIPT_VARIABLE, script);
  for (const variable of Object.values(HARNESS_SOURCE_VARIABLES)) vi.stubEnv(variable, dir);
  vi.stubEnv(HOLDOUT_VARIABLE, hxHoldout());
  for (const variable of Object.values(JUDGE_KEY_VARIABLES)) {
    const keyDir = tempDir('bench-rows-judge-key-');
    chmodSync(keyDir, 0o700);
    const key = join(keyDir, 'key');
    writeFileSync(key, 'sk-fake-judge-key-NOT-A-KEY\n');
    chmodSync(key, 0o600);
    vi.stubEnv(variable, key);
  }
}

const JUDGE_KEYS: readonly string[] = Object.values(JUDGE_KEY_VARIABLES);

/**
 * `bench judge`, `bench judge sample` or `bench judge reference` with priced models and the command's own clients (task-217). Both vendors are
 * in every panel, so the key the row blanks stops the command before any call.
 */
async function judging(command: BenchCommand): Promise<Invocation> {
  const fixture = await judgeFixture({ models: ['claude-opus-5-6', 'gpt-6.2-sol', 'claude-sonnet-5-6'] });
  const ports = { ...fixture.ports, judge: {} };
  vi.stubEnv(HOLDOUT_VARIABLE, fixture.judged.holdout);
  if (command === 'judge')
    return { root: fixture.repo.root, argv: ['judge', fixture.execution, '--allow-spending'], ports };
  rateSample(fixture.repo.root, fixture.judged.holdout);
  if (command === 'judge reference') {
    const reference = join(fixture.judged.holdout, 'reference', HX.id, '1.0', ANSWER);
    mkdirSync(dirname(reference), { recursive: true });
    writeFileSync(reference, 'The reference.\n');
    return {
      root: fixture.repo.root,
      argv: ['judge', 'reference', `${HX.id}@1.0`, 'j1', '--allow-spending'],
      ports,
    };
  }
  return {
    root: fixture.repo.root,
    argv: ['judge', 'sample', `${HX.id}@1.0`, 'j1', '--allow-spending'],
    ports,
  };
}

/** A command line to run, in a repository, with the ports it needs (none: the real ones, never reached). */
interface Invocation {
  readonly root: string;
  readonly argv: readonly string[];
  readonly ports?: Ports;
  /** The clock the command reads, when it is not now. */
  readonly now?: number;
  /** What `main()` must print on stdout when the command runs on without the variable. */
  readonly runsOnWith?: string;
}

async function bench(invocation: Invocation) {
  let stdout = '';
  let stderr = '';
  const code = await main(
    [...invocation.argv],
    {
      stdout: (text) => (stdout += text),
      stderr: (text) => (stderr += text),
      ...(invocation.now === undefined ? {} : { now: () => invocation.now ?? 0 }),
    },
    invocation.ports,
    invocation.root,
  );
  return { code, stdout, stderr };
}

/** The agent each agent variable belongs to, as a campaign or a profile pins it. */
function agentOf(variable: string): Record<string, unknown> {
  if (variable === TOKEN_VARIABLE)
    return { name: 'claude-code', version: '2.1.280', effort: { 'fake-model': 'high' } };
  if (variable === CODEX_AUTH_VARIABLE)
    return { name: 'codex', version: '0.162.1', effort: { 'fake-model': 'medium' } };
  return { name: 'fake', version: '1.0.0' };
}

/** The harness tool whose clone `variable` names, if it names one. */
function toolOf(variable: string): string | undefined {
  return Object.entries(HARNESS_SOURCE_VARIABLES).find(([, name]) => name === variable)?.[0];
}

const SHA = '3df305ea198d7e2ca0da73bfb12b14af865e9922';

/** `bench campaign run` of a campaign that needs `variable`, real ports for the fake agent's script. */
function campaignRun(variable: string): Invocation {
  const tool = toolOf(variable);
  const yaml = {
    ...completeCampaignYaml(),
    harnesses:
      tool === undefined ? {} : { [tool]: { tool, version: tool === 'speckit' ? 'v1.1.0' : '3df305e' } },
    arms: tool === undefined ? ['baseline'] : ['baseline', tool],
    scenarios: [{ id: 'S1', version: '1.0' }],
    repetitions: { S1: 1 },
    agent: agentOf(variable),
    models: { default: 'fake-model' },
  };
  const { root, file } = writeRepo(yaml, ['S1@1.0']);
  if (tool !== undefined) {
    rmSync(join(root, 'arms', tool), { recursive: true, force: true });
    cpSync(repoPath(join('arms', tool)), join(root, 'arms', tool), { recursive: true });
  }
  return {
    root,
    argv: ['campaign', 'run', file, '--allow-spending'],
    ...(variable === FAKE_SCRIPT_VARIABLE ? {} : { ports: doubles() }),
  };
}

/** `bench scenario dry-run` of T3 in the arm and with the agent that need `variable`. */
function dryRun(variable: string): Invocation {
  const tool = toolOf(variable);
  const root = tempDir('bench-rows-dry-run-');
  cpSync(repoPath('test/fixtures/scenarios/T3'), join(root, 'scenarios', 'T3'), { recursive: true });
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
  writeArmsNamed(root, ['baseline']);
  if (tool !== undefined) cpSync(repoPath(join('arms', tool)), join(root, 'arms', tool), { recursive: true });
  const harnesses =
    tool === undefined ? {} : { [tool]: { tool, version: tool === 'speckit' ? 'v1.1.0' : '3df305e' } };
  const profile = { ...dryRunProfileYaml(), harnesses, agent: agentOf(variable) };
  // Codex's dry runs read their own profile (dl-024): the first the scope allows, run before its end.
  const codex = variable === CODEX_AUTH_VARIABLE;
  const profileFile = codex ? 'campaigns/codex-baseline.dry-run.yaml' : undefined;
  if (profileFile === undefined) writeDryRunProfile(root, profile);
  else {
    mkdirSync(join(root, 'campaigns'), { recursive: true });
    writeDryRunProfile(root, profile);
    copyFileSync(join(root, 'scenarios', 'dry-run.yaml'), join(root, profileFile));
  }
  return {
    root,
    argv: [
      'scenario',
      'dry-run',
      'T3@1.0',
      '--arm',
      tool ?? 'baseline',
      '--allow-spending',
      ...(profileFile === undefined ? [] : ['--profile', profileFile]),
    ],
    ...(codex ? { now: Date.parse('2026-11-01T00:00:00Z') } : {}),
    ...(variable === FAKE_SCRIPT_VARIABLE ? {} : { ports: doubles({ commits: { '3df305e': SHA } }) }),
  };
}

/** `bench scenario configure` of S1@1.1 for the harness arm, with the agent that needs `variable`. */
function configure(variable: string): Invocation {
  const tool = toolOf(variable) ?? 'wingfoil';
  const root = configureRepo(['S1@1.1'], [tool], variable === TOKEN_VARIABLE ? 'claude-code' : 'fake');
  if (variable === CODEX_AUTH_VARIABLE) {
    const profile = join(root, 'configuring', 'profile.yaml');
    const yaml = parse(readFileSync(profile, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      profile,
      stringify({ ...yaml, agent: agentOf(variable), models: { default: 'fake-model' } }),
    );
  }
  return {
    root,
    argv: ['scenario', 'configure', 'S1@1.1', '--arm', tool, '--allow-spending'],
    ...(variable === FAKE_SCRIPT_VARIABLE ? {} : { ports: configurePorts(tool) }),
  };
}

/** `bench score` of a stored run: of HX (a full hold-out version), or of T3 (hold-out additions). */
async function score(full: boolean): Promise<Invocation> {
  const fixture = full
    ? await storedRun({ scenario: HX.id, holdout: hxHoldout(), steps: [HX_STEP_1, HX_STEP_2.recorded] })
    : await storedRun({ steps: [{}, CANCEL] });
  const { docker } = scoringDocker();
  return {
    root: fixture.root,
    argv: ['score', EXECUTION],
    ports: { docker, git: gitCli(systemProcess), agent: NO_AGENT },
    ...(full ? {} : { runsOnWith: 'hold-out not scored' }),
  };
}

/** A full hold-out version's dry run: HX in the baseline arm with the fake agent. */
function hxDryRun(): Invocation {
  const root = hxRepository();
  writeArmsNamed(root, ['baseline']);
  writeDryRunProfile(root, { ...dryRunProfileYaml(), harnesses: {} });
  return {
    root,
    argv: ['scenario', 'dry-run', `${HX.id}@${HX.version}`, '--arm', 'baseline'],
    ports: doubles(),
  };
}

/** How each row's command is run without the row's variable: one entry per variable and command. */
async function invocationOf(row: RequirementRow, command: BenchCommand): Promise<Invocation> {
  if (JUDGE_KEYS.includes(row.variable)) return judging(command);
  if (row.variable !== HOLDOUT_VARIABLE) {
    if (command === 'campaign run') return campaignRun(row.variable);
    if (command === 'scenario dry-run') return dryRun(row.variable);
    if (command === 'scenario configure') return configure(row.variable);
  } else if (row.without === 'additions not scored') {
    if (command === 'score') return score(false);
  } else {
    if (command === 'campaign validate') {
      const { root, file } = hxCampaign();
      return { root, argv: ['campaign', 'validate', file] };
    }
    if (command === 'scenario validate')
      return { root: hxRepository(), argv: ['scenario', 'validate', `${HX.id}@${HX.version}`] };
    if (command === 'campaign run') {
      const { root, file } = hxCampaign();
      return { root, argv: ['campaign', 'run', file], ports: doubles() };
    }
    if (command === 'scenario dry-run') return hxDryRun();
    if (command === 'score') return score(true);
    // REQ-CLI-10 as amended in 1.81: the judge's commands read the hold-out (the items, the stored runs' private copies,
    // the ratings and the calibration's judgments) and are refused without its path, naming the variable
    if (command === 'judge') {
      const fixture = await judgeFixture();
      return {
        root: fixture.repo.root,
        argv: ['judge', fixture.execution, '--allow-spending'],
        ports: fixture.ports,
      };
    }
    if (command === 'judge calibrate')
      return {
        root: tempDir('bench-rows-judge-'),
        argv: ['judge', 'calibrate', `${HX.id}@${HX.version}`, 'j1'],
      };
    if (command === 'judge reference')
      return {
        root: tempDir('bench-rows-judge-'),
        argv: ['judge', 'reference', `${HX.id}@${HX.version}`, 'j1', '--allow-spending'],
      };
    if (command === 'judge sample')
      return {
        root: tempDir('bench-rows-judge-'),
        argv: ['judge', 'sample', `${HX.id}@${HX.version}`, 'j1', '--allow-spending'],
      };
  }
  throw new Error(`no invocation of '${command}' without ${row.variable} (${row.when}): write one here`);
}

describe("every command of every requirement row, run without the row's variable (task-197's review round 3, SF-F)", () => {
  const cases = REQUIREMENT_ROWS.flatMap((row) => row.commands.map((command) => ({ row, command })));

  it.each(cases.map(({ row, command }) => [command, row.variable, row.when, row, command] as const))(
    '%s without %s (%s) does what the row says',
    async (_label, variable, _when, row, command) => {
      stubMachine();
      const invocation = await invocationOf(row, command);
      vi.stubEnv(variable, '');
      const result = await bench(invocation);
      if (row.without === 'refused') {
        expect(result.code, result.stdout).toBe(1);
        expect(result.stderr).toContain(variable);
      } else {
        expect(result.stderr).toBe('');
        expect(result.stdout).toContain(invocation.runsOnWith);
      }
    },
  );
});

/**
 * The commands REQ-CLI-10 as amended in 1.70 says run for a full hold-out version without the hold-out path: the
 * card-only group (`campaign estimate` among them since task-201, whose loader reads the card alone) and the readers.
 * `campaign estimate` and `campaign presets` run below; the others, each in its own acceptance test:
 * `campaign compare` in comparison.test.ts, the readers in held-out-readers.test.ts, held-out-pack.test.ts and
 * held-out-cost.test.ts; `finding`, `site build` and `site publish` read the card through the site model (task-201's
 * pages).
 */
const WITHOUT_THE_PATH: readonly BenchCommand[] = [
  'campaign estimate',
  'campaign compare',
  'finding',
  'site build',
  'site publish',
  'run show',
  'run compare',
  'transcripts pack',
  'cost-components',
];

/** The commands that read no scenario's hold-out at all, or refuse a full hold-out version whatever the path. */
const OUTSIDE: readonly BenchCommand[] = ['campaign presets', 'scenario configure', 'images prune'];

describe('the commands REQ-CLI-10 runs without the hold-out path, for a full hold-out version', () => {
  it('campaign estimate reads the card alone: it is not refused for the missing path (round 1, nit a)', async () => {
    stubMachine();
    const { root, file } = hxCampaign();
    vi.stubEnv(HOLDOUT_VARIABLE, '');
    const result = await bench({ root, argv: ['campaign', 'estimate', file] });
    expect(result.stderr).not.toContain(HOLDOUT_VARIABLE);
    expect(result.stderr).not.toContain('held out in full');
  });

  it('campaign presets runs without the hold-out path (round 5, nit)', async () => {
    stubMachine();
    vi.stubEnv(HOLDOUT_VARIABLE, '');
    const result = await bench({ root: repoPath('.'), argv: ['campaign', 'presets'] });
    expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: '' });
  });

  it('campaign validate still refuses a campaign that runs a full hold-out version without the path', async () => {
    stubMachine();
    const { root, file } = hxCampaign();
    vi.stubEnv(HOLDOUT_VARIABLE, '');
    const result = await bench({ root, argv: ['campaign', 'validate', file] });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(HOLDOUT_VARIABLE);
    expect(result.stderr).toContain('HX@1.0');
  });

  it('classifies every command of the usage: in a row, task-201s, or outside', () => {
    const usage = [
      ...new Set(
        USAGE.split('\n')
          .map((line) => /bench ((?:[a-z-]+ ?)+?)(?= [<[]|$)/.exec(line)?.[1]?.trim())
          .filter((command): command is string => command !== undefined),
      ),
    ].sort();
    const classified = [
      ...REQUIREMENT_ROWS.filter((row) => row.variable === HOLDOUT_VARIABLE).flatMap((row) => row.commands),
      ...WITHOUT_THE_PATH,
      ...OUTSIDE,
    ];
    expect([...new Set(classified)].sort()).toEqual(usage);
  });
});

/** Every `.ts` file below `dir`, relative to the repository, `/`-separated. */
function sourcesOf(dir: string): string[] {
  return readdirSync(repoPath(dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourcesOf(`${dir}/${entry.name}`)
      : entry.name.endsWith('.ts')
        ? [`${dir}/${entry.name}`]
        : [],
  );
}

describe("a row's variable is read through variableValue alone (task-197's review round 4, N11)", () => {
  it('no source but preflight.ts reads a row variable from the environment directly', () => {
    const constants: Readonly<Record<string, string>> = {
      TOKEN_VARIABLE,
      CODEX_AUTH_VARIABLE,
      FAKE_SCRIPT_VARIABLE,
      HOLDOUT_VARIABLE,
      ...Object.fromEntries(
        Object.entries(JUDGE_KEY_VARIABLES).map(([vendor, variable]) => [
          `JUDGE_KEY_VARIABLES.${vendor}`,
          variable,
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(HARNESS_SOURCE_VARIABLES).map(([tool, variable]) => [
          `HARNESS_SOURCE_VARIABLES.${tool}`,
          variable,
        ]),
      ),
    };
    // Every row's variable has its constant here: a row added with a new variable adds it.
    expect([...new Set(REQUIREMENT_ROWS.map((row) => row.variable))].sort()).toEqual(
      [...new Set(Object.values(constants))].sort(),
    );
    const escape = (name: string) => name.replace(/[.$]/g, (char) => `\\${char}`);
    const keys = [...Object.keys(constants), ...Object.values(constants)].map(escape).join('|');
    const values = Object.values(constants).join('|');
    // `env[NAME]`, `env['BENCH_…']`, `env.BENCH_…`: a direct read of a row's variable, `process.env` or any `env`.
    const direct = new RegExp(`\\benv\\s*(?:\\[\\s*['"\`]?(?:${keys})\\b|\\.(?:${values})\\b)`);
    const reads = sourcesOf('src')
      .filter((file) => file !== 'src/cli/preflight.ts')
      .flatMap((file) =>
        readFileSync(repoPath(file), 'utf8')
          .split('\n')
          .flatMap((line, index) => (direct.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : [])),
      );
    expect(reads).toEqual([]);
  });
});
