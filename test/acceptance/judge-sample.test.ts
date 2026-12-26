import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { judgeCommand } from '../../src/cli/judge.js';
import type { JudgePorts } from '../../src/cli/judge.js';
import type { SamplePlan, SampleRunPlan } from '../../src/cli/judge-sample.js';
import { calibrationGate, readSample } from '../../src/scoring/sample.js';
import type { JudgeClient, JudgeRequest } from '../../src/scoring/judge.js';
import { tempDir } from '../support/scenario-fixture.js';

/**
 * scenarios.feature and scoring.feature, `bench judge sample` (REQ-CLI-15, REQ-SCO-22, task-213; the approver's ruling on
 * N-144), with injected judges that record their calls: no model is called.
 */

const DIGEST = 'a'.repeat(64);

function pinOf(version: string) {
  return {
    version,
    panel: [
      { vendor: 'anthropic', model: 'judge-a' },
      { vendor: 'openai', model: 'judge-b' },
    ] as const,
    third: { vendor: 'anthropic', model: 'judge-c' },
  } as const;
}

function recording(model: string, cost = 0.5): JudgeClient & { requests: JudgeRequest[] } {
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
        usage: { input_tokens: 10, output_tokens: 1, cost_eur: cost },
      });
    },
  };
}

function fixture(
  over: { plan?: Partial<SamplePlan>; run?: Partial<SampleRunPlan>; runs?: number; ceilingEur?: number } = {},
) {
  const dir = tempDir('bench-judge-sample-');
  const judgmentsDir = join(dir, 'holdout', 'calibration', 'S5', '1.0', 'j2', 'judgments');
  const clients = {
    panel: [recording('judge-a'), recording('judge-b')] as const,
    third: recording('judge-c'),
  };
  const runDirs: string[] = [];
  const runs: SampleRunPlan[] = Array.from({ length: over.runs ?? 2 }, (_, index) => {
    const runDir = join(dir, `run-${index}`);
    mkdirSync(runDir, { recursive: true });
    runDirs.push(runDir);
    return {
      key: `abcdef012345-1-r${index + 1}`,
      label: `S5@1.0 baseline m r${index + 1}`,
      scenario: 'S5@1.0',
      model: 'run-model',
      stored: true,
      expected: [{ id: 'R1', kind: 'requirement' as const, text: 'A requirement.' }],
      ambiguities: [{ id: 'A1', kind: 'ambiguity' as const, questionCounts: false, text: 'An ambiguity.' }],
      file: { state: 'read' as const, content: 'the output' },
      questions: [],
      leakNames: [],
      ...over.run,
    };
  });
  const plan: SamplePlan = {
    scenario: 'S5@1.0',
    judgeVersion: 'j2',
    judge: {
      panel: [
        { vendor: 'anthropic', model: 'judge-a' },
        { vendor: 'openai', model: 'judge-b' },
      ],
      third: { vendor: 'anthropic', model: 'judge-c' },
    },
    ceilingEur: over.ceilingEur ?? 100,
    usdToEur: 0.9,
    element: 'task-900-the-calibration',
    consent: true,
    ratings: { recorded: DIGEST, actual: DIGEST },
    judgmentsDir,
    runs,
    ...over.plan,
  };
  const ports: Partial<JudgePorts> = {
    sample: () => ({ ok: true, value: plan }),
    sampleClients: () => ({ ok: true, value: clients }),
  };
  const out: string[] = [];
  const err: string[] = [];
  const io = { stdout: (text: string) => out.push(text), stderr: (text: string) => err.push(text) };
  const calls = () =>
    [...clients.panel, clients.third].reduce((sum, client) => sum + client.requests.length, 0);
  const sample = (...flags: string[]) =>
    judgeCommand(['sample', 'S5@1.0', 'j2', '--holdout', join(dir, 'holdout'), ...flags], io, ports, dir);
  return { dir, runDirs, judgmentsDir, io, out, err, ports, calls, sample, clients };
}

describe('scenarios.feature, bench judge sample (REQ-CLI-15)', () => {
  it('@F4.6 A sample refuses without allow-spending, before any call', async () => {
    const f = fixture();
    expect(await f.sample()).toBe(1);
    expect(f.err.join('')).toContain('--allow-spending');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample whose element has no recorded consent is refused before any call', async () => {
    const f = fixture({ plan: { consent: false } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('task-900-the-calibration');
    expect(f.err.join('')).toContain('consent');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample with no recorded digest of the ratings is refused before any call', async () => {
    const f = fixture({ plan: { ratings: { actual: DIGEST } } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('ratings');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample whose ratings differ from the recorded digest is refused before any call', async () => {
    const f = fixture({ plan: { ratings: { recorded: DIGEST, actual: 'b'.repeat(64) } } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('differs from the recorded SHA-256');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample run that is not stored is refused before any call', async () => {
    const f = fixture({ run: { stored: false } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('not stored');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample run of another scenario version is refused before any call', async () => {
    const f = fixture({ run: { scenario: 'S5@2.0' } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('S5@2.0');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A judge equal to the model of a run of the sample is refused, naming both ids', async () => {
    const f = fixture({ run: { model: 'judge-b' } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('judge-b');
    expect(f.err.join('')).toContain('model of a run');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A sample judge panel of one vendor is refused before any call', async () => {
    const f = fixture({
      plan: {
        judge: {
          panel: [
            { vendor: 'anthropic', model: 'judge-a' },
            { vendor: 'anthropic', model: 'judge-b' },
          ],
          third: { vendor: 'openai', model: 'judge-c' },
        },
      },
    });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('judge.panel');
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 A run already in the sample of another judge version is refused before any call', async () => {
    const f = fixture({ run: { otherSample: 'j1' } });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain("'j1'");
    expect(f.calls()).toBe(0);
  });

  it('@F4.6 The dry option lists the runs, the inputs and the calls and calls nothing', async () => {
    const f = fixture();
    expect(await f.sample('--dry')).toBe(0);
    expect(f.calls()).toBe(0);
    expect(f.out.join('')).toContain('S5@1.0 baseline m r1');
    expect(f.out.join('')).toContain('2 items');
    expect(f.out.join('')).toMatch(/up to 6 calls/);
    expect(f.out.join('')).toMatch(/2 with an input of [1-9]\d* characters/);
    expect(readdirSync(join(f.dir, 'run-0'))).toEqual([]);
    expect(() => readdirSync(f.judgmentsDir)).toThrow();
  });

  it('@F4.6 The judgments are written only to the hold-out calibration directory, never beside a run', async () => {
    const f = fixture();
    expect(await f.sample('--allow-spending')).toBe(0);
    expect(readdirSync(f.judgmentsDir).sort()).toEqual(['abcdef012345-1-r1.json', 'abcdef012345-1-r2.json']);
    for (const runDir of f.runDirs) expect(readdirSync(runDir)).toEqual([]);
    const written = JSON.parse(readFileSync(join(f.judgmentsDir, 'abcdef012345-1-r1.json'), 'utf8')) as {
      judge_version: string;
    };
    expect(written.judge_version).toBe('j2');
  });

  it('@F4.6 A run already judged in the sample is passed over', async () => {
    const f = fixture();
    mkdirSync(f.judgmentsDir, { recursive: true });
    writeFileSync(join(f.judgmentsDir, 'abcdef012345-1-r1.json'), '{}');
    expect(await f.sample('--allow-spending')).toBe(0);
    expect(readFileSync(join(f.judgmentsDir, 'abcdef012345-1-r1.json'), 'utf8')).toBe('{}');
    expect(f.calls()).toBe(2);
  });

  it('@F4.6 The ceiling stops a sample', async () => {
    const f = fixture({ ceilingEur: 1 });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('ceiling');
    expect(readdirSync(f.judgmentsDir)).toEqual(['abcdef012345-1-r1.json']);
    expect(f.calls()).toBe(2);
  });

  it('@F4.6 The ceiling counts every run before, not the last one only', async () => {
    // 1 EUR a run: three fit in 3, the fourth does not
    const f = fixture({ runs: 4, ceilingEur: 3 });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(readdirSync(f.judgmentsDir)).toHaveLength(3);
    expect(f.calls()).toBe(6);
    expect(f.out.join('')).toContain('cost 3.0000 EUR in 6 calls');
  });

  it('@F4.6 bench judge still refuses an uncalibrated judge version', async () => {
    const f = fixture();
    const ports: Partial<JudgePorts> = {
      ...f.ports,
      plan: () => ({
        ok: true,
        value: {
          judge: { ...pinOf('j2') },
          scenarios: [{ id: 'S5', version: '1.0', dir: join(f.dir, 'no-calibration') }],
          element: 'campaign abcdef012345',
          consent: true,
          ceilingEur: 10,
          usdToEur: 0.9,
          runs: [],
        },
      }),
    };
    const code = await judgeCommand(['abcdef012345/1', '--allow-spending'], f.io, ports, f.dir);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('calibration');
    expect(f.calls()).toBe(0);
  });
});

describe('scoring.feature, the calibration gate compares the models (REQ-SCO-22)', () => {
  const pin = {
    version: 'j2',
    panel: [
      { vendor: 'anthropic', model: 'judge-a' },
      { vendor: 'openai', model: 'judge-b' },
    ],
    third: { vendor: 'anthropic', model: 'judge-c' },
  } as const;

  /** A calibrated version's directory: `recorded` are the models `result.json` names, `sampled` those of sample.yaml. */
  function committed(
    result: string,
    over: { recorded?: readonly [string, string, string]; sampled?: readonly [string, string, string] } = {},
  ) {
    const dir = tempDir('bench-gate-');
    const where = join(dir, 'j2');
    const recorded = over.recorded ?? ['judge-a', 'judge-b', 'judge-c'];
    const sampled = over.sampled ?? ['judge-a', 'judge-b', 'judge-c'];
    mkdirSync(where, { recursive: true });
    writeFileSync(
      join(where, 'result.json'),
      JSON.stringify({
        judge_version: 'j2',
        result,
        judges: [{ model: recorded[0] }, { model: recorded[1] }],
        third: { model: recorded[2] },
      }),
    );
    writeFileSync(
      join(where, 'sample.yaml'),
      [
        'judge:',
        '  panel:',
        `    - { vendor: anthropic, model: ${sampled[0]} }`,
        `    - { vendor: openai, model: ${sampled[1]} }`,
        `  third: { vendor: anthropic, model: ${sampled[2]} }`,
        'runs:',
        '  - { execution: abcdef012345/1, run: r1 }',
        'ceiling_eur: 5',
        'currency: { usd_to_eur: 0.9 }',
        'element: task-900-the-calibration',
        '',
      ].join('\n'),
    );
    return dir;
  }

  it('@F4.6 A version with a passed result and the sample’s models is calibrated', () => {
    expect(calibrationGate(committed('passed'), pin)).toEqual({ calibrated: true });
  });

  it('@F4.6 A version whose result failed is not calibrated', () => {
    expect(calibrationGate(committed('failed'), pin).calibrated).toBe(false);
  });

  it('@F4.6 A same-named version with another model is not calibrated, naming the sample’s models', () => {
    const gate = calibrationGate(committed('passed'), {
      ...pin,
      third: { vendor: 'anthropic', model: 'another-model' },
    });
    expect(gate.calibrated).toBe(false);
    expect(JSON.stringify(gate)).toContain('judge-c');
    expect(JSON.stringify(gate)).toContain('new judge version');
  });

  it('@F4.6 A sample.yaml and a pin both edited after the calibration are not calibrated: result.json names the models', () => {
    const edited = {
      version: 'j2',
      panel: [
        { vendor: 'anthropic', model: 'judge-d' },
        { vendor: 'openai', model: 'judge-e' },
      ],
      third: { vendor: 'anthropic', model: 'judge-f' },
    } as const;
    const dir = committed('passed', { sampled: ['judge-d', 'judge-e', 'judge-f'] });
    const gate = calibrationGate(dir, edited);
    expect(gate.calibrated).toBe(false);
    expect(JSON.stringify(gate)).toContain('judge-a');
  });

  it('@F4.6 A sample.yaml that names other models than the pin and the result is not calibrated', () => {
    // result.json and the pin agree; only the sample the calibration claims to come from names other models
    const dir = committed('passed', { sampled: ['judge-a', 'judge-b', 'judge-z'] });
    const gate = calibrationGate(dir, pin);
    expect(gate.calibrated).toBe(false);
    expect(JSON.stringify(gate)).toContain('judge-z');
  });

  it('@F4.6 A result.json that names no models is not calibrated', () => {
    const dir = committed('passed');
    writeFileSync(join(dir, 'j2', 'result.json'), JSON.stringify({ judge_version: 'j2', result: 'passed' }));
    expect(calibrationGate(dir, pin).calibrated).toBe(false);
  });

  it('@F4.6 The same two panel models in the other order are the same panel', () => {
    const swapped = { ...pin, panel: [pin.panel[1], pin.panel[0]] } as const;
    expect(calibrationGate(committed('passed'), swapped)).toEqual({ calibrated: true });
  });

  it('@F4.6 A version with no record is not calibrated', () => {
    expect(calibrationGate(tempDir('bench-gate-empty-'), pin).calibrated).toBe(false);
  });
});

describe('scenarios.feature, a judge version and a run id name files (REQ-CLI-15)', () => {
  it('@F4.6 A judge version that is a path is refused by judge sample and by judge calibrate', async () => {
    const f = fixture();
    for (const version of ['../../x', 'a/b', '.hidden', 'J1']) {
      const sampled = await judgeCommand(
        ['sample', 'S5@1.0', version, '--holdout', join(f.dir, 'holdout'), '--dry'],
        f.io,
        f.ports,
        f.dir,
      );
      expect(sampled, version).toBe(2);
      const calibrated = await judgeCommand(
        ['calibrate', 'S5@1.0', version, '--holdout', join(f.dir, 'holdout')],
        f.io,
        f.ports,
        f.dir,
      );
      expect(calibrated, version).toBe(2);
    }
  });

  it('@F4.6 A sample.yaml run that is a path out of the runs is refused when it is read', () => {
    for (const run of ['../../etc/passwd', '/abs/run', 'a//b', 'a/./b', '']) {
      const dir = tempDir('bench-sample-run-');
      writeFileSync(
        join(dir, 'sample.yaml'),
        [
          'judge:',
          '  panel:',
          '    - { vendor: anthropic, model: judge-a }',
          '    - { vendor: openai, model: judge-b }',
          '  third: { vendor: anthropic, model: judge-c }',
          'runs:',
          `  - { execution: abcdef012345/1, run: "${run}" }`,
          'ceiling_eur: 5',
          'currency: { usd_to_eur: 0.9 }',
          'element: task-900-the-calibration',
          '',
        ].join('\n'),
      );
      expect(readSample(dir).ok, run).toBe(false);
    }
  });
});
