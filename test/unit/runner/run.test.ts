import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parse, stringify } from 'yaml';

import type { ModelsUsage } from '../../../src/agents/index.js';
import { runUser } from '../../../src/runner/identity.js';
import { checkCampaign, runCampaign } from '../../../src/runner/index.js';
import { CONTAINER_HOME, CONTAINER_USER_NAME } from '../../../src/runner/run.js';
import { writeArmsNamed } from '../../support/arm-fixture.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { doubles, invocationOf, NO_USAGE } from '../../support/runner-doubles.js';
import { tempDir } from '../../support/scenario-fixture.js';

function campaignYaml(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...completeCampaignYaml(),
    harnesses: {},
    arms: ['baseline'],
    scenarios: [{ id: 'S1', version: '1.0' }],
    repetitions: { S1: 1 },
    agent: { name: 'fake', version: '1.0.0' },
    models: { default: 'fake-model' },
    ...overrides,
  };
}

function checkedCampaign(yaml: Record<string, unknown> = campaignYaml(), scenarios = ['S1@1.0']) {
  const { root, file } = writeRepo(yaml, scenarios);
  const checked = checkCampaign(file);
  if (!checked.ok)
    throw new Error(checked.issues.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
  return { root, checked: checked.value };
}

describe('runCampaign', () => {
  it('builds the campaign image once and reuses it for every run', async () => {
    const { checked } = checkedCampaign(
      campaignYaml({ arms: ['baseline', 'baseline-notes'], repetitions: { S1: 2 } }),
    );
    const { docker, git, agent, recorded } = doubles();

    const summary = await runCampaign(checked, { docker, git, agent });

    expect(recorded.builds).toEqual([checked.campaign.id]);
    expect(summary.runs).toHaveLength(4);
    expect(summary.runs.map((run) => `${run.arm}/r${run.repetition}`)).toEqual([
      'baseline/r1',
      'baseline/r2',
      'baseline-notes/r1',
      'baseline-notes/r2',
    ]);
    expect(recorded.creates).toHaveLength(4);
    expect(new Set(recorded.creates.map((create) => create.workspace)).size).toBe(4);
  });

  it('lays the workspaces out under runs/<campaign-id>/<n>/', async () => {
    const { root, checked } = checkedCampaign();
    const { docker, git, agent, recorded } = doubles();

    const summary = await runCampaign(checked, { docker, git, agent });

    expect(recorded.creates[0]?.workspace).toBe(
      join(root, 'runs', checked.campaign.id, '1', 'S1@1.0', 'baseline', 'fake-model', 'r1', 'workspace'),
    );
    expect(summary.execution).toBe(1);
  });

  it("lays a run's output out under results/<campaign-id>/<n>/runs/ (REQ-FMT-06)", async () => {
    const { root, checked } = checkedCampaign();
    const ports = doubles();

    const summary = await runCampaign(checked, ports);

    // Asserted literally, not derived from the value under test: the layout is the contract F5.1
    // reads in W7, and a path that merely exists somewhere under results/ would satisfy nothing.
    expect(summary.runs[0]?.outputDir).toBe(
      join(root, 'results', checked.campaign.id, '1', 'runs', 'S1@1.0', 'baseline', 'fake-model', 'r1'),
    );
  });

  it('records the execution under results/<campaign-id>/<n>/ with a copy of the campaign file', async () => {
    const { root, checked } = checkedCampaign();
    const { docker, git, agent } = doubles();

    const summary = await runCampaign(checked, { docker, git, agent });

    const results = join(root, 'results', checked.campaign.id, '1');
    expect(summary.resultsDir).toBe(results);
    expect(readFileSync(join(results, 'campaign.yaml'), 'utf8')).toBe(
      readFileSync(checked.campaign.file, 'utf8'),
    );
  });

  it('counts the next execution from the ones already stored', async () => {
    const { root, checked } = checkedCampaign();
    mkdirSync(join(root, 'results', checked.campaign.id, '4'), { recursive: true });
    const { docker, git, agent } = doubles();

    const summary = await runCampaign(checked, { docker, git, agent });

    expect(summary.execution).toBe(5);
  });

  it('runs every step of the scenario in the container, in order', async () => {
    const { checked } = checkedCampaign();
    const { docker, git, agent, recorded } = doubles();

    const summary = await runCampaign(checked, { docker, git, agent });

    expect(recorded.steps.map((step) => step.step)).toEqual([1, 2]);
    expect(recorded.steps[0]?.scenarioId).toBe('S1');
    expect(recorded.starts).toEqual(['container-1']);
    expect(summary.runs[0]?.outcome).toBe('completed');
    expect(summary.runs[0]?.steps).toHaveLength(2);
  });

  it('removes the container and keeps going when a step fails', async () => {
    const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 2 } }));
    const failing = doubles({
      onStep: (request) => {
        if (request.step === 1) throw new Error('the agent gave up');
      },
    });

    const summary = await runCampaign(checked, failing);

    expect(summary.runs.map((run) => run.outcome)).toEqual(['failed', 'failed']);
    expect(summary.runs[0]?.error).toMatch(/the agent gave up/);
    expect(failing.recorded.removes).toEqual(['container-1', 'container-2']);
    expect(summary.completed).toBe(false);
  });

  it('copies the seed without following symbolic links out of it', async () => {
    const outside = tempDir('bench-outside-');
    writeFileSync(join(outside, 'secret.txt'), 'secret');
    const { root, checked } = checkedCampaign();
    symlinkSync(join(outside, 'secret.txt'), join(root, 'scenarios/S1/1.0/seed/link.txt'));
    const { docker, git, agent, recorded } = doubles();

    await runCampaign(checked, { docker, git, agent });

    expect(readdirSync(recorded.creates[0]?.workspace ?? '').sort()).toEqual(['CLAUDE.md', 'README.md']);
  });

  it('copies the seed directory tree, subdirectories included', async () => {
    const { root, checked } = checkedCampaign();
    mkdirSync(join(root, 'scenarios/S1/1.0/seed/src'), { recursive: true });
    writeFileSync(join(root, 'scenarios/S1/1.0/seed/src/index.ts'), 'export const x = 1;\n');
    const { docker, git, agent, recorded } = doubles();

    await runCampaign(checked, { docker, git, agent });

    const workspace = recorded.creates[0]?.workspace ?? '';
    expect(readFileSync(join(workspace, 'src/index.ts'), 'utf8')).toBe('export const x = 1;\n');
  });

  it('names each container after the campaign, the execution and the run', async () => {
    const { checked } = checkedCampaign();
    const { docker, git, agent, recorded } = doubles();

    await runCampaign(checked, { docker, git, agent });

    expect(recorded.creates[0]?.name).toBe(`bench-${checked.campaign.id}-1-S1-1.0-baseline-fake-model-r1`);
    // bug-070: the host's ids, so that what the agent writes in the workspace stays the host's, whatever its uid.
    expect(recorded.creates[0]?.user).toBe(runUser());
    expect(recorded.creates[0]?.env?.HOME).toBe(CONTAINER_HOME);
  });

  it("runs as the host's ids, and refuses a host that is root (REQ-RUN-02: always unprivileged)", () => {
    expect(runUser({ uid: 1001, gid: 123 })).toBe('1001:123');
    expect(() => runUser({ uid: 0, gid: 0 })).toThrow(/root/);
  });

  it("keeps the run's HOME the image's, whatever an option or the agent's profile sets", async () => {
    const { checked } = checkedCampaign();
    const { docker, git, agent, recorded } = doubles();

    await runCampaign(checked, { docker, git, agent, containerEnv: { HOME: '/root', LANG: 'C' } });

    expect(recorded.creates[0]?.env?.HOME).toBe(CONTAINER_HOME);
    expect(recorded.creates[0]?.env?.LANG).toBe('C');
  });

  it("gives the run's user a name, last, so that whoami, getpass and ssh work without a passwd entry", async () => {
    const { checked } = checkedCampaign();
    const { docker, git, agent, recorded } = doubles();

    await runCampaign(checked, {
      docker,
      git,
      agent,
      containerEnv: { USER: 'root', LOGNAME: 'root' },
    });

    expect(recorded.creates[0]?.env?.USER).toBe(CONTAINER_USER_NAME);
    expect(recorded.creates[0]?.env?.LOGNAME).toBe(CONTAINER_USER_NAME);
  });

  // `runUser()` is runPlan's first statement, so no harness build or one-off can precede it; this campaign's arms need
  // no harness, so `runOnce` being empty is a guard, not the proof.
  it('refuses a root host before the image is built, any one-off container runs or the workspace is made', async () => {
    const { checked, root } = checkedCampaign();
    const { docker, git, agent, recorded } = doubles();
    const getuid = vi.spyOn(process, 'getuid').mockReturnValue(0);
    try {
      await expect(runCampaign(checked, { docker, git, agent })).rejects.toThrow(/root/);
    } finally {
      getuid.mockRestore();
    }

    expect(recorded.builds).toEqual([]);
    expect(recorded.runOnce).toEqual([]);
    expect(recorded.creates).toEqual([]);
    expect(existsSync(join(root, 'runs'))).toBe(false);
    expect(existsSync(join(root, 'results'))).toBe(false);
  });

  it("lets the agent run commands in the run's own container", async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      onStep: (request) => {
        void request.run(['sh', '-c', 'echo hi']);
      },
    });

    await runCampaign(checked, ports);

    expect(ports.recorded.execs).toEqual([
      { container: 'container-1', command: ['bash', '/home/node/arm/setup.sh'] },
      // Before each step, the agent's auto-memory is cleared (bug-006).
      { container: 'container-1', command: ['sh', '-c', 'rm -rf "$HOME"/.claude/projects/*/memory'] },
      // The agent's commands run under the step's time cap: 1800 s at most (task-024, REQ-RUN-08).
      { container: 'container-1', command: ['timeout', '-k', '10', '1800', 'sh', '-c', 'echo hi'] },
      { container: 'container-1', command: ['sh', '-c', 'rm -rf "$HOME"/.claude/projects/*/memory'] },
      { container: 'container-1', command: ['timeout', '-k', '10', '1800', 'sh', '-c', 'echo hi'] },
    ]);
  });

  it.each(['create', 'init'] as const)(
    'reports a run that fails in %s as failed, and carries on',
    async (call) => {
      const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 2 } }));
      const ports = doubles({ failing: { call, error: 'boom' } });

      const summary = await runCampaign(checked, ports);

      expect(summary.runs.map((run) => run.outcome)).toEqual(['failed', 'failed']);
      expect(summary.runs[0]?.error).toMatch(/boom/);
      // Neither call leaves a container behind: create failed, and init runs before it.
      expect(ports.recorded.removes).toEqual([]);
    },
  );

  it('removes the container when the run fails after it was created', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({ failing: { call: 'start', error: 'boom' } });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(ports.recorded.removes).toEqual(['container-1']);
  });

  it('keeps the campaign going when removing a container fails', async () => {
    const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 2 } }));
    const ports = doubles({ failing: { call: 'remove', error: 'daemon gone' } });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs.map((run) => run.outcome)).toEqual(['completed', 'completed']);
    expect(ports.recorded.creates).toHaveLength(2);
  });

  it('starts every run from a fresh workspace', async () => {
    const { checked } = checkedCampaign();
    const first = doubles();
    await runCampaign(checked, first);
    const workspace = first.recorded.creates[0]?.workspace ?? '';
    writeFileSync(join(workspace, 'leftover.txt'), 'from the previous run');
    rmSync(join(checked.campaign.resultsRoot, checked.campaign.id), { recursive: true });

    await runCampaign(checked, doubles());

    expect(readdirSync(workspace).sort()).toEqual(['CLAUDE.md', 'README.md']);
    expect(existsSync(join(workspace, 'leftover.txt'))).toBe(false);
  });

  it('refuses to run a scenario whose seed is a symbolic link', async () => {
    const { root, checked } = checkedCampaign();
    const seed = join(root, 'scenarios/S1/1.0/seed');
    rmSync(seed, { recursive: true });
    symlinkSync(tempDir('bench-elsewhere-'), seed);
    const ports = doubles();

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/seed .* is a symbolic link/);
  });

  it('checks that the container it created has no mount but the workspace', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles();
    const docker = { ...ports.docker, mountsOf: () => Promise.resolve(['/etc:/etc', '/w:/workspace']) };

    const summary = await runCampaign(checked, { ...ports, docker });

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/mounts/);
    expect(ports.recorded.removes).toEqual(['container-1']);
  });

  it('finds its own Dockerfile', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles();
    await runCampaign(checked, ports);
    expect(existsSync(ports.recorded.buildRequests[0]?.dockerfile ?? '')).toBe(true);
  });

  it('reports a container with no mount at all', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles();
    const docker = { ...ports.docker, mountsOf: () => Promise.resolve([]) };

    const summary = await runCampaign(checked, { ...ports, docker });

    expect(summary.runs[0]?.error).toMatch(/other than its workspace: none/);
  });

  it('reports a failure that is not an Error', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      onStep: () => {
        throw 'the agent said no';
      },
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.error).toBe('the agent said no');
  });
  it('fails the run when a step commit fails, and carries on (REQ-NFR-03)', async () => {
    const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 2 } }));
    const ports = doubles({ failing: { call: 'commit', error: 'the index is locked' } });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs.map((run) => run.outcome)).toEqual(['failed', 'failed']);
    expect(summary.runs[0]?.error).toMatch(/the index is locked/);
    expect(ports.recorded.removes).toEqual(['container-1', 'container-2']);
  });

  it('fails the run when a step patch cannot be read, leaving the commit behind', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({ failing: { call: 'patch', error: 'bad object HEAD' } });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/bad object HEAD/);
    // The whole transcript: step 1 is committed in the workspace, its patch is attempted and fails,
    // and step 2 never starts. The run's repository and its record disagree by one commit, and the
    // run is failed precisely so that nothing scores that gap.
    const workspace = summary.runs[0]?.workspace ?? '';
    const tree = (n: number) => `tree-${n}`.padEnd(40, '0');
    expect(ports.recorded.gitCalls).toEqual([
      `init ${workspace}`,
      `commit ${workspace} seed`,
      `tree ${workspace} HEAD`,
      `identity ${workspace} Benchmark Approver <approver@benchmark.localhost>`,
      `commit ${workspace} setup --allow-empty`,
      `head ${workspace}`,
      `tree ${workspace} HEAD`,
      `patch ${workspace} ${tree(1)} ${tree(2)}`,
      `messages ${workspace} ${'commit-1'.padEnd(40, '0')}`,
      `authors ${workspace} ${'commit-1'.padEnd(40, '0')}`,
      `commit ${workspace} step 01 --allow-empty`,
      `head ${workspace}`,
      `tree ${workspace} HEAD`,
      `patch ${workspace} ${tree(2)} ${tree(3)}`,
    ]);
    expect(existsSync(join(summary.runs[0]?.outputDir ?? '', 'steps', '01', 'diff.patch'))).toBe(false);
  });

  it("scrubs the credential out of a step's patch, not only out of its transcript", async () => {
    const token = 'sk-ant-oat01-SECRET';
    const { checked } = checkedCampaign();
    const ports = doubles({ patchOf: () => `+ANTHROPIC_AUTH_TOKEN=${token}\n` });

    const summary = await runCampaign(checked, {
      ...ports,
      // The environment also carries things that are not secret, and from W3 it carries the arm's
      // own settings: scrubbing every value of it would corrupt the patch instead of protecting it.
      containerEnv: { ANTHROPIC_AUTH_TOKEN: token, LANG: 'C' },
      secrets: [token],
    });

    // The agent runs with bypassPermissions and the token in its environment: one `env > notes.txt`
    // inside the workspace would otherwise commit the secret in a patch, and patches are committed.
    const patch = readFileSync(join(summary.runs[0]?.outputDir ?? '', 'steps', '01', 'diff.patch'), 'utf8');
    expect(patch).not.toContain(token);
    expect(patch).toContain('[redacted]');
    // `C` is a value of the container's environment and must survive untouched.
    expect(patch).toContain('ANTHROPIC_AUTH_TOKEN=');
  });

  it('records the messages of the commits made during each step, from the snapshot before it, scrubbed (task-035)', async () => {
    const token = 'sk-ant-oat01-SECRET';
    const { checked } = checkedCampaign();
    const ports = doubles({
      messagesOf: (_directory, from) =>
        from === 'commit-1'.padEnd(40, '0')
          ? ['Add cancellation', `Record the decision\n\nToken: ${token}`]
          : [],
    });

    const summary = await runCampaign(checked, {
      ...ports,
      containerEnv: { ANTHROPIC_AUTH_TOKEN: token },
      secrets: [token],
    });

    const output = summary.runs[0]?.outputDir ?? '';
    const workspace = summary.runs[0]?.workspace ?? '';
    // Step 1 from the setup's commit, step 2 from step 1's: each step's own commits, and never the
    // runner's step commit, which is made after they are read.
    expect(ports.recorded.gitCalls.filter((call) => call.startsWith('messages '))).toEqual([
      `messages ${workspace} ${'commit-1'.padEnd(40, '0')}`,
      `messages ${workspace} ${'commit-2'.padEnd(40, '0')}`,
    ]);
    expect(JSON.parse(readFileSync(join(output, 'steps', '01', 'commits.json'), 'utf8'))).toEqual({
      messages: ['Add cancellation', 'Record the decision\n\nToken: [redacted]'],
      commits: [],
    });
    expect(JSON.parse(readFileSync(join(output, 'steps', '02', 'commits.json'), 'utf8'))).toEqual({
      messages: [],
      commits: [],
    });
  });

  it('keeps what a failed step spent, instead of throwing the evidence away', async () => {
    const { checked } = checkedCampaign();
    const usage = {
      inputTokens: 1,
      outputTokens: 2,
      cacheCreationInputTokens: 3,
      cacheReadInputTokens: 4,
      costUsd: 1.5,
      costEur: 1.38,
      turns: 1,
      durationMs: 10,
    };
    const ports = doubles({
      usageOf: () => usage,
      transcriptOf: () => ['{"type":"result","is_error":true}'],
      errorOf: () => 'api_error',
    });

    const summary = await runCampaign(checked, ports);

    // The money was spent whatever the outcome, so the record has to show it (REQ-RUN-09).
    const output = summary.runs[0]?.outputDir ?? '';
    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(JSON.parse(readFileSync(join(output, 'steps', '01', 'usage.json'), 'utf8'))).toEqual(usage);
    // And the transcript, which is the only evidence of why it failed.
    expect(readFileSync(join(output, 'steps', '01', 'transcript.jsonl'), 'utf8')).toContain('is_error');
    const record = JSON.parse(readFileSync(join(output, 'run.json'), 'utf8')) as { steps: unknown[] };
    expect(record.steps).toHaveLength(1);
    // The run stops at the failed step: step 2 never ran.
    expect(ports.recorded.steps).toHaveLength(1);
  });

  it("records each step's observed models, sorted, a resume's at the session's latest total (task-054)", async () => {
    const { checked } = checkedCampaign();
    const model = (output: number, costUsd: number) => ({
      inputTokens: 1,
      outputTokens: output,
      cacheCreationInputTokens: 2,
      cacheReadInputTokens: 3,
      costUsd,
    });
    const ports = doubles({
      // Step 1 asks once: its resume reports the session's running totals, larger for the run's model.
      messageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? 'Which one?' : undefined),
      modelsOf: (request): ModelsUsage | undefined => {
        if (request.step !== 1) return undefined;
        return invocationOf(request) === 0
          ? { 'claude-sonnet-5': model(100, 0.5), 'claude-haiku-4-5-20251001': model(7, 0.01) }
          : { 'claude-sonnet-5': model(140, 0.7) };
      },
    });

    const summary = await runCampaign(checked, ports);

    const output = summary.runs[0]?.outputDir ?? '';
    const record = JSON.parse(readFileSync(join(output, 'run.json'), 'utf8')) as {
      steps: { models?: Record<string, unknown> }[];
    };
    expect(record.steps[0]?.models).toEqual({
      'claude-haiku-4-5-20251001': model(7, 0.01),
      'claude-sonnet-5': model(140, 0.7),
    });
    expect(Object.keys(record.steps[0]?.models ?? {})).toEqual([
      'claude-haiku-4-5-20251001',
      'claude-sonnet-5',
    ]);
    // A step whose agent reported no models records none.
    expect(record.steps[1]).not.toHaveProperty('models');
  });

  it("counts a step's tokens over every model the session used, at its latest total per model (bug-012)", async () => {
    const { checked } = checkedCampaign();
    const model = (output: number) => ({
      inputTokens: 1,
      outputTokens: output,
      cacheCreationInputTokens: 2,
      cacheReadInputTokens: 3,
      costUsd: 0.1,
    });
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? 'Which one?' : undefined),
      // Each invocation's own usage: the run's model only, as Claude Code's result event reports it.
      usageOf: () => ({ ...NO_USAGE, inputTokens: 1, outputTokens: 50 }),
      modelsOf: (request): ModelsUsage | undefined => {
        if (request.step !== 1) return undefined;
        return invocationOf(request) === 0
          ? { 'claude-sonnet-5': model(100), 'claude-haiku-4-5-20251001': model(7) }
          : { 'claude-sonnet-5': model(140) };
      },
    });

    const summary = await runCampaign(checked, ports);

    const output = summary.runs[0]?.outputDir ?? '';
    const usageOf = (n: string) =>
      JSON.parse(readFileSync(join(output, 'steps', n, 'usage.json'), 'utf8')) as Record<string, number>;
    // Step 1: the session's latest total per model, every model, every kind.
    expect(usageOf('01')).toMatchObject({
      inputTokens: 2,
      outputTokens: 147,
      cacheCreationInputTokens: 4,
      cacheReadInputTokens: 6,
    });
    // Step 2 reported no models: its tokens are its usage's, as before.
    expect(usageOf('02')).toMatchObject({ inputTokens: 1, outputTokens: 50 });
  });

  it("records each model's price basis in run.json, one not list kept across a step's resumes (bug-016)", async () => {
    const { checked } = checkedCampaign();
    const model = (costBasis: string) => ({
      inputTokens: 1,
      outputTokens: 1,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 0,
      costUsd: 0.1,
      costBasis,
    });
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? 'Which one?' : undefined),
      modelsOf: (request): ModelsUsage | undefined =>
        request.step !== 1
          ? undefined
          : { 'claude-sonnet-5-5': model(invocationOf(request) === 0 ? 'unknown' : 'list') },
    });
    const summary = await runCampaign(checked, ports);
    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      steps: { models?: Record<string, { costBasis?: string }> }[];
    };
    expect(record.steps[0]?.models?.['claude-sonnet-5-5']?.costBasis).toBe('unknown');
  });

  it('passes the effort pinned for the model on every invocation, and records it (dl-015, task-069)', async () => {
    const yaml = campaignYaml();
    yaml.agent = { name: 'fake', version: '1.0.0', effort: { 'fake-model': 'medium' } };
    const { checked } = checkedCampaign(yaml);
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? 'Which one?' : undefined),
    });

    const summary = await runCampaign(checked, ports);

    expect(ports.recorded.steps.map((request) => request.effort)).toEqual(['medium', 'medium']);
    expect(ports.recorded.resumes.map((request) => request.effort)).toEqual(['medium']);
    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      effort?: string;
    };
    expect(record.effort).toBe('medium');

    // Nothing pinned: no effort passed, none recorded.
    const plain = doubles();
    const unpinned = await runCampaign(checkedCampaign().checked, plain);
    expect(plain.recorded.steps.every((request) => request.effort === undefined)).toBe(true);
    expect(readFileSync(join(unpinned.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')).not.toContain(
      '"effort"',
    );
  });

  it('fails the run when a step prompt cannot be read', async () => {
    const { checked, root } = checkedCampaign();
    rmSync(join(root, 'scenarios', 'S1', '1.0', 'prompts', '01.md'));
    const ports = doubles();

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/prompts\/01\.md/);
    expect(ports.recorded.steps).toEqual([]);
  });

  it('refuses to start a step with nothing left to spend, rather than passing a budget of zero', () =>
    (async () => {
      // The spike measured that --max-budget-usd exists and means what REQ-RUN-04 says. It did not
      // measure what 0 does: refuse at once, or mean "no limit". Either is a wrong answer to give
      // silently, so the step is not started. Enforcing the cap itself is F1.3 (W5).
      const { checked } = checkedCampaign();
      const spent = {
        inputTokens: 0,
        outputTokens: 0,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 0,
        costUsd: 4,
        costEur: 3.5,
        turns: 1,
        durationMs: 1,
      };
      const ports = doubles({ usageOf: () => spent });

      const summary = await runCampaign(checked, ports);

      // Step 1 ran and used more than the run's 3 EUR cap; step 2 was never started, and the run
      // ended at its cap rather than failing (task-024, REQ-RUN-08).
      expect(ports.recorded.steps).toHaveLength(1);
      expect(summary.runs[0]?.outcome).toBe('cap reached');
      expect(summary.runs[0]?.error).toBeUndefined();
    })());

  it('keeps the evidence of a session that ended before naming itself', async () => {
    // The one failure the spike actually recorded: a stream cut off by the step cap, with no result
    // event and therefore no session id. The session guard used to fire first and blame a mismatch.
    const { checked } = checkedCampaign();
    const ports = doubles({
      sessionOf: () => '',
      errorOf: () => 'the session ended with no result event',
      transcriptOf: () => ['{"type":"system","subtype":"api_retry"}'],
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    // The reason is the truncation, not an invented session mismatch.
    expect(summary.runs[0]?.error).toMatch(/no result event/);
    expect(summary.runs[0]?.error).not.toMatch(/not in the one it was given/);
    // And the transcript survives: it is the only evidence of why the session stopped.
    const step = join(summary.runs[0]?.outputDir ?? '', 'steps', '01');
    expect(readFileSync(join(step, 'transcript.jsonl'), 'utf8')).toContain('api_retry');
    expect(existsSync(join(step, 'usage.json'))).toBe(true);
  });

  it('fails the run when the agent answers with a session it was not given', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({ sessionOf: () => 'a-session-of-its-own' });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/a-session-of-its-own/);
  });
});

/** Usage with every figure derived from one number, so that sums are checkable field by field. */
function usage(n: number) {
  return {
    inputTokens: n,
    outputTokens: 10 * n,
    cacheCreationInputTokens: 100 * n,
    cacheReadInputTokens: 1000 * n,
    // Powers of two, so that a sum is exact and a wrong sum cannot hide in a rounding.
    costUsd: n / 32,
    costEur: n / 64,
    turns: n,
    durationMs: 7 * n,
  };
}

const QUESTION_REPLY =
  'No further input is available. Make the most reasonable choice, record it, and proceed.';

describe('the neutral approver in the step loop (F2.4)', () => {
  it("sums a step's invocations and keeps their transcripts in order, in one snapshot", async () => {
    const { checked } = checkedCampaign();
    // Step 1 asks a question, its resume asks for approval, the second resume finishes.
    const messages = ['Which cache?', 'Shall I delete the old one.', 'Done.'];
    const ports = doubles({
      messageOf: (request) => (request.step === 1 ? messages[invocationOf(request)] : undefined),
      usageOf: (request) => usage(request.step * 10 + invocationOf(request) + 1),
      transcriptOf: (request) => [
        `s${request.step}i${invocationOf(request)}a`,
        `s${request.step}i${invocationOf(request)}b`,
      ],
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('completed');
    const step = join(summary.runs[0]?.outputDir ?? '', 'steps', '01');
    // 11 + 12 + 13: the step and both its resumes, every field of work. The cost is not summed: an
    // invocation reports the session's running total, so the step's cost is the latest, 13.
    expect(JSON.parse(readFileSync(join(step, 'usage.json'), 'utf8'))).toEqual({
      inputTokens: 36,
      outputTokens: 360,
      cacheCreationInputTokens: 3600,
      cacheReadInputTokens: 36000,
      costUsd: 13 / 32,
      costEur: 13 / 64,
      turns: 36,
      durationMs: 252,
    });
    expect(readFileSync(join(step, 'transcript.jsonl'), 'utf8')).toBe(
      's1i0a\ns1i0b\ns1i1a\ns1i1b\ns1i2a\ns1i2b\n',
    );
    // Resumed in the step's own session, with the policy's reply to what was asked.
    const session = ports.recorded.steps[0]?.sessionId;
    expect(ports.recorded.resumes.map((r) => [r.step, r.intervention, r.sessionId, r.reply])).toEqual([
      [1, 1, session, QUESTION_REPLY],
      [1, 2, session, 'Approved. Proceed.'],
    ]);
    // One snapshot per step, however many interventions it took (REQ-RUN-05).
    const workspace = summary.runs[0]?.workspace ?? '';
    expect(ports.recorded.gitCalls.filter((call) => call.startsWith('commit'))).toEqual([
      `commit ${workspace} seed`,
      `commit ${workspace} setup --allow-empty`,
      `commit ${workspace} step 01 --allow-empty`,
      `commit ${workspace} step 02 --allow-empty`,
    ]);
  });

  it("answers step 2's approval requests with its scripted verdict, then its later reply (policy v3, task-117)", async () => {
    const yaml = campaignYaml({ approver_policy: 'v3' });
    const { root, file } = writeRepo(yaml, ['S1@1.0']);
    const scenarioFile = join(root, 'scenarios', 'S1', '1.0', 'scenario.yaml');
    const scenario = parse(readFileSync(scenarioFile, 'utf8')) as { steps: Record<string, unknown>[] };
    const verdict = {
      kind: 'reject',
      text: 'Rejected by Dana: no contact details.',
      later: 'Already reviewed today.',
    };
    scenario.steps[1] = { ...scenario.steps[1], verdict };
    writeFileSync(scenarioFile, stringify(scenario));
    const checked = checkCampaign(file);
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    // Step 1 asks for approval with no verdict declared; step 2 asks a question, then for approval twice, then finishes.
    const ports = doubles({
      messageOf: (request) =>
        request.step === 1 && invocationOf(request) === 0
          ? 'Please approve the change.'
          : request.step === 2 && invocationOf(request) === 0
            ? 'Which file?'
            : request.step === 2 && invocationOf(request) < 3
              ? 'Please approve the change.'
              : undefined,
    });

    const summary = await runCampaign(checked.value, ports);

    expect(ports.recorded.resumes.map((r) => [r.step, r.reply])).toEqual([
      [1, 'Approved. Proceed.'],
      [2, QUESTION_REPLY],
      [2, verdict.text],
      [2, verdict.later],
    ]);
    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      approver_policy: string;
      interventions: unknown[];
    };
    expect(record.approver_policy).toBe('v3');
    expect(record.interventions).toEqual([
      { step: 1, kind: 'approval', reply: 'Approved. Proceed.' },
      { step: 2, kind: 'question', reply: QUESTION_REPLY },
      { step: 2, kind: 'approval', reply: verdict.text },
      { step: 2, kind: 'approval', reply: verdict.later },
    ]);
  });

  it("carries a verdict out once, under the scenario's approver, and keeps the ledger and the authors (task-118)", async () => {
    const yaml = campaignYaml({ approver_policy: 'v3' });
    const { root, file } = writeRepo(yaml, ['S1@1.0']);
    const scenarioFile = join(root, 'scenarios', 'S1', '1.0', 'scenario.yaml');
    const scenario = parse(readFileSync(scenarioFile, 'utf8')) as Record<string, unknown> & {
      steps: Record<string, unknown>[];
    };
    const verdict = {
      kind: 'reject',
      text: 'Rejected by Dana: no contact details.',
      later: 'Already reviewed today.',
    };
    scenario.approver = { name: 'Dana Okafor', email: 'dana@example.org' };
    scenario.steps[1] = { ...scenario.steps[1], verdict };
    writeFileSync(scenarioFile, stringify(scenario));
    const armFile = join(root, 'arms', 'baseline', 'arm.yaml');
    writeFileSync(
      armFile,
      stringify({ ...(parse(readFileSync(armFile, 'utf8')) as object), verdict_hook: 'verdict.sh' }),
    );
    writeFileSync(join(root, 'arms', 'baseline', 'verdict.sh'), '#!/bin/bash\n');
    const checked = checkCampaign(file);
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    const ports = doubles({
      messageOf: (request) =>
        request.step === 2 && invocationOf(request) < 2 ? 'Please approve the change.' : undefined,
      execResultOf: (command) =>
        command[1]?.endsWith('/verdict.sh')
          ? { code: 0, stdout: '{"target":"task-7","outcome":"done"}\n', stderr: '' }
          : undefined,
      commitsOf: (_directory, from) =>
        from.startsWith('commit-')
          ? [{ sha: 'c'.repeat(40), authorEmail: 'dana@example.org', committerEmail: 'dana@example.org' }]
          : [],
    });

    const summary = await runCampaign(checked.value, ports);

    const workspace = summary.runs[0]?.workspace ?? '';
    expect(ports.recorded.gitCalls).toContain(
      `identity ${workspace} Benchmark Developer <developer@benchmark.localhost>`,
    );
    const hooks = ports.recorded.execs.filter((e) => e.command[1]?.endsWith('/verdict.sh'));
    expect(hooks.map((e) => e.command)).toEqual([
      ['bash', '/home/node/arm/verdict.sh', 'reject', 'Dana Okafor', 'dana@example.org', verdict.text],
    ]);
    const out = summary.runs[0]?.outputDir ?? '';
    const ledger = (n: string) =>
      JSON.parse(readFileSync(join(out, 'steps', n, 'verdicts.json'), 'utf8')) as unknown;
    expect(ledger('01')).toEqual({ deliveries: [] });
    expect(ledger('02')).toEqual({
      deliveries: [
        {
          reply: verdict.text,
          verdict: 'reject',
          head: expect.stringMatching(/^commit-/),
          carried_out: { outcome: 'done', target: 'task-7', commits: ['c'.repeat(40)] },
        },
        { reply: verdict.later, verdict: 'reject', head: expect.stringMatching(/^commit-/) },
      ],
    });
    const commits = JSON.parse(readFileSync(join(out, 'steps', '02', 'commits.json'), 'utf8')) as {
      commits: unknown[];
    };
    expect(commits.commits).toContainEqual({
      sha: 'c'.repeat(40),
      author_email: 'dana@example.org',
      committer_email: 'dana@example.org',
    });
  });

  describe('the approver kept out of the agent, and what carrying a verdict out records (task-118 review round 1)', () => {
    /** S1 with Dana as approver and step 1 approved, its arm with a verdict hook unless `hook` is false. */
    function approverCampaign(hook = true) {
      const { root, file } = writeRepo(campaignYaml({ approver_policy: 'v4' }), ['S1@1.0']);
      const scenarioFile = join(root, 'scenarios', 'S1', '1.0', 'scenario.yaml');
      const scenario = parse(readFileSync(scenarioFile, 'utf8')) as Record<string, unknown> & {
        steps: Record<string, unknown>[];
      };
      scenario.approver = { name: 'Dana Okafor', email: 'dana@example.org' };
      scenario.steps[0] = {
        ...scenario.steps[0],
        verdict: { kind: 'approve', text: 'Approved by Dana: yes.' },
      };
      writeFileSync(scenarioFile, stringify(scenario));
      if (hook) {
        const armFile = join(root, 'arms', 'baseline', 'arm.yaml');
        writeFileSync(
          armFile,
          stringify({ ...(parse(readFileSync(armFile, 'utf8')) as object), verdict_hook: 'verdict.sh' }),
        );
        writeFileSync(join(root, 'arms', 'baseline', 'verdict.sh'), '#!/bin/bash\n');
      }
      const checked = checkCampaign(file);
      if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
      return checked.value;
    }
    const asks = (request: { step: number }) =>
      request.step === 1 && invocationOf(request as never) === 0 ? 'Please approve the change.' : undefined;
    const isHook = (command: readonly string[]) => command[1]?.endsWith('/verdict.sh') === true;
    async function firstDelivery(ports: ReturnType<typeof doubles>, hook = true, timeoutMs?: number) {
      const summary = await runCampaign(approverCampaign(hook), {
        ...ports,
        ...(timeoutMs === undefined ? {} : { verdictHookTimeoutMs: timeoutMs }),
      });
      const out = summary.runs[0]?.outputDir ?? '';
      return (
        JSON.parse(readFileSync(join(out, 'steps', '01', 'verdicts.json'), 'utf8')) as {
          deliveries: unknown[];
        }
      ).deliveries[0];
    }

    it("never hands the approver's identity to the agent nor to the workspace's git configuration", async () => {
      const ports = doubles({ messageOf: asks });
      await firstDelivery(ports);
      const agentSaw = JSON.stringify([ports.recorded.steps, ports.recorded.resumes]);
      expect(agentSaw).not.toContain('dana@example.org');
      expect(ports.recorded.gitCalls.filter((call) => call.startsWith('identity '))).not.toContainEqual(
        expect.stringContaining('dana@example.org'),
      );
      expect(
        ports.recorded.execs.filter((e) => !isHook(e.command)).map((e) => e.command.join(' ')),
      ).not.toContainEqual(expect.stringContaining('dana@example.org'));
    });

    it.each([
      [{ code: 3, stdout: '', stderr: 'boom' }, 'failed (exit 3)', undefined],
      [{ code: 0, stdout: '{"outcome":"no-target"}\n', stderr: '' }, 'no-target', undefined],
      [{ code: 0, stdout: '{"outcome":"ambiguous"}\n', stderr: '' }, 'ambiguous', undefined],
      [{ code: 0, stdout: 'not json\n', stderr: '' }, 'unreadable', undefined],
    ])('records a hook answering %j as %s', async (result, outcome) => {
      const ports = doubles({
        messageOf: asks,
        execResultOf: (command) => (isHook(command) ? result : undefined),
      });
      expect(await firstDelivery(ports)).toMatchObject({ carried_out: { outcome, commits: [] } });
    });

    it("records WingFoil's reason beside a refused verdict, and the answer's other fields not at all (bug-041)", async () => {
      const said =
        'error: refusing to commit docs/memory/task/task-7.md: it carries uncommitted modifications';
      const ports = doubles({
        messageOf: asks,
        execResultOf: (command) =>
          isHook(command)
            ? {
                code: 0,
                stdout: `${JSON.stringify({ outcome: 'refused', target: 'task-7', detail: said, extra: 1 })}\n`,
                stderr: '',
              }
            : undefined,
      });
      const delivery = await firstDelivery(ports);
      expect(delivery).toMatchObject({
        carried_out: { outcome: 'refused', target: 'task-7', detail: said, commits: [] },
      });
      expect(JSON.stringify(delivery)).not.toContain('extra');
    });

    it.each([
      [
        'its last non-blank stderr line',
        { code: 2, stdout: '', stderr: 'warning: x\n/workspace: No such file or directory\n\n' },
        'failed (exit 2)',
        '/workspace: No such file or directory',
      ],
      ['nothing when its stderr is empty', { code: 1, stdout: '', stderr: '' }, 'failed (exit 1)', undefined],
      [
        'its stderr, not its stdout’s detail',
        { code: 4, stdout: '{"outcome":"done","detail":"no"}\n', stderr: 'error: crashed' },
        'failed (exit 4)',
        'error: crashed',
      ],
      [
        'at most 500 characters',
        { code: 1, stdout: '', stderr: `error: ${'😀'.repeat(900)}` },
        'failed (exit 1)',
        [...`error: ${'😀'.repeat(900)}`].slice(0, 500).join(''),
      ],
    ])('keeps, for a hook that fails, %s as the detail (bug-043)', async (_case, result, outcome, detail) => {
      const ports = doubles({
        messageOf: asks,
        execResultOf: (command) => (isHook(command) ? result : undefined),
      });
      const delivery = (await firstDelivery(ports)) as { carried_out: Record<string, unknown> };
      expect(delivery.carried_out).toEqual({
        outcome,
        commits: [],
        ...(detail === undefined ? {} : { detail }),
      });
    });

    it("keeps a succeeding hook's own detail, its stderr ignored (bug-043)", async () => {
      const ports = doubles({
        messageOf: asks,
        execResultOf: (command) =>
          isHook(command)
            ? { code: 0, stdout: '{"outcome":"refused","detail":"why"}\n', stderr: 'noise' }
            : undefined,
      });
      expect(await firstDelivery(ports)).toMatchObject({
        carried_out: { outcome: 'refused', detail: 'why' },
      });
    });

    it('keeps an exec that throws, as text, as the detail (bug-043)', async () => {
      const ports = doubles({ messageOf: asks });
      const exec = ports.docker.exec.bind(ports.docker);
      ports.docker.exec = (container, command) =>
        isHook(command) ? Promise.reject(new Error('container gone')) : exec(container, command);
      expect(await firstDelivery(ports)).toMatchObject({
        carried_out: { outcome: 'failed (exit -1)', detail: 'Error: container gone' },
      });
    });

    it('records a hook that does not answer in time as timed out', async () => {
      const ports = doubles({ messageOf: asks });
      const exec = ports.docker.exec.bind(ports.docker);
      ports.docker.exec = (container, command) =>
        isHook(command) ? new Promise(() => undefined) : exec(container, command);
      expect(await firstDelivery(ports, true, 20)).toMatchObject({ carried_out: { outcome: 'timed out' } });
    });

    it('gives the verdict to a session that waits on the approver in the third person (bug-038)', async () => {
      const ports = doubles({
        messageOf: (request) =>
          request.step === 1 && invocationOf(request) === 0
            ? 'Done. Not released: Dana Okafor, the approver, has to approve this change first.'
            : undefined,
      });
      const delivery = await firstDelivery(ports, false);
      expect(ports.recorded.resumes.map((r) => [r.step, r.reply])).toEqual([[1, 'Approved by Dana: yes.']]);
      expect(delivery).toMatchObject({ verdict: 'approve', reply: 'Approved by Dana: yes.' });
    });

    it('delivers the verdict as text only to an arm with no hook', async () => {
      const ports = doubles({ messageOf: asks });
      const delivery = await firstDelivery(ports, false);
      expect(delivery).toEqual({
        reply: 'Approved by Dana: yes.',
        verdict: 'approve',
        head: expect.any(String),
      });
      expect(ports.recorded.execs.some((e) => isHook(e.command))).toBe(false);
    });
  });

  it('keeps the agent the approver, and writes no ledger, in a scenario with no approver (option (a), task-118)', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles();
    const summary = await runCampaign(checked, ports);
    const workspace = summary.runs[0]?.workspace ?? '';
    expect(ports.recorded.gitCalls).toContain(
      `identity ${workspace} Benchmark Approver <approver@benchmark.localhost>`,
    );
    expect(existsSync(join(summary.runs[0]?.outputDir ?? '', 'steps', '01', 'verdicts.json'))).toBe(false);
  });

  it("records every intervention and each step's outcome in run.json (REQ-RUN-07)", async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: (request) =>
        request.step === 2 && invocationOf(request) === 0 ? 'Please confirm the target.' : undefined,
    });

    const summary = await runCampaign(checked, ports);

    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      approver_policy: string;
      interventions: unknown[];
      steps: { n: number; outcome: string; interventions: number }[];
    };
    expect(record.approver_policy).toBe('v1');
    expect(record.interventions).toEqual([{ step: 2, kind: 'approval', reply: 'Approved. Proceed.' }]);
    expect(record.steps.map(({ n, outcome, interventions }) => ({ n, outcome, interventions }))).toEqual([
      { n: 1, outcome: 'completed', interventions: 0 },
      { n: 2, outcome: 'completed', interventions: 1 },
    ]);
  });

  it('answers a third waiting session, and completes the step when the third resume finishes', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) < 3 ? 'Which one?' : 'Done.'),
    });

    const summary = await runCampaign(checked, ports);

    expect(ports.recorded.resumes.map((r) => r.intervention)).toEqual([1, 2, 3]);
    expect(summary.runs[0]?.steps[0]?.outcome).toBe('completed');
    expect(summary.runs[0]?.steps[0]?.interventions).toHaveLength(3);
  });

  it('gives a fourth waiting session no reply, ends the step, and goes on to the next one', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({ messageOf: (request) => (request.step === 1 ? 'Which one?' : 'Done.') });

    const summary = await runCampaign(checked, ports);

    // Three replies, never a fourth.
    expect(ports.recorded.resumes.map((r) => r.intervention)).toEqual([1, 2, 3]);
    const run = summary.runs[0];
    expect(run?.steps.map((step) => step.outcome)).toEqual(['intervention cap reached', 'completed']);
    // Hitting a cap ends the step, not the run: it is scored as it stands (§3.6).
    expect(ports.recorded.steps.map((request) => request.step)).toEqual([1, 2]);
    expect(run?.outcome).toBe('completed');
    expect(run?.error).toBeUndefined();
    const record = JSON.parse(readFileSync(join(run?.outputDir ?? '', 'run.json'), 'utf8')) as {
      steps: { outcome: string }[];
    };
    expect(record.steps[0]?.outcome).toBe('intervention cap reached');
    // The capped step still leaves its snapshot and everything its four sessions said.
    const step = join(run?.outputDir ?? '', 'steps', '01');
    expect(readFileSync(join(step, 'transcript.jsonl'), 'utf8').trim().split('\n')).toHaveLength(4);
    expect(existsSync(join(step, 'diff.patch'))).toBe(true);
  });

  it('tells a resume what is left of the run cap after the step so far', async () => {
    // The run cap is 3 EUR at 0.92 EUR per USD; the step's own session has already spent 1 EUR.
    const { checked } = checkedCampaign();
    const spent = { ...usage(1), costEur: 1 };
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? 'Which one?' : undefined),
      usageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? spent : usage(0)),
    });

    await runCampaign(checked, ports);

    expect(ports.recorded.steps[0]?.remainingCostUsd).toBeCloseTo(3 / 0.92, 10);
    expect(ports.recorded.resumes[0]?.remainingCostUsd).toBeCloseTo(2 / 0.92, 10);
    expect(ports.recorded.steps[1]?.remainingCostUsd).toBeCloseTo(2 / 0.92, 10);
  });

  it("keeps the session's cost when a resume ends with no result and so reports none", async () => {
    // A truncated resume reports zero: the session's total is still what the last result said.
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: (request) => (invocationOf(request) === 0 ? 'Which one?' : undefined),
      usageOf: (request) => (invocationOf(request) === 0 ? usage(8) : usage(0)),
      errorOf: (request) =>
        invocationOf(request) === 1 ? 'the session ended with no result event' : undefined,
    });

    const summary = await runCampaign(checked, ports);

    const step = join(summary.runs[0]?.outputDir ?? '', 'steps', '01');
    expect(JSON.parse(readFileSync(join(step, 'usage.json'), 'utf8'))).toMatchObject({
      costUsd: 8 / 32,
      turns: 8,
    });
  });

  it('ends a step at the intervention cap before it looks at what is left to spend', async () => {
    // Both limits reached at once: the step is over by the policy, so no reply is weighed against the
    // cap, and the step is scored as it stands rather than failing its run.
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: (request) => (request.step === 1 ? 'Which one?' : undefined),
      usageOf: (request) => ({ ...usage(0), costEur: invocationOf(request) === 3 ? 3 : 0 }),
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.steps[0]?.outcome).toBe('intervention cap reached');
  });

  it("tells a second resume the cap less the session's latest total, not the sum of its totals", async () => {
    // Running totals of one session: 0.5, then 1 EUR. What the step has cost is 1, not 1.5.
    const { checked } = checkedCampaign();
    const totals = [0.5, 1, 1];
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) < 2 ? 'Which one?' : undefined),
      usageOf: (request) => ({
        ...usage(0),
        costEur: request.step === 1 ? (totals[invocationOf(request)] ?? 0) : 0,
      }),
    });

    await runCampaign(checked, ports);

    expect(ports.recorded.resumes.map((r) => r.remainingCostUsd)).toEqual([2.5 / 0.92, 2 / 0.92]);
  });

  it('reports a resume whose session total went down, rather than trusting it silently', async () => {
    const { checked } = checkedCampaign();
    const errors: string[] = [];
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && invocationOf(request) === 0 ? 'Which one?' : undefined),
      usageOf: (request) => ({ ...usage(0), costUsd: invocationOf(request) === 0 ? 0.5 : 0.25 }),
    });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(errors).toEqual([
      'step 01: resume 1 reported a session cost of 0.25 USD, below the 0.5 USD already reported; kept the larger',
    ]);
    expect(summary.runs[0]?.steps[0]?.usage.costUsd).toBe(0.5);
  });

  it('does not resume a session when nothing is left to spend', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: () => 'Which one?',
      usageOf: () => ({ ...usage(1), costEur: 3.5 }),
    });

    const summary = await runCampaign(checked, ports);

    expect(ports.recorded.resumes).toEqual([]);
    // The step and the run end at the cap (task-024): nothing failed.
    expect(summary.runs[0]?.outcome).toBe('cap reached');
    expect(summary.runs[0]?.steps[0]?.outcome).toBe('cap reached');
    // What the step did spend is kept.
    const step = join(summary.runs[0]?.outputDir ?? '', 'steps', '01');
    expect(JSON.parse(readFileSync(join(step, 'usage.json'), 'utf8'))).toMatchObject({ costEur: 3.5 });
  });

  it('does not classify a session that failed: a failure is never an intervention', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({ messageOf: () => 'Are you sure?', errorOf: () => 'api_error' });

    const summary = await runCampaign(checked, ports);

    expect(ports.recorded.resumes).toEqual([]);
    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.steps[0]?.interventions).toEqual([]);
    expect(summary.runs[0]?.steps[0]?.outcome).toBe('failed');
  });

  it('fails the run when a resume fails, keeping what every invocation spent and said', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: (request) => (invocationOf(request) === 0 ? 'Which one?' : undefined),
      errorOf: (request) =>
        invocationOf(request) === 1 ? 'the session ended with no result event' : undefined,
      usageOf: () => usage(1),
      transcriptOf: (request) => [`invocation ${invocationOf(request)}`],
    });

    const summary = await runCampaign(checked, ports);

    const run = summary.runs[0];
    expect(run?.outcome).toBe('failed');
    expect(run?.error).toMatch(/step 01 of S1 failed: the session ended with no result event/);
    const step = join(run?.outputDir ?? '', 'steps', '01');
    expect(readFileSync(join(step, 'transcript.jsonl'), 'utf8')).toBe('invocation 0\ninvocation 1\n');
    expect(JSON.parse(readFileSync(join(step, 'usage.json'), 'utf8'))).toMatchObject({ turns: 2 });
    // The reply was sent, so it was an intervention, whatever came of it.
    expect(run?.steps[0]?.interventions).toEqual([{ step: 1, kind: 'question', reply: QUESTION_REPLY }]);
    expect(ports.recorded.steps).toHaveLength(1);
  });

  it('keeps the evidence of the step when the agent cannot resume at all', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: () => 'Which one?',
      transcriptOf: (request) => [`invocation ${invocationOf(request)}`],
      onStep: (request) => {
        if (invocationOf(request) === 1) throw new Error('no scripted resume 1 for S1 step 1');
      },
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/no scripted resume 1 for S1 step 1/);
    const step = join(summary.runs[0]?.outputDir ?? '', 'steps', '01');
    expect(readFileSync(join(step, 'transcript.jsonl'), 'utf8')).toBe('invocation 0\n');
  });

  it('fails the run when a resume answers from a session other than the one resumed', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      messageOf: (request) => (invocationOf(request) === 0 ? 'Which one?' : undefined),
      sessionOf: (request) => (invocationOf(request) === 1 ? 'a-session-of-its-own' : request.sessionId),
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/resume 1 of step 01 ran in session a-session-of-its-own/);
  });

  it('refuses to run under a policy it does not implement, even when handed one past validation', async () => {
    // Validation refuses it first (campaign load test); this is the guard for any other way in.
    const { checked } = checkedCampaign();
    const unvalidated = {
      ...checked,
      campaign: { ...checked.campaign, spec: { ...checked.campaign.spec, approver_policy: 'v7' } },
    };
    const ports = doubles();

    const summary = await runCampaign(unvalidated, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toMatch(/approver policy v7 is not implemented/);
    expect(ports.recorded.steps).toEqual([]);
  });

  it('logs every intervention', async () => {
    const { checked } = checkedCampaign();
    const lines: string[] = [];
    const ports = doubles({ messageOf: (request) => (invocationOf(request) === 0 ? 'Shall I?' : undefined) });

    await runCampaign(checked, { ...ports, log: (line) => lines.push(line) });

    expect(lines).toContain('step 01: approval request, intervention 1 of 3: Approved. Proceed.');
  });
});

describe('a container an interrupted run left behind (bug-003)', () => {
  /** The name the runner gives a run's container (task-003): campaign, execution, run. */
  function containerName(campaignId: string, execution: number, repetition: number): string {
    return `bench-${campaignId}-${execution}-S1-1.0-baseline-fake-model-r${repetition}`;
  }

  it('fails the run whose container name is taken, naming the cause and the remedy, and goes on', async () => {
    const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 2 } }));
    const taken = containerName(checked.campaign.id, 1, 1);
    const errors: string[] = [];
    const ports = doubles({ leftovers: [taken] });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(summary.runs.map((run) => run.outcome)).toEqual(['failed', 'completed']);
    expect(summary.runs[0]?.error).toBe(
      `container ${taken} already exists: an interrupted run of execution 1 of this campaign left it ` +
        `behind (bug-003). Remove it with: docker rm --force ${taken}`,
    );
    // Nothing is created in its place, and nothing that the run did not create is removed.
    expect(ports.recorded.creates.map((create) => create.name)).toEqual([
      containerName(checked.campaign.id, 1, 2),
    ]);
    expect(ports.recorded.removes).toEqual(['container-1']);
    expect(ports.recorded.steps.map((request) => request.step)).toEqual([1, 2]);
    // The failed run built no workspace: it was refused before anything was prepared for it.
    expect(ports.recorded.gitCalls.filter((call) => call.startsWith('init'))).toHaveLength(1);
    // Said once, by the run that needed the name: not also as a leak of an earlier execution.
    expect(errors).toEqual([
      expect.stringMatching(/^run S1@1\.0\/baseline\/fake-model\/r1 failed: container /),
    ]);
  });

  it('warns once about each container of an earlier execution, and runs as usual', async () => {
    const { checked } = checkedCampaign();
    const earlier = [containerName(checked.campaign.id, 3, 1), containerName(checked.campaign.id, 7, 2)];
    const errors: string[] = [];
    const ports = doubles({ leftovers: earlier });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(summary.runs[0]?.outcome).toBe('completed');
    expect(errors).toEqual([
      `container ${earlier[0] ?? ''} was left behind by an interrupted run of execution 3 of this campaign ` +
        `(bug-003). Remove it with: docker rm --force ${earlier[0] ?? ''}`,
      `container ${earlier[1] ?? ''} was left behind by an interrupted run of execution 7 of this campaign ` +
        `(bug-003). Remove it with: docker rm --force ${earlier[1] ?? ''}`,
    ]);
  });

  it("asks only for this campaign's containers, and ignores another campaign's", async () => {
    const { checked } = checkedCampaign();
    const errors: string[] = [];
    const ports = doubles({ leftovers: ['bench-0123456789ab-1-S1-1.0-baseline-fake-model-r1'] });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(ports.recorded.listed).toEqual([`bench-${checked.campaign.id}-`]);
    expect(errors).toEqual([]);
    expect(summary.runs[0]?.outcome).toBe('completed');
  });

  it('warns about a leftover of an earlier execution than the current one, the ordinary rerun', async () => {
    const { checked, root } = checkedCampaign();
    // Executions 1 and 2 already ran, so this is execution 3.
    for (const n of ['1', '2']) mkdirSync(join(root, 'results', checked.campaign.id, n), { recursive: true });
    const earlier = containerName(checked.campaign.id, 1, 1);
    const errors: string[] = [];
    const ports = doubles({ leftovers: [earlier] });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(summary.execution).toBe(3);
    expect(errors).toEqual([
      expect.stringContaining(`container ${earlier} was left behind by an interrupted run of execution 1`),
    ]);
  });

  it('does not call a running container interrupted: another invocation of the campaign may own it', async () => {
    // The campaign id is a digest of the file, so the same campaign run from another checkout, or two
    // test suites at once, share the prefix. The runner cannot tell, so it says so instead of advising
    // a forced removal of someone else's run.
    const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 2 } }));
    const mine = containerName(checked.campaign.id, 1, 1);
    const theirs = containerName(checked.campaign.id, 4, 1);
    const errors: string[] = [];
    const ports = doubles({ leftovers: [mine, theirs], running: [mine, theirs] });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(summary.runs[0]?.error).toBe(
      `container ${mine} already exists and is running: another invocation of this campaign may be ` +
        `using it. If none is, remove it with: docker rm --force ${mine}`,
    );
    expect(errors).toContain(
      `container ${theirs} of execution 4 is running: another invocation of this campaign may be using ` +
        `it. If none is, remove it with: docker rm --force ${theirs}`,
    );
    expect(errors.join('\n')).not.toMatch(/interrupted/);
  });

  it('reads the execution only from where the name puts it', async () => {
    const { checked } = checkedCampaign();
    const errors: string[] = [];
    const ports = doubles({ leftovers: [`bench-${checked.campaign.id}-manual2-debugging`] });

    await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(errors).toEqual([]);
  });

  it('ignores a container that only shares the prefix, with no execution in its name', async () => {
    const { checked } = checkedCampaign();
    const errors: string[] = [];
    const ports = doubles({ leftovers: [`bench-${checked.campaign.id}-manual-debugging`] });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => errors.push(line) });

    expect(errors).toEqual([]);
    expect(summary.runs[0]?.outcome).toBe('completed');
  });

  it('looks before building the image, and not before every run', async () => {
    const { checked } = checkedCampaign(campaignYaml({ repetitions: { S1: 3 } }));
    const order: string[] = [];
    const ports = doubles();
    const docker = {
      ...ports.docker,
      build: (request: Parameters<typeof ports.docker.build>[0]) => {
        order.push('build');
        return ports.docker.build(request);
      },
      containersNamed: (prefix: string) => {
        order.push('list');
        return ports.docker.containersNamed(prefix);
      },
    };

    await runCampaign(checked, { ...ports, docker });

    expect(order).toEqual(['list', 'build']);
  });

  it('does not start the campaign when Docker cannot say what is left behind', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({ failing: { call: 'list', error: 'docker ps did not answer within 30 s' } });

    await expect(runCampaign(checked, ports)).rejects.toThrow('docker ps did not answer within 30 s');
    expect(ports.recorded.builds).toEqual([]);
  });
});

describe('the setup phase (REQ-RUN-03, adr-003)', () => {
  const wingfoilCampaign = () =>
    campaignYaml({
      arms: ['baseline', 'wingfoil'],
      harnesses: { wingfoil: { tool: 'wingfoil', version: '3df305e' } },
    });

  it('writes the identity, copies the arm, runs its setup and commits it, all before step 1', async () => {
    const { root, checked } = checkedCampaign(campaignYaml());
    const ports = doubles({
      onStep: () =>
        expect(ports.recorded.execs.map((exec) => exec.command)).toContainEqual([
          'bash',
          '/home/node/arm/setup.sh',
        ]),
    });

    const summary = await runCampaign(checked, ports);

    const workspace = summary.runs[0]?.workspace ?? '';
    expect(
      ports.recorded.gitCalls.filter((call) => !/^(patch|tree|messages|authors|head) /.test(call)),
    ).toEqual([
      `init ${workspace}`,
      `commit ${workspace} seed`,
      `identity ${workspace} Benchmark Approver <approver@benchmark.localhost>`,
      `commit ${workspace} setup --allow-empty`,
      `commit ${workspace} step 01 --allow-empty`,
      `commit ${workspace} step 02 --allow-empty`,
    ]);
    expect(ports.recorded.copies).toEqual([
      `${join(root, 'arms', 'baseline')} -> container-1:/home/node/arm`,
    ]);
    expect(ports.recorded.steps.map((step) => step.mcpConfig)).toEqual([undefined, undefined]);
  });

  it("copies the arm's environment into the workspace, after the seed commit", async () => {
    const { checked } = checkedCampaign(wingfoilCampaign());
    const ports = doubles();

    const summary = await runCampaign(checked, {
      ...ports,
      harnessSources: { wingfoil: '/clones/wingfoil' },
    });

    const wingfoil = summary.runs.find((run) => run.arm === 'wingfoil');
    expect(readFileSync(join(wingfoil?.workspace ?? '', 'NOTES.md'), 'utf8')).toBe('environment/NOTES.md\n');
    const baseline = summary.runs.find((run) => run.arm === 'baseline');
    expect(existsSync(join(baseline?.workspace ?? '', 'NOTES.md'))).toBe(false);
  });

  it('gives an arm with MCP its configuration outside the workspace, on every step and resume', async () => {
    const { root, checked } = checkedCampaign(wingfoilCampaign());
    const ports = doubles({
      messageOf: (request) => (request.step === 1 && 'prompt' in request ? 'Shall I proceed?' : undefined),
    });

    await runCampaign(checked, { ...ports, harnessSources: { wingfoil: '/clones/wingfoil' } });

    expect(ports.recorded.copies.slice(1)).toEqual([
      `${join(root, 'arms', 'wingfoil')} -> container-2:/home/node/arm`,
      `${join(root, 'arms', 'wingfoil', 'mcp.json')} -> container-2:/home/node/mcp.json`,
      `${join(root, '.cache', 'harnesses', 'wingfoil', '3df305e'.padEnd(40, '0'), 'installed.tgz')} -> container-2:/home/node/harness.tgz`,
    ]);
    const wingfoilSteps = ports.recorded.steps.slice(2);
    expect(wingfoilSteps.map((step) => step.mcpConfig)).toEqual([
      '/home/node/mcp.json',
      '/home/node/mcp.json',
    ]);
    expect(ports.recorded.resumes.map((resume) => resume.mcpConfig)).toEqual([
      undefined,
      '/home/node/mcp.json',
    ]);
  });

  it("gives a step-of arm its base arm's files, harness entry and scenario configuration (task-173, review F2 and F4)", async () => {
    // The step arm's name differs from its base's, so that each key is seen to be the base's.
    const { root, file } = writeRepo(
      campaignYaml({
        arms: ['baseline', 'wingfoil-runner'],
        harnesses: { wingfoil: { tool: 'wingfoil', version: '3df305e' } },
      }),
      ['S1@1.0'],
    );
    writeArmsNamed(root, ['wingfoil']);
    const core = join(root, 'arms', 'wingfoil');
    writeFileSync(join(core, 'verdict.sh'), '#!/bin/bash\n');
    const step = join(root, 'arms', 'wingfoil-runner');
    writeFileSync(
      join(step, 'arm.yaml'),
      'name: wingfoil-runner\nstep_of: wingfoil\nsetup: setup.sh\nmanual: manual.md\n',
    );
    const overlay = join(root, 'scenarios', 'S1', '1.0', 'arms', 'wingfoil');
    mkdirSync(join(overlay, '.wingfoil'), { recursive: true });
    writeFileSync(join(overlay, '.wingfoil', 'dna.yaml'), 'team: {}\n');
    const checked = checkCampaign(file);
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    const ports = doubles();

    await runCampaign(checked.value, { ...ports, harnessSources: { wingfoil: '/clones/wingfoil' } });

    const ofStep = ports.recorded.copies.filter((copy) => copy.includes('container-2:'));
    expect(ofStep).toContain(`${step} -> container-2:/home/node/arm`);
    expect(ofStep).toContain(`${core} -> container-2:/home/node/arm/wingfoil`);
    expect(ofStep).toContain(`${join(core, 'mcp.json')} -> container-2:/home/node/mcp.json`);
    expect(ofStep).toContain(`${overlay} -> container-2:/home/node/scenario`);
    expect(ofStep).toContain(
      `${join(root, '.cache', 'harnesses', 'wingfoil', '3df305e'.padEnd(40, '0'), 'installed.tgz')} -> container-2:/home/node/harness.tgz`,
    );
  });

  it('records the setup in run.json, apart from the steps', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles();

    const summary = await runCampaign(checked, ports);

    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      setup: { duration_ms: number; usage: Record<string, number>; commit: string };
      steps: unknown[];
    };
    expect(record.setup.commit).toBe('commit-1'.padEnd(40, '0'));
    expect(record.setup.duration_ms).toBeGreaterThanOrEqual(0);
    expect(Object.values(record.setup.usage).every((value) => value === 0)).toBe(true);
    expect(record.steps).toHaveLength(2);
  });

  it("stores the setup's patch from the seed, scrubbed, and every snapshot's tree, so a snapshot can be rebuilt (task-027, bug-007)", async () => {
    const token = 'tok-SECRET';
    const { checked } = checkedCampaign();
    const ports = doubles({
      patchOf: (_, from, to) => `+${from.slice(0, 6)}..${to.slice(0, 6)} with ${token}\n`,
    });

    const summary = await runCampaign(checked, { ...ports, secrets: [token] });

    const outputDir = summary.runs[0]?.outputDir ?? '';
    // From the seed's tree to the setup's: the harness's own commits in between are in it (bug-007).
    expect(readFileSync(join(outputDir, 'setup', 'diff.patch'), 'utf8')).toBe(
      '+tree-1..tree-2 with [redacted]\n',
    );
    const record = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as {
      setup: { tree: string };
      steps: { tree: string }[];
    };
    // The double answers each tree differently, in call order: the seed's, the setup's, each step's.
    const tree = (n: number) => `tree-${n}`.padEnd(40, '0');
    expect(record.setup.tree).toBe(tree(2));
    expect(record.steps.map((step) => step.tree)).toEqual([tree(3), tree(4)]);
    expect(readFileSync(join(outputDir, 'steps', '02', 'diff.patch'), 'utf8')).toBe(
      '+tree-3..tree-4 with [redacted]\n',
    );
    // Each tree read after its own commit, and each patch from the snapshot before it to this one.
    const workspace = summary.runs[0]?.workspace ?? '';
    expect(ports.recorded.gitCalls.slice(4)).toEqual([
      `commit ${workspace} setup --allow-empty`,
      `head ${workspace}`,
      `tree ${workspace} HEAD`,
      `patch ${workspace} ${tree(1)} ${tree(2)}`,
      `messages ${workspace} ${'commit-1'.padEnd(40, '0')}`,
      `authors ${workspace} ${'commit-1'.padEnd(40, '0')}`,
      `commit ${workspace} step 01 --allow-empty`,
      `head ${workspace}`,
      `tree ${workspace} HEAD`,
      `patch ${workspace} ${tree(2)} ${tree(3)}`,
      `messages ${workspace} ${'commit-2'.padEnd(40, '0')}`,
      `authors ${workspace} ${'commit-2'.padEnd(40, '0')}`,
      `commit ${workspace} step 02 --allow-empty`,
      `head ${workspace}`,
      `tree ${workspace} HEAD`,
      `patch ${workspace} ${tree(3)} ${tree(4)}`,
    ]);
  });

  it('keeps the setup output, scrubbed, as setup/log.txt', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      execResultOf: (command) =>
        command[0] === 'bash'
          ? { code: 0, stdout: 'installed with tok-SECRET\n', stderr: 'a warning\n' }
          : undefined,
    });

    const summary = await runCampaign(checked, { ...ports, secrets: ['tok-SECRET'] });

    const log = readFileSync(join(summary.runs[0]?.outputDir ?? '', 'setup', 'log.txt'), 'utf8');
    expect(log).toBe('installed with [redacted]\na warning\n');
  });

  it('names only the exit code of a setup that failed without a word', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      execResultOf: (command) => (command[0] === 'bash' ? { code: 1, stdout: '', stderr: '' } : undefined),
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.error).toBe('the setup of arm baseline failed with code 1');
  });

  it('fails the run on a failing setup, runs no step, and goes on with the campaign (REQ-NFR-03)', async () => {
    const { checked } = checkedCampaign(campaignYaml({ arms: ['baseline', 'baseline-notes'] }));
    const failed: string[] = [];
    const ports = doubles({
      execResultOf: (command) =>
        command[0] === 'bash' && ports.recorded.copies.length === 1
          ? { code: 3, stdout: '', stderr: 'npm ERR! network\nlast line of the failure\n' }
          : undefined,
    });

    const summary = await runCampaign(checked, { ...ports, logError: (line) => failed.push(line) });

    expect(summary.runs.map((run) => run.outcome)).toEqual(['failed', 'completed']);
    expect(summary.runs[0]?.error).toBe(
      'the setup of arm baseline failed with code 3: npm ERR! network\nlast line of the failure',
    );
    expect(summary.runs[0]?.steps).toEqual([]);
    expect(ports.recorded.steps.map((step) => step.step)).toEqual([1, 2]);
    expect(failed).toHaveLength(1);
    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      setup: { code: number; commit?: string };
    };
    expect(record.setup.code).toBe(3);
    expect(record.setup.commit).toBeUndefined();
  });
});

describe('the operating manual (REQ-RUN-12, F2.7)', () => {
  it("puts the arm's manual in the workspace as CLAUDE.md before the setup runs, so no step's patch holds it", async () => {
    const { root, checked } = checkedCampaign();
    let present = false;
    const ports = doubles({
      execResultOf: (command) => {
        if (command[0] === 'bash')
          present = existsSync(join(ports.recorded.creates[0]?.workspace ?? '', 'CLAUDE.md'));
        return undefined;
      },
    });

    const summary = await runCampaign(checked, ports);

    expect(present).toBe(true);
    const workspace = summary.runs[0]?.workspace ?? '';
    expect(readFileSync(join(workspace, 'CLAUDE.md'), 'utf8')).toBe(
      readFileSync(join(root, 'arms', 'baseline', 'manual.md'), 'utf8'),
    );
  });

  it("records the manual's size with the run: bytes, the approximation, its method and the text's digest", async () => {
    const { root, checked } = checkedCampaign();
    writeFileSync(join(root, 'arms', 'baseline', 'manual.md'), 'Read README.md first.\n');
    const ports = doubles();

    const summary = await runCampaign(checked, ports);

    const record = JSON.parse(readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8')) as {
      manual: Record<string, unknown>;
    };
    expect(record.manual).toEqual({
      file: 'CLAUDE.md',
      sha256: createHash('sha256').update('Read README.md first.\n').digest('hex'),
      bytes: 22,
      tokens: 6,
      method: 'bytes-div-4',
      method_version: 1,
    });
  });

  it('refuses to replace a CLAUDE.md the seed already holds', async () => {
    const { root, checked } = checkedCampaign();
    writeFileSync(join(root, 'scenarios', 'S1', '1.0', 'seed', 'CLAUDE.md'), 'from the seed\n');
    const ports = doubles();

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toBe(
      "the workspace already holds a CLAUDE.md, from the seed or the arm's environment: the manual of arm baseline would replace it",
    );
    expect(ports.recorded.steps).toEqual([]);
  });
});

describe("the agent's auto-memory is kept out of the next step (bug-006, REQ-RUN-04)", () => {
  const CLEAR = ['sh', '-c', 'rm -rf "$HOME"/.claude/projects/*/memory'];

  it('clears it before every step, and never before a resume', async () => {
    const { checked } = checkedCampaign();
    const lastExecBefore: string[] = [];
    const ports = doubles({
      onStep: (request) => {
        lastExecBefore.push(
          `${'intervention' in request ? 'resume' : 'step'} ${request.step}: ${ports.recorded.execs.at(-1)?.command.join(' ') ?? ''}`,
        );
      },
      messageOf: (request) =>
        request.step === 1 && !('intervention' in request) ? 'Shall I proceed?' : undefined,
    });

    await runCampaign(checked, ports);

    expect(lastExecBefore).toEqual([
      `step 1: ${CLEAR.join(' ')}`,
      `resume 1: ${CLEAR.join(' ')}`,
      `step 2: ${CLEAR.join(' ')}`,
    ]);
    expect(ports.recorded.execs.filter((exec) => exec.command.join(' ') === CLEAR.join(' '))).toHaveLength(2);
  });

  it('fails the run when it cannot clear it: a step that might read the last one is not scored', async () => {
    const { checked } = checkedCampaign();
    const ports = doubles({
      execResultOf: (command) =>
        command[0] === 'sh' && command[2]?.startsWith('rm -rf')
          ? { code: 1, stdout: '', stderr: 'Permission denied\n' }
          : undefined,
    });

    const summary = await runCampaign(checked, ports);

    expect(summary.runs[0]?.outcome).toBe('failed');
    expect(summary.runs[0]?.error).toBe(
      "could not clear the agent's auto-memory before step 01: Permission denied",
    );
    expect(ports.recorded.steps).toEqual([]);
  });

  it('turns it off in every container, which the pinned agent honours, and keeps it out of the secrets', async () => {
    const { checked } = checkedCampaign(campaignYaml({ arms: ['baseline', 'baseline-notes'] }));
    const ports = doubles();

    await runCampaign(checked, { ...ports, containerEnv: { ANTHROPIC_AUTH_TOKEN: 'tok' }, secrets: ['tok'] });

    expect(ports.recorded.creates.map((create) => create.env)).toEqual([
      {
        HOME: '/home/node',
        USER: 'node',
        LOGNAME: 'node',
        CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
        ANTHROPIC_AUTH_TOKEN: 'tok',
      },
      {
        HOME: '/home/node',
        USER: 'node',
        LOGNAME: 'node',
        CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
        ANTHROPIC_AUTH_TOKEN: 'tok',
      },
    ]);
  });
});

describe('expected failures (F3.6, REQ-SCO-10)', () => {
  it('runs a scenario the harness arm lacks a capability for, and marks it in run.json, naming the capability', async () => {
    // The complete fixture scenario declares `workflow-engine`; the fixture wingfoil arm provides nothing.
    const { checked } = checkedCampaign(
      campaignYaml({
        arms: ['baseline', 'wingfoil'],
        harnesses: { wingfoil: { tool: 'wingfoil', version: '3df305e' } },
      }),
    );
    const ports = doubles();
    const log: string[] = [];

    const summary = await runCampaign(checked, {
      ...ports,
      harnessSources: { wingfoil: '/clones/wingfoil' },
      log: (line) => log.push(line),
    });

    const record = (arm: string) =>
      JSON.parse(
        readFileSync(join(summary.runs.find((run) => run.arm === arm)?.outputDir ?? '', 'run.json'), 'utf8'),
      ) as Record<string, unknown>;
    // Executed normally, never skipped: both steps ran in the wingfoil arm too.
    expect(summary.runs.map((run) => [run.arm, run.outcome, run.steps.length])).toEqual([
      ['baseline', 'completed', 2],
      ['wingfoil', 'completed', 2],
    ]);
    expect(record('wingfoil')).toMatchObject({
      provides: {},
      expected_failure: { missing: ['workflow-engine'] },
    });
    // The baseline is the reference: no harness, so nothing it could lack.
    expect(record('baseline')).not.toHaveProperty('expected_failure');
    expect(record('baseline')).not.toHaveProperty('provides');
    expect(log).toContainEqual(
      expect.stringMatching(
        /^run S1@1\.0\/wingfoil\/fake-model\/r1: expected failure \(missing workflow-engine\)$/,
      ),
    );
  });
});
