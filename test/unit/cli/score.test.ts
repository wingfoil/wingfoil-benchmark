import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import type { AgentPort } from '../../../src/agents/index.js';
import { main } from '../../../src/cli/index.js';
import { gitCli, systemProcess } from '../../../src/core/index.js';
import {
  CANCEL,
  EXECUTION,
  HOLDOUT_SECRET,
  RUN_PATH,
  scoringDocker,
  storedRun,
  t3Holdout,
} from '../../support/score-fixture.js';
import { tempDir } from '../../support/scenario-fixture.js';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

async function score(root: string, ...argv: string[]) {
  const { docker, recorded } = scoringDocker();
  let stdout = '';
  let stderr = '';
  const code = await main(
    ['score', ...argv],
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    { docker, git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout, stderr, recorded };
}

describe('bench score (REQ-CLI-06)', () => {
  const previous = process.env.BENCH_HOLDOUT_PATH;
  afterEach(() => {
    if (previous === undefined) delete process.env.BENCH_HOLDOUT_PATH;
    else process.env.BENCH_HOLDOUT_PATH = previous;
  });

  it('says in how many groups determinism was measured, of one run, or not for pins that differ (task-042)', async () => {
    const fixture = await storedRun({
      steps: [{}, CANCEL],
      into: { root: tempDir('bench-score-repo-'), arm: 'wingfoil' },
    });
    const second = await storedRun({
      steps: [{}, CANCEL],
      into: { root: fixture.root, arm: 'wingfoil', repetition: 2 },
    });
    for (const [runDir, commit] of [
      [fixture.runDir, 'aaaa'],
      [second.runDir, 'bbbb'],
    ] as const) {
      const file = join(runDir, 'run.json');
      const run = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, JSON.stringify({ ...run, harness: { tool: 'wingfoil', commit } }));
    }

    const { code, stdout } = await score(fixture.root, EXECUTION);

    expect(code).toBe(0);
    expect(stdout).toContain(
      '(1 group, 0 slices; determinism measured in 0, n = 1 in 0, pins differ in 1)\n',
    );
  });

  it('scores every run of an execution, writes its score.json and says M-Q1 in one line per run', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });

    const result = await score(fixture.root, EXECUTION);

    expect(result).toMatchObject({
      code: 0,
      // T3 declares hold-out additions, and none was given: the line says so (F3.5).
      stdout:
        'T3@1.0 baseline fake-model r1: step 01 0/1, step 02 1/1, final 1/1; hold-out not scored\n' +
        'aggregate: results/abcdef012345/1/aggregate.json (1 group, 0 slices; determinism measured in 0, n = 1 in 1)\n',
      stderr: '',
    });
    expect(existsSync(join(fixture.runDir, 'score.json'))).toBe(true);
    expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(true);
    // The scoring image is built once, from its own directory, and tagged by its content.
    expect(result.recorded.builds).toEqual([expect.stringMatching(/^bench-score:[0-9a-f]{12}$/)]);
  });

  it('scores a dry run the same way (F6.x in W7): its score stays with it', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    const dryRun = join(fixture.root, 'results', 'dry-runs', '1');
    const { cpSync } = await import('node:fs');
    cpSync(fixture.executionDir, dryRun, { recursive: true });

    const result = await score(fixture.root, 'dry-runs/1');

    expect(result.code).toBe(0);
    expect(existsSync(join(dryRun, RUN_PATH, 'score.json'))).toBe(true);
    // A dry run is never aggregated (REQ-RES-01).
    expect(result.stdout).not.toContain('aggregate');
    expect(existsSync(join(dryRun, 'aggregate.json'))).toBe(false);
  });

  it('says why a run could not be scored, scores the others, and exits 1', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    const file = join(fixture.runDir, 'run.json');
    const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...record, setup: { duration_ms: 1 } }));

    const result = await score(fixture.root, EXECUTION);

    expect(result).toMatchObject({
      code: 1,
      stdout: '',
      stderr:
        'T3@1.0 baseline fake-model r1: run.json: was stored before runs recorded what their snapshots are rebuilt from (task-027)\n' +
        'not aggregated: 1 run not scored\n',
    });
    expect(existsSync(join(fixture.runDir, 'score.json'))).toBe(false);
  });

  it('aggregates only when every run is scored, and removes an aggregate it can no longer stand behind', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    expect((await score(fixture.root, EXECUTION)).code).toBe(0);
    const aggregate = join(fixture.executionDir, 'aggregate.json');
    expect(existsSync(aggregate)).toBe(true);
    await storedRun({ steps: [{}, CANCEL], into: { root: fixture.root, arm: 'wingfoil' } });
    const broken = join(fixture.executionDir, 'runs', 'T3@1.0', 'wingfoil', 'fake-model', 'r1', 'run.json');
    const record = JSON.parse(readFileSync(broken, 'utf8')) as Record<string, unknown>;
    writeFileSync(broken, JSON.stringify({ ...record, setup: { duration_ms: 1 } }));

    const result = await score(fixture.root, EXECUTION);

    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/\nnot aggregated: 1 run not scored\n$/);
    expect(existsSync(aggregate)).toBe(false);
  });

  it('scores, but does not aggregate, an execution whose pins do not name its default model', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    writeFileSync(join(fixture.executionDir, 'campaign.yaml'), 'currency:\n  usd_to_eur: 0.5\n');

    const result = await score(fixture.root, EXECUTION);

    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^results\/abcdef012345\/1\/campaign\.yaml\.models: /);
    expect(existsSync(join(fixture.runDir, 'score.json'))).toBe(true);
    expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(false);
  });

  it('names an execution that does not exist, or holds no run', async () => {
    const root = tempDir('bench-repo-');
    expect(await score(root, 'abcdef012345/9')).toMatchObject({
      code: 1,
      stderr: 'results/abcdef012345/9: no such execution\n',
    });
    const { mkdirSync } = await import('node:fs');
    mkdirSync(join(root, 'results', 'abcdef012345', '9'), { recursive: true });
    expect(await score(root, 'abcdef012345/9')).toMatchObject({
      code: 1,
      stderr: 'results/abcdef012345/9: holds no run\n',
    });
  });

  it('names a run whose scenario version is not in the repository', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    const { rmSync } = await import('node:fs');
    rmSync(join(fixture.root, 'scenarios', 'T3'), { recursive: true });
    const result = await score(fixture.root, EXECUTION);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^T3@1\.0 baseline fake-model r1: scenario\.yaml: /);
  });

  it('checks a hold-out it is given, from the option or the variable, before scoring anything (REQ-CLI-10)', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    const nowhere = join(tempDir('bench-holdout-'), 'nowhere');
    expect(await score(fixture.root, EXECUTION, '--holdout', nowhere)).toMatchObject({
      code: 1,
      stdout: '',
      stderr: `--holdout: ${nowhere} does not exist\n`,
    });
    process.env.BENCH_HOLDOUT_PATH = nowhere;
    expect((await score(fixture.root, EXECUTION)).stderr).toBe(
      `BENCH_HOLDOUT_PATH: ${nowhere} does not exist\n`,
    );
  });

  it("scores the hold-out's additions apart and in counts, and prints none of them (F3.5)", async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });

    const result = await score(fixture.root, EXECUTION, '--holdout', t3Holdout());

    expect(result).toMatchObject({
      code: 0,
      stdout:
        'T3@1.0 baseline fake-model r1: step 01 0/1, step 02 1/1, final 1/1; hold-out final 1/2\n' +
        'aggregate: results/abcdef012345/1/aggregate.json (1 group, 0 slices; determinism measured in 0, n = 1 in 1)\n',
      stderr: '',
    });
    const stored = readFileSync(join(fixture.runDir, 'score.json'), 'utf8');
    expect(JSON.parse(stored)).toMatchObject({
      holdout: { scored: true, final: { m_q1: { passed: 1, total: 2 } } },
    });
    expect(stored).not.toContain(HOLDOUT_SECRET);
  });

  it('refuses to score a version that expects additions the hold-out does not have, and one that declares none', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    const empty = tempDir('bench-holdout-');
    const { mkdirSync, rmSync } = await import('node:fs');
    mkdirSync(join(empty, 'scenarios'));
    expect(await score(fixture.root, EXECUTION, '--holdout', empty)).toMatchObject({
      code: 1,
      stderr:
        `T3@1.0 baseline fake-model r1: holdout: the scenario expects hold-out additions, and ${empty} has none for T3@1.0\n` +
        'not aggregated: 1 run not scored\n',
    });

    const yaml = join(fixture.root, 'scenarios', 'T3', '1.0', 'scenario.yaml');
    writeFileSync(yaml, readFileSync(yaml, 'utf8').replace('holdout: true', 'holdout: false'));
    // The version's hash changes with it: store the run again against the version as it is now.
    const again = await storedRunIn(fixture);
    const holdout = t3Holdout();
    expect(await score(again, EXECUTION, '--holdout', holdout)).toMatchObject({
      code: 1,
      stderr:
        `T3@1.0 baseline fake-model r1: holdout: the scenario declares no hold-out additions, and ${holdout} has 1 file for T3@1.0\n` +
        'not aggregated: 1 run not scored\n',
    });
    // With none given, a version that declares none says nothing of a hold-out.
    expect((await score(again, EXECUTION)).stdout).toBe(
      'T3@1.0 baseline fake-model r1: step 01 0/1, step 02 1/1, final 1/1\n' +
        'aggregate: results/abcdef012345/1/aggregate.json (1 group, 0 slices; determinism measured in 0, n = 1 in 1)\n',
    );
    rmSync(empty, { recursive: true, force: true });
  });

  it.each([
    [[]],
    [['abcdef012345']],
    [['abcdef012345/0']],
    [['ABCDEF012345/1']],
    [['../x/1']],
    [['abcdef012345/1', 'extra']],
    [['abcdef012345/1', '--holdout']],
    [['abcdef012345/1', '--other', 'x']],
  ])('refuses the arguments %j with the usage', async (argv) => {
    const result = await score(tempDir('bench-repo-'), ...argv);
    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/^usage: bench/);
  });
});

/** The fixture's run stored again, against its scenario version as it is now. */
async function storedRunIn(fixture: Awaited<ReturnType<typeof storedRun>>): Promise<string> {
  const { loadScenario } = await import('../../../src/scenario/index.js');
  const scenario = loadScenario(join(fixture.root, 'scenarios'), 'T3', '1.0');
  if (!scenario.ok) throw new Error('T3 does not load');
  const file = join(fixture.runDir, 'run.json');
  const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(file, JSON.stringify({ ...record, scenario_hash: scenario.value.hash }));
  return fixture.root;
}

describe('bench score and an execution that did not complete (REQ-CLI-06 as amended, task-080)', () => {
  function state(executionDir: string, record: Record<string, unknown>): void {
    writeFileSync(join(executionDir, 'execution.json'), JSON.stringify(record));
  }

  it('does not aggregate a running execution either, and exits 0 once every run is scored', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    state(fixture.executionDir, { state: 'running', started: '2026-10-12T08:00:00.000Z' });
    const { code, stdout } = await score(fixture.root, EXECUTION);

    expect(code).toBe(0);
    expect(stdout).toContain('not aggregated: execution 1 is running:');
    expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(false);
  });

  it('aggregates a completed execution, and records nothing more', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    const record = {
      state: 'completed',
      started: '2026-10-12T08:00:00.000Z',
      ended: '2026-10-12T09:00:00.000Z',
    };
    state(fixture.executionDir, record);
    const { code } = await score(fixture.root, EXECUTION);

    expect(code).toBe(0);
    expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(true);
    expect(JSON.parse(readFileSync(join(fixture.executionDir, 'execution.json'), 'utf8'))).toEqual(record);
  });

  it('aggregates an execution without execution.json as before, with or without --final, and writes none', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    for (const flags of [[], ['--final']]) {
      const { code } = await score(fixture.root, EXECUTION, ...flags);
      expect(code).toBe(0);
      expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(true);
      expect(existsSync(join(fixture.executionDir, 'execution.json'))).toBe(false);
    }
  });

  it('aggregates an execution already declared final without the flag', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    state(fixture.executionDir, {
      state: 'stopped',
      reason: 'interrupt',
      started: '2026-10-12',
      final: true,
    });
    const { code } = await score(fixture.root, EXECUTION);

    expect(code).toBe(0);
    expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(true);
  });

  it('does not declare final an execution it could not aggregate', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    state(fixture.executionDir, { state: 'stopped', reason: 'interrupt', started: '2026-10-12' });
    writeFileSync(join(fixture.executionDir, 'campaign.yaml'), 'models: {}\n');
    const { code } = await score(fixture.root, EXECUTION, '--final');

    expect(code).toBe(1);
    expect(JSON.parse(readFileSync(join(fixture.executionDir, 'execution.json'), 'utf8'))).not.toHaveProperty(
      'final',
    );
  });

  describe('--join <campaign-id>/<n>: the repetition campaigns of the same key (dl-040, task-174)', () => {
    const REPETITION = 'abcdef012346/1';
    const pinned = (digest: string | undefined) =>
      'models:\n  default: fake-model\ncurrency:\n  usd_to_eur: 0.5\nagent:\n  effort:\n    fake-model: medium\n' +
      (digest === undefined ? '' : `arm_digests:\n  baseline: ${digest}\n`);

    /** The reference execution and one repetition campaign under one root, pinned as given. */
    async function twoCampaigns(repetitionDigest: string | undefined) {
      const reference = await storedRun({ steps: [{}, CANCEL] });
      const repetition = await storedRun({
        steps: [{}, CANCEL],
        into: { root: reference.root, execution: REPETITION },
      });
      writeFileSync(join(reference.executionDir, 'campaign.yaml'), pinned('aaaaaaaaaaaa'));
      writeFileSync(join(repetition.executionDir, 'campaign.yaml'), pinned(repetitionDigest));
      // A campaign to join is scored first, on its own.
      expect((await score(reference.root, REPETITION)).code).toBe(0);
      return reference;
    }
    const aggregateOf = (executionDir: string) =>
      JSON.parse(readFileSync(join(executionDir, 'aggregate.json'), 'utf8')) as {
        groups: { n: number; runs: string[] }[];
        joined?: string[];
      };

    it('aggregates the execution with the repetition campaigns joined: one group, its n their count', async () => {
      const fixture = await twoCampaigns('aaaaaaaaaaaa');
      const { code, stderr } = await score(fixture.root, EXECUTION, '--join', REPETITION);

      expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
      const aggregate = aggregateOf(fixture.executionDir);
      expect(aggregate.groups.map((group) => group.n)).toEqual([2]);
      expect(aggregate.joined).toEqual([REPETITION]);
    });

    it('refuses, and writes no aggregate, when a joined run lacks a pin its key needs', async () => {
      const fixture = await twoCampaigns(undefined);
      const { code, stderr } = await score(fixture.root, EXECUTION, '--join', REPETITION);

      expect(code).toBe(1);
      expect(stderr).toContain('arm_digests.baseline');
      expect(existsSync(join(fixture.executionDir, 'aggregate.json'))).toBe(false);
    });

    it('refuses an execution it cannot find, and a target that is not a campaign execution', async () => {
      const fixture = await twoCampaigns('aaaaaaaaaaaa');
      expect((await score(fixture.root, EXECUTION, '--join', 'abcdef012347/1')).code).toBe(1);
      expect((await score(fixture.root, EXECUTION, '--join', 'dry-runs/1')).code).toBe(2);
      expect((await score(fixture.root, EXECUTION, '--join')).code).toBe(2);
      expect((await score(fixture.root, EXECUTION, '--join', EXECUTION)).code).toBe(2);
    });
  });

  it('takes --final before or after --holdout, and refuses it on a dry run', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    state(fixture.executionDir, { state: 'stopped', reason: 'interrupt', started: '2026-10-12' });
    const holdout = t3Holdout();
    expect((await score(fixture.root, EXECUTION, '--final', '--holdout', holdout)).code).toBe(0);
    expect((await score(fixture.root, EXECUTION, '--holdout', holdout, '--final')).code).toBe(0);
    expect((await score(fixture.root, EXECUTION, '--final', '--final')).code).toBe(2);

    const dry = await storedRun({
      steps: [{}, CANCEL],
      into: { root: fixture.root, execution: 'dry-runs/1' },
    });
    expect((await score(dry.root, 'dry-runs/1', '--final')).code).toBe(2);
  });
});

describe('bench score and an execution aggregated before its state said so (task-080 review)', () => {
  it('aggregates it again rather than suggesting a resume it would refuse', async () => {
    const fixture = await storedRun({ steps: [{}, CANCEL] });
    writeFileSync(join(fixture.executionDir, 'aggregate.json'), '{}\n');
    writeFileSync(
      join(fixture.executionDir, 'execution.json'),
      JSON.stringify({ state: 'stopped', reason: 'interrupt', started: '2026-10-12' }),
    );
    const { code, stdout } = await score(fixture.root, EXECUTION);

    expect(code).toBe(0);
    expect(stdout).not.toContain('--resume');
    expect(readFileSync(join(fixture.executionDir, 'aggregate.json'), 'utf8')).not.toBe('{}\n');
  });
});
