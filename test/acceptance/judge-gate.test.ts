import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { judgeGateIssues } from '../../src/cli/judge-gate.js';
import { tempDir } from '../support/scenario-fixture.js';

/** campaign.feature and scoring.feature, the calibration gate in `campaign validate` (REQ-SCO-22, task-213). */

const JUDGE = {
  version: 'j2',
  panel: [
    { vendor: 'anthropic', model: 'judge-a' },
    { vendor: 'openai', model: 'judge-b' },
  ],
  third: { vendor: 'anthropic', model: 'judge-c' },
} as const;

function scenario(
  over: { items?: boolean; calibration?: 'passed' | 'failed' | 'none'; third?: string } = {},
) {
  const root = tempDir('bench-validate-gate-');
  // The scenario's own directory, and the calibration beside it, in the repository's `calibration/<id>/<version>`
  const dir = join(root, 'scenarios', 'S5', '1.0');
  if (over.calibration !== 'none') {
    const where = join(root, 'calibration', 'S5', '1.0', 'j2');
    mkdirSync(where, { recursive: true });
    writeFileSync(
      join(where, 'result.json'),
      JSON.stringify({
        judge_version: 'j2',
        result: over.calibration ?? 'passed',
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
        third: { model: over.third ?? 'judge-c' },
      }),
    );
    writeFileSync(
      join(where, 'sample.yaml'),
      [
        'judge:',
        '  panel:',
        '    - { vendor: anthropic, model: judge-a }',
        '    - { vendor: openai, model: judge-b }',
        `  third: { vendor: anthropic, model: ${over.third ?? 'judge-c'} }`,
        'runs:',
        '  - { execution: abcdef012345/1, run: r1 }',
        'ceiling_eur: 5',
        'element: task-900-the-calibration',
        '',
      ].join('\n'),
    );
  }
  return {
    id: 'S5',
    version: '1.0',
    dir,
    oracle: {
      expected: over.items === false ? [] : [{ id: 'R1', kind: 'requirement' as const }],
      ambiguities: [],
    },
  };
}

describe('campaign.feature, the judge version must be calibrated (REQ-SCO-22)', () => {
  it('@F4.6 A campaign with a calibrated judge version validates', () => {
    expect(judgeGateIssues(JUDGE, [scenario()])).toEqual([]);
  });

  it('@F4.6 A campaign with an uncalibrated judge version is refused, naming the scenario and the version', () => {
    const issues = judgeGateIssues(JUDGE, [scenario({ calibration: 'none' })]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('judge.version');
    expect(issues[0]?.message).toContain('S5@1.0');
    expect(issues[0]?.message).toContain("'j2'");
  });

  it('@F4.6 A campaign whose judge version failed its calibration is refused', () => {
    expect(judgeGateIssues(JUDGE, [scenario({ calibration: 'failed' })])).toHaveLength(1);
  });

  it('@F4.6 A same-named judge version with another model is refused', () => {
    const issues = judgeGateIssues(JUDGE, [scenario({ third: 'older-third' })]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('older-third');
  });

  it('@F4.6 A campaign with no judge, or no scenario that has items to judge, needs no calibration', () => {
    expect(judgeGateIssues(undefined, [scenario({ calibration: 'none' })])).toEqual([]);
    expect(judgeGateIssues(JUDGE, [scenario({ calibration: 'none', items: false })])).toEqual([]);
  });
});
