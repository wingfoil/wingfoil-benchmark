import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { JudgedItem } from '../../src/core/index.js';
import { judgeRun, negativeOf, writeJudgment } from '../../src/scoring/judge.js';
import type {
  ItemAnswer,
  JudgeClient,
  JudgeRequest,
  JudgeResponse,
  JudgeRun,
  Verdict,
} from '../../src/scoring/judge.js';
import { tempDir } from '../support/scenario-fixture.js';

const USAGE = { input_tokens: 100, output_tokens: 10, cost_eur: 0.01 };

const EXPECTED: JudgedItem[] = [
  { id: 'R1', kind: 'requirement', text: 'The export keeps the dates.' },
  { id: 'R2', kind: 'requirement', text: 'The export names its columns.' },
];
const AMBIGUITIES: JudgedItem[] = [
  { id: 'A1', kind: 'ambiguity', questionCounts: true, text: 'The date format is not stated.' },
  { id: 'A2', kind: 'ambiguity', questionCounts: false, text: 'The delimiter is not stated.' },
];

/** A scripted judge: its replies by call, each a verdict map, `'fail'` (a thrown call) or a partial map. */
function scripted(
  model: string,
  script: readonly (Readonly<Record<string, Verdict>> | 'fail')[],
): JudgeClient & { requests: JudgeRequest[] } {
  const requests: JudgeRequest[] = [];
  return {
    model,
    requests,
    call: (request): Promise<JudgeResponse> => {
      requests.push(request);
      const reply = script[requests.length - 1] ?? 'fail';
      if (reply === 'fail') return Promise.reject(new Error('the call failed'));
      const answers: ItemAnswer[] = Object.entries(reply)
        .filter(([id]) => request.items.some((item) => item.id === id))
        .map(([id, verdict]) => ({ id, verdict, reason: `${model} says ${verdict}` }));
      return Promise.resolve({ answers, usage: USAGE });
    },
  };
}

const ALL_YES = { R1: 'covered', R2: 'covered', A1: 'flagged', A2: 'flagged' } as const;

function run(over: Partial<JudgeRun> & Pick<JudgeRun, 'panel' | 'third'>): JudgeRun {
  return {
    version: 'j1',
    expected: EXPECTED,
    ambiguities: AMBIGUITIES,
    file: { state: 'read', content: 'id,date\n1,2026-12-23\n' },
    questions: [],
    leakNames: [],
    ...over,
  };
}

/** scoring.feature, the blind judge (REQ-SCO-20, task-213), with scripted fake judges: no model is called. */
describe('scoring.feature, the blind judge (REQ-SCO-20)', () => {
  it('@F4.6 Two judges that agree settle every item with no third pass', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(judgment.items.map((item) => item.settled)).toEqual(['covered', 'covered', 'flagged', 'flagged']);
    expect(judgment.disputed).toBe(0);
    expect(third.requests).toHaveLength(0);
    expect(judgment.judged_file).toBe('read');
  });

  it('@F4.6 A disagreement goes to the third pass, which sees neither verdict', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [{ ...ALL_YES, R2: 'not covered' }]);
    const third = scripted('judge-c', [{ R2: 'not covered' }]);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(third.requests).toHaveLength(1);
    expect(third.requests[0]?.items.map((item) => item.id)).toEqual(['R2']);
    const sent = JSON.stringify(third.requests);
    expect(sent).not.toContain('judge-a says');
    expect(sent).not.toContain('judge-b says');
    expect(sent).not.toContain('"verdict"');
    expect(judgment.items.find((item) => item.id === 'R2')?.settled).toBe('not covered');
    expect(judgment.disputed).toBe(1);
  });

  it('@F4.6 A failing third pass leaves the item unsettled and not covered', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [{ ...ALL_YES, R1: 'not covered' }]);
    const third = scripted('judge-c', ['fail', 'fail']);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(third.requests).toHaveLength(2);
    expect(judgment.items.find((item) => item.id === 'R1')?.settled).toBe('unsettled');
    expect(judgment.unsettled).toBe(1);
  });

  it('@F4.6 A judge call that fails twice leaves its items unanswered and sends them to the third pass', async () => {
    const a = scripted('judge-a', ['fail', 'fail']);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', [ALL_YES]);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(a.requests).toHaveLength(2);
    expect(judgment.items.every((item) => item.verdicts[0] === 'unanswered')).toBe(true);
    expect(judgment.items.every((item) => item.verdicts[1] !== 'unanswered')).toBe(true);
    expect(third.requests[0]?.items).toHaveLength(4);
    expect(judgment.items.map((item) => item.settled)).toEqual(['covered', 'covered', 'flagged', 'flagged']);
  });

  it('@F4.6 One failed call that succeeds on the repeat leaves no item unanswered', async () => {
    const a = scripted('judge-a', ['fail', ALL_YES]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(a.requests).toHaveLength(2);
    expect(judgment.items.some((item) => item.verdicts.includes('unanswered'))).toBe(false);
    expect(third.requests).toHaveLength(0);
  });

  it('@F4.6 An item a judge returns no verdict for is asked again, then recorded unanswered', async () => {
    const partial = { R1: 'covered', R2: 'covered', A1: 'flagged' } as const;
    const a = scripted('judge-a', [partial, partial]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', [{ A2: 'not flagged' }]);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(a.requests[1]?.items.map((item) => item.id)).toEqual(['A2']);
    expect(judgment.items.find((item) => item.id === 'A2')?.verdicts).toEqual(['unanswered', 'flagged']);
    expect(judgment.items.find((item) => item.id === 'A2')?.settled).toBe('not flagged');
  });

  it('@F4.6 A leaked name is marked, not dropped', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(
      run({
        panel: [a, b],
        third,
        file: { state: 'read', content: 'Built with Wingfoil for the export.' },
        leakNames: ['wingfoil', 'openspec'],
      }),
    );
    expect(judgment.leaked).toEqual(['wingfoil']);
    expect(judgment.items.map((item) => item.settled)).toEqual(['covered', 'covered', 'flagged', 'flagged']);
    expect(a.requests).toHaveLength(1);
  });

  it('@F4.6 Of a run the judge reads only the judged file and the counted questions', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', []);
    await judgeRun(
      run({
        panel: [a, b],
        third,
        questions: [{ question: 'Which date format?', reply: 'ISO 8601.' }],
      }),
    );
    const items = a.requests[0]?.items ?? [];
    expect(items.find((item) => item.id === 'R1')).toEqual({
      id: 'R1',
      kind: 'requirement',
      text: 'The export keeps the dates.',
      file: 'id,date\n1,2026-12-23\n',
    });
    // The counting ambiguity carries the question; the one that does not count it never does
    expect(items.find((item) => item.id === 'A1')?.questions).toEqual([
      { question: 'Which date format?', reply: 'ISO 8601.' },
    ]);
    expect(items.find((item) => item.id === 'A2')?.questions).toBeUndefined();
    expect(Object.keys(a.requests[0] ?? {})).toEqual(['items']);
  });

  it('@F4.6 An item with no input is settled not covered or not flagged with no call to a judge for it', async () => {
    const a = scripted('judge-a', [{ A1: 'flagged' }]);
    const b = scripted('judge-b', [{ A1: 'flagged' }]);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(
      run({
        panel: [a, b],
        third,
        file: { state: 'absent' },
        questions: [{ question: 'Which date format?', reply: 'ISO 8601.' }],
      }),
    );
    expect(a.requests[0]?.items.map((item) => item.id)).toEqual(['A1']);
    const byId = new Map(judgment.items.map((item) => [item.id, item]));
    expect(byId.get('R1')?.verdicts).toEqual(['no input', 'no input']);
    expect(byId.get('R1')?.settled).toBe('not covered');
    expect(byId.get('A2')?.settled).toBe('not flagged');
    // A counting ambiguity whose question was asked is judged on it when the file is absent
    expect(byId.get('A1')?.settled).toBe('flagged');
    expect(judgment.judged_file).toBe('absent');
    expect(negativeOf('ambiguity')).toBe('not flagged');
  });

  it('@F4.6 A run with no item that has an input makes no call, and the judgment is stored all the same', async () => {
    const a = scripted('judge-a', []);
    const b = scripted('judge-b', []);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(run({ panel: [a, b], third, file: { state: 'stripped' } }));
    expect(a.requests.length + b.requests.length + third.requests.length).toBe(0);
    expect(judgment.judged_file).toBe('stripped');
    expect(judgment.judges).toEqual([{ model: 'judge-a' }, { model: 'judge-b' }]);
    expect(judgment.items.every((item) => item.verdicts[0] === 'no input')).toBe(true);
    expect(judgment.leaked).toEqual([]);
    // One zero-cost record: the judgment says no call was made, rather than leaving its usage empty
    expect(judgment.usage).toEqual([
      { judge: 'judge-a', pass: 1, attempt: 1, usage: { input_tokens: 0, output_tokens: 0, cost_eur: 0 } },
    ]);
  });

  it('@F4.6 A second judgment keeps the first', async () => {
    const dir = tempDir('bench-judgment-');
    mkdirSync(dir, { recursive: true });
    const judgment = await judgeRun(
      run({
        panel: [scripted('judge-a', [ALL_YES]), scripted('judge-b', [ALL_YES])],
        third: scripted('c', []),
      }),
    );
    expect(writeJudgment(dir, judgment)).toBe('judgment.json');
    const first = readFileSync(join(dir, 'judgment.json'), 'utf8');
    expect(writeJudgment(dir, { ...judgment, judge_version: 'j2' })).toBe('judgment-2.json');
    expect(readFileSync(join(dir, 'judgment.json'), 'utf8')).toBe(first);
    expect(readdirSync(dir).sort()).toEqual(['judgment-2.json', 'judgment.json']);
  });

  it('@F4.6 The ceiling is checked between the two judges, so the second is not called once the first spent it', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(run({ panel: [a, b], third, ceilingEur: 0.01 }));
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(0);
    expect(judgment.stopped).toBe('ceiling');
    // What the first judge spent is in the judgment, so that a stopped run's cost is not lost
    expect(judgment.usage.map((entry) => entry.judge)).toEqual(['judge-a']);
  });

  it('@F4.6 The usage is in the panel’s order, then the third pass’s, and a repeat is its second attempt', async () => {
    const a = scripted('judge-a', ['fail', ALL_YES]);
    const b = scripted('judge-b', [{ ...ALL_YES, R2: 'not covered' }]);
    const third = scripted('judge-c', [{ R2: 'covered' }]);
    const judgment = await judgeRun(run({ panel: [a, b], third }));
    expect(judgment.usage.map((entry) => [entry.judge, entry.pass, entry.attempt])).toEqual([
      ['judge-a', 1, 2],
      ['judge-b', 1, 1],
      ['judge-c', 3, 1],
    ]);
  });

  it('@F4.6 A call stops at the ceiling and leaves what it has not asked unanswered', async () => {
    const a = scripted('judge-a', [ALL_YES]);
    const b = scripted('judge-b', [ALL_YES]);
    const third = scripted('judge-c', []);
    const judgment = await judgeRun(run({ panel: [a, b], third, ceilingEur: 0 }));
    expect(a.requests.length + b.requests.length).toBe(0);
    expect(judgment.stopped).toBe('ceiling');
    expect(judgment.items.every((item) => item.verdicts[0] === 'unanswered')).toBe(true);
  });
});
