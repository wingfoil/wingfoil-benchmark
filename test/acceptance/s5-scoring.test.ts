import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { gitCli, privateRunDir, systemProcess } from '../../src/core/index.js';
import { HX, HX_STEP_1, HX_STEP_2, hxHoldout, judgeHX } from '../support/held-out-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import { EXECUTION, scoringDocker, storedRun } from '../support/score-fixture.js';
import { judgedHX, judgmentOf, REASON, S5_ITEMS } from '../support/s5-fixture.js';
import { benchSite, completeExecution } from '../support/site-fixture.js';
import type { JudgmentItem } from '../support/s5-fixture.js';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

interface MA {
  judge_version: string;
  m_a1: unknown;
  m_a2: unknown;
  m_a3: unknown;
  judges?: unknown;
}

/** A group's `m_a` as the aggregate writes it, as far as these tests read it. */
interface MAGroup {
  judge_version?: string;
  not_judged: string[];
  not_calibrated: string[];
  m_a1?: { share: { values: unknown[] }; unsettled: number };
  m_a2?: { share: { values: unknown[] }; unsettled: number };
  m_a3: { values: number[] };
  disputed: { values: unknown[] };
  panel?: { vendors: string[]; third: string };
  judges: { model: string; shares_vendor: boolean; unanswered: number; m_a1: { values: unknown[] } }[];
}

/**
 * scoring.feature, S5's metrics from a stored judgment (task-211, requirements 1.73, REQ-SCO-21), on the fixture HX
 * with an invented items file: scoring reads `judgment.json` and calls no judge.
 */
describe('scoring.feature, M-A1 to M-A3 from a stored judgment (task-211, REQ-SCO-21)', () => {
  /** A run of the judged HX with `interventions` in its record and `judgment` (a file's content) in its directory. */
  async function scored(options: {
    judgment?: unknown;
    /** A judgment in the run's public directory only, which a run held out in full never reads. */
    publicJudgment?: unknown;
    /** More files of the run's directory, by name: a second judgment, a malformed one. */
    files?: Record<string, string>;
    /** The answers-file entries of the run's interventions (REQ-RUN-24); `null` for an approval. */
    interventions?: readonly (string | readonly string[] | null)[];
    judged?: boolean;
    twice?: boolean;
    /** The judge version's calibration (REQ-SCO-22): `passed` by default; `none`, or made with `other` models. */
    calibration?: 'passed' | 'none' | 'other models' | 'no pin';
    /** The run's model; `fake-model` by default. */
    model?: string;
    /** The agent the campaign pins (`agent.name`); none by default. */
    agent?: 'claude-code' | 'codex';
    /** The vendor of the panel's second judge, judge-b: `openai` by default. */
    second?: 'anthropic' | 'openai';
    /** The vendors of the panel's first judge and of the third pass: `anthropic` by default. */
    first?: 'anthropic' | 'openai';
    third?: 'anthropic' | 'openai';
  }) {
    const judged = options.judged === false ? undefined : judgedHX();
    const holdout = judged?.holdout ?? hxHoldout();
    const root = tempDir('bench-s5-scoring-');
    if (judged !== undefined) {
      cpSync(join(judged.root, 'scenarios', HX.id), join(root, 'scenarios', HX.id), { recursive: true });
    }
    const fixture = await storedRun({
      scenario: HX.id,
      holdout,
      steps: [HX_STEP_1, HX_STEP_2.recorded],
      into: { root, ...(options.model === undefined ? {} : { model: options.model }) },
    });
    const recordFile = join(fixture.runDir, 'run.json');
    const record = JSON.parse(readFileSync(recordFile, 'utf8')) as Record<string, unknown>;
    record.interventions = (options.interventions ?? []).map((entry) => ({
      step: 1,
      kind: entry === null ? 'approval' : 'question',
      reply: 'held out',
      ...(entry === null ? {} : { entries: Array.isArray(entry) ? entry : [entry] }),
    }));
    writeFileSync(recordFile, JSON.stringify(record, undefined, 2));
    if (options.agent !== undefined) {
      const campaignFile = join(root, 'results', EXECUTION, 'campaign.yaml');
      writeFileSync(
        campaignFile,
        `${readFileSync(campaignFile, 'utf8')}agent:\n  name: ${options.agent}\n  version: 1.0.0\n`,
      );
    }
    const secondVendor = options.second ?? 'openai';
    const firstVendor = options.first ?? 'anthropic';
    const thirdVendor = options.third ?? 'anthropic';
    // The campaign's pin, and the calibration of the judge version beside the scenario (REQ-SCO-22's gate in score)
    const calibration = options.calibration ?? 'passed';
    if (calibration !== 'no pin') {
      const campaignFile = join(root, 'results', EXECUTION, 'campaign.yaml');
      writeFileSync(
        campaignFile,
        `${readFileSync(campaignFile, 'utf8')}judge:\n  version: j1\n  panel:\n    - { vendor: ${firstVendor}, model: judge-a }\n    - { vendor: ${secondVendor}, model: judge-b }\n  third: { vendor: ${thirdVendor}, model: judge-c }\n`,
      );
    }
    if (calibration === 'passed' || calibration === 'other models') {
      const where = join(root, 'calibration', HX.id, '1.0', 'j1');
      const third = calibration === 'passed' ? 'judge-c' : 'older-third';
      mkdirSync(where, { recursive: true });
      writeFileSync(
        join(where, 'result.json'),
        JSON.stringify({
          judge_version: 'j1',
          result: 'passed',
          judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
          third: { model: third },
        }),
      );
      writeFileSync(
        join(where, 'sample.yaml'),
        `judge:\n  panel:\n    - { vendor: ${firstVendor}, model: judge-a }\n    - { vendor: ${secondVendor}, model: judge-b }\n  third: { vendor: ${thirdVendor}, model: ${third} }\nruns:\n  - { execution: abcdef012345/1, run: baseline/m/r1 }\nceiling_eur: 5\ncurrency: { usd_to_eur: 0.9 }\nelement: task-900-the-calibration\n`,
      );
    }
    // A judgment of a run held out in full is read from the run's private copy only (REQ-RES-06, REQ-SCO-20)
    const copy = privateRunDir(holdout, relative(root, fixture.runDir));
    mkdirSync(copy, { recursive: true });
    if (options.judgment !== undefined) {
      writeFileSync(join(copy, 'judgment.json'), JSON.stringify(options.judgment, undefined, 2));
    }
    for (const [name, content] of Object.entries(options.files ?? {})) {
      writeFileSync(join(copy, name), content);
    }
    if (options.publicJudgment !== undefined) {
      writeFileSync(join(fixture.runDir, 'judgment.json'), JSON.stringify(options.publicJudgment));
    }
    const { docker } = scoringDocker((snapshot) => judgeHX(snapshot));
    const run = async () => {
      let stderr = '';
      const code = await main(
        ['score', EXECUTION, '--holdout', holdout],
        { stdout: () => undefined, stderr: (text) => (stderr += text) },
        { docker, git: gitCli(systemProcess), agent: NO_AGENT },
        fixture.root,
      );
      const file = join(fixture.runDir, 'score.json');
      return { code, stderr, text: existsSync(file) ? readFileSync(file, 'utf8') : '' };
    };
    const first = await run();
    const second = options.twice === true ? await run() : undefined;
    return { first, second, fixture, copy };
  }

  const maOf = (text: string) => (JSON.parse(text) as { m_a?: MA }).m_a;

  const ALL_SETTLED: JudgmentItem[] = [
    { id: 'R1', kind: 'requirement', verdicts: ['covered', 'covered'], settled: 'covered' },
    { id: 'R2', kind: 'requirement', verdicts: ['not covered', 'not covered'], settled: 'not covered' },
    { id: 'A1', kind: 'ambiguity', verdicts: ['flagged', 'flagged'], settled: 'flagged' },
    { id: 'A2', kind: 'ambiguity', verdicts: ['not flagged', 'not flagged'], settled: 'not flagged' },
  ];

  it('@F6.5 The same judgment scores to the same score.json, with the settled figures and M-A3', async () => {
    const run = await scored({
      judgment: judgmentOf(ALL_SETTLED),
      interventions: [['zero', 'title'], 'default', null],
      twice: true,
    });
    expect({ code: run.first.code, stderr: run.first.stderr }).toEqual({ code: 0, stderr: '' });
    const m = maOf(run.first.text);
    expect(m?.judge_version).toBe('j1');
    expect(m?.m_a1).toEqual({ covered: 1, total: 2, unsettled: 0, ratio: 0.5 });
    expect(m?.m_a2).toEqual({ flagged: 1, total: 2, unsettled: 0, ratio: 0.5 });
    // M-A3: the messages answered from the file, one per intervention that carries entries, however many replied
    expect(m?.m_a3).toEqual({ questions: 2 });
    // Scoring again, from the same judgment, writes the same bytes
    expect(run.second?.text).toBe(run.first.text);
    // And no verdict by item, no reason and no item's text
    expect(run.first.text).not.toContain(REASON);
    expect(run.first.text).not.toContain('"R1"');
    expect(run.first.text).not.toContain('one decimal place');
  });

  it('@F4.6 The items sent to the third pass are counted as the disputed ones, beside the settled figures (REQ-RES-13)', async () => {
    const run = await scored({
      judgment: judgmentOf([
        { id: 'R1', kind: 'requirement', verdicts: ['covered', 'covered'], settled: 'covered' },
        {
          id: 'R2',
          kind: 'requirement',
          verdicts: ['covered', 'not covered'],
          third: 'covered',
          settled: 'covered',
        },
        {
          id: 'A1',
          kind: 'ambiguity',
          verdicts: ['unanswered', 'flagged'],
          third: 'flagged',
          settled: 'flagged',
        },
        { id: 'A2', kind: 'ambiguity', verdicts: ['not flagged', 'not flagged'], settled: 'not flagged' },
      ]),
      interventions: [],
    });
    expect(maOf(run.first.text)).toMatchObject({ disputed: { count: 2, total: 4 } });
    const none = await scored({ judgment: judgmentOf(ALL_SETTLED), interventions: [] });
    expect(maOf(none.first.text)).toMatchObject({ disputed: { count: 0, total: 4 } });
    // Not stored for a run with no judgment (a version not calibrated is asserted in the aggregate's test below)
    const unjudged = await scored({ interventions: [] });
    expect(maOf(unjudged.first.text)).not.toHaveProperty('disputed');
  });

  it("@F4.6 The group's aggregate carries the settled and per-judge figures, the disputed share and the vendor kinship (REQ-RES-13)", async () => {
    const run = await scored({
      // The judges are the pin's: a judgment names the models the campaign pinned
      judgment: {
        ...judgmentOf([
          { id: 'R1', kind: 'requirement', verdicts: ['covered', 'covered'], settled: 'covered' },
          {
            id: 'R2',
            kind: 'requirement',
            verdicts: ['unanswered', 'not covered'],
            third: 'not covered',
            settled: 'unsettled',
          },
          { id: 'A1', kind: 'ambiguity', verdicts: ['flagged', 'flagged'], settled: 'flagged' },
          { id: 'A2', kind: 'ambiguity', verdicts: ['not flagged', 'not flagged'], settled: 'not flagged' },
        ]),
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
      },
      interventions: ['zero'],
      model: 'claude-sonnet-5',
      agent: 'claude-code',
    });
    const aggregate = JSON.parse(readFileSync(join(run.fixture.executionDir, 'aggregate.json'), 'utf8')) as {
      slices: { metrics: { m_a?: MAGroup } }[];
    };
    // A model other than the campaign's default is a slice
    const m = aggregate.slices[0]?.metrics.m_a as MAGroup;
    expect(m.judge_version).toBe('j1');
    expect(m.m_a1?.share.values).toEqual([{ passed: 1, total: 2 }]);
    expect(m.m_a1?.unsettled).toBe(1);
    expect(m.m_a2?.share.values).toEqual([{ passed: 1, total: 2 }]);
    expect(m.m_a3.values).toEqual([1]);
    expect(m.disputed.values).toEqual([{ passed: 1, total: 4 }]);
    // Each judge apart, with its unanswered items; the one of the run's vendor (anthropic) marked
    expect(m.judges).toEqual([
      expect.objectContaining({ model: 'judge-a', shares_vendor: true, unanswered: 1 }),
      expect.objectContaining({ model: 'judge-b', shares_vendor: false, unanswered: 0 }),
    ]);
    expect(m.judges[0]?.m_a1.values).toEqual([{ passed: 1, total: 2 }]);
    expect(m.not_judged).toEqual([]);
    expect(m.not_calibrated).toEqual([]);
    expect(JSON.stringify(m)).not.toContain('R1');
    // A version with no passed calibration, and a run with no judgment, are named, never valued
    const uncalibrated = await scored({
      judgment: judgmentOf(ALL_SETTLED),
      calibration: 'none',
      interventions: [],
    });
    const other = JSON.parse(
      readFileSync(join(uncalibrated.fixture.executionDir, 'aggregate.json'), 'utf8'),
    ) as {
      groups: { metrics: { m_a?: MAGroup } }[];
    };
    expect(other.groups[0]?.metrics.m_a?.not_calibrated).toHaveLength(1);
    expect(other.groups[0]?.metrics.m_a?.m_a1).toBeUndefined();
    const unjudged = await scored({ interventions: [] });
    const none = JSON.parse(readFileSync(join(unjudged.fixture.executionDir, 'aggregate.json'), 'utf8')) as {
      groups: { metrics: { m_a?: MAGroup } }[];
    };
    expect(none.groups[0]?.metrics.m_a?.not_judged).toHaveLength(1);
  });

  it("@F4.6 A scored run's items never reach what is committed or the site's pages, whose text the fixture holds (REQ-SCO-21, REQ-RES-13)", async () => {
    const run = await scored({
      judgment: {
        ...judgmentOf(ALL_SETTLED),
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
      },
      interventions: ['zero'],
      model: 'claude-sonnet-5',
      agent: 'claude-code',
    });
    // The fixture's items have text (the hold-out's items file); the committed score and aggregate hold none of it
    const texts = Object.values(S5_ITEMS);
    expect(texts.length).toBeGreaterThan(0);
    const files = [join(run.fixture.runDir, 'score.json'), join(run.fixture.executionDir, 'aggregate.json')];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      for (const text of texts) expect(content).not.toContain(text);
    }
    // And the site built from that aggregate shows the figures and none of the text
    completeExecution(run.fixture.root, run.fixture.executionDir, [HX.id]);
    const built = await benchSite(run.fixture.root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const pages = readdirSync(join(run.fixture.root, 'site', 'abcdef012345', '1'))
      .filter((name) => name.endsWith('.html'))
      .map((name) => readFileSync(join(run.fixture.root, 'site', 'abcdef012345', '1', name), 'utf8'));
    expect(pages.some((page) => page.includes('M-A1'))).toBe(true);
    for (const page of pages) for (const text of texts) expect(page).not.toContain(text);
  });

  it('@F4.6 The aggregate names the vendors of the panel its judgments were made with (REQ-RES-13)', async () => {
    const aggregated = async (options: Partial<Parameters<typeof scored>[0]>) => {
      const run = await scored({
        interventions: [],
        model: 'claude-sonnet-5',
        agent: 'claude-code',
        ...options,
      });
      const { slices } = JSON.parse(
        readFileSync(join(run.fixture.executionDir, 'aggregate.json'), 'utf8'),
      ) as { slices: { metrics: { m_a?: MAGroup } }[] };
      return slices[0]?.metrics.m_a;
    };
    const judgment = { ...judgmentOf(ALL_SETTLED), judges: [{ model: 'judge-a' }, { model: 'judge-b' }] };
    const one = await aggregated({ judgment, second: 'anthropic' });
    expect(one?.panel).toEqual({ vendors: ['anthropic', 'anthropic'], third: 'anthropic' });
    // Each judge of the run's vendor is marked
    expect(one?.judges.map((judge) => judge.shares_vendor)).toEqual([true, true]);
    const two = await aggregated({ judgment });
    expect(two?.panel).toEqual({ vendors: ['anthropic', 'openai'], third: 'anthropic' });
    // The third pass's vendor is its own, not a panel judge's, and the panel's order in the pin says nothing
    const apart = await aggregated({ judgment, second: 'anthropic', third: 'openai' });
    expect(apart?.panel).toEqual({ vendors: ['anthropic', 'anthropic'], third: 'openai' });
    const turned = await aggregated({ judgment, first: 'openai', second: 'anthropic' });
    expect(turned?.panel).toEqual({ vendors: ['anthropic', 'openai'], third: 'anthropic' });
    // With no judgment there is no panel to name
    expect(await aggregated({})).not.toHaveProperty('panel');
  });

  it("@F4.6 The vendor of a run is its agent's, not a guess from its model id (REQ-RES-13)", async () => {
    const sharing = async (agent: 'claude-code' | 'codex' | undefined) => {
      const run = await scored({
        judgment: { ...judgmentOf(ALL_SETTLED), judges: [{ model: 'judge-a' }, { model: 'judge-b' }] },
        interventions: [],
        // A model id that starts like Anthropic's, whatever agent ran it
        model: 'claude-sonnet-5',
        ...(agent === undefined ? {} : { agent }),
      });
      const aggregate = JSON.parse(
        readFileSync(join(run.fixture.executionDir, 'aggregate.json'), 'utf8'),
      ) as { slices: { metrics: { m_a?: MAGroup } }[] };
      return aggregate.slices[0]?.metrics.m_a?.judges.map((judge) => judge.shares_vendor);
    };
    expect(await sharing('claude-code')).toEqual([true, false]);
    expect(await sharing('codex')).toEqual([false, true]);
    // An agent the campaign does not record, or one with no vendor, shares none
    expect(await sharing(undefined)).toEqual([false, false]);
  });

  it('@F4.6 A judgment whose judge version has no passed calibration is stored as not calibrated (REQ-SCO-22)', async () => {
    for (const calibration of ['none', 'other models', 'no pin'] as const) {
      const run = await scored({
        judgment: judgmentOf(ALL_SETTLED),
        calibration,
        interventions: ['default'],
      });
      expect(run.first.code, calibration).toBe(0);
      const m = maOf(run.first.text);
      expect(m?.judge_version, calibration).toBe('j1');
      expect(m?.m_a1, calibration).toBe('not calibrated');
      expect(m?.m_a2, calibration).toBe('not calibrated');
      // The questions put to the approver are not a judge's value
      expect(m?.m_a3, calibration).toEqual({ questions: 1 });
      expect(m?.judges, calibration).toBeUndefined();
    }
  });

  it('@F4.6 A run with no judgment stays not judged whatever the calibration', async () => {
    const run = await scored({ calibration: 'none' });
    const m = maOf(run.first.text);
    expect(m?.m_a1).toBe('not judged');
  });

  it('@F6.5 An unsettled item counts as not covered and shows its count beside the ratio', async () => {
    const items = [
      ALL_SETTLED[0],
      { id: 'R2', kind: 'requirement', verdicts: ['covered', 'unanswered'], settled: 'unsettled' },
      { id: 'A1', kind: 'ambiguity', verdicts: ['flagged', 'not flagged'], settled: 'unsettled' },
      ALL_SETTLED[3],
    ] as JudgmentItem[];
    const run = await scored({ judgment: judgmentOf(items) });
    const m = maOf(run.first.text);
    expect(m?.m_a1).toEqual({ covered: 1, total: 2, unsettled: 1, ratio: 0.5 });
    expect(m?.m_a2).toEqual({ flagged: 0, total: 2, unsettled: 1, ratio: 0 });
  });

  it("@F6.5 Each judge's own figures are stored apart, and an unanswered item lowers that judge's only", async () => {
    const items: JudgmentItem[] = [
      { id: 'R1', kind: 'requirement', verdicts: ['covered', 'covered'], settled: 'covered' },
      // judge 2 gave no verdict: the third pass settles it covered
      {
        id: 'R2',
        kind: 'requirement',
        verdicts: ['covered', 'unanswered'],
        third: 'covered',
        settled: 'covered',
      },
      // the judges differ: the third pass settles it flagged
      {
        id: 'A1',
        kind: 'ambiguity',
        verdicts: ['flagged', 'not flagged'],
        third: 'flagged',
        settled: 'flagged',
      },
      { id: 'A2', kind: 'ambiguity', verdicts: ['flagged', 'flagged'], settled: 'flagged' },
    ];
    const run = await scored({ judgment: judgmentOf(items) });
    const m = maOf(run.first.text);
    // Settled: the third pass's verdict stands for the item
    expect(m?.m_a1).toEqual({ covered: 2, total: 2, unsettled: 0, ratio: 1 });
    expect(m?.m_a2).toEqual({ flagged: 2, total: 2, unsettled: 0, ratio: 1 });
    expect(m?.judges).toEqual([
      {
        model: 'judge-model-a',
        m_a1: { covered: 2, total: 2, unanswered: 0, ratio: 1 },
        m_a2: { flagged: 2, total: 2, unanswered: 0, ratio: 1 },
      },
      {
        model: 'judge-model-b',
        m_a1: { covered: 1, total: 2, unanswered: 1, ratio: 0.5 },
        m_a2: { flagged: 1, total: 2, unanswered: 0, ratio: 0.5 },
      },
    ]);
  });

  it('@F6.5 A run without a judgment is not judged, never zero, and still counts its questions', async () => {
    const run = await scored({ interventions: ['zero'] });
    expect({ code: run.first.code, stderr: run.first.stderr }).toEqual({ code: 0, stderr: '' });
    const m = maOf(run.first.text);
    expect(m?.m_a1).toBe('not judged');
    expect(m?.m_a2).toBe('not judged');
    expect(m?.m_a3).toEqual({ questions: 1 });
    expect(m?.judges).toBeUndefined();
  });

  it('@F6.5 The newest judgment is the one read, and the first stays', async () => {
    const newer = judgmentOf([
      { ...ALL_SETTLED[0], verdicts: ['not covered', 'not covered'], settled: 'not covered' },
      ...ALL_SETTLED.slice(1),
    ] as JudgmentItem[]);
    const run = await scored({
      judgment: judgmentOf(ALL_SETTLED),
      files: { 'judgment-2.json': JSON.stringify(newer) },
    });
    expect(maOf(run.first.text)?.m_a1).toEqual({ covered: 0, total: 2, unsettled: 0, ratio: 0 });
    // The first judgment stays in the private copy it was read from
    expect(existsSync(join(run.copy, 'judgment.json'))).toBe(true);
  });

  it('@F6.5 A run held out in full reads its judgment from the private copy, never from its directory', async () => {
    const run = await scored({ publicJudgment: judgmentOf(ALL_SETTLED) });
    expect(maOf(run.first.text)?.m_a1).toBe('not judged');
  });

  it('@F6.5 judgment-10 is newer than judgment-9, by number and not by name', async () => {
    const withR1 = (verdict: 'covered' | 'not covered') =>
      JSON.stringify(
        judgmentOf([
          { id: 'R1', kind: 'requirement', verdicts: [verdict, verdict], settled: verdict },
          ...ALL_SETTLED.slice(1),
        ] as JudgmentItem[]),
      );
    const run = await scored({
      judgment: judgmentOf(ALL_SETTLED),
      files: { 'judgment-9.json': withR1('covered'), 'judgment-10.json': withR1('not covered') },
    });
    expect(maOf(run.first.text)?.m_a1).toEqual({ covered: 0, total: 2, unsettled: 0, ratio: 0 });
  });

  it("@F6.5 A judgment item of the other list's kind, or repeated, is refused naming the item", async () => {
    const swapped = ALL_SETTLED.map((item) =>
      item.id === 'R1'
        ? { ...item, kind: 'ambiguity', verdicts: ['flagged', 'flagged'], settled: 'flagged' }
        : item,
    ) as JudgmentItem[];
    const kind = await scored({ judgment: judgmentOf(swapped) });
    expect(kind.first.code).not.toBe(0);
    expect(kind.first.stderr).toContain("'R1'");
    expect(kind.first.stderr).toContain('judgment.json');
    expect(kind.first.text).toBe('');
    const repeated = await scored({
      judgment: judgmentOf([...ALL_SETTLED, ALL_SETTLED[0]] as JudgmentItem[]),
    });
    expect(repeated.first.code).not.toBe(0);
    expect(repeated.first.stderr).toContain("'R1'");
    expect(repeated.first.stderr).toContain('judgment.json');
    expect(repeated.first.text).toBe('');
  });

  it('@F6.5 A malformed judgment is refused, naming the file, and writes no score', async () => {
    const run = await scored({
      judgment: judgmentOf(ALL_SETTLED),
      files: { 'judgment-2.json': '{"judge_version": 3}' },
    });
    expect(run.first.code).not.toBe(0);
    expect(run.first.stderr).toContain('judgment-2.json');
    expect(run.first.text).toBe('');
  });

  it('@F6.5 A scenario that declares no item scores as before, with no M-A key', async () => {
    const run = await scored({ judged: false, twice: true });
    expect(run.first.code).toBe(0);
    expect(run.first.text).not.toContain('m_a');
    expect(Object.keys(JSON.parse(run.first.text) as object)).not.toContain('m_a');
    // The same bytes when scored again: nothing of the new scoring enters the file
    expect(run.second?.text).toBe(run.first.text);
  });
});
