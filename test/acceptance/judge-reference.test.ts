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
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';

import type { JudgePorts } from '../../src/cli/judge.js';
import { heldOutDigests } from '../../src/scenario/index.js';
import { readSample } from '../../src/scoring/sample.js';
import type { JudgeClient, JudgeRequest, Verdict } from '../../src/scoring/judge.js';
import { HX, HX_STEP_2 } from '../support/held-out-fixture.js';
import { ANSWER, ANSWER_TEXT, judgeFixture } from '../support/judge-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import { storedRun } from '../support/score-fixture.js';

/**
 * scenarios.feature, what a calibration needs (REQ-CLI-15, REQ-SCO-22, REQ-RES-06, task-220): a dry run in its sample,
 * one content of the hold-out for every judgment, `bench judge reference` and a sample with no run yet. The real command
 * on a judged HX and its hold-out, with only the judges' clients injected: no model is called.
 */

const TARGET = `${HX.id}@1.0`;
const REFERENCE_TEXT = 'The reference recipe keeps every ingredient.\n';
const SECRET_REASON = 'the reason quotes the held-out text';

/** A judge that answers yes to every item but those of `no`, and records what it was sent. */
function judge(model: string, no: readonly string[] = []): JudgeClient & { requests: JudgeRequest[] } {
  const requests: JudgeRequest[] = [];
  return {
    model,
    requests,
    call: (request) => {
      requests.push(request);
      return Promise.resolve({
        answers: request.items.map((item) => {
          const yes = !no.includes(item.id);
          const verdict: Verdict =
            item.kind === 'requirement' ? (yes ? 'covered' : 'not covered') : yes ? 'flagged' : 'not flagged';
          return { id: item.id, verdict, reason: SECRET_REASON };
        }),
        usage: { input_tokens: 10, output_tokens: 1, cost_eur: 0.5 },
      });
    },
  };
}

interface Options {
  /** The sample's runs, as `sample.yaml` lists them; none by default. */
  readonly runs?: readonly { readonly execution: string; readonly run: string }[];
  readonly ceilingEur?: number;
  readonly task?: string;
  /** The reference's text; `false` writes no reference. */
  readonly reference?: string | false;
  /** The items both judges answer no to. */
  readonly no?: readonly string[];
}

/** A repository with a calibration of judge version j2 of HX, its hold-out with a reference, and recording judges. */
async function calibration(options: Options = {}) {
  const f = await judgeFixture({ calibrated: false });
  const committed = join(f.repo.root, 'calibration', HX.id, '1.0', 'j2');
  const held = join(f.judged.holdout, 'calibration', HX.id, '1.0', 'j2');
  const referenceFile = join(f.judged.holdout, 'reference', HX.id, '1.0', ANSWER);
  mkdirSync(committed, { recursive: true });
  mkdirSync(held, { recursive: true });
  const sample = (runs: Options['runs'] = [], models = ['judge-a', 'judge-b', 'judge-c']) =>
    writeFileSync(
      join(committed, 'sample.yaml'),
      [
        'judge:',
        '  panel:',
        `    - { vendor: anthropic, model: ${models[0]} }`,
        `    - { vendor: openai, model: ${models[1]} }`,
        `  third: { vendor: anthropic, model: ${models[2]} }`,
        ...(runs.length === 0
          ? ['runs: []']
          : ['runs:', ...runs.map((run) => `  - { execution: ${run.execution}, run: ${run.run} }`)]),
        `ceiling_eur: ${options.ceilingEur ?? 5}`,
        'currency: { usd_to_eur: 0.9 }',
        'element: task-900-the-calibration',
        '',
      ].join('\n'),
    );
  sample(options.runs);
  if (options.reference !== false) {
    mkdirSync(dirname(referenceFile), { recursive: true });
    writeFileSync(referenceFile, options.reference ?? REFERENCE_TEXT);
  }
  const tasks = join(f.repo.root, 'docs', 'memory', 'task');
  mkdirSync(tasks, { recursive: true });
  writeFileSync(
    join(tasks, 'task-900-the-calibration.md'),
    `---\nid: task-900-the-calibration\ntype: task\nstatus: ${options.task ?? 'in-progress'}\nrelease: v9.9\n---\n`,
  );
  const rate = (ratings: unknown) => {
    const text = JSON.stringify(ratings);
    writeFileSync(join(held, 'ratings.json'), text);
    writeFileSync(join(committed, 'ratings.sha256'), `${createHash('sha256').update(text).digest('hex')}\n`);
  };
  /** The judges of a launch: the models the sample names, so that a changed sample is judged by other ones. */
  const made: (JudgeClient & { requests: JudgeRequest[] })[] = [];
  (f.ports.judge as { sampleClients: JudgePorts['sampleClients'] }).sampleClients = (plan) => {
    const [a, b, c] = [...plan.judge.panel, plan.judge.third].map((entry) => judge(entry.model, options.no));
    const clients = [a, b, c] as [(typeof made)[number], (typeof made)[number], (typeof made)[number]];
    made.push(...clients);
    return { ok: true, value: { panel: [clients[0], clients[1]], third: clients[2] } };
  };
  const requests = () => made.flatMap((client) => client.requests);
  const run = (command: string, ...flags: string[]) =>
    f.judge(command, TARGET, 'j2', '--holdout', f.judged.holdout, ...flags);
  const printed = () => f.out.join('') + f.err.join('');
  return {
    ...f,
    campaignRunDir: f.run.runDir,
    committed,
    held,
    referenceFile,
    sample,
    rate,
    requests,
    run,
    printed,
  };
}

/** A stored dry run of HX, held out in full: its files are in the private copy, as `bench scenario dry-run` leaves them. */
async function dryRun(f: Awaited<ReturnType<typeof calibration>>, n = 7) {
  return storedRun({
    scenario: HX.id,
    holdout: f.judged.holdout,
    steps: [{ [ANSWER]: ANSWER_TEXT }, HX_STEP_2.recorded],
    into: { root: f.repo.root, execution: `dry-runs/${n}` },
  });
}

/** Rewrites a stored run's `run.json`. */
function edit(runDir: string, change: (run: Record<string, unknown>) => void): void {
  const file = join(runDir, 'run.json');
  const run = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  change(run);
  writeFileSync(file, JSON.stringify(run));
}

type Card = { holdout_digest: unknown; oracle: { expected: unknown[]; ambiguities: { id: string }[] } };

/** Rewrites HX's public card. */
function editCard(root: string, change: (card: Card) => void): void {
  const file = join(root, 'scenarios', HX.id, '1.0', 'scenario.yaml');
  const card = parse(readFileSync(file, 'utf8')) as Card;
  change(card);
  writeFileSync(file, stringify(card));
}

const DRY_RUN = { execution: 'dry-runs/7', run: 'baseline/fake-model/r1' };
const ITEMS = [
  ['R1', 'requirement'],
  ['R2', 'requirement'],
  ['A1', 'ambiguity'],
  ['A2', 'ambiguity'],
] as const;

describe('scenarios.feature, a calibration takes dry runs (REQ-CLI-15, REQ-SCO-22, task-220)', () => {
  it('@F4.6 A dry run of the sample is judged, and its judgment is paired with the ratings', async () => {
    const f = await calibration({ runs: [DRY_RUN] });
    await dryRun(f);
    const key = 'dry-runs~7~baseline~fake-model~r1';
    f.rate(ITEMS.map(([item, kind]) => ({ run: key, item, kind, yes: true })));
    expect(await f.run('sample', '--allow-spending'), f.err.join('')).toBe(0);
    expect(readdirSync(join(f.held, 'judgments'))).toEqual([`${key}.json`]);
    expect(JSON.stringify(f.requests())).toContain('keeps every ingredient, in whole grams');
    expect(await f.run('calibrate'), f.err.join('')).toBe(0);
    const result = JSON.parse(readFileSync(join(f.committed, 'result.json'), 'utf8')) as { pairs: number };
    expect(result.pairs).toBe(4);
  });

  it("@F4.6 An execution that is neither a campaign's nor a dry run's is refused when the sample is read", async () => {
    const f = await calibration();
    for (const execution of ['dry-runs/0', 'dry-runs/7/runs', 'dry-run/7', '../dry-runs/7', 'dry-runs']) {
      f.sample([{ execution, run: 'baseline/fake-model/r1' }]);
      expect(readSample(f.committed).ok, execution).toBe(false);
    }
    f.sample([DRY_RUN]);
    expect(readSample(f.committed).ok).toBe(true);
  });

  it('@F4.6 A run made on another content of the hold-out is refused before any call, naming it', async () => {
    for (const part of ['inputs', 'oracle'] as const) {
      const f = await calibration({ runs: [DRY_RUN] });
      const stored = await dryRun(f);
      f.rate([]);
      edit(stored.runDir, (run) => {
        (run.holdout_digest as Record<string, string>)[part] = `sha256:${'0'.repeat(64)}`;
      });
      expect(await f.run('sample', '--allow-spending')).toBe(1);
      expect(f.err.join('')).toContain('dry-runs/7');
      expect(f.err.join('')).toContain(`holdout_digest.${part}`);
      expect(f.requests()).toEqual([]);
    }
    const none = await calibration({ runs: [DRY_RUN] });
    const stored = await dryRun(none);
    none.rate([]);
    edit(stored.runDir, (run) => delete run.holdout_digest);
    expect(await none.run('sample', '--allow-spending')).toBe(1);
    expect(none.err.join('')).toContain('holdout_digest');
    expect(none.requests()).toEqual([]);
    // The same check for a campaign's run
    edit(none.campaignRunDir, (run) => delete run.holdout_digest);
    expect(await none.judge(none.execution, '--holdout', none.judged.holdout, '--dry')).toBe(1);
  });

  it("@F4.6 A hold-out that no longer digests to the card's is refused by the judge's commands before any call", async () => {
    const f = await calibration({ runs: [DRY_RUN] });
    await dryRun(f);
    f.rate([]);
    for (const [part, file] of [
      ['oracle', join(f.judged.dir, 'oracle', 'items.yaml')],
      ['inputs', join(f.judged.dir, 'answers', 'answers.yaml')],
    ] as const) {
      const before = readFileSync(file, 'utf8');
      writeFileSync(file, `${before}# edited\n`);
      for (const launch of [
        () => f.run('sample', '--allow-spending'),
        () => f.run('reference', '--allow-spending'),
        () => f.judge(f.execution, '--holdout', f.judged.holdout, '--dry'),
      ]) {
        f.err.length = 0;
        expect(await launch()).toBe(1);
        expect(f.err.join('')).toContain(`holdout_digest.${part}`);
      }
      writeFileSync(file, before);
    }
    expect(f.requests()).toEqual([]);
  });
});

describe('scenarios.feature, bench judge reference (REQ-CLI-15, T20, task-220)', () => {
  it('@F4.6 The reference passes when every requirement is covered, and its judgment is in the hold-out only', async () => {
    const f = await calibration();
    expect(await f.run('reference', '--allow-spending'), f.err.join('')).toBe(0);
    // The panel once each on the reference's text, with every item and no question
    expect(f.requests()).toHaveLength(2);
    for (const request of f.requests()) {
      expect(request.items.map((item) => item.id)).toEqual(['R1', 'R2', 'A1', 'A2']);
      for (const item of request.items) {
        expect(item.file).toBe(REFERENCE_TEXT);
        expect(item.questions).toBeUndefined();
      }
    }
    expect(f.out.join('')).toContain('requirements 2 of 2 covered, ambiguities 2 of 2 flagged');
    expect(readdirSync(join(f.held, 'reference'))).toEqual(['judgment.json']);
    expect(existsSync(join(f.held, 'judgments'))).toBe(false);
    expect(readdirSync(f.committed)).toEqual(['sample.yaml']);
    const ledger = readFileSync(join(f.repo.root, 'docs', 'calibration', 'v9.9-ledger.md'), 'utf8');
    expect(ledger).toContain(`judging of the reference of ${TARGET}, judge version j2 (1 judged, 2 calls)`);
    expect(ledger).not.toContain(SECRET_REASON);
  });

  it('@F4.6 A requirement the panel finds not covered fails the command, naming ids and never a text or a reason', async () => {
    const f = await calibration({ no: ['R2'] });
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.printed()).toContain('requirements 1 of 2 covered');
    expect(f.printed()).toMatch(/not covered: R2/);
    expect(f.printed()).not.toContain(SECRET_REASON);
    expect(f.printed()).not.toContain('reference recipe');
    for (const text of f.requests().flatMap((request) => request.items.map((item) => item.text)))
      expect(f.printed()).not.toContain(text.trim());
    // The reasons are where the approver reads them
    expect(readFileSync(join(f.held, 'reference', 'judgment.json'), 'utf8')).toContain(SECRET_REASON);
  });

  it('@F4.6 An ambiguity the reference does not flag is named and does not fail the command', async () => {
    const f = await calibration({ no: ['A1'] });
    expect(await f.run('reference', '--allow-spending'), f.err.join('')).toBe(0);
    expect(f.out.join('')).toContain('ambiguities 1 of 2 flagged');
    expect(f.out.join('')).toMatch(/not flagged: A1/);
  });

  it('@F4.6 A requirement no judge settles is not covered', async () => {
    const f = await calibration();
    (f.ports.judge as { sampleClients: JudgePorts['sampleClients'] }).sampleClients = () => {
      const failing = judge('judge-c');
      return {
        ok: true,
        value: {
          panel: [judge('judge-a'), judge('judge-b', ['R1'])],
          third: { ...failing, call: () => Promise.reject(new Error('no answer')) },
        },
      };
    };
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.printed()).toMatch(/unsettled: R1/);
  });

  it("@F4.6 The reference is refused before any call without its flag, its consent, its file or a judge apart from the runs' models", async () => {
    const unflagged = await calibration();
    expect(await unflagged.run('reference')).toBe(1);
    expect(unflagged.err.join('')).toContain('--allow-spending');

    const unconsented = await calibration({ task: 'pending' });
    expect(await unconsented.run('reference', '--allow-spending')).toBe(1);
    expect(unconsented.err.join('')).toContain('consent');

    const absent = await calibration({ reference: false });
    expect(await absent.run('reference', '--allow-spending')).toBe(1);
    expect(absent.err.join('')).toContain(`reference/${HX.id}/1.0/${ANSWER}`);

    const empty = await calibration({ reference: ' \n' });
    expect(await empty.run('reference', '--allow-spending')).toBe(1);
    expect(empty.err.join('')).toContain('is empty');

    const linked = await calibration({ reference: false });
    const outside = join(tempDir('bench-reference-outside-'), 'answer.md');
    writeFileSync(outside, REFERENCE_TEXT);
    mkdirSync(dirname(linked.referenceFile), { recursive: true });
    symlinkSync(outside, linked.referenceFile);
    expect(await linked.run('reference', '--allow-spending')).toBe(1);

    const same = await calibration({ runs: [DRY_RUN] });
    const stored = await dryRun(same);
    edit(stored.runDir, (run) => (run.model = 'judge-b'));
    expect(await same.run('reference', '--allow-spending')).toBe(1);
    expect(same.err.join('')).toContain('judge-b');

    for (const refused of [unflagged, unconsented, absent, empty, linked, same])
      expect(refused.requests()).toEqual([]);
  });

  it("@F4.6 The dry option lists the reference's calls and calls nothing", async () => {
    const f = await calibration();
    // It needs no judge client
    delete (f.ports.judge as { sampleClients?: unknown }).sampleClients;
    expect(await f.run('reference', '--dry'), f.err.join('')).toBe(0);
    expect(f.out.join('')).toMatch(/4 items, 4 with an input of [1-9]\d* characters.*up to 6 calls/);
    expect(f.requests()).toEqual([]);
    expect(existsSync(join(f.held, 'reference'))).toBe(false);
  });

  it('@F4.6 The reference and the sample share one ceiling, in both orders', async () => {
    // 1 EUR a judgment: the ceiling holds one of the two
    const first = await calibration({ runs: [DRY_RUN], ceilingEur: 1 });
    await dryRun(first);
    first.rate([]);
    expect(await first.run('reference', '--allow-spending'), first.err.join('')).toBe(0);
    expect(await first.run('sample', '--allow-spending')).toBe(1);
    expect(first.err.join('')).toContain('ceiling');
    expect(first.requests()).toHaveLength(2);

    const second = await calibration({ runs: [DRY_RUN], ceilingEur: 1 });
    await dryRun(second);
    second.rate([]);
    expect(await second.run('sample', '--allow-spending'), second.err.join('')).toBe(0);
    expect(await second.run('reference', '--allow-spending')).toBe(1);
    expect(second.err.join('')).toContain('ceiling');
    expect(second.requests()).toHaveLength(2);
  });

  it('@F4.6 A reference judged already is not judged again until it, the oracle or a model changes', async () => {
    const f = await calibration({ no: ['R2'] });
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    f.out.length = 0;
    f.err.length = 0;
    // The same outcome and the same exit code, from the stored judgment
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.printed()).toMatch(/not covered: R2/);
    expect(f.out.join('')).toContain('no call made');
    expect(f.requests()).toHaveLength(2);
    writeFileSync(f.referenceFile, `${REFERENCE_TEXT}Corrected.\n`);
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.requests()).toHaveLength(4);
    f.sample([], ['judge-a', 'judge-b', 'judge-d']);
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.requests()).toHaveLength(6);
    // The same panel in the other order is the same judge (REQ-SCO-22's gate)
    f.sample([], ['judge-b', 'judge-a', 'judge-d']);
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.requests()).toHaveLength(6);
    // The oracle changed, and the card with it
    const oracle = join(f.judged.dir, 'oracle', 'items.yaml');
    writeFileSync(oracle, `${readFileSync(oracle, 'utf8')}# corrected\n`);
    editCard(f.repo.root, (card) => (card.holdout_digest = heldOutDigests(f.judged.dir)));
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.requests()).toHaveLength(8);
    expect(readdirSync(join(f.held, 'reference')).sort()).toEqual([
      'judgment-2.json',
      'judgment-3.json',
      'judgment-4.json',
      'judgment.json',
    ]);
  });

  it('@F4.6 A stored judgment is not the outcome of a card that asks for other items', async () => {
    const f = await calibration({ no: ['A2'] });
    expect(await f.run('reference', '--allow-spending'), f.err.join('')).toBe(0);
    f.out.length = 0;
    // The card alone says which item is a requirement: no digest of the hold-out covers it
    editCard(f.repo.root, (card) => {
      card.oracle.ambiguities = card.oracle.ambiguities.filter((item) => item.id !== 'A2');
      card.oracle.expected.push({ id: 'A2', kind: 'requirement' });
    });
    const code = await f.run('reference', '--allow-spending');
    expect(f.printed()).not.toContain('judged already');
    expect(code).toBe(1);
  });

  it('@F4.6 A reference whose ledger line cannot be written fails, its judgment and outcome kept', async () => {
    const f = await calibration();
    const directory = join(f.repo.root, 'docs', 'calibration');
    const clients = (f.ports.judge as { sampleClients: NonNullable<JudgePorts['sampleClients']> })
      .sampleClients;
    (f.ports.judge as { sampleClients: JudgePorts['sampleClients'] }).sampleClients = (plan) => {
      const made = clients(plan);
      if (!made.ok) return made;
      const [first, second] = made.value.panel;
      return {
        ok: true,
        value: {
          ...made.value,
          panel: [
            first,
            {
              ...second,
              call: (request) => {
                // Writable before the first call, a file where the directory should be after it
                rmSync(directory, { recursive: true, force: true });
                writeFileSync(directory, '');
                return second.call(request);
              },
            },
          ],
        },
      };
    };
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('ledger');
    expect(f.out.join('')).toContain('requirements 2 of 2 covered');
    expect(readdirSync(join(f.held, 'reference'))).toEqual(['judgment.json']);
  });

  it('@F4.6 What a killed judging of the reference may have spent counts against the shared ceiling', async () => {
    const f = await calibration({ ceilingEur: 1 });
    let during: string[] = [];
    const clients = (f.ports.judge as { sampleClients: NonNullable<JudgePorts['sampleClients']> })
      .sampleClients;
    (f.ports.judge as { sampleClients: JudgePorts['sampleClients'] }).sampleClients = (plan) => {
      during = [];
      const made = clients(plan);
      if (!made.ok) return made;
      const [first, second] = made.value.panel;
      const watched = {
        ...first,
        call: (request: JudgeRequest) => {
          during = readdirSync(join(f.held, 'reference'));
          return first.call(request);
        },
      };
      return { ok: true, value: { ...made.value, panel: [watched, second] } };
    };
    expect(await f.run('reference', '--allow-spending'), f.err.join('')).toBe(0);
    expect(during).toEqual(['judgment.progress']);
    const killed = await calibration({ ceilingEur: 1 });
    mkdirSync(join(killed.held, 'reference'));
    writeFileSync(
      join(killed.held, 'reference', 'judgment.progress'),
      JSON.stringify({ usage: [{ usage: { cost_eur: 1 } }] }),
    );
    expect(await killed.run('reference', '--allow-spending')).toBe(1);
    expect(killed.err.join('')).toContain('ceiling');
    expect(killed.requests()).toEqual([]);
  });

  it('@F4.6 A harness named in the reference is marked in its judgment', async () => {
    const f = await calibration({ reference: 'Written with WingFoil.\n' });
    expect(await f.run('reference', '--allow-spending'), f.err.join('')).toBe(0);
    const judgment = JSON.parse(readFileSync(join(f.held, 'reference', 'judgment.json'), 'utf8')) as {
      leaked: string[];
    };
    expect(judgment.leaked.map((name) => name.toLowerCase())).toContain('wingfoil');
  });

  it('@F4.6 A stopped judgment of the reference keeps what it spent and is not an outcome', async () => {
    const f = await calibration({ ceilingEur: 0.5 });
    expect(await f.run('reference', '--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('ceiling');
    expect(f.printed()).not.toContain('requirements');
    expect(readdirSync(join(f.held, 'reference'))).toEqual(['judgment.stopped']);
  });
});

describe('scenarios.feature, a sample with no run yet (REQ-CLI-15, task-220)', () => {
  it('@F4.6 A sample that lists no run serves the reference, and is refused by judge sample and judge calibrate', async () => {
    const f = await calibration();
    f.rate([]);
    mkdirSync(join(f.held, 'judgments'), { recursive: true });
    expect(readSample(f.committed).ok).toBe(true);
    expect(await f.run('sample', '--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('lists no run');
    f.err.length = 0;
    expect(await f.run('calibrate')).toBe(1);
    expect(f.err.join('')).toContain('lists no run');
    expect(existsSync(join(f.committed, 'result.json'))).toBe(false);
    expect(f.requests()).toEqual([]);
  });
});

describe('scenarios.feature, calibrate reads the sample the judgments are of (REQ-SCO-22, task-220)', () => {
  it('@F4.6 Calibrate refuses a judgment of a run the sample does not list, a listed run with none, and a missing sample', async () => {
    const f = await calibration({ runs: [DRY_RUN] });
    await dryRun(f);
    f.rate(
      ITEMS.map(([item, kind]) => ({ run: 'dry-runs~7~baseline~fake-model~r1', item, kind, yes: true })),
    );
    expect(await f.run('sample', '--allow-spending'), f.err.join('')).toBe(0);
    f.sample([{ execution: 'dry-runs/99', run: 'baseline/fake-model/r1' }]);
    expect(await f.run('calibrate')).toBe(1);
    expect(f.err.join('')).toContain('dry-runs~7~baseline~fake-model~r1');
    expect(f.err.join('')).toContain('dry-runs~99~baseline~fake-model~r1');
    f.err.length = 0;
    rmSync(join(f.committed, 'sample.yaml'));
    expect(await f.run('calibrate')).toBe(1);
    expect(f.err.join('')).toContain('sample.yaml');
    expect(existsSync(join(f.committed, 'result.json'))).toBe(false);
  });
});
