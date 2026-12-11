import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse, stringify } from 'yaml';

import { loadCampaign } from '../../src/campaign/index.js';
import { loadDryRunProfile } from '../../src/scenario/dry-run.js';
import { checkCampaign, main } from '../../src/cli/index.js';
import { runCampaign } from '../../src/runner/index.js';
import { executionResumable, nextExecution } from '../../src/results/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import { writeArmsNamed } from '../support/arm-fixture.js';
import { completeCampaignYaml, writeCampaignElement, writeRepo } from '../support/campaign-fixture.js';
import { dryRunProfileYaml, priceCampaign, writeDryRunProfile } from '../support/dry-run-fixture.js';
import { repoPath } from '../support/paths.js';
import {
  FIXER_PROMPT,
  findingsMessage,
  REVIEW_PROMPT,
  reviewerDouble,
  reviewLoopYaml,
} from '../support/review-fixture.js';
import { doubles } from '../support/runner-doubles.js';
import type { Doubles } from '../support/runner-doubles.js';
import { tempDir } from '../support/scenario-fixture.js';
import { CANCEL, EXECUTION, scoringDocker, storedRun } from '../support/score-fixture.js';
import { HX_DIGEST, hxCampaign, hxHoldout, hxRepository } from '../support/held-out-fixture.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

/**
 * A repository with T3 — standing in for S1, S3 in the feature — in the baseline and wingfoil arms, a
 * campaign of three repetitions at 0.92 EUR/USD, and the dry runs `arms` lists already made with the
 * fake agent, reporting `perStepUsd` for each of T3's two steps.
 */
async function pricedRepository(
  arms: Readonly<Record<string, number | readonly number[]>>,
): Promise<{ root: string; file: string }> {
  const root = tempDir('bench-repo-');
  cpSync(repoPath('test/fixtures/scenarios/T3'), join(root, 'scenarios', 'T3'), { recursive: true });
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
  writeArmsNamed(root, ['baseline', 'wingfoil']);
  writeDryRunProfile(root);
  mkdirSync(join(root, 'campaigns'));
  const file = join(root, 'campaigns', 'c.yaml');
  writeFileSync(
    file,
    stringify({
      ...completeCampaignYaml(),
      scenarios: [{ id: 'T3', version: '1.0' }],
      arms: ['baseline', 'wingfoil'],
      repetitions: { T3: 3 },
      agent: { name: 'fake', version: '1.0.0' },
      models: { default: 'fake-model' },
      currency: { usd_to_eur: 0.92 },
    }),
  );
  vi.stubEnv('BENCH_WINGFOIL_REPO', '/clones/wingfoil');
  for (const [arm, costs] of Object.entries(arms).flatMap(([name, value]) =>
    (typeof value === 'number' ? [value] : value).map((perStepUsd) => [name, perStepUsd] as const),
  )) {
    const perStepUsd = costs;
    const ports = doubles({
      commits: { '3df305e': '3df305ea198d7e2ca0da73bfb12b14af865e9922' },
      onRunOnce: (request) => {
        mkdirSync(join(request.mount.source, 'out'), { recursive: true });
        writeFileSync(join(request.mount.source, 'out', 'wingfoil-0.1.0.tgz'), 'tarball');
        writeFileSync(join(request.mount.source, 'out', 'installed.tgz'), 'installed');
      },
      usageOf: () => ({
        inputTokens: 0,
        outputTokens: 0,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 0,
        costUsd: perStepUsd,
        costEur: 0,
        turns: 1,
        durationMs: 1,
      }),
    });
    const code = await main(
      ['scenario', 'dry-run', 'T3@1.0', '--arm', arm],
      { stdout: () => {}, stderr: () => {} },
      ports,
      root,
    );
    if (code !== 0) throw new Error(`the dry run of T3 in ${arm} failed`);
  }
  return { root, file };
}

async function estimate(file: string, ports: Doubles) {
  let stdout = '';
  let stderr = '';
  const code = await main(
    ['campaign', 'estimate', file],
    {
      stdout: (text) => (stdout += text),
      stderr: (text) => (stderr += text),
    },
    ports,
  );
  return { code, stdout, stderr };
}

/**
 * A repository whose campaign runs T3 once in the baseline arm at 1 EUR/USD under `budget`, with a
 * stored dry run of T3 that costs `estimateEur`: the campaign's estimate (task-022).
 */
function budgetedRepository(estimateEur: number, budget: { warn_eur: number; ceiling_eur: number }): string {
  const root = tempDir('bench-repo-');
  cpSync(repoPath('test/fixtures/scenarios/T3'), join(root, 'scenarios', 'T3'), { recursive: true });
  writeArmsNamed(root, ['baseline']);
  mkdirSync(join(root, 'campaigns'));
  const file = join(root, 'campaigns', 'c.yaml');
  writeFileSync(
    file,
    stringify({
      ...completeCampaignYaml(),
      harnesses: {},
      scenarios: [{ id: 'T3', version: '1.0' }],
      arms: ['baseline'],
      repetitions: { T3: 1 },
      agent: { name: 'fake', version: '1.0.0' },
      models: { default: 'fake-model' },
      budget,
      currency: { usd_to_eur: 1 },
    }),
  );
  // Two dry runs of the same cost: a range with no margin, so that the guard's figure is the scenario's (task-081).
  priceCampaign(file, estimateEur, 2);
  return file;
}

/** The identity of the campaign file `file`, the name of its results directory. */
function campaignIdOf(file: string): string {
  const loaded = loadCampaign(file);
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  return loaded.value.id;
}

/** `campaign run`, with the maintainer's answers to any question, in order; none means no terminal. */
async function start(file: string, ports: Doubles, answers?: string[], ...flags: string[]) {
  let stdout = '';
  let stderr = '';
  const questions: string[] = [];
  // The element the gate reads (task-166): the campaign file's own, approved.
  writeCampaignElement(dirname(dirname(file)), 'approved', `campaigns/${basename(file)}`);
  const code = await main(
    ['campaign', 'run', file, ...flags],
    {
      stdout: (text) => (stdout += text),
      stderr: (text) => (stderr += text),
      ...(answers === undefined
        ? {}
        : {
            ask: (question: string) => {
              questions.push(question);
              return Promise.resolve(answers.shift() ?? '');
            },
          }),
    },
    ports,
  );
  return { code, stdout, stderr, questions };
}

/**
 * T3 (two steps) in the baseline arm, `repetitions` times, at 1 EUR/USD, with the caps and budget given, and any
 * other field of the campaign file in `extra` (task-079: `fail_fast`).
 */
function cappedCampaign(
  runCostEur: number,
  repetitions: number,
  ceilingEur: number,
  extra: Readonly<Record<string, unknown>> = {},
) {
  const root = tempDir('bench-repo-');
  cpSync(repoPath('test/fixtures/scenarios/T3'), join(root, 'scenarios', 'T3'), { recursive: true });
  writeArmsNamed(root, ['baseline']);
  mkdirSync(join(root, 'campaigns'));
  const file = join(root, 'campaigns', 'c.yaml');
  writeFileSync(
    file,
    stringify({
      ...completeCampaignYaml(),
      harnesses: {},
      scenarios: [{ id: 'T3', version: '1.0' }],
      arms: ['baseline'],
      repetitions: { T3: repetitions },
      agent: { name: 'fake', version: '1.0.0' },
      models: { default: 'fake-model' },
      caps: { step_time_s: 60, step_tokens: 1_000_000, run_cost_eur: runCostEur },
      budget: { warn_eur: ceilingEur, ceiling_eur: ceilingEur },
      currency: { usd_to_eur: 1 },
      ...extra,
    }),
  );
  const checked = checkCampaign(file);
  if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
  return checked.value;
}

function spent(costUsd: number) {
  return {
    inputTokens: 1,
    outputTokens: 1,
    cacheCreationInputTokens: 0,
    cacheReadInputTokens: 0,
    costUsd,
    costEur: costUsd,
    turns: 1,
    durationMs: 1,
  };
}

/**
 * A repository (writeRepo's) with `preset` as `campaigns/presets/reference.yaml` and a campaign file that
 * extends it with `own` (dl-022, task-101); `own.extends` replaces the default reference.
 */
function presetRepo(
  preset: Record<string, unknown>,
  own: Record<string, unknown>,
): { root: string; file: string } {
  const { root, file } = writeRepo();
  mkdirSync(join(root, 'campaigns', 'presets'));
  writeFileSync(join(root, 'campaigns', 'presets', 'reference.yaml'), stringify(preset));
  writeFileSync(file, stringify({ extends: 'presets/reference.yaml', ...own }));
  return { root, file };
}

/** `bench …` from `root`, its output captured. */
async function cli(argv: string[], root: string): Promise<{ code: number; stdout: string; stderr: string }> {
  let stdout = '';
  let stderr = '';
  const code = await main(
    argv,
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    doubles(),
    root,
  );
  return { code, stdout, stderr };
}

describe('campaign.feature', () => {
  it('@F1.1 A campaign file pins every variable', () => {
    const { file } = writeRepo();

    const result = checkCampaign(file);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { campaign } = result.value;
    expect(campaign.id).toMatch(/^[0-9a-f]{12}$/);
    expect(campaign.spec.harnesses).toEqual({ wingfoil: { tool: 'wingfoil', version: '3df305e' } });
    expect(result.value.scenarios.map((s) => `${s.id}@${s.version}`)).toEqual([
      'S1@1.0',
      'S2@1.0',
      'S3@1.0',
      'S8@1.0',
    ]);
    expect(campaign.spec.arms).toEqual(['baseline', 'baseline-docs', 'wingfoil']);
    expect(campaign.spec.agent).toEqual({
      name: 'claude-code',
      version: '2.1.221',
      effort: { 'claude-sonnet-5': 'high', 'claude-opus-5': 'high' },
    });
    expect(campaign.spec.models.default).toBe('claude-sonnet-5');
    expect(campaign.spec.repetitions).toEqual({ S1: 3, S2: 1, S3: 1, S8: 1 });
    expect(campaign.spec.approver_policy).toBe('v1');
    expect(campaign.spec.currency.usd_to_eur).toBe(0.92);
  });

  it('@F1.1 A campaign with an unpinned harness is rejected', () => {
    const yaml = completeCampaignYaml();
    yaml.harnesses = { wingfoil: { tool: 'wingfoil', version: 'main' } };

    const result = checkCampaign(writeRepo(yaml).file);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toEqual([
      { path: 'harnesses.wingfoil.version', message: expect.stringMatching(/'main' is not pinned/) },
    ]);
  });

  it('@F1.1 The same campaign file identifies the same campaign', () => {
    const { root, file } = writeRepo();
    const first = loadCampaign(file);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    mkdirSync(join(root, 'results', first.value.id, '1'), { recursive: true });

    const reordered = Object.fromEntries(Object.entries(completeCampaignYaml()).reverse());
    writeFileSync(file, `# the same campaign, reformatted\n${stringify(reordered, { indent: 4 })}`);
    const again = loadCampaign(file);

    expect(again.ok && again.value.id).toBe(first.value.id);
    expect(nextExecution(first.value.resultsRoot, first.value.id)).toBe(2);
  });

  it('@F1.1 A campaign file that extends a preset is resolved before it is validated', async () => {
    // Given a preset that describes what it measures and pins every field but the budget
    const { budget, ...pins } = completeCampaignYaml();
    const { root, file } = presetRepo(
      { description: 'every arm, every scenario', ...pins },
      { budget: { warn_eur: 5, ceiling_eur: 9 } },
    );
    void budget;

    // When the maintainer validates the campaign file
    const result = checkCampaign(file);
    const printed = await cli(['campaign', 'validate', file], root);

    // Then the campaign is accepted, with the preset's pins and the file's budget
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.campaign.spec.arms).toEqual(['baseline', 'baseline-docs', 'wingfoil']);
    expect(result.value.campaign.spec.budget).toEqual({ warn_eur: 5, ceiling_eur: 9 });
    // And the validation prints the resolved campaign
    expect(printed.code).toBe(0);
    expect(printed.stdout).toContain('resolved from presets/reference.yaml:');
    expect(printed.stdout).toContain('ceiling_eur: 9');
    expect(printed.stdout).not.toContain('extends:');
  });

  it('@F1.1 A preset that cannot be extended is refused', () => {
    const preset = (change: Record<string, unknown>): Record<string, unknown> => {
      const content: Record<string, unknown> = {
        description: 'every arm',
        ...completeCampaignYaml(),
        ...change,
      };
      if (content.description === undefined) delete content.description;
      return content;
    };
    const cases: [string, Record<string, unknown>, Record<string, unknown>, RegExp][] = [
      [
        'extends another preset',
        preset({ extends: 'presets/other.yaml' }),
        {},
        /'presets\/reference.yaml' must not extend another preset/,
      ],
      [
        'has no description',
        preset({ description: undefined }),
        {},
        /'presets\/reference.yaml' has no one-line description/,
      ],
      [
        'does not exist',
        preset({}),
        { extends: 'presets/missing.yaml' },
        /'presets\/missing.yaml' cannot be read/,
      ],
      [
        'lies outside campaigns/presets/',
        preset({}),
        { extends: 'presets/../campaign.yaml' },
        /must name a file in campaigns\/presets\//,
      ],
    ];
    for (const [defect, content, own, message] of cases) {
      // Given a campaign file that extends a preset that <defect>
      const { file } = presetRepo(content, own);

      // When the maintainer validates the campaign file
      const result = checkCampaign(file);

      // Then the campaign is rejected, and the message names the preset and says why
      expect(result.ok, defect).toBe(false);
      if (result.ok) continue;
      expect(result.issues, defect).toEqual([{ path: 'extends', message: expect.stringMatching(message) }]);
    }
  });

  it('@F1.1 A campaign is identified by its resolved content', () => {
    // Given a campaign file that extends a preset, and a whole file holding the same resolved content
    const { root, file } = presetRepo(
      { description: 'every arm', ...completeCampaignYaml() },
      { currency: { usd_to_eur: 0.9 } },
    );
    const whole = join(root, 'campaigns', 'whole.yaml');
    writeFileSync(whole, stringify({ ...completeCampaignYaml(), currency: { usd_to_eur: 0.9 } }));

    // When the maintainer validates both, they have the same identity
    const extending = loadCampaign(file);
    const written = loadCampaign(whole);
    expect(extending.ok && written.ok).toBe(true);
    if (!extending.ok || !written.ok) return;
    expect(extending.value.id).toBe(written.value.id);

    // And changing the preset gives the extending campaign a new identity
    writeFileSync(
      join(root, 'campaigns', 'presets', 'reference.yaml'),
      stringify({ description: 'every arm', ...completeCampaignYaml(), approver_policy: 'v2' }),
    );
    const changed = loadCampaign(file);
    expect(changed.ok && changed.value.id).not.toBe(extending.value.id);
  });

  it('@F1.1 An execution keeps the resolved campaign', async () => {
    // Given a campaign file that extends a preset (T3 once in the baseline arm, with the fake agent)
    const runnable = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(runnable, '..', '..');
    const pins = parse(readFileSync(runnable, 'utf8')) as Record<string, unknown>;
    const { budget, ...preset } = pins;
    mkdirSync(join(root, 'campaigns', 'presets'));
    writeFileSync(
      join(root, 'campaigns', 'presets', 'smoke.yaml'),
      stringify({ description: 'T3 once', ...preset }),
    );
    writeFileSync(runnable, stringify({ extends: 'presets/smoke.yaml', budget }));
    const loaded = loadCampaign(runnable);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    // When the maintainer runs the campaign
    const ports = doubles();
    const run = await start(runnable, ports);
    expect(run.code).toBe(0);

    // Then the execution's campaign.yaml is the resolved campaign, without the extends field
    const kept = parse(
      readFileSync(join(root, 'results', loaded.value.id, '1', 'campaign.yaml'), 'utf8'),
    ) as Record<string, unknown>;
    expect(kept).toEqual(pins);
    expect(kept).not.toHaveProperty('extends');
  });

  it('@F1.1 The presets are listed with what they measure', async () => {
    // Given two presets in campaigns/presets/
    const { root } = presetRepo({ description: 'every arm, every scenario', ...completeCampaignYaml() }, {});
    writeFileSync(
      join(root, 'campaigns', 'presets', 'smoke.yaml'),
      stringify({ description: 'one cheap scenario in every arm', repetitions: { S3: 1 } }),
    );

    // When the maintainer lists the presets
    const listed = await cli(['campaign', 'presets'], root);

    // Then each is listed with its name and its description
    expect(listed.code).toBe(0);
    expect(listed.stdout).toBe(
      'reference: every arm, every scenario\n' + 'smoke: one cheap scenario in every arm\n',
    );
  });

  it('@F1.1 A preset that cannot be extended is listed with its refusal', async () => {
    // Given a preset without a description, beside a valid one
    const { root } = presetRepo({ description: 'every arm, every scenario', ...completeCampaignYaml() }, {});
    writeFileSync(join(root, 'campaigns', 'presets', 'broken.yaml'), stringify({ repetitions: { S3: 1 } }));

    // When the maintainer lists the presets
    const listed = await cli(['campaign', 'presets'], root);

    // Then the valid preset is listed, the other is named with its reason, and the listing fails
    expect(listed.stdout).toBe('reference: every arm, every scenario\n');
    expect(listed.stderr).toMatch(/^campaigns\/presets\/broken.yaml: has no one-line description/);
    expect(listed.code).toBe(1);
  });

  it('estimates a campaign that extends a preset as the whole file it resolves to', async () => {
    const { file } = await pricedRepository({ baseline: 0.01, wingfoil: 0.05 });
    const whole = await estimate(file, doubles());
    const root = join(file, '..', '..');
    mkdirSync(join(root, 'campaigns', 'presets'));
    const pins = parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(join(root, 'campaigns', 'presets', 'p.yaml'), stringify({ description: 'T3', ...pins }));
    writeFileSync(file, stringify({ extends: 'presets/p.yaml' }));

    const extended = await estimate(file, doubles());

    expect(whole.code).toBe(0);
    expect(extended).toEqual(whole);
  });

  it('resumes an execution of a campaign that extends a preset, keeping its resolved campaign', async () => {
    const runnable = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(runnable, '..', '..');
    const { budget, ...preset } = parse(readFileSync(runnable, 'utf8')) as Record<string, unknown>;
    mkdirSync(join(root, 'campaigns', 'presets'));
    writeFileSync(
      join(root, 'campaigns', 'presets', 'smoke.yaml'),
      stringify({ description: 'T3 once', ...preset }),
    );
    writeFileSync(runnable, stringify({ extends: 'presets/smoke.yaml', budget }));
    const loaded = loadCampaign(runnable);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    const kept = join(root, 'results', loaded.value.id, '1', 'campaign.yaml');

    const stopped = await start(
      runnable,
      doubles({ stopOf: (request) => (request.step === 1 ? 'quota exhausted' : undefined) }),
    );
    expect(stopped.code).not.toBe(0);
    const before = readFileSync(kept, 'utf8');
    const resumed = await start(runnable, doubles(), undefined, '--resume', `${loaded.value.id}/1`);

    expect(resumed.code).toBe(0);
    expect(readFileSync(kept, 'utf8')).toBe(before);
    expect(existsSync(join(root, 'results', loaded.value.id, '2'))).toBe(false);
  });

  it('@F1.3 A campaign without its element is refused', async () => {
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    const ports = doubles();
    // Given no element names the file; start() would write one, so the command line is run directly
    let stderr = '';
    const code = await main(
      ['campaign', 'run', file],
      { stdout: () => undefined, stderr: (t) => (stderr += t) },
      ports,
    );
    expect(code).toBe(1);
    expect(stderr).toContain('not started: no campaign element');
    expect(ports.recorded.builds).toEqual([]);
    expect(existsSync(join(root, 'results', campaignIdOf(file)))).toBe(false);
  });

  it('@F1.3 An element without consent is refused', async () => {
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    writeCampaignElement(root, 'pending', `campaigns/${basename(file)}`);
    let stderr = '';
    const code = await main(
      ['campaign', 'run', file],
      { stdout: () => undefined, stderr: (t) => (stderr += t) },
      doubles(),
    );
    expect(code).toBe(1);
    expect(stderr).toContain('is pending, and records no spending consent');
  });

  it('@F1.3 A dry run checks the gates and writes nothing', async () => {
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    const passed = await start(file, doubles(), undefined, '--dry-run');
    expect(passed.code).toBe(0);
    expect(passed.stdout).toContain('dry run: the gates pass');
    expect(existsSync(join(root, 'results', campaignIdOf(file)))).toBe(false);
    expect(existsSync(join(root, 'docs', 'calibration'))).toBe(false);
  });

  it('@F1.3 A repetition campaign run three times makes three executions with the same pins', async () => {
    // Given a repetition campaign (the key's one run, as the repetitions preset asks 3 less the runs held)
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    const id = campaignIdOf(file);
    // When it is dry-run, then run three times
    const dry = await start(file, doubles(), undefined, '--dry-run');
    expect(dry.code).toBe(0);
    const priced = await estimate(file, doubles());
    for (let time = 0; time < 3; time += 1) expect((await start(file, doubles())).code).toBe(0);
    // Then the dry run lists the run with its estimate, and the three executions are distinct with equal pins
    expect(priced.stdout).toContain('T3@1.0 baseline fake-model:');
    const pins = [1, 2, 3].map((n) =>
      readFileSync(join(root, 'results', id, String(n), 'campaign.yaml'), 'utf8'),
    );
    expect(new Set(pins).size).toBe(1);
    expect(existsSync(join(root, 'results', id, '4'))).toBe(false);
  });

  it('@F1.3 A campaign does not start on a machine below its stated minimum, and a dry run prints the checks', async () => {
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    const stated = parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      file,
      stringify({
        ...stated,
        machine: { sleep_inhibited: true, min_free_memory_mb: 4000, min_free_disk_gb: 20 },
      }),
    );
    const short = {
      ...doubles(),
      machineProbes: { sleepInhibited: () => false, freeMemoryMb: () => 1000, freeDiskGb: () => 500 },
    };

    const refused = await start(file, short);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('not started: machine: sleep is not inhibited');
    expect(refused.stderr).toContain('free memory 1000 MB is below the 4000 MB');
    expect(existsSync(join(root, 'results', campaignIdOf(file)))).toBe(false);

    const dry = await start(file, short, undefined, '--dry-run');
    expect(dry.code).toBe(1);
    expect(dry.stdout).toContain('machine: free disk 500 GB, at least 20 GB');
    expect(dry.stderr).toContain('free memory 1000 MB is below the 4000 MB');
  });

  it('@F1.3 A finished run appends its line to the ledger', async () => {
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    const result = await start(file, doubles());
    expect(result.code).toBe(0);
    const ledger = readFileSync(join(root, 'docs', 'calibration', 'v0.0-ledger.md'), 'utf8');
    const lines = ledger.split('\n').filter((line) => line.includes('campaign run T3'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('| 2');
  });

  it('@F1.4 A resumed run appends one line per attempt', async () => {
    const file = budgetedRepository(0.01, { warn_eur: 30, ceiling_eur: 100 });
    const root = join(file, '..', '..');
    const loaded = loadCampaign(file);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    const ledgerFile = join(root, 'docs', 'calibration', 'v0.0-ledger.md');
    const lineCount = () =>
      readFileSync(ledgerFile, 'utf8')
        .split('\n')
        .filter((line) => line.includes('campaign run T3')).length;

    await start(file, doubles({ stopOf: (request) => (request.step === 1 ? 'quota exhausted' : undefined) }));
    expect(lineCount()).toBe(1);
    const resumed = await start(file, doubles(), undefined, '--resume', `${loaded.value.id}/1`);
    expect(resumed.code).toBe(0);
    const text = readFileSync(ledgerFile, 'utf8');
    expect(text).toContain('attempt 2');
    expect(lineCount()).toBe(2);
  });

  it('@F1.2 The cost is estimated before any run starts', async () => {
    // Three dry runs of T3 in the baseline arm, one in wingfoil (REQ-CLI-02 as amended in 1.26, task-081)
    const { file } = await pricedRepository({ baseline: [0.01, 0.02, 0.03], wingfoil: 0.05 });
    const ports = doubles();

    // When the maintainer asks for the campaign's cost estimate
    const result = await estimate(file, ports);

    // Then the estimate lists, per scenario and per arm, the dry-run cost times the repetitions: the lowest, the mean
    // and the highest of its dry runs, or the one dry run with a stated 35 % margin
    expect(result.code).toBe(0);
    const lines = result.stdout.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      'T3@1.0 baseline fake-model: low 0.0200, mean 0.0400, high 0.0600 USD × 3 = 0.1800 USD ' +
        '(3 dry runs: results/dry-runs/3, results/dry-runs/2, results/dry-runs/1)',
      'T3@1.0 wingfoil fake-model: 0.1000 USD + 35 % margin = 0.1350 USD × 3 = 0.4050 USD ' +
        '(1 dry run: results/dry-runs/4)',
    ]);
    // And it shows the total in euro, as an API-equivalent cost, and the figure the budget guard compares
    expect(lines.slice(2, 4)).toEqual([
      'estimate: low 0.3600, mean 0.4200, high 0.5850 USD; high 0.5382 EUR at 0.92 EUR/USD, API-equivalent',
      'budget guard: 0.0000 + 0.5382 = 0.5382 EUR (warn 30 EUR, ceiling 100 EUR)',
    ]);
    // And no agent session is started
    expect(ports.recorded.steps).toEqual([]);
    expect(ports.recorded.builds).toEqual([]);
    expect(ports.recorded.creates).toEqual([]);
    expect(ports.recorded.runOnce).toEqual([]);
  });

  it('@F1.2 A scenario without a dry run cannot be estimated', async () => {
    // Given scenario S3 has no recorded dry-run cost for the wingfoil arm
    const { file } = await pricedRepository({ baseline: 0.01 });

    // When the maintainer asks for the campaign's cost estimate
    const result = await estimate(file, doubles());

    // Then the estimate fails
    // And the message names S3 and the wingfoil arm, and says to run a dry run first
    expect(result).toEqual({
      code: 1,
      stdout: '',
      stderr:
        'scenarios[0]: T3@1.0 has no completed dry run in arm wingfoil on model fake-model: run bench ' +
        'scenario dry-run T3@1.0 --arm wingfoil --model fake-model first\n',
    });
  });

  it('@F1.3 A campaign above the warning threshold warns but may start', async () => {
    // Given the estimate is 42 euro
    // And the warning threshold is 30 euro and the ceiling is 100 euro
    const file = budgetedRepository(42, { warn_eur: 30, ceiling_eur: 100 });

    // When the maintainer starts the campaign
    // Then a warning shows the estimate and the threshold
    const declined = doubles();
    const refused = await start(file, declined, ['n']);
    expect(refused.stderr).toContain(
      'campaign: the budget guard, 0.0000 + 42.0000 = 42.0000 EUR, is above the warning threshold, 30 EUR\n',
    );
    expect(refused.questions).toEqual(['Start the campaign? [y/N] ']);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toMatch(/campaign: not started: not confirmed\n$/);
    expect(declined.recorded.builds).toEqual([]);

    // And the campaign starts only after the maintainer confirms
    const confirmed = doubles();
    const started = await start(file, confirmed, ['y']);
    expect(started.code).toBe(0);
    expect(confirmed.recorded.creates).toHaveLength(1);
  });

  it('@F1.3 A campaign above the ceiling refuses to start', async () => {
    // Given the estimate is 130 euro
    // And the ceiling is 100 euro
    const file = budgetedRepository(130, { warn_eur: 30, ceiling_eur: 100 });

    // When the maintainer starts the campaign
    // (and no command-line option can make it start: the only one there is, included)
    for (const flags of [[], ['--allow-spending']]) {
      const ports = doubles();
      const result = await start(file, ports, ['y'], ...flags);

      // Then the campaign does not start
      expect(result.code).toBe(1);
      expect(result.stderr).toBe(
        'campaign: not started: the budget guard, 0.0000 + 130.0000 = 130.0000 EUR, is above the ceiling, 100 EUR. No option ' +
          "overrides it: lower the campaign's cost, or raise ceiling_eur, which makes a new campaign\n",
      );
      expect(result.questions).toEqual([]);
      // And no agent session is started
      expect(ports.recorded.steps).toEqual([]);
      expect(ports.recorded.builds).toEqual([]);
      expect(ports.recorded.creates).toEqual([]);
    }
  });

  it('@F1.3 A run that exceeds its own cost cap is stopped', async () => {
    // Given a run whose cost cap is 3 euro
    const checked = cappedCampaign(3, 1, 100);
    // When the run's accumulated cost reaches 3 euro during a step — the agent, given what is left of
    // the cap, stops there, as Claude Code does at --max-budget-usd (task-024, C1)
    const ports = doubles({
      usageOf: () => spent(3.1),
      stopOf: (request) => (request.step === 1 ? 'cap reached' : undefined),
    });
    const summary = await runCampaign(checked, ports);
    const run = summary.runs[0];

    // Then the step is stopped
    expect(ports.recorded.steps.map((request) => request.step)).toEqual([1]);
    expect(ports.recorded.steps[0]?.remainingCostUsd).toBe(3);
    // And the run ends with the outcome "cap reached"
    expect(run?.outcome).toBe('cap reached');
    expect(run?.steps.map((step) => step.outcome)).toEqual(['cap reached']);
    // And the snapshot at that moment is kept for scoring
    expect(ports.recorded.gitCalls).toContainEqual(expect.stringMatching(/commit .* step 01/));
    expect(readFileSync(join(run?.outputDir ?? '', 'steps', '01', 'diff.patch'), 'utf8')).not.toBe('');
  });

  it('@F1.3 A campaign stops starting new runs when the budget is spent', async () => {
    // Given the campaign's accumulated cost reaches the ceiling — three runs of T3, 1 EUR each, under
    // a 2 EUR ceiling
    const checked = cappedCampaign(3, 3, 2);
    const ports = doubles({ usageOf: () => spent(0.5) });

    // When the next run would start
    const summary = await runCampaign(checked, ports);

    // Then it does not start
    expect(ports.recorded.creates).toHaveLength(2);
    // And the campaign ends with the outcome "budget exhausted"
    expect(summary.outcome).toBe('budget exhausted');
    // And the completed runs are kept and can be scored
    expect(summary.runs.map((run) => run.outcome)).toEqual(['completed', 'completed']);
    for (const run of summary.runs) {
      expect(JSON.parse(readFileSync(join(run.outputDir, 'run.json'), 'utf8'))).toMatchObject({
        outcome: 'completed',
      });
    }
  });
  it('@F1.4 An interrupted campaign stops cleanly', async () => {
    // Given a campaign execution with runs still to start: three runs of T3
    const checked = cappedCampaign(3, 3, 100);
    const interrupt = new AbortController();
    const started = new Date('2026-10-11T08:00:00.000Z');
    const ended = new Date('2026-10-11T08:05:00.000Z');
    const dates = [started, ended];
    // When the maintainer interrupts it during a run: the second run's step 1, whose agent the stop kills
    const ports = doubles({
      usageOf: () => spent(0.5),
      onStep: (request) => {
        if (ports.recorded.creates.length === 2 && request.step === 1) {
          interrupt.abort();
          throw new Error('the agent exited with code 137');
        }
      },
    });
    const summary = await runCampaign(checked, {
      ...ports,
      signal: interrupt.signal,
      date: () => dates.shift() ?? ended,
    });

    // Then the current run is recorded as interrupted
    expect(summary.runs.map((run) => run.outcome)).toEqual(['completed', 'interrupted']);
    const run = JSON.parse(readFileSync(join(summary.runs[1]?.outputDir ?? '', 'run.json'), 'utf8'));
    expect(run.outcome).toBe('interrupted');
    // its step counted at its bound — all that was left of the run's 3 EUR cap, at 1 EUR/USD
    expect(run.steps).toEqual([
      expect.objectContaining({ n: 1, outcome: 'interrupted', cost_reported: false, cost_bound_usd: 3 }),
    ]);
    // and its container removed, once
    expect(ports.recorded.removes).toEqual(['container-1', 'container-2']);
    // No further run starts
    expect(ports.recorded.creates).toHaveLength(2);
    // And the execution is recorded as stopped, with why
    expect(summary.outcome).toBe('interrupted');
    expect(JSON.parse(readFileSync(join(summary.resultsDir, 'execution.json'), 'utf8'))).toEqual({
      state: 'stopped',
      reason: 'interrupt',
      detail: expect.stringContaining('interrupted during run T3@1.0/baseline/fake-model/r2'),
      started: started.toISOString(),
      ended: ended.toISOString(),
    });
  });

  it('@F1.4 A campaign stops itself after the same failure repeats', async () => {
    // Given a campaign file that stops after 2 runs fail with the same error at the same step
    const checked = cappedCampaign(3, 4, 100, { fail_fast: { same_error: 2 } });
    // When two runs fail that way
    const ports = doubles({
      errorOf: (request) => (request.step === 1 ? 'the agent could not reach the API' : undefined),
    });
    const summary = await runCampaign(checked, ports);

    // Then the campaign starts no further run
    expect(ports.recorded.creates).toHaveLength(2);
    expect(summary.runs.map((run) => run.outcome)).toEqual(['failed', 'failed']);
    // and records why
    expect(summary.outcome).toBe('fail_fast');
    const execution = JSON.parse(readFileSync(join(summary.resultsDir, 'execution.json'), 'utf8'));
    expect(execution).toMatchObject({ state: 'stopped', reason: 'fail_fast' });
    expect(execution.detail).toContain('2 runs failed at step 01');
    expect(execution.detail).toContain('the agent could not reach the API');
  });
  it('@F1.4 A resume re-runs only what infrastructure stopped', async () => {
    // Given a stopped execution holding a completed run (r1), a run that reached its cost cap (r2), a run failed by
    // the infrastructure (r3), an interrupted run (r4), a run stopped at the subscription's quota (r5) and runs never
    // started (r6, r7)
    const checked = cappedCampaign(3, 7, 100);
    let run = 0;
    const first = doubles({
      usageOf: (request) => spent(request.step === 1 && run === 2 ? 3.1 : 0.1),
      onStep: (request) => {
        if (request.step === 1) run += 1;
      },
      stopOf: (request) => {
        if (request.step !== 1) return undefined;
        if (run === 2) return 'cap reached';
        if (run === 5) return 'quota exhausted';
        return undefined;
      },
      errorOf: (request) =>
        request.step === 1 && (run === 3 || run === 4) ? 'the network failed' : undefined,
    });
    const stopped = await runCampaign(checked, first);
    expect(stopped.runs.map((r) => r.outcome)).toEqual([
      'completed',
      'cap reached',
      'failed',
      'failed',
      'quota exhausted',
    ]);
    // One execution cannot stop both at the quota and by an interrupt: r4's record says what an interrupt records.
    const r4 = join(stopped.runs[3]?.outputDir ?? '', 'run.json');
    writeFileSync(r4, JSON.stringify({ ...JSON.parse(readFileSync(r4, 'utf8')), outcome: 'interrupted' }));
    const before = (k: number) =>
      readFileSync(join(stopped.runs[k - 1]?.outputDir ?? '', 'run.json'), 'utf8');
    const kept = [before(1), before(2)];

    // When the maintainer resumes it
    const resumed = doubles();
    const summary = await runCampaign(checked, resumed, { resume: stopped.execution });

    // Then only the failed, interrupted, quota-stopped and never-started runs run, in the same execution
    expect(summary.execution).toBe(stopped.execution);
    expect(summary.runs.map((r) => r.outputDir.split('/').at(-1))).toEqual(['r3', 'r4', 'r5', 'r6', 'r7']);
    expect(resumed.recorded.creates).toHaveLength(5);
    expect(summary.runs.every((r) => r.outcome === 'completed')).toBe(true);
    // And the run that reached its cap is not re-run, nor the completed one
    expect([before(1), before(2)]).toEqual(kept);
    // And each earlier attempt is kept beside the new one, and the number of attempts is recorded
    const dir = (k: number) => join(stopped.resultsDir, 'runs', 'T3@1.0', 'baseline', 'fake-model', `r${k}`);
    const record = (path: string) => JSON.parse(readFileSync(join(path, 'run.json'), 'utf8'));
    expect(record(join(dir(3), 'attempts', '1'))).toMatchObject({ outcome: 'failed', attempts: 1 });
    expect(record(join(dir(4), 'attempts', '1'))).toMatchObject({ outcome: 'interrupted' });
    expect(record(join(dir(5), 'attempts', '1'))).toMatchObject({ outcome: 'quota exhausted', attempts: 1 });
    for (const k of [3, 4, 5]) expect(record(dir(k))).toMatchObject({ outcome: 'completed', attempts: 2 });
    for (const k of [6, 7]) {
      expect(record(dir(k))).toMatchObject({ outcome: 'completed', attempts: 1 });
      expect(existsSync(join(dir(k), 'attempts'))).toBe(false);
    }
    expect(JSON.parse(readFileSync(join(stopped.resultsDir, 'execution.json'), 'utf8'))).toMatchObject({
      state: 'completed',
      resumed: [expect.any(String)],
    });
  });

  it('@F1.4 A resume is refused when it could mix results', async () => {
    const checked = cappedCampaign(3, 2, 100);
    const stopped = await runCampaign(checked, doubles());
    const target = `${checked.campaign.id}/${stopped.execution}`;

    // When the maintainer resumes an execution with a campaign file that changed
    const changed = join(checked.campaign.repoRoot, 'campaigns', 'changed.yaml');
    writeFileSync(
      changed,
      readFileSync(checked.campaign.file, 'utf8').replace('run_cost_eur: 3', 'run_cost_eur: 4'),
    );
    const ports = doubles();
    const mixed = await start(changed, ports, undefined, '--resume', target);
    // Then the resume is refused, naming the reason
    expect(mixed.code).toBe(1);
    expect(mixed.stderr).toContain(`is campaign ${loadIdOf(changed)}, not ${checked.campaign.id}`);
    expect(mixed.stderr).toContain('would mix results');

    // When the maintainer resumes an execution already aggregated
    writeFileSync(join(stopped.resultsDir, 'aggregate.json'), '{}\n');
    const aggregated = await start(checked.campaign.file, ports, undefined, '--resume', target);
    // Then the resume is refused, naming the reason
    expect(aggregated.code).toBe(1);
    expect(aggregated.stderr).toContain('is already aggregated');
    expect(ports.recorded.builds).toEqual([]);
  });

  it('@F1.4 Scoring a stopped execution keeps it resumable', async () => {
    // Given a stopped execution with runs never started: two of T3's three planned repetitions ran
    const stored = await storedRun({ steps: [{}, CANCEL] });
    await storedRun({ steps: [{}, CANCEL], into: { root: stored.root, repetition: 2 } });
    writeFileSync(
      join(stored.executionDir, 'campaign.yaml'),
      stringify({
        scenarios: [{ id: 'T3', version: '1.0' }],
        arms: ['baseline'],
        repetitions: { T3: 3 },
        models: { default: 'fake-model' },
        currency: { usd_to_eur: 0.5 },
      }),
    );
    writeFileSync(
      join(stored.executionDir, 'execution.json'),
      JSON.stringify({ state: 'stopped', reason: 'interrupt', started: '2026-10-12T08:00:00.000Z' }),
    );
    const score = async (...flags: string[]) => {
      let stdout = '';
      let stderr = '';
      const code = await main(
        ['score', EXECUTION, ...flags],
        { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
        { docker: scoringDocker().docker, git: gitCli(systemProcess), agent: doubles().agent },
        stored.root,
      );
      return { code, stdout, stderr };
    };

    // When the maintainer scores it
    const scored = await score();

    // Then its runs are scored but the execution is not aggregated
    expect(scored.code).toBe(0);
    expect(scored.stdout).toContain('T3@1.0 baseline fake-model r1');
    expect(scored.stdout).toContain('T3@1.0 baseline fake-model r2');
    expect(scored.stdout).toContain('not aggregated: execution 1 is stopped (interrupt)');
    expect(existsSync(join(stored.executionDir, 'aggregate.json'))).toBe(false);
    // and it can still be resumed
    expect(executionResumable(stored.executionDir).ok).toBe(true);

    // And only when the maintainer declares it final is it aggregated, the runs never started listed as not run
    const final = await score('--final');
    expect(final.code).toBe(0);
    const aggregate = JSON.parse(readFileSync(join(stored.executionDir, 'aggregate.json'), 'utf8'));
    expect(aggregate.not_run).toEqual(['T3@1.0/baseline/fake-model/r3']);
    expect(JSON.parse(readFileSync(join(stored.executionDir, 'execution.json'), 'utf8'))).toMatchObject({
      state: 'stopped',
      final: true,
    });
    expect(executionResumable(stored.executionDir).ok).toBe(false);
  });
  it('@F1.4 The ceiling covers every execution of a campaign', async () => {
    // Given a campaign whose earlier execution already spent part of its ceiling: two runs of T3 under a 6.5 EUR
    // ceiling, each run priced at 2 EUR by two dry runs; the first execution spent 3 EUR, its second run failing
    const file = budgetedRepository(2, { warn_eur: 6.5, ceiling_eur: 6.5 });
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('T3: 1', 'T3: 2').replace('run_cost_eur: 3', 'run_cost_eur: 10'),
    );
    const checked = loadCampaign(file);
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    let run = 0;
    const first = await start(
      file,
      doubles({
        usageOf: () => spent(1),
        onStep: (request) => {
          if (request.step === 1) run += 1;
        },
        errorOf: (request) => (run === 2 && request.step === 1 ? 'the network failed' : undefined),
      }),
    );
    expect(first.stdout).toContain('1 run completed, 1 failed');

    // When the maintainer runs it again
    const again = doubles();
    const refused = await start(file, again);
    // Then the budget guard compares the ceiling with what every execution spent plus the highest estimate of what
    // is left: 3 EUR spent, 4 EUR for the whole campaign again
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain(
      'campaign: not started: the budget guard, 3.0000 + 4.0000 = 7.0000 EUR, is above the ceiling, 6.5 EUR',
    );
    expect(again.recorded.builds).toEqual([]);

    // When the maintainer resumes it: only the failed run is left, 2 EUR
    const resumed = doubles();
    const resume = await start(file, resumed, undefined, '--resume', `${checked.value.id}/1`);
    expect(resume.stdout).toContain('spent by earlier executions: 3.0000 EUR\n');
    expect(resume.stdout).toContain(
      'budget guard: 3.0000 + 2.0000 = 5.0000 EUR (warn 6.5 EUR, ceiling 6.5 EUR)\n',
    );
    expect(resume.code).toBe(0);
    expect(resumed.recorded.creates).toHaveLength(1);
  });
});

/** The identity of the campaign file `file`. */
function loadIdOf(file: string): string {
  const loaded = loadCampaign(file);
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  return loaded.value.id;
}

describe("campaign.feature, the review loop's entry (task-148, F4.9)", () => {
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  const PROMPT = '# Review\n\nReview the code and report findings.\n';
  const FIXER = '# Fix\n\nFix the findings given.\n';
  /** A repository whose campaign pins a review loop over `prompt` and `fixer`, written under `review/`. */
  function reviewRepo(prompt = PROMPT, fixer = FIXER, pins: { prompt?: string; fixer?: string } = {}) {
    const yaml = {
      ...completeCampaignYaml(),
      review_loop: {
        agent: { name: 'claude-code', version: '2.1.300' },
        model: 'claude-sonnet-5-5',
        effort: 'medium',
        prompt: { file: 'review/prompt.md', sha256: pins.prompt ?? sha(prompt) },
        fixer_prompt: { file: 'review/fixer-prompt.md', sha256: pins.fixer ?? sha(fixer) },
        max_rounds: 5,
        caps: {
          session_time_s: 1800,
          session_tokens: 10_000_000,
          session_cost_eur: 2,
          fixer_interventions: 20,
        },
      },
    };
    const repo = writeRepo(yaml);
    mkdirSync(join(repo.root, 'review'));
    writeFileSync(join(repo.root, 'review', 'prompt.md'), prompt);
    writeFileSync(join(repo.root, 'review', 'fixer-prompt.md'), fixer);
    writeFileSync(
      join(repo.root, 'scenarios', 'leak-scan.yaml'),
      'harness_names: [WingFoil, Spec Kit, OpenSpec]\noracle_literal_min_length: 8\n',
    );
    return repo;
  }
  const issuesOf = (file: string) => {
    const checked = checkCampaign(file);
    return checked.ok ? [] : checked.issues;
  };

  it('@F4.9 A campaign without a review loop is unchanged', () => {
    // Given a campaign file with no "review_loop" entry: it is valid as before
    expect(checkCampaign(writeRepo().file).ok).toBe(true);
    // And every campaign file of the repository still loads, none holding one but v0.3's reference campaign, whose
    // loop the approver chose (task-154, 2026-11-17), and its validation, which pins the same loop (task-159)
    const files = readdirSync(repoPath('campaigns')).filter((file) => file.endsWith('.yaml'));
    // (a release watch's draft, on its own branch, is not a stored campaign: task-176 tests its loop)
    for (const name of files.filter(
      (file) => !file.endsWith('.dry-run.yaml') && !file.startsWith('release-watch-'),
    )) {
      const loaded = loadCampaign(repoPath('campaigns', name));
      if (name === 'v0-3-reference.yaml' || name === 'v0-3-validation.yaml')
        expect(loaded.ok && loaded.value.spec.review_loop, name).toBeTruthy();
      else expect(loaded.ok ? loaded.value.spec.review_loop : loaded.issues, name).toBeUndefined();
    }
    // And every dry-run profile beside them, none holding one but v0.3's loop profile (task-152), which exists for it
    for (const name of files.filter((file) => file.endsWith('.dry-run.yaml'))) {
      const loaded = loadDryRunProfile(repoPath('campaigns', name));
      if (name === 'v0-3-review-loop.dry-run.yaml')
        expect(loaded.ok && loaded.value.review_loop, name).toBeTruthy();
      else expect(loaded.ok ? loaded.value.review_loop : loaded.issues, name).toBeUndefined();
    }
  });

  it('@F4.9 A campaign pins its review loop', () => {
    // Given a campaign whose "review_loop" pins the reviewer, the prompts' SHA-256 and 5 rounds: it is valid
    expect(issuesOf(reviewRepo().file)).toEqual([]);
    // And a prompt whose SHA-256 differs from its file is refused, naming the file
    expect(issuesOf(reviewRepo(PROMPT, FIXER, { prompt: 'c'.repeat(64) }).file)).toEqual([
      { path: 'review_loop.prompt', message: expect.stringContaining('review/prompt.md') },
    ]);
    // And a missing prompt file is refused, naming it
    const missing = reviewRepo();
    rmSync(join(missing.root, 'review', 'fixer-prompt.md'));
    expect(issuesOf(missing.file)).toEqual([
      { path: 'review_loop.fixer_prompt', message: expect.stringContaining('review/fixer-prompt.md') },
    ]);
  });

  it('@F4.9 A review prompt that names a harness is refused', () => {
    const repo = reviewRepo('# Review\n\nReview the code as WingFoil would.\n');

    expect(issuesOf(repo.file)).toEqual([
      { path: 'review/prompt.md', message: "names the harness 'WingFoil'" },
    ]);
  });
});

describe('campaign.feature, the review loop in the estimate (task-151, F4.9)', () => {
  it('@F4.9 A dry run measures the loop', async () => {
    // Given a dry-run profile that pins a review loop — T3 standing in for S2 1.1
    const root = tempDir('bench-loop-estimate-');
    cpSync(repoPath('test/fixtures/scenarios/T3'), join(root, 'scenarios', 'T3'), { recursive: true });
    copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
    writeArmsNamed(root, ['baseline', 'baseline-docs', 'wingfoil']);
    mkdirSync(join(root, 'review'));
    writeFileSync(join(root, 'review', 'prompt.md'), REVIEW_PROMPT);
    writeFileSync(join(root, 'review', 'fixer-prompt.md'), FIXER_PROMPT);
    const dryRun = async (loop: Record<string, unknown>) => {
      writeDryRunProfile(root, stringify({ ...dryRunProfileYaml(), review_loop: loop }));
      const reviewer = reviewerDouble(() => findingsMessage());
      const code = await main(
        ['scenario', 'dry-run', 'T3@1.0', '--arm', 'baseline'],
        { stdout: () => {}, stderr: () => {} },
        { ...doubles(), reviewerAgent: reviewer },
        root,
      );
      expect(code).toBe(0);
    };

    // When a dry run of S2 1.1 in "baseline" completes
    await dryRun(reviewLoopYaml());

    // Then it records its loop
    const run = join(root, 'results', 'dry-runs', '1', 'runs', 'T3@1.0', 'baseline', 'fake-model', 'r1');
    expect(existsSync(join(run, 'review', 'loop.json'))).toBe(true);

    // ... and the estimate of a campaign pinning the same loop reads it under "review/S2@1.1/baseline/<model>"
    mkdirSync(join(root, 'campaigns'));
    const file = join(root, 'campaigns', 'c.yaml');
    writeFileSync(
      file,
      stringify({
        ...completeCampaignYaml(),
        harnesses: {},
        scenarios: [{ id: 'T3', version: '1.0' }],
        arms: ['baseline'],
        repetitions: { T3: 1 },
        agent: { name: 'fake', version: '1.0.0' },
        models: { default: 'fake-model' },
        review_loop: reviewLoopYaml(),
      }),
    );
    let stdout = '';
    const estimate = () =>
      main(
        ['campaign', 'estimate', file],
        { stdout: (text) => (stdout += text), stderr: () => {} },
        doubles(),
      );
    expect(await estimate()).toBe(0);
    expect(stdout).toContain('review/T3@1.0/baseline/fake-model: ');
    expect(stdout).toContain('(1 dry run: results/dry-runs/1)');

    // And a dry run whose loop pins differ from the campaign's is not read
    await dryRun(reviewLoopYaml({ max_rounds: 3 }));
    stdout = '';
    expect(await estimate()).toBe(0);
    const line =
      stdout.split('\n').find((text) => text.startsWith('review/T3@1.0/baseline/fake-model: ')) ?? '';
    expect(line).toContain('(1 dry run: results/dry-runs/1)');
    expect(line).not.toContain('results/dry-runs/2');
  });
});

describe('campaign.feature, what a command reads of a full hold-out version (task-197, requirements 1.70)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** `bench <argv>` in `root`, with `ports` when given. */
  async function bench(root: string, argv: readonly string[], ports?: Doubles) {
    let stdout = '';
    let stderr = '';
    const code = await main(
      [...argv],
      { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
      ports,
      root,
    );
    return { code, stdout, stderr };
  }

  it('@F6.4 @F6.7 A campaign with a full hold-out version and no hold-out path is refused', async () => {
    vi.stubEnv('BENCH_HOLDOUT_PATH', '');
    const { root, file } = hxCampaign();
    expect(checkCampaign(file)).toEqual({
      ok: false,
      issues: [
        {
          path: 'scenarios[0]',
          message:
            'HX@1.0: holdout HX@1.0 is held out in full: it needs the hold-out path (--holdout or BENCH_HOLDOUT_PATH)',
        },
      ],
    });
    const validated = await bench(root, ['campaign', 'validate', file]);
    expect(validated.code).toBe(1);
    expect(validated.stderr).toContain('HX@1.0 is held out in full');
  });

  it('@F6.4 @F6.7 A run of a full hold-out version reads its seed and prompts and not the oracle', async () => {
    const { file } = hxCampaign();
    // No oracle in the hold-out: a run that opened it would fail.
    const holdout = hxHoldout((dir) => rmSync(join(dir, 'oracle'), { recursive: true }));
    const checked = checkCampaign(file, { holdout, read: 'inputs' });
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    const ports = doubles();

    const summary = await runCampaign(checked.value, ports);

    const workspace = ports.recorded.creates[0]?.workspace ?? '';
    expect(readdirSync(workspace).sort()).toEqual(['CLAUDE.md', 'README.md', 'src']);
    const prompts = join(holdout, 'scenarios', 'HX', '1.0', 'prompts');
    expect(ports.recorded.steps.map((step) => step.prompt)).toEqual([
      readFileSync(join(prompts, '01.md'), 'utf8'),
      readFileSync(join(prompts, '02.md'), 'utf8'),
    ]);
    const record = JSON.parse(
      readFileSync(join(summary.runs[0]?.outputDir ?? '', 'run.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(record).toMatchObject({ holdout: 'full', holdout_digest: HX_DIGEST });
  });

  it("@F6.4 @F6.7 A held-out seed whose digest differs from the card's is refused by the run", () => {
    const { file } = hxCampaign();
    const holdout = hxHoldout((dir) => appendFileSync(join(dir, 'seed', 'README.md'), 'Changed.\n'));
    const checked = checkCampaign(file, { holdout, read: 'inputs' });
    expect(checked.ok ? [] : checked.issues.map((issue) => issue.path)).toEqual(['scenarios[0]']);
    expect(checked.ok ? '' : checked.issues[0]?.message).toContain('HX@1.0: holdout_digest.inputs is');
  });

  it('@F6.4 @F6.7 A command of the card-only group opens no file under the hold-out path', async () => {
    const { root, file } = hxCampaign();
    // A hold-out that does not hold HX: reading anything of HX under it would fail.
    const holdout = tempDir('bench-held-out-empty-');
    mkdirSync(join(holdout, 'scenarios'));
    vi.stubEnv('BENCH_HOLDOUT_PATH', holdout);
    const validated = await bench(root, ['campaign', 'validate', file]);
    expect({ code: validated.code, stderr: validated.stderr }).toEqual({ code: 0, stderr: '' });
  });

  it('@F6.4 @F6.7 A dry run of a full hold-out version needs the hold-out path and commits only the listed files', async () => {
    vi.stubEnv('BENCH_HOLDOUT_PATH', '');
    const root = hxRepository();
    writeArmsNamed(root, ['baseline']);
    writeDryRunProfile(root);
    const refused = await bench(root, ['scenario', 'dry-run', 'HX@1.0', '--arm', 'baseline'], doubles());
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('HX@1.0 is held out in full');
    expect(existsSync(join(root, 'results'))).toBe(false);

    const holdout = hxHoldout();
    const ports = doubles();
    const ran = await bench(
      root,
      ['scenario', 'dry-run', 'HX@1.0', '--arm', 'baseline', '--holdout', holdout],
      ports,
    );
    expect({ code: ran.code, stderr: ran.stderr }).toEqual({ code: 0, stderr: '' });
    expect(ports.recorded.builds).toHaveLength(1);
    const relativeRun = join('results', 'dry-runs', '1', 'runs', 'HX@1.0', 'baseline', 'fake-model', 'r1');
    const run = join(root, relativeRun);
    const record = JSON.parse(readFileSync(join(run, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record).toMatchObject({ dry_run: true, holdout: 'full', holdout_digest: HX_DIGEST });
    expect(record.held_out).toContain('setup/log.txt');
    expect(record.held_out).not.toContain('run.json');
    expect(readFileSync(join(run, '.gitignore'), 'utf8')).toBe(
      record.held_out.map((path) => `/${path}\n`).join(''),
    );
    for (const path of record.held_out) {
      expect(readFileSync(join(holdout, relativeRun, path))).toEqual(readFileSync(join(run, path)));
    }
  });
});
