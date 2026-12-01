import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { aggregateExecution, paritySection, writeAggregate } from '../../../src/results/index.js';
import { escapeHtml } from '../../../src/site/render.js';
import { CANCEL, EXECUTION, storedRun } from '../../support/score-fixture.js';
import {
  benchSite,
  catalogueEntry,
  completeExecution,
  sha256Of,
  siteExecution,
} from '../../support/site-fixture.js';

/** Every file under `dir`, relative, with its text. */
function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string) => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[relative(dir, path)] = readFileSync(path, 'utf8');
    }
  };
  walk(dir);
  return out;
}

describe('bench site build (REQ-CLI-09 as amended in 1.20, task-045)', () => {
  it('writes the landing, a page per category A–G, the method and eligibility pages, the root page and the stylesheet', async () => {
    const { root } = await siteExecution();
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);

    const files = tree(join(root, 'site'));
    expect(Object.keys(files)).toEqual([
      'abcdef012345/1/category-a.html',
      'abcdef012345/1/category-b.html',
      'abcdef012345/1/category-c.html',
      'abcdef012345/1/category-d.html',
      'abcdef012345/1/category-e.html',
      'abcdef012345/1/category-f.html',
      'abcdef012345/1/category-g.html',
      'abcdef012345/1/eligibility.html',
      'abcdef012345/1/external-evidence.html',
      'abcdef012345/1/index.html',
      'abcdef012345/1/material/manual-baseline.html',
      'abcdef012345/1/material/manual-wingfoil.html',
      'abcdef012345/1/material/setup-wingfoil.html',
      'abcdef012345/1/method.html',
      'abcdef012345/1/profile-architect.html',
      'abcdef012345/1/profile-code-reviewer.html',
      'abcdef012345/1/profile-non-technical-manager.html',
      'abcdef012345/1/profile-solo-developer.html',
      'abcdef012345/1/profile-team-developer.html',
      'abcdef012345/1/profile-tech-lead.html',
      'index.html',
      'style.css',
    ]);
    // It prints what it wrote and the headline
    expect(built.stdout).toContain('site: site/abcdef012345/1/ (20 pages)\n');
    expect(built.stdout).toContain(
      'Against the baseline, wingfoil is better in 0, worse in 0, the same in 3, within the variance in 0 and preliminary in 2 of 5',
    );

    // Static: no script anywhere, every page linked to the one stylesheet
    for (const [path, text] of Object.entries(files)) {
      expect(text, path).not.toMatch(/<script/i);
      if (path.endsWith('.html'))
        expect(text, path).toMatch(/<link rel="stylesheet" href="(\.\.\/)*style\.css">/);
    }
    // The root index lists every execution built, without a script or a refresh (REQ-RES-02 as amended, task-085)
    expect(files['index.html']).not.toContain('http-equiv="refresh"');
    expect(files['index.html']).toContain('<a href="abcdef012345/1/">');

    // The landing links every category page, the method page and the eligibility page
    const landing = files['abcdef012345/1/index.html'] ?? '';
    for (const category of 'abcdefg') expect(landing).toContain(`href="category-${category}.html"`);
    expect(landing).toContain('href="method.html"');
    expect(landing).toContain('href="eligibility.html"');
    expect(landing).toContain('A, B, E and G are not covered in this campaign.');
  }, 120_000);

  it('gives each category page its scenarios, their values per arm and the runs behind them', async () => {
    const { root } = await siteExecution();
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const d = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-d.html'), 'utf8');
    expect(d).toContain('TD@1.0');
    // Each suite's tally on the final snapshot, M-D1's defect tests among them in S2 (the approver's choice 1)
    expect(d).toContain('orders');
    expect(d).toContain('abcdef012345/1/runs/TD@1.0/wingfoil/fake-model/r1');
    expect(d).toContain('bench run show abcdef012345/1/runs/TD@1.0/wingfoil/fake-model/r1');
    const a = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-a.html'), 'utf8');
    expect(a).toContain('not covered in this campaign');
    // A scenario's secondary categories are listed on those pages, without covering them: TC, TD and TF
    // have none, so E's page lists no scenario
    const e = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-e.html'), 'utf8');
    expect(e).not.toContain('@1.0');
  }, 120_000);

  it('states the rules it applied on the method page', async () => {
    const { root } = await siteExecution();
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const method = readFileSync(join(root, 'site', 'abcdef012345', '1', 'method.html'), 'utf8');
    for (const text of [
      'M-Q1',
      'M-K1',
      'M-D3',
      'M-E1',
      'M-F1',
      'beyond variance',
      'preliminary',
      'hold-out',
    ]) {
      expect(method).toContain(text);
    }
    expect(method).toContain('are not reported on their own in v0.1');
  }, 120_000);

  it('counts the campaign model runs on the landing page, and the slices apart', async () => {
    const { root, executionDir } = await siteExecution();
    const file = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(file, 'utf8')) as {
      groups: { model: string }[];
      slices: unknown[];
    };
    aggregate.slices = [{ ...aggregate.groups[0], model: 'other-model' }];
    writeFileSync(file, JSON.stringify(aggregate));
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const landing = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(landing).toContain(
      'Campaign abcdef012345, execution 1: 6 runs of fake-model; 1 run of other models, reported apart.',
    );
  }, 120_000);

  it('makes M-E1 not comparable end to end when a run stopped before a directive check step', async () => {
    // TE stands in for S8 (E): a dependencies check at steps 1 and 2; wingfoil's run stops after step 1
    const checks = { 'oracle/checks/deps.yaml': 'kind: dependencies\nsteps: [1, 2]\n' };
    const base = await storedRun({ variant: { id: 'TE', primary: 'E' }, checks, steps: [{}, CANCEL] });
    await storedRun({
      variant: { id: 'TE', primary: 'E' },
      steps: [{}],
      into: { root: base.root, arm: 'wingfoil' },
    });
    completeExecution(base.root, base.executionDir, ['TE']);
    expect((await benchSite(base.root, 'score', EXECUTION)).code).toBe(0);
    const built = await benchSite(base.root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const landing = readFileSync(join(base.root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    const row = landing.slice(
      landing.indexOf('<tr id="category-E"'),
      landing.indexOf('</tr>', landing.indexOf('<tr id="category-E"')),
    );
    expect(row).toContain('<span class="note">not comparable: r1 did not reach step 2</span>');
    expect(row).not.toContain('data-outcome');
    // No comparison, so no count in the headline
    expect(built.stdout).toContain('Against the baseline, wingfoil has no comparison');
  }, 120_000);

  it('still builds an aggregate written before checks existed (task-035): M-E1 reads not measured', async () => {
    const { root, executionDir } = await siteExecution();
    const file = join(executionDir, 'aggregate.json');
    const old = JSON.parse(readFileSync(file, 'utf8')) as { groups: { metrics: Record<string, unknown> }[] };
    for (const group of old.groups) delete group.metrics.checks;
    writeFileSync(file, JSON.stringify(old));
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
  }, 120_000);

  it("puts the catalogue entry's notes on the execution's landing page (task-108)", async () => {
    const { root } = await siteExecution();
    catalogueEntry(root, join(root, 'results', 'abcdef012345', '1'), {
      notes: ['Ran on another subscription.'],
    });
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    expect(readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8')).toContain(
      '<li>Ran on another subscription.</li>',
    );
  }, 120_000);

  it('writes the parity page and links it when the aggregate measured it (REQ-RES-12, task-121)', async () => {
    const { root } = await siteExecution();
    const file = join(root, 'results', 'abcdef012345', '1', 'aggregate.json');
    const run = (arm: string, model: string, costEur: number) => ({
      name: `abcdef012345/1/runs/T3@1.0/${arm}/${model}/r1`,
      scenario: 'T3',
      version: '1.0',
      arm,
      model,
      harness: arm === 'wingfoil',
      mQ1: 1,
      costEur,
      wallTimeMs: costEur * 1_000_000,
      tokens: { input: 1, output: 1, cacheCreation: 0, cacheRead: 0 },
    });
    const parity = paritySection(
      [run('baseline', 'strong', 0.5), run('baseline', 'weak', 0.05), run('wingfoil', 'weak', 0.1)],
      'strong',
    );
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), parity }));
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const at = join(root, 'site', 'abcdef012345', '1');
    expect(readFileSync(join(at, 'parity.html'), 'utf8')).toContain(
      '<h2>wingfoil on weak against the baseline on strong</h2>',
    );
    expect(readFileSync(join(at, 'index.html'), 'utf8')).toContain('<a href="parity.html">');
  }, 120_000);

  it('gives the same bytes from the same aggregate, and leaves another execution pages as they are', async () => {
    const { root } = await siteExecution();
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const first = tree(join(root, 'site'));
    const other = join(root, 'site', '0123456789ab', '2');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'index.html'), 'an older execution\n');
    // Its results are kept: a built execution whose results are gone is refused (task-085's review)
    mkdirSync(join(root, 'results', '0123456789ab', '2'), { recursive: true });
    // ... and its catalogue entry (REQ-RES-11, task-104)
    catalogueEntry(root, join(root, 'results', '0123456789ab', '2'));
    writeFileSync(join(root, 'site', 'abcdef012345', '1', 'stale.html'), 'left by an older build\n');

    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const second = tree(join(root, 'site'));
    // The execution's directory is replaced whole; another execution's is left
    expect(second['abcdef012345/1/stale.html']).toBeUndefined();
    expect(second['0123456789ab/2/index.html']).toBe('an older execution\n');
    delete second['0123456789ab/2/index.html'];
    // The root index lists every execution under site/ (REQ-RES-02 as amended, task-085): the other one too
    expect(second['index.html']).toContain('<a href="0123456789ab/2/">');
    expect(second['index.html']).toContain('<a href="abcdef012345/1/">');
    delete second['index.html'];
    delete first['index.html'];
    expect(second).toEqual(first);
    // No date anywhere, but the external-evidence page's: its dates are the register's (sources', verifications'),
    // not the execution's (task-181)
    for (const [name, text] of Object.entries(first))
      if (!name.endsWith('external-evidence.html')) expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
  }, 120_000);

  it('refuses what it cannot build from, naming it', async () => {
    const { root, executionDir } = await siteExecution();
    const usage = await benchSite(root, 'site', 'build');
    expect(usage.code).toBe(2);
    expect((await benchSite(root, 'site', 'build', 'not-an-execution')).code).toBe(2);

    const dry = await benchSite(root, 'site', 'build', 'dry-runs/1');
    expect(dry.code).toBe(1);
    expect(dry.stderr).toContain('a dry run is never aggregated (REQ-RES-01)');

    const unknown = await benchSite(root, 'site', 'build', 'abcdef012345/9');
    expect(unknown.code).toBe(1);
    expect(unknown.stderr).toContain('results/abcdef012345/9');

    // A scenario changed since its runs: its hash no longer the one they recorded
    const yaml = join(root, 'scenarios', 'TD', '1.0', 'scenario.yaml');
    const original = readFileSync(yaml, 'utf8');
    writeFileSync(yaml, `${original}# changed\n`);
    const changed = await benchSite(root, 'site', 'build', EXECUTION);
    expect(changed.code).toBe(1);
    expect(changed.stderr).toContain('TD@1.0');
    expect(changed.stderr).toContain('differs from the hash its runs recorded');

    // A scenario missing from scenarios/
    rmSync(join(root, 'scenarios', 'TD'), { recursive: true });
    const missing = await benchSite(root, 'site', 'build', EXECUTION);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain('TD@1.0');

    // A run whose record cannot be read
    const record = join(executionDir, 'runs', 'TC@1.0', 'wingfoil', 'fake-model', 'r1', 'run.json');
    const kept = readFileSync(record, 'utf8');
    writeFileSync(record, '{');
    const unreadable = await benchSite(root, 'site', 'build', EXECUTION);
    expect(unreadable.code).toBe(1);
    expect(unreadable.stderr).toContain(
      'abcdef012345/1/runs/TC@1.0/wingfoil/fake-model/r1/run.json: cannot be read',
    );
    writeFileSync(record, '{}');
    expect((await benchSite(root, 'site', 'build', EXECUTION)).stderr).toContain('records no scenario_hash');
    writeFileSync(record, kept);

    // An aggregate that cannot be read
    const aggregate = join(executionDir, 'aggregate.json');
    const keptAggregate = readFileSync(aggregate, 'utf8');
    writeFileSync(aggregate, 'not json');
    expect((await benchSite(root, 'site', 'build', EXECUTION)).stderr).toContain(
      'results/abcdef012345/1/aggregate.json: cannot be read',
    );

    // An aggregate of another shape, or of another version
    writeFileSync(aggregate, '{"aggregate_version":1}');
    const shapeless = await benchSite(root, 'site', 'build', EXECUTION);
    expect(shapeless.code).toBe(1);
    expect(shapeless.stderr).toContain(
      'results/abcdef012345/1/aggregate.json: is not an aggregate this site reads',
    );
    writeFileSync(
      aggregate,
      JSON.stringify({
        aggregate_version: 3,
        campaign: 'x',
        execution: 1,
        model: 'm',
        groups: [],
        slices: [],
      }),
    );
    expect((await benchSite(root, 'site', 'build', EXECUTION)).stderr).toContain(
      'has aggregate_version 3; this site reads versions 1 and 2',
    );

    // A group without the metrics the site reads (task-045's second review)
    writeFileSync(aggregate, keptAggregate.replace('"metrics":', '"not_metrics":'));
    expect((await benchSite(root, 'site', 'build', EXECUTION)).stderr).toContain(
      'results/abcdef012345/1/aggregate.json: is not an aggregate this site reads: groups.0.metrics',
    );

    // A value of the wrong kind where the site reads a tally (task-045's third review)
    const tally = JSON.parse(keptAggregate) as {
      groups: { metrics: { m_q1: { final: { m_q1: { values: unknown[] } } } } }[];
    };
    (tally.groups[0] as (typeof tally.groups)[0]).metrics.m_q1.final.m_q1.values = [null];
    writeFileSync(aggregate, JSON.stringify(tally));
    expect((await benchSite(root, 'site', 'build', EXECUTION)).stderr).toContain(
      'is not an aggregate this site reads: groups.0.metrics.m_q1.final.m_q1.values.0',
    );

    // An execution not aggregated
    rmSync(join(executionDir, 'aggregate.json'));
    const unscored = await benchSite(root, 'site', 'build', EXECUTION);
    expect(unscored.code).toBe(1);
    expect(unscored.stderr).toContain('has no aggregate.json: score it first (bench score)');
    // Nothing is written when it refuses
    expect(existsSync(join(root, 'site'))).toBe(false);
  }, 120_000);
});

describe('escaping', () => {
  it('escapes every character HTML gives a meaning to', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

/** The wingfoil runs recording their harness, as every real one does (REQ-RUN-14): the site's harness arms. */
function recordHarness(executionDir: string): void {
  for (const scenario of readdirSync(join(executionDir, 'runs'))) {
    const dir = join(executionDir, 'runs', scenario, 'wingfoil', 'fake-model');
    for (const r of readdirSync(dir)) {
      const file = join(dir, r, 'run.json');
      const run = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      run.harness = { tool: 'wingfoil', version: 'v0.2.2', commit: '12537b62' };
      writeFileSync(file, `${JSON.stringify(run, undefined, 2)}\n`);
    }
  }
}

describe('each harness against its own docs control (REQ-SCO-14, REQ-RES-03 as amended in 1.26, task-068)', () => {
  it('shows the comparison in the aggregate and on the category pages', async () => {
    const { root, executionDir } = await siteExecution();
    recordHarness(executionDir);
    // The wingfoil runs stored again as baseline-docs runs that record their docs_of: the same results.
    for (const scenario of readdirSync(join(executionDir, 'runs'))) {
      const from = join(executionDir, 'runs', scenario, 'wingfoil');
      const to = join(executionDir, 'runs', scenario, 'baseline-docs');
      cpSync(from, to, { recursive: true });
      for (const r of readdirSync(join(to, 'fake-model'))) {
        const file = join(to, 'fake-model', r, 'run.json');
        const run = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
        run.arm = 'baseline-docs';
        run.docs_of = 'wingfoil';
        delete run.harness;
        delete run.arm_digest;
        run.manual = {
          ...(run.manual as object),
          sha256: sha256Of(join(root, 'arms', 'baseline-docs', 'manual.md')),
        };
        writeFileSync(file, `${JSON.stringify(run, undefined, 2)}\n`);
      }
    }
    const aggregated = aggregateExecution(executionDir);
    if (!aggregated.ok) throw new Error(JSON.stringify(aggregated.issues));
    writeAggregate(executionDir, aggregated.value);
    expect(
      aggregated.value.controls?.map((entry) => `${entry.scenario} ${entry.harness} ${entry.control}`),
    ).toEqual(['TC wingfoil baseline-docs', 'TD wingfoil baseline-docs', 'TF wingfoil baseline-docs']);
    expect(aggregated.value.controls?.[0]?.metrics[0]).toMatchObject({
      metric: 'M-Q1',
      outcome: 'same',
      delta: 0,
    });

    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-c.html'), 'utf8');
    expect(page).toContain('against baseline-docs');
    expect(page).toMatch(
      /against baseline-docs[^<]*<\/span> <span class="delta">[^<]*<\/span> <span class="outcome" data-outcome="same">/,
    );
    // The headline counts the comparisons with the baseline only: the same sentence as before the controls were
    // paired, and no comparison with a control on the landing page.
    const landing = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(landing).not.toContain('against baseline-docs');
    expect(built.stdout).toContain(
      'Against the baseline, wingfoil is better in 0, worse in 0, the same in 3, within the variance in 0 and preliminary in 2 of 5',
    );
  }, 240_000);

  it('still builds an aggregate written before it: the comparison reads not measured', async () => {
    const { root, executionDir } = await siteExecution();
    recordHarness(executionDir);
    const file = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    delete aggregate.controls;
    writeFileSync(file, `${JSON.stringify(aggregate, undefined, 2)}\n`);
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-c.html'), 'utf8');
    expect(page).toContain('against its docs control: not measured');
    // Only a harness arm has a docs control: one line per metric of C's map (M-Q1, M-K1), wingfoil's, none for the
    // baseline.
    expect(page.match(/against its docs control/g)?.length).toBe(2);
  }, 240_000);
});

describe('an aggregate whose controls are not what the site reads (task-068’s review)', () => {
  it('is refused, naming the field, before a page is written', async () => {
    const { root, executionDir } = await siteExecution();
    const file = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    aggregate.controls = [
      {
        scenario: 'TC',
        version: '1.0',
        harness: 'wingfoil',
        control: 'baseline-docs',
        metrics: [{ metric: 'M-Q1', certainty: '<b>x' }],
      },
    ];
    writeFileSync(file, `${JSON.stringify(aggregate, undefined, 2)}\n`);
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code).toBe(1);
    expect(built.stderr).toContain('is not an aggregate this site reads: controls.0.metrics.0');
  }, 240_000);
});

describe('attempts and runs not run on the site (REQ-RUN-19, REQ-CLI-06 as amended, task-080)', () => {
  it('puts the attempts beside a run that ran more than once, and lists the runs not run', async () => {
    const { root, executionDir } = await siteExecution();
    const runFile = join(executionDir, 'runs', 'TD@1.0', 'wingfoil', 'fake-model', 'r1', 'run.json');
    writeFileSync(runFile, JSON.stringify({ ...JSON.parse(readFileSync(runFile, 'utf8')), attempts: 2 }));
    const aggregateFile = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(aggregateFile, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      aggregateFile,
      JSON.stringify({ ...aggregate, not_run: ['TD@1.0/baseline/fake-model/r2'] }),
    );

    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);

    const d = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-d.html'), 'utf8');
    expect(d).toContain(
      'bench run show abcdef012345/1/runs/TD@1.0/wingfoil/fake-model/r1</code> — 2 attempts',
    );
    expect(d).not.toContain('baseline/fake-model/r1</code> — 1 attempt');
    const landing = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(landing).toContain('Not run: <code>TD@1.0/baseline/fake-model/r2</code>');
  }, 120_000);
});

describe('the harness beside an arm, from the campaign pin when the run recorded no version (task-082 review)', () => {
  it('shows the pinned version of v0.1-like runs, and no version for a pin that is a commit', async () => {
    const { root, executionDir } = await siteExecution();
    const commit = '12537b627ce0517222da762e8fa90997a1208a4b';
    for (const id of ['TC', 'TD', 'TF']) {
      const file = join(executionDir, 'runs', `${id}@1.0`, 'wingfoil', 'fake-model', 'r1', 'run.json');
      writeFileSync(
        file,
        JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), harness: { tool: 'wingfoil', commit } }),
      );
    }
    const campaign = join(executionDir, 'campaign.yaml');
    const pinnedByCommit = readFileSync(campaign, 'utf8');
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const header = () => readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(header()).toContain('<th scope="col">wingfoil <span class="harness">wingfoil 12537b6</span></th>');

    writeFileSync(campaign, pinnedByCommit.replace('version: 3df305e', 'version: v0.2.2'));
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    expect(header()).toContain(
      '<th scope="col">wingfoil <span class="harness">wingfoil v0.2.2 · 12537b6</span></th>',
    );
  }, 120_000);
});

describe('the comparison pages in a build (REQ-RES-07, task-084 review)', () => {
  it('leaves a landing page without comparisons as it was, and refuses a build over a bad comparison', async () => {
    const { root } = await siteExecution();
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const landing = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(landing).not.toContain('Compared with earlier executions');

    const dir = join(root, 'results', 'comparisons', 'abcdef012345-1');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '0123456789ab-1.json'), '{');
    const refused = await benchSite(root, 'site', 'build', EXECUTION);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('results/comparisons/abcdef012345-1/0123456789ab-1.json');
    // Nothing was written over the earlier build
    expect(readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8')).toBe(landing);
  }, 120_000);
});

describe('a profile page with no covered category (REQ-RES-08, task-085)', () => {
  it('names the categories not covered, and makes no comparison', async () => {
    const { root } = await siteExecution();
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const page = readFileSync(
      join(root, 'site', 'abcdef012345', '1', 'profile-non-technical-manager.html'),
      'utf8',
    );
    expect(page).toContain('Non-technical manager');
    expect(page).toContain('A and B are not covered in this campaign.');
    expect(page).toContain('has no comparison');
    expect(page).not.toContain('<tr id="category-C"');
  }, 120_000);

  it('refuses a build without site-content/profiles.yaml, naming it', async () => {
    const { root } = await siteExecution();
    rmSync(join(root, 'site-content', 'profiles.yaml'), { force: true });
    const refused = await benchSite(root, 'site', 'build', EXECUTION);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('site-content/profiles.yaml');
  }, 120_000);
});

describe('a profile page counts its own runs only, and holds no date (REQ-RES-08, task-085 review)', () => {
  it('counts the runs of its categories, lists only their runs not run, and shows no date', async () => {
    const { root, executionDir } = await siteExecution();
    writeFileSync(
      join(executionDir, 'execution.json'),
      JSON.stringify({
        state: 'stopped',
        reason: 'interrupt',
        started: '2026-10-05T12:00:00.000Z',
        ended: '2026-10-05T13:00:00.000Z',
        final: true,
      }),
    );
    const aggregateFile = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(aggregateFile, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      aggregateFile,
      JSON.stringify({
        ...aggregate,
        not_run: ['TC@1.0/baseline/fake-model/r2', 'TD@1.0/baseline/fake-model/r2'],
      }),
    );
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const dir = join(root, 'site', 'abcdef012345', '1');
    const reviewer = readFileSync(join(dir, 'profile-code-reviewer.html'), 'utf8');
    // Code reviewer: D and E; the fixture's D has one run a side
    expect(reviewer).toContain('Campaign abcdef012345, execution 1: 2 runs of fake-model');
    expect(reviewer).toContain('Not run: <code>TD@1.0/baseline/fake-model/r2</code>.');
    expect(reviewer).not.toContain('TC@1.0/baseline/fake-model/r2');
    // The external-evidence page holds the register's dates, not the execution's (task-181)
    for (const file of readdirSync(dir).filter(
      (name) => name.endsWith('.html') && name !== 'external-evidence.html',
    ))
      expect(readFileSync(join(dir, file), 'utf8'), file).not.toMatch(/20\d\d-\d\d-\d\d/);
  }, 120_000);
});

describe('the pages that may print an ISO date (REQ-RES-02 as amended in 1.65, task-184 review)', () => {
  it('prints none beside the root index, the external-evidence page and the method page source citation', async () => {
    const { root } = await siteExecution();
    expect((await benchSite(root, 'cost-components', EXECUTION)).code).toBe(0);
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const iso = /\d{4}-\d{2}-\d{2}/g;
    // The method page's citation holds the source's own dates, never an execution's
    const citation = ['2026-09-01', '2026-12-01'];
    const pages = Object.entries(tree(join(root, 'site'))).filter(([file]) => file.endsWith('.html'));
    expect(pages.length).toBeGreaterThan(10);
    for (const [file, text] of pages) {
      if (file === 'index.html' || file.endsWith('/external-evidence.html')) continue;
      const dates = text.match(iso) ?? [];
      if (file.endsWith('/method.html')) {
        expect(
          dates.filter((date) => !citation.includes(date)),
          file,
        ).toEqual([]);
        continue;
      }
      expect(dates, file).toEqual([]);
    }
  }, 120_000);
});

describe('a profile page and a scenario that never ran (REQ-RES-08, task-085 second review)', () => {
  it("lists the runs not run of a scenario of its categories, even when none of that scenario's runs ran", async () => {
    const { root, executionDir } = await siteExecution();
    // TS — a copy of T3 whose primary category is D — was planned and never started
    cpSync(join(root, 'scenarios', 'TD'), join(root, 'scenarios', 'TS'), { recursive: true });
    const yaml = join(root, 'scenarios', 'TS', '1.0', 'scenario.yaml');
    writeFileSync(yaml, readFileSync(yaml, 'utf8').replace(/^id: TD$/m, 'id: TS'));
    const aggregateFile = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(aggregateFile, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      aggregateFile,
      JSON.stringify({ ...aggregate, not_run: ['TS@1.0/baseline/fake-model/r1'] }),
    );
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const dir = join(root, 'site', 'abcdef012345', '1');
    expect(readFileSync(join(dir, 'profile-code-reviewer.html'), 'utf8')).toContain(
      'Not run: <code>TS@1.0/baseline/fake-model/r1</code>.',
    );
    expect(readFileSync(join(dir, 'profile-tech-lead.html'), 'utf8')).not.toContain('TS@1.0');
  }, 120_000);
});

describe('the runs not run, after the third review (task-085)', () => {
  it('refuses a build whose runs not run name a scenario it cannot read, or are not run names', async () => {
    const { root, executionDir } = await siteExecution();
    const aggregateFile = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(aggregateFile, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      aggregateFile,
      JSON.stringify({ ...aggregate, not_run: ['TX@1.0/baseline/fake-model/r1'] }),
    );
    const missing = await benchSite(root, 'site', 'build', EXECUTION);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain('TX@1.0: cannot be read from scenarios/TX/1.0');

    writeFileSync(aggregateFile, JSON.stringify({ ...aggregate, not_run: ['garbage'] }));
    const malformed = await benchSite(root, 'site', 'build', EXECUTION);
    expect(malformed.code).toBe(1);
    expect(malformed.stderr).toContain('aggregate.json: is not an aggregate this site reads');
  }, 120_000);
});
