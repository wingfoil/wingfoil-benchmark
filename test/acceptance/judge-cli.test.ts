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

function fixture(over: { calibrated?: boolean; runs?: number; ceilingEur?: number } = {}) {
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
      expected: [{ id: 'R1', kind: 'requirement' as const, text: 'A requirement.' }],
      ambiguities: [{ id: 'A1', kind: 'ambiguity' as const, questionCounts: false, text: 'An ambiguity.' }],
      file: { state: 'read' as const, content: 'the output' },
      questions: [],
      leakNames: [],
    };
  });
  const plan: JudgePlan = {
    version: 'j1',
    calibrated: over.calibrated ?? true,
    ceilingEur: over.ceilingEur ?? 100,
    runs,
  };
  const ports: JudgePorts = { plan: () => ({ ok: true, value: plan }), clients: () => clients };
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
    expect(f.out.join('')).toMatch(/up to 3 calls/);
    expect(readdirSync(f.runs[0]?.runDir ?? '')).toEqual([]);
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
    const f = fixture({ calibrated: false });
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
    const version = join('S5', '1.0', 'calibration', 'j1');
    const held = join(holdout, version);
    const root = join(f.dir, 'repo');
    const committed = join(root, 'scenarios', version);
    mkdirSync(join(held, 'judgments'), { recursive: true });
    mkdirSync(committed, { recursive: true });
    const ratings = JSON.stringify([{ run: 'run-0', item: 'R1', kind: 'requirement', yes: true }]);
    writeFileSync(join(held, 'ratings.json'), edit ? `${ratings} ` : ratings);
    writeFileSync(join(committed, 'ratings.sha256'), createHash('sha256').update(ratings).digest('hex'));
    writeFileSync(
      join(held, 'judgments', 'run-0.json'),
      JSON.stringify({
        judge_version: 'j1',
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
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
    expect(readdirSync(committed).sort()).toEqual(['ratings.sha256', 'result.json']);
  });

  it('@F4.6 calibrate refuses ratings edited after the digest was recorded and writes nothing', async () => {
    const { f, holdout, root, committed } = calibrationFiles(true);
    const code = await judgeCommand(['calibrate', 'S5@1.0', 'j1', '--holdout', holdout], f.io, f.ports, root);
    expect(code).toBe(1);
    expect(f.err.join('')).toContain('differs from the recorded SHA-256');
    expect(readdirSync(committed)).toEqual(['ratings.sha256']);
  });
});
