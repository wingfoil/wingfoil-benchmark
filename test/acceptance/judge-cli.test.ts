import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { judgeCommand } from '../../src/cli/judge.js';
import type { JudgePlan, JudgePorts } from '../../src/cli/judge.js';
import type { JudgeClient, JudgeRequest } from '../../src/scoring/judge.js';
import { tempDir } from '../support/scenario-fixture.js';

/**
 * scenarios.feature and scoring.feature, `bench judge` and `bench judge calibrate` (REQ-CLI-15, task-213), with
 * injected judges that record their calls: no model is called.
 */

const USAGE_OF = { input_tokens: 10, output_tokens: 1, cost_eur: 0.5 };

function recording(model: string): JudgeClient & { requests: JudgeRequest[] } {
  const requests: JudgeRequest[] = [];
  return {
    model,
    requests,
    call: (request) => {
      requests.push(request);
      return Promise.resolve({
        answers: request.items.map((item) => ({
          id: item.id,
          verdict: item.kind === 'requirement' ? ('covered' as const) : ('flagged' as const),
          reason: 'yes',
        })),
        usage: USAGE_OF,
      });
    },
  };
}

/** The pin of the campaign, and a scenario directory whose calibration of `j1` was made with `models`. */
export const PIN = {
  version: 'j1',
  panel: [
    { vendor: 'anthropic', model: 'judge-a' },
    { vendor: 'openai', model: 'judge-b' },
  ],
  third: { vendor: 'anthropic', model: 'judge-c' },
} as const;

export function calibratedScenario(
  dir: string,
  over: { result?: 'passed' | 'failed' | 'none'; models?: readonly [string, string, string] } = {},
): string {
  const scenarioDir = join(dir, 'calibration', 'S5', '1.0');
  if (over.result === 'none') return scenarioDir;
  const models = over.models ?? ['judge-a', 'judge-b', 'judge-c'];
  const where = join(scenarioDir, 'j1');
  mkdirSync(where, { recursive: true });
  writeFileSync(
    join(where, 'result.json'),
    JSON.stringify({
      judge_version: 'j1',
      result: over.result ?? 'passed',
      judges: [{ model: models[0] }, { model: models[1] }],
      third: { model: models[2] },
    }),
  );
  writeFileSync(
    join(where, 'sample.yaml'),
    [
      'judge:',
      '  panel:',
      `    - { vendor: anthropic, model: ${models[0]} }`,
      `    - { vendor: openai, model: ${models[1]} }`,
      `  third: { vendor: anthropic, model: ${models[2]} }`,
      'runs:',
      '  - { execution: abcdef012345/1, run: baseline/m/r1 }',
      'ceiling_eur: 5',
      'currency: { usd_to_eur: 0.9 }',
      'element: task-900-the-calibration',
      '',
    ].join('\n'),
  );
  return scenarioDir;
}

function fixture(
  over: {
    calibrated?: 'passed' | 'failed' | 'none';
    models?: readonly [string, string, string];
    consent?: boolean;
    runs?: number;
    ceilingEur?: number;
    file?: { state: 'read' | 'absent'; content?: string };
    /** The model of the runs; `m` by default. */
    runModel?: string;
  } = {},
) {
  const dir = tempDir('bench-judge-cli-');
  const clients = {
    panel: [recording('judge-a'), recording('judge-b')] as const,
    third: recording('judge-c'),
  };
  const runs = Array.from({ length: over.runs ?? 2 }, (_, index) => {
    const runDir = join(dir, `run-${index}`);
    mkdirSync(runDir, { recursive: true });
    return {
      label: `S5@1.0 baseline m r${index + 1}`,
      runDir,
      model: over.runModel ?? 'm',
      expected: [{ id: 'R1', kind: 'requirement' as const, text: 'A requirement.' }],
      ambiguities: [{ id: 'A1', kind: 'ambiguity' as const, questionCounts: false, text: 'An ambiguity.' }],
      file: over.file ?? { state: 'read' as const, content: 'the output' },
      questions: [],
      leakNames: [],
    };
  });
  const scenarioDir = calibratedScenario(dir, {
    result: over.calibrated ?? 'passed',
    ...(over.models === undefined ? {} : { models: over.models }),
  });
  const plan: JudgePlan = {
    judge: PIN,
    scenarios: [{ id: 'S5', version: '1.0', dir: scenarioDir }],
    element: 'campaign abcdef012345',
    consent: over.consent ?? true,
    ceilingEur: over.ceilingEur ?? 100,
    usdToEur: 0.9,
    runs,
  };
  const ports: JudgePorts = {
    plan: () => ({ ok: true, value: plan }),
    clients: () => ({ ok: true, value: clients }),
  };
  const out: string[] = [];
  const err: string[] = [];
  const io = { stdout: (text: string) => out.push(text), stderr: (text: string) => err.push(text) };
  const calls = () =>
    [...clients.panel, clients.third].reduce((sum, client) => sum + client.requests.length, 0);
  return { dir, runs, io, out, err, ports, calls, clients };
}

describe('scenarios.feature, bench judge (REQ-CLI-15)', () => {
  it('@F4.6 No allow-spending refuses before any call', async () => {
    const f = fixture();
    const code = await judgeCommand(['abcdef012345/1'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('--allow-spending');
    expect(f.calls()).toBe(0);
    expect(readdirSync(f.runs[0]?.runDir ?? '')).toEqual([]);
  });

  it('@F4.6 The dry option lists the calls it would make and calls nothing', async () => {
    const f = fixture();
    const code = await judgeCommand(['abcdef012345/1', '--dry'], f.io, f.ports, f.dir);
    expect(code).toBe(0);
    expect(f.calls()).toBe(0);
    expect(f.out.join('')).toContain('S5@1.0 baseline m r1');
    expect(f.out.join('')).toContain('2 items');
    // The inputs' sizes (REQ-CLI-15): the characters each run's items are sent with, and the most calls it makes
    expect(f.out.join('')).toMatch(/2 with an input of [1-9]\d* characters/);
    expect(f.out.join('')).toMatch(/up to 6 calls/);
    expect(readdirSync(f.runs[0]?.runDir ?? '')).toEqual([]);
  });

  it('@F4.6 A run with no input is listed as no call, not as up to six', async () => {
    const f = fixture({ file: { state: 'absent' } });
    const code = await judgeCommand(['abcdef012345/1', '--dry'], f.io, f.ports, f.dir);
    expect(code).toBe(0);
    expect(f.out.join('')).toContain('no call');
    expect(f.out.join('')).not.toMatch(/up to \d+ calls/);
  });

  it('@F4.6 A campaign with no recorded consent is refused before any call, naming it', async () => {
    const f = fixture({ consent: false });
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('campaign abcdef012345');
    expect(f.err.join('')).toContain('consent');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A judge equal to the model of a stored run is refused before any call, naming both', async () => {
    const f = fixture({ runModel: 'judge-b' });
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('judge-b');
    expect(f.err.join('')).toContain('the model of a run');
    expect(f.calls()).toBe(0);
    // `--dry` passes the same guards: only the clients are not asked for
    const dry = fixture({ runModel: 'judge-b' });
    expect(await judgeCommand(['abcdef012345/1', '--dry'], dry.io, dry.ports, dry.dir)).toBe(1);
  });

  it('@F4.6 The dry option passes the calibration gate too', async () => {
    const f = fixture({ calibrated: 'none' });
    const code = await judgeCommand(['abcdef012345/1', '--dry'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('REQ-SCO-22');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A same-named judge version calibrated with other models is refused before any call', async () => {
    const f = fixture({ models: ['judge-a', 'judge-b', 'older-third'] });
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('older-third');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A stopped judgment keeps what it spent in a file beside the run, which is not a judgment', async () => {
    const f = fixture({ ceilingEur: 0.5 });
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    // The first judge spent the ceiling: the second was not called, and nothing is scored from the stopped one
    expect(f.calls()).toBe(1);
    expect(readdirSync(f.runs[0]?.runDir ?? '')).toEqual(['judgment.stopped']);
    const stopped = JSON.parse(readFileSync(join(f.runs[0]?.runDir ?? '', 'judgment.stopped'), 'utf8')) as {
      usage: unknown[];
    };
    expect(stopped.usage).toHaveLength(1);
    expect(f.err.join('')).toContain('0.5');
  });

  it('@F4.6 A judgment is written for each run that has none and a run that has one is left', async () => {
    const f = fixture();
    writeFileSync(join(f.runs[1]?.runDir ?? '', 'judgment.json'), '{}');
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(0);
    expect(readdirSync(f.runs[0]?.runDir ?? '')).toEqual(['judgment.json']);
    expect(readFileSync(join(f.runs[1]?.runDir ?? '', 'judgment.json'), 'utf8')).toBe('{}');
    const written = JSON.parse(readFileSync(join(f.runs[0]?.runDir ?? '', 'judgment.json'), 'utf8')) as {
      judge_version: string;
    };
    expect(written.judge_version).toBe('j1');
  });

  it('@F4.6 A ceiling stops the judgment', async () => {
    // Each judge call costs 0.5 and the two judges of one run cost 1.0: the ceiling of 1 is spent after one run
    const f = fixture({ ceilingEur: 1 });
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('ceiling');
    expect(readdirSync(f.runs[0]?.runDir ?? '')).toEqual(['judgment.json']);
    expect(readdirSync(f.runs[1]?.runDir ?? '')).toEqual([]);
    expect(f.calls()).toBe(2);
  });

  it('@F4.6 A judge version with no passed calibration is refused before any call, naming it', async () => {
    const f = fixture({ calibrated: 'none' });
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, f.ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain("'j1'");
    expect(f.err.join('')).toContain('calibration');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 Without the judge clients the command refuses and calls nothing', async () => {
    const f = fixture();
    const code = await judgeCommand(
      ['abcdef012345/1', '--allow-spending'],
      f.io,
      { plan: f.ports.plan },
      f.dir,
    );
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('no judge client');
  });
});

describe('scoring.feature, bench judge calibrate (REQ-CLI-15, REQ-SCO-22)', () => {
  function calibrationFiles(edit = false) {
    const f = fixture();
    const holdout = join(f.dir, 'holdout');
    const version = join('calibration', 'S5', '1.0', 'j1');
    const held = join(holdout, version);
    const root = join(f.dir, 'repo');
    const committed = join(root, 'calibration', 'S5', '1.0', 'j1');
    mkdirSync(join(held, 'judgments'), { recursive: true });
    mkdirSync(committed, { recursive: true });
    const ratings = JSON.stringify([
      { run: 'abcdef012345~1~r1', item: 'R1', kind: 'requirement', yes: true },
    ]);
    writeFileSync(join(held, 'ratings.json'), edit ? `${ratings} ` : ratings);
    writeFileSync(join(committed, 'ratings.sha256'), createHash('sha256').update(ratings).digest('hex'));
    // The sample the ratings are of: calibrate refuses a version without one, or with no run in it (task-220)
    writeFileSync(
      join(committed, 'sample.yaml'),
      [
        'judge:',
        '  panel:',
        '    - { vendor: anthropic, model: judge-a }',
        '    - { vendor: openai, model: judge-b }',
        '  third: { vendor: anthropic, model: judge-c }',
        'runs:',
        '  - { execution: abcdef012345/1, run: r1 }',
        'ceiling_eur: 5',
        'currency: { usd_to_eur: 0.9 }',
        'element: task-900-the-calibration',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(held, 'judgments', 'abcdef012345~1~r1.json'),
      JSON.stringify({
        judge_version: 'j1',
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
        third: { model: 'judge-c' },
        items: [{ id: 'R1', kind: 'requirement', verdicts: ['covered', 'covered'], settled: 'covered' }],
      }),
    );
    return { f, holdout, root, committed, held };
  }

  it('@F4.6 calibrate computes the record from the stored files and calls no judge', async () => {
    const { f, holdout, root, committed } = calibrationFiles();
    const code = await judgeCommand(['calibrate', 'S5@1.0', 'j1', '--holdout', holdout], f.io, f.ports, root);
    expect(code).toBe(0);
    expect(f.calls()).toBe(0);
    const record = JSON.parse(readFileSync(join(committed, 'result.json'), 'utf8')) as {
      result: string;
      pairs: number;
    };
    expect(record.pairs).toBe(1);
    // One pair is below every threshold of the sample's size
    expect(record.result).toBe('failed');
    expect(readdirSync(committed).sort()).toEqual(['ratings.sha256', 'result.json', 'sample.yaml']);
  });

  it('@F4.6 calibrate refuses ratings edited after the digest was recorded and writes nothing', async () => {
    const { f, holdout, root, committed } = calibrationFiles(true);
    const code = await judgeCommand(['calibrate', 'S5@1.0', 'j1', '--holdout', holdout], f.io, f.ports, root);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('differs from the recorded SHA-256');
    expect(readdirSync(committed).sort()).toEqual(['ratings.sha256', 'sample.yaml']);
  });
});
