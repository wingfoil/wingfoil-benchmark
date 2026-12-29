import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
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
import { stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { armDigest } from '../../src/arms/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import { aggregateExecution, paritySection, writeAggregate } from '../../src/results/index.js';
import type { ParityRun, ParitySection } from '../../src/results/index.js';
import type { SiteModel } from '../../src/site/model.js';
import { parityPage } from '../../src/site/parity.js';
import { landingPage } from '../../src/site/render.js';
import { CATEGORY_MAP, compare } from '../../src/site/rules.js';
import { aggregatedExecution, WINGFOIL_COMMIT } from '../support/finding-fixture.js';
import {
  benchPublish,
  benchSite,
  completeExecution,
  gitIn,
  probeSaying,
  publishableSite,
  sha256Of,
  siteExecution,
  STAND_INS,
  standInHoldout,
} from '../support/site-fixture.js';
import { localScoringDocker } from '../support/local-scoring.js';
import { loopFinding, notCleanAt5, patchChanging, writeReviewLoop } from '../support/loop-records.js';
import { repoPath } from '../support/paths.js';
import { referenceFiles } from '../support/reference.js';
import {
  CANCEL,
  EXECUTION,
  HOLDOUT_SECRET,
  scoringDocker,
  storedRun,
  usageOf,
} from '../support/score-fixture.js';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

/** `bench score <target>` in `root`, with Docker replaced by the scoring double (acceptance decision 1). */
async function benchScore(root: string, target: string) {
  let stdout = '';
  let stderr = '';
  const code = await main(
    ['score', target],
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    { docker: scoringDocker().docker, git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout, stderr };
}

/** Every `{ n, runs }` value of an aggregate, wherever it sits. */
function valuesIn(node: unknown): { n: number; runs: string[] }[] {
  if (Array.isArray(node)) return node.flatMap(valuesIn);
  if (node === null || typeof node !== 'object') return [];
  const record = node as Record<string, unknown>;
  const own =
    typeof record.n === 'number' && Array.isArray(record.runs)
      ? [record as { n: number; runs: string[] }]
      : [];
  return [...own, ...Object.values(record).flatMap(valuesIn)];
}

/** A scored campaign of T3 — standing in for S1 — in two arms, the wingfoil one with two repetitions. */
async function scoredCampaign() {
  const first = await storedRun({ steps: [{}, CANCEL] });
  await storedRun({ steps: [{}, CANCEL], into: { root: first.root, arm: 'wingfoil', repetition: 1 } });
  await storedRun({ steps: [{}, {}], into: { root: first.root, arm: 'wingfoil', repetition: 2 } });
  return first;
}

/** `bench <argv>` in `root`, with the local scoring double: hidden tests really run (task-032). */
async function benchLocally(root: string, ...argv: string[]) {
  let stdout = '';
  let stderr = '';
  const code = await main(
    argv,
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    { docker: localScoringDocker(), git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout, stderr };
}

/**
 * S3's reference stored in the baseline and wingfoil arms (task-043), and scored: the baseline's steps
 * cost 0.05 EUR times their number, wingfoil's 0.02 EUR times it — synthetic, as the fake gives every
 * arm the same. The baseline's step 1 keeps a transcript, a session the real agent produced, and step 2
 * one intervention with the approver's reply.
 */
let s3Arms: Promise<{ show: Output; compare: Output }> | undefined;
interface Output {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}
function s3RunDetails() {
  // Both commands run here, once: the repository is a temporary directory, removed when the test that
  // made it finishes.
  s3Arms ??= (async () => {
    const steps = referenceFiles(repoPath('test/fixtures/reference/S3'));
    const baseline = await storedRun({ scenario: 'S3', steps });
    const wingfoil = await storedRun({
      scenario: 'S3',
      steps,
      into: { root: baseline.root, arm: 'wingfoil' },
      record: (n) => ({ usage: { ...usageOf(n), costUsd: 0.04 * n, costEur: 0.02 * n } }),
    });
    writeFileSync(
      join(baseline.runDir, 'steps', '01', 'transcript.jsonl'),
      readFileSync(repoPath('test/fixtures/sessions/completed.jsonl')),
    );
    const record = join(baseline.runDir, 'run.json');
    const run = JSON.parse(readFileSync(record, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      record,
      JSON.stringify({
        ...run,
        interventions: [{ step: 2, kind: 'approval', reply: 'Approved: go ahead.' }],
      }),
    );
    const scored = await benchLocally(baseline.root, 'score', EXECUTION);
    if (scored.code !== 0) throw new Error(scored.stdout + scored.stderr);
    return {
      show: await benchLocally(baseline.root, 'run', 'show', baseline.runDir),
      compare: await benchLocally(baseline.root, 'run', 'compare', wingfoil.runDir, baseline.runDir),
    };
  })();
  return s3Arms;
}

/** `bench <argv>` in `root`, with the scoring double. */
async function benchScoreLike(root: string, argv: readonly string[]) {
  let stdout = '';
  let stderr = '';
  const code = await main(
    [...argv],
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    { docker: scoringDocker().docker, git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout, stderr };
}

/** Every file under `dir`, relative, with its bytes: what a command wrote there shows as a difference. */
function snapshotTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[relative(dir, path)] = readFileSync(path, 'base64');
    }
  };
  walk(dir);
  return out;
}

/**
 * The site built from {@link siteExecution} (task-045): the build's output, and every file it wrote under
 * `site/` with its text. Built once and kept as text: the repository is a temporary directory, removed
 * when the test that made it finishes.
 */
let builtSite: Promise<{ build: Output; files: Record<string, string>; holdout: string }> | undefined;
function siteBuilt() {
  builtSite ??= (async () => {
    const { root, holdout } = await siteExecution();
    const build = await benchSite(root, 'site', 'build', EXECUTION);
    const files = existsSync(join(root, 'site')) ? snapshotTree(join(root, 'site')) : {};
    const text = Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [path, Buffer.from(bytes, 'base64').toString('utf8')]),
    );
    return { build, files: text, holdout };
  })();
  return builtSite;
}

/** The landing page of the site's execution. */
async function landing(): Promise<string> {
  const { build, files } = await siteBuilt();
  expect(build.code, build.stderr).toBe(0);
  return files['abcdef012345/1/index.html'] ?? '';
}

/** A landing page's row for `category`: from its opening tag to the next row's. */
function rowOf(page: string, category: string): string {
  const start = page.indexOf(`<tr id="category-${category}"`);
  if (start < 0) return '';
  const end = page.indexOf('</tr>', start);
  return page.slice(start, end);
}

/**
 * TC — standing in for C — in the baseline and wingfoil arms with two runs each, the wingfoil runs recording the
 * WingFoil they installed (task-082), scored and built: every file the build wrote, with its text.
 */
async function twoRunsASide(): Promise<Record<string, string>> {
  const first = await storedRun({ variant: STAND_INS[0], steps: [{}, CANCEL] });
  const { root, executionDir } = first;
  await storedRun({ variant: STAND_INS[0], steps: [{}, CANCEL], into: { root, repetition: 2 } });
  await storedRun({ variant: STAND_INS[0], steps: [{}, {}], into: { root, arm: 'wingfoil' } });
  await storedRun({
    variant: STAND_INS[0],
    steps: [{}, CANCEL],
    into: { root, arm: 'wingfoil', repetition: 2 },
  });
  completeExecution(root, executionDir, ['TC']);
  for (const arm of ['baseline', 'wingfoil']) {
    for (const repetition of [1, 2]) {
      const file = join(executionDir, 'runs', 'TC@1.0', arm, 'fake-model', `r${repetition}`, 'run.json');
      const run = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const manual = {
        ...(run.manual as Record<string, unknown>),
        sha256: sha256Of(join(root, 'arms', arm, 'manual.md')),
      };
      const harness =
        arm === 'wingfoil'
          ? {
              harness: {
                tool: 'wingfoil',
                version: '0.2.2',
                commit: '12537b627ce0517222da762e8fa90997a1208a4b',
              },
            }
          : {};
      writeFileSync(file, JSON.stringify({ ...run, manual, arm_digest: armDigest(root, arm), ...harness }));
    }
  }
  const scored = await benchSite(root, 'score', EXECUTION);
  if (scored.code !== 0) throw new Error(scored.stdout + scored.stderr);
  const built = await benchSite(root, 'site', 'build', EXECUTION);
  if (built.code !== 0) throw new Error(built.stdout + built.stderr);
  return Object.fromEntries(
    Object.entries(snapshotTree(join(root, 'site'))).map(([path, bytes]) => [
      path,
      Buffer.from(bytes, 'base64').toString('utf8'),
    ]),
  );
}

describe('results.feature', () => {
  it('@F5.1 Every aggregate links to the runs behind it', async () => {
    // Given a scored campaign
    const campaign = await scoredCampaign();
    const scored = await benchScore(campaign.root, EXECUTION);
    expect(scored.code).toBe(0);
    expect(scored.stdout).toMatch(
      /aggregate: results\/abcdef012345\/1\/aggregate\.json \(2 groups, 0 slices; determinism measured in 1, n = 1 in 1\)\n$/,
    );

    // When the maintainer opens any aggregate value in the results store
    const aggregate = JSON.parse(readFileSync(join(campaign.executionDir, 'aggregate.json'), 'utf8')) as {
      groups: unknown[];
    };
    const values = valuesIn(aggregate);
    expect(values.length).toBeGreaterThan(10);

    // Then it lists the runs it was computed from, with their campaign, scenario version, arm, model id
    // and repetition — each named by its path under results/, which holds all five
    for (const value of values) {
      expect(value.n).toBe(value.runs.length);
      for (const run of value.runs) {
        expect(run).toMatch(/^abcdef012345\/1\/runs\/T3@1\.0\/(baseline|wingfoil)\/fake-model\/r[12]$/);
        expect(existsSync(join(campaign.root, 'results', run, 'score.json'))).toBe(true);
      }
    }
  });

  it('@F5.3 Run detail shows everything about one run', async () => {
    // When the maintainer opens the detail of one run — S3's baseline run
    const { code, stdout, stderr } = (await s3RunDetails()).show;
    expect(code, stderr).toBe(0);

    // Then it shows the transcript of every step — step 1's, the real agent's session; the others are
    // not on disk, which it says
    expect(stdout).toContain('- assistant: ready');
    expect(stdout.match(/transcript not on disk/g)).toHaveLength(4);
    // the diff of every step
    expect(stdout.match(/```diff\ndiff --git /g)).toHaveLength(5);
    // the test results — M-Q1 per step and on the final snapshot
    expect(stdout).toContain('- step 05: M-Q1 37/37');
    expect(stdout).toContain('- final: M-Q1 37/37');
    // the token usage
    expect(stdout).toContain('- tokens: input 50, output 500, cache creation 5000, cache read 50000');
    // and the interventions, with the approver's reply
    expect(stdout).toContain('  - approval: Approved: go ahead.');
  }, 600_000);

  it('@F5.3 Two arms of the same scenario can be compared side by side', async () => {
    // When the maintainer compares the wingfoil and baseline runs of S3
    const { code, stdout, stderr } = (await s3RunDetails()).compare;
    expect(code, stderr).toBe(0);

    // Then their steps are shown side by side, with cost and pass rate per step
    expect(stdout).toContain(
      '| step | wingfoil r1 cost | wingfoil r1 M-Q1 | wingfoil r1 interventions | baseline r1 cost | baseline r1 M-Q1 | baseline r1 interventions |',
    );
    expect(stdout).toContain('| 01 | 0.0200 EUR | 11/11 | 0 | 0.0500 EUR | 11/11 | 0 |');
    expect(stdout).toContain('| 05 | 0.1000 EUR | 37/37 | 0 | 0.2500 EUR | 37/37 | 4 |');
    expect(stdout).toContain('| final | — | 37/37 | — | — | 37/37 | — |');
    expect(stdout).toContain('| total | 0.3000 EUR | — | 0 | 0.7500 EUR | — | 10 |');
  }, 600_000);

  it('@F5.4 A finding note is ready to become a WingFoil bug or decision-log', async () => {
    // Given the maintainer selects a difference between arms in a scored campaign — M-Q1 of T3, where
    // one wingfoil repetition does not cancel orders
    const { root } = await aggregatedExecution();
    const before = snapshotTree(root);

    // When the maintainer exports it as a finding note
    const { code, stdout } = await benchScoreLike(root, [
      'finding',
      EXECUTION,
      '--scenario',
      'T3@1.0',
      '--metric',
      'M-Q1',
      '--arms',
      'baseline,wingfoil',
      '--as',
      'decision-log',
    ]);
    expect(code).toBe(0);

    // Then the note contains the campaign identity, the WingFoil commit, the scenario and version, the
    // runs involved, the metric values, and links to the run details
    const file = stdout.replace(/^finding: /, '').trim();
    const note = readFileSync(join(root, file), 'utf8');
    expect(note).toContain('- campaign: abcdef012345, execution 1, model fake-model');
    expect(note).toContain(WINGFOIL_COMMIT);
    expect(note).toMatch(/- T3@1\.0 \(sha256:/);
    expect(note).toContain('abcdef012345/1/runs/T3@1.0/wingfoil/fake-model/r2');
    expect(note).toContain('- final M-Q1: 1/1 (r1), 0/1 (r2); range 0/1–1/1');
    expect(note).toContain('`bench run show abcdef012345/1/runs/T3@1.0/baseline/fake-model/r1`');
    expect(note).toContain('## For WingFoil: decision-log');

    // And the note is written as a file in the benchmark repository
    expect(file).toMatch(/^findings\/[a-z0-9.+-]+\.md$/);
    expect(existsSync(join(root, file))).toBe(true);

    // And nothing is written to the WingFoil repository — nor anywhere but that one file: the command
    // is given no path to WingFoil, and the repository it runs in changes by the note alone
    const after = snapshotTree(root);
    expect(Object.keys(after).filter((path) => !(path in before))).toEqual([file]);
    expect(Object.fromEntries(Object.entries(after).filter(([path]) => path !== file))).toEqual(before);
  });

  it('@F5.5 The home groups the published executions by kind', async () => {
    // Given a scored execution with its entry in the site's catalogue (the fixture's, a reference campaign)
    const { root } = await siteExecution();

    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);

    // Then the home says that results are preliminary and that the benchmark is built by WingFoil's maintainer
    const home = readFileSync(join(root, 'site', 'index.html'), 'utf8');
    expect(home).toContain('preliminary');
    expect(home).toContain("built by WingFoil's maintainer");
    // And it lists the execution under its kind's heading, with its title, its end date, its agent and its arms
    expect(home).toContain('<h2>Reference campaigns</h2>');
    expect(home).toMatch(
      /<li><a href="abcdef012345\/1\/">the site fixture<\/a>, (ended \d{4}-\d{2}-\d{2}|end date not recorded) · fake 1\.0\.0 · baseline, wingfoil<\/li>/,
    );
  });

  it('@F5.5 An execution missing from the catalogue is not built', async () => {
    // Given a scored execution with no entry in the site's catalogue
    const { root } = await siteExecution();
    writeFileSync(join(root, 'site-content', 'catalog.yaml'), stringify({ executions: {} }));

    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);

    // Then the build is refused, naming the execution, and nothing is written to the site
    expect(built.code).toBe(1);
    expect(built.stderr).toContain('site-content/catalog.yaml: has no entry for abcdef012345/1');
    expect(existsSync(join(root, 'site'))).toBe(false);
  });

  it('@F5.5 A baseline-only execution says that no harness is compared', async () => {
    // Given a scored execution of the baseline arm alone
    const { root, executionDir } = await storedRun({ variant: STAND_INS[0], steps: [{}, CANCEL] });
    completeExecution(root, executionDir, ['TC']);
    const scored = await benchSite(root, 'score', EXECUTION, '--holdout', standInHoldout());
    expect(scored.code, scored.stderr).toBe(0);

    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);

    // Then its landing page says that no harness is compared, in place of the headline
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(page).toContain('Baseline only: no harness is compared in this execution.');
    expect(page).not.toContain('Harness, not model');
    expect(page).not.toContain('class="headline"');
  });

  it('@F5.5 The landing page answers the question at a glance', async () => {
    // Given a scored campaign — TC, TD and TF standing in for C, D and F, in two arms
    // When the site is built
    const page = await landing();

    // Then the landing page states that harnesses are compared, not models, and names the model
    expect(page).toContain('Harness, not model');
    expect(page).toContain('<strong>fake-model</strong>');

    // And it shows a headline sentence and one chart comparing the arms
    expect(page).toContain(
      '<p class="headline">Against the baseline, <strong>wingfoil</strong> is better in 0, worse in 0, the same ' +
        'in 3, within the variance in 0 and preliminary in 2 of 5 comparisons across categories C, D and F.</p>',
    );
    expect(page.match(/<svg /g)).toHaveLength(1);
    const chart = page.slice(page.indexOf('<svg '), page.indexOf('</svg>'));
    for (const arm of ['baseline', 'wingfoil']) expect(chart).toContain(`>${arm}<`);
    // a bar per arm for each of the three covered categories' scenarios, F's included
    expect(chart.match(/<rect class="bar/g)).toHaveLength(6);

    // And it shows one row per category, with the delta per arm
    for (const category of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) expect(rowOf(page, category)).not.toBe('');
    const d = rowOf(page, 'D');
    expect(d).toContain('M-Q1');
    expect(d).toContain('−100.0 pp');
  });

  it('@F5.5 Losses, ties and gaps are as visible as wins', async () => {
    // Given a campaign where the wingfoil arm loses in category D and wins in category F
    // When the site is built
    const page = await landing();
    const { files } = await siteBuilt();

    // Then category D shows the loss with the same prominence as the win in category F — one run a side, so both are
    // preliminary, in the same markup, their deltas telling them apart (REQ-RES-03 as amended in 1.49, task-129)
    const outcome = (row: string) =>
      /<span class="delta">[^<]*<\/span> <span class="outcome"[^>]*>[^<]*<\/span>/.exec(row)?.[0];
    expect(outcome(rowOf(page, 'D'))).toBe(
      '<span class="delta">−100.0 pp</span> <span class="outcome" data-outcome="preliminary">preliminary</span>',
    );
    expect(outcome(rowOf(page, 'F'))).toMatch(
      /^<span class="delta">\+[^<]*<\/span> <span class="outcome" data-outcome="preliminary">preliminary<\/span>$/,
    );
    // the same element and class, and no style that tells them apart
    expect(files['style.css']).toBeDefined();
    expect(files['style.css']).not.toMatch(/data-outcome|better|worse/);

    // And categories A, B and G are listed as "not covered in this campaign"
    for (const category of ['A', 'B', 'G']) {
      expect(rowOf(page, category)).toContain('not covered in this campaign');
    }
  });

  it('@F5.5 Preliminary results are labelled', async () => {
    // Given a category whose results come from a single repetition — every stand-in has one run per arm
    // When the site is built
    const page = await landing();
    const { files, holdout } = await siteBuilt();

    // Then that category carries a "preliminary" badge and shows "n = 1"
    for (const category of ['C', 'D', 'F']) {
      const row = rowOf(page, category);
      expect(row).toContain('<span class="badge">preliminary</span>');
      expect(row).toContain('n = 1');
    }

    // And results from hold-out additions are marked as such
    expect(rowOf(page, 'C')).toContain('<span class="holdout">hold-out</span> 1/2');
    // ... and only their counts are published: no hold-out test's name, nor where the hold-out lives
    for (const text of Object.values(files)) {
      expect(text).not.toContain(HOLDOUT_SECRET);
      expect(text).not.toContain(holdout);
    }

    // REQ-RES-03 as amended in 1.26 (task-082): a comparison is preliminary unless both sides have n ≥ 3 — here two
    // runs a side — and each harness arm's version is shown beside its values (T15)
    const two = await twoRunsASide();
    const twoLanding = two['abcdef012345/1/index.html'] ?? '';
    const c = two['abcdef012345/1/category-c.html'] ?? '';
    expect(rowOf(twoLanding, 'C')).not.toContain('<span class="badge">preliminary</span>');
    expect(rowOf(twoLanding, 'C')).toContain('n = 2');
    const preliminary =
      /data-outcome="preliminary">preliminary<\/span>|<span class="certainty">preliminary<\/span>/;
    expect(rowOf(twoLanding, 'C')).toMatch(preliminary);
    expect(c).not.toContain('within variance');
    expect(c).toMatch(preliminary);
    expect(twoLanding).toMatch(/within the variance in 0 and preliminary in [1-9]/);
    expect(twoLanding).toContain(
      '<th scope="col">wingfoil <span class="harness">wingfoil 0.2.2 · 12537b6</span></th>',
    );
    expect(c).toContain('<li>wingfoil <span class="harness">wingfoil 0.2.2 · 12537b6</span>: ');
    // on every line that carries one of its values — the metrics, each suite, the hold-out — and none for the baseline
    const label = 'wingfoil <span class="harness">wingfoil 0.2.2 · 12537b6</span>';
    expect(c.split(`<li>${label}: `).length - 1).toBe(c.split('<li>baseline: ').length - 1);
    expect(c).not.toContain('<li>baseline <span class="harness">');
    expect(twoLanding).toContain('>wingfoil (wingfoil 0.2.2 · 12537b6)</text>');
  }, 240_000);

  it('@F5.8 The method page explains how to read the results', async () => {
    // When the site is built
    const { files } = await siteBuilt();
    const method = files['abcdef012345/1/method.html'] ?? '';

    // Then the method page describes the arms, the controls, the run protocol, the approver policy, the
    // validity threats, the pins and the budget, in plain language
    for (const anchor of [
      'arms',
      'baseline-docs-control',
      'how-a-run-goes',
      'neutral-approver',
      'approver-decision',
      'validity-threats',
      'pins',
      'budget',
    ]) {
      expect(method, anchor).toContain(`id="${anchor}"`);
    }
    // ... the pins and the budget being this execution's own
    expect(method).toContain('<th scope="row">Approver policy</th><td>v1</td>');
    expect(method).toContain('<th scope="row">Budget ceiling</th><td>20 EUR</td>');
  });

  it('@F5.6 Publishing is explicit', async () => {
    // Given the site was built from a scored campaign
    const { root, bare } = await publishableSite();
    // When the maintainer does not request publishing — building again, and every other command it ran
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);

    // Then nothing is published: the remote holds no branch at all
    expect(execFileSync('git', ['for-each-ref'], { cwd: bare, encoding: 'utf8' })).toBe('');
  }, 120_000);

  it('@F5.6 Publishing deploys exactly the built site', async () => {
    // Given the site was built from a scored campaign
    const { root, bare, executionDir } = await publishableSite();
    // When the maintainer requests publishing — the repository public, as the probe says
    const published = await benchPublish(root, probeSaying(true), 'site', 'publish');
    expect(published.code, published.stderr).toBe(0);

    // Then the built site is deployed to GitHub Pages: gh-pages holds exactly site/
    const files = execFileSync('git', ['ls-tree', '-r', '--name-only', 'gh-pages'], {
      cwd: bare,
      encoding: 'utf8',
    })
      .trim()
      .split('\n');
    expect(files).toEqual(Object.keys(snapshotTree(join(root, 'site'))).sort());
    const landing = execFileSync('git', ['show', 'gh-pages:abcdef012345/1/index.html'], {
      cwd: bare,
      encoding: 'utf8',
    });
    expect(landing).toBe(readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8'));

    // And the published pages show the same numbers as the results store for that campaign: TD's M-Q1
    const aggregate = JSON.parse(readFileSync(join(executionDir, 'aggregate.json'), 'utf8')) as {
      groups: {
        scenario: string;
        arm: string;
        metrics: { m_q1: { final: { m_q1: { values: { passed: number; total: number }[] } } } };
      }[];
    };
    for (const arm of ['baseline', 'wingfoil']) {
      const group = aggregate.groups.find((g) => g.scenario === 'TD' && g.arm === arm);
      const tally = group?.metrics.m_q1.final.m_q1.values[0];
      const share = `${(((tally?.passed ?? 0) / (tally?.total ?? 1)) * 100).toFixed(1)}%`;
      expect(rowOf(landing, 'D'), arm).toContain(`<span class="metric">M-Q1</span> ${share}`);
    }
  }, 120_000);

  it('@F5.1 Dry runs never enter campaign results', async () => {
    // Given dry runs and campaign runs of S1 exist — T3 standing in for S1
    const campaign = await scoredCampaign();
    await storedRun({ steps: [{}, CANCEL], into: { root: campaign.root, execution: 'dry-runs/1' } });
    expect((await benchScore(campaign.root, 'dry-runs/1')).code).toBe(0);

    // When the campaign's results are aggregated
    expect((await benchScore(campaign.root, EXECUTION)).code).toBe(0);

    // Then only campaign runs are included
    const text = readFileSync(join(campaign.executionDir, 'aggregate.json'), 'utf8');
    expect(text).not.toContain('dry-runs');
    expect(
      valuesIn(JSON.parse(text)).every((value) =>
        value.runs.every((run) => run.startsWith('abcdef012345/1/')),
      ),
    ).toBe(true);
    // And a dry run is never aggregated on its own either (REQ-RES-01)
    expect(existsSync(join(campaign.root, 'results', 'dry-runs', '1', 'aggregate.json'))).toBe(false);
  });
});

describe("the maintainer's judgements (REQ-SCO-06 as amended in 1.49, task-128)", () => {
  /** The site fixture's execution, its first run given a v2 content check scored at two steps (one pass, one fail). */
  async function judgedExecution(judgements: (run: string) => unknown[]) {
    const { root, executionDir } = await siteExecution();
    const runs = join(executionDir, 'runs');
    const scenarioDir = readdirSync(runs).sort()[0] as string;
    const run = `runs/${scenarioDir}/baseline/fake-model/r1`;
    const scoreFile = join(executionDir, run, 'score.json');
    const score = JSON.parse(readFileSync(scoreFile, 'utf8')) as { checks?: unknown[] };
    score.checks = [
      ...(score.checks ?? []),
      {
        id: 'd3-revision',
        kind: 'content',
        match: 'words',
        steps: [
          { n: 1, passed: true, where: { file: 'NOTES.md' } },
          { n: 2, passed: false },
        ],
      },
    ];
    writeFileSync(scoreFile, JSON.stringify(score));
    writeFileSync(join(executionDir, 'judgements.json'), JSON.stringify({ judgements: judgements(run) }));
    return { root, run };
  }
  type Entries = (run: string) => unknown[];

  it("@F4.7 The maintainer's judgement is shown beside a content check's verdict", async () => {
    // Given judgements.json holds the maintainer's judgement of a v2 content check at a step of a run
    const entries: Entries = (run) => [
      { run, check: 'd3-revision', step: 1, verdict: 'pass' },
      { run, check: 'd3-revision', step: 2, verdict: 'pass', note: 'D3 recorded as "superseded"' },
    ];
    const { root, run } = await judgedExecution(entries);

    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);

    // Then the execution's judgements page shows the automatic verdict and the judgement together
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'judgements.html'), 'utf8');
    expect(page).toContain(
      `<tr><td>${run}</td><td>d3-revision</td><td>1</td><td>pass</td><td>pass</td><td>agree</td><td></td></tr>`,
    );
    expect(page).toContain(
      `<tr class="disagreement"><td>${run}</td><td>d3-revision</td><td>2</td><td>fail</td><td>pass</td>` +
        '<td>disagree</td><td>D3 recorded as &quot;superseded&quot;</td></tr>',
    );
    // And the execution's landing page counts the disagreements
    const landingPage = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(landingPage).toContain(
      '<a href="judgements.html">2 judgements, 1 disagreement with the automatic verdict</a>',
    );
  });

  it('refuses a judgement of no v2 check, of a step not scored, of no run, or a repeated one', async () => {
    const entries: Entries = (run) => [
      { run, check: 'd3-revision', step: 1, verdict: 'pass' },
      { run, check: 'd3-revision', step: 1, verdict: 'fail' },
      { run, check: 'd3-revision', step: 3, verdict: 'fail' },
      { run, check: 'r1', step: 1, verdict: 'fail' },
      { run: 'runs/nowhere', check: 'd3-revision', step: 1, verdict: 'fail' },
    ];
    const { root } = await judgedExecution(entries);
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code).toBe(1);
    const at = 'results/abcdef012345/1/judgements.json.judgements';
    for (const line of [
      `${at}[1]: repeats the key of an earlier judgement`,
      `${at}[2].step: the check scored no step 3 of the run`,
      `${at}[3].check: 'r1' is no v2 content check of the run`,
      `${at}[4].run: 'runs/nowhere' is no run of the execution`,
    ])
      expect(built.stderr).toContain(line);
    expect(existsSync(join(root, 'site'))).toBe(false);
  });
});

describe('the cost by component (REQ-RES-02 as amended in 1.65, dl-033, task-184)', () => {
  it("@F4.3 The cost by component is shown on the execution's site", async () => {
    // Given an execution whose cost by component is written
    const { root } = await siteExecution();
    const written = await benchSite(root, 'cost-components', EXECUTION);
    expect(written.code, written.stderr).toBe(0);

    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);

    // Then the landing page links the cost-by-component page
    const landing = readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8');
    expect(landing).toMatch(
      /<a href="cost-components\.html">\d+ comparisons? by component; \d+ of \d+ steps attributed/,
    );
    // And the page shows each arm's difference by component, base apart from specific, and the steps attributed
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'cost-components.html'), 'utf8');
    for (const component of ['fixed-context', 'exploration', 'the-work', 'gates-and-approvals', 'recovery']) {
      expect(page).toContain(component);
    }
    expect(page).toContain('base components, summed');
    expect(page).toContain('specific components, summed');
    expect(page).toMatch(/\d+ of \d+ steps were attributed from transcripts/);
    // And the per-step cache figures, the rules share told apart only where the records tell it
    expect(page).toContain('Prompt cache by step');
    expect(page).toContain('Cache hit rate');
    expect(page).toContain('rules_share is null');
    // And the method page says how the figures are made: an apportionment, with what no record places left unattributed
    const method = readFileSync(join(root, 'site', 'abcdef012345', '1', 'method.html'), 'utf8');
    expect(method).toContain('id="cost-by-component"');
    expect(method).toContain('an apportionment, not a list price');
    expect(method).toContain('<em>unattributed</em>');
    // And it cites imec's broken-cache build at grade B, with its source and the re-read date
    expect(method).toContain('29.84%');
    expect(method).toContain('Grade B');
    expect(method).toContain('https://aistack.imec-int.com/blog/harness-cost');
    expect(method).toContain('re-read at its origin on 2026-12-01');
  });

  it('shows no such page for an execution whose cost by component was never written', async () => {
    const { root } = await siteExecution();
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    expect(existsSync(join(root, 'site', 'abcdef012345', '1', 'cost-components.html'))).toBe(false);
    expect(readFileSync(join(root, 'site', 'abcdef012345', '1', 'index.html'), 'utf8')).not.toContain(
      'cost-components.html',
    );
    // And its method page is unchanged: the statement belongs to an execution that has the file
    expect(readFileSync(join(root, 'site', 'abcdef012345', '1', 'method.html'), 'utf8')).not.toContain(
      'id="cost-by-component"',
    );
  });
});

describe('the variance rule on every page (REQ-RES-03 as amended in 1.49, task-129)', () => {
  /** A landing page of category C, where wingfoil's M-Q1 against the baseline's is `arm` against `base`. */
  function page(base: readonly number[], arm: readonly number[]): string {
    const runs = (side: string, values: readonly number[]) => ({
      runs: values.map((_, i) => `${side}${i}`),
      values: [...values],
    });
    const result = compare('higher', runs('b', base), runs('w', arm));
    const comparison = { category: 'C', metric: 'M-Q1' as const, arm: 'wingfoil', ...result };
    const [q1] = CATEGORY_MAP.C;
    const scenario = { id: 'S1', version: '1.0', primary: 'C' as const, secondary: [], hash: 'sha256:s1' };
    const model = {
      campaign: 'abcdef012345',
      execution: 1,
      model: 'm',
      arms: ['baseline', 'wingfoil'],
      runs: base.length + arm.length,
      sliceRuns: 0,
      records: [],
      categories: [
        {
          category: 'C',
          secondary: [],
          scenarios: [
            {
              scenario,
              groups: [],
              metrics: [
                {
                  entry: q1,
                  values: [
                    { arm: 'baseline', summary: result.baseline },
                    { arm: 'wingfoil', summary: result.other, comparison },
                  ],
                },
              ],
            },
          ],
        },
      ],
      comparisons: [comparison],
      slices: [],
    } as unknown as SiteModel;
    return landingPage(model);
  }
  const outcome = (html: string) => /<span class="outcome"[^>]*>[^<]*<\/span>/.exec(html)?.[0];
  const headline = (html: string) => /<p class="headline">(.*?)<\/p>/.exec(html)?.[1];

  it('@F5.5 A difference is marked only beyond the variance', () => {
    // Given two arms with three runs a side whose ranges overlap
    // When the site is built
    const within = page([0.5, 0.6, 0.7], [0.6, 0.7, 0.8]);
    // Then the comparison shows the delta and "within the variance", with no symbol, and the headline counts it so
    expect(within).toContain('<span class="delta">+10.0 pp</span>');
    expect(outcome(within)).toBe(
      '<span class="outcome" data-outcome="within the variance">within the variance</span>',
    );
    expect(headline(within)).toBe(
      'Against the baseline, <strong>wingfoil</strong> is better in 0, worse in 0, the same in 0, within the ' +
        'variance in 1 and preliminary in 0 of 1 comparison across category C.',
    );

    // Given a side with fewer than three runs
    const preliminary = page([0.5, 0.6], [0.8, 0.9, 1]);
    // Then the comparison shows the delta and "preliminary", with no symbol, and the headline counts it apart
    expect(outcome(preliminary)).toBe('<span class="outcome" data-outcome="preliminary">preliminary</span>');
    expect(headline(preliminary)).toContain('within the variance in 0 and preliminary in 1 of 1 comparison');

    // Given equal means
    // Then the comparison shows "the same"
    expect(outcome(page([0.5, 0.6, 0.7], [0.7, 0.6, 0.5]))).toBe(
      '<span class="outcome" data-outcome="same">= same</span>',
    );

    // And a difference beyond the variance is marked ▲ or ▼, in the same markup
    expect(outcome(page([0.1, 0.2, 0.3], [0.8, 0.9, 1]))).toBe(
      '<span class="outcome" data-outcome="better">▲ better</span>',
    );
    expect(outcome(page([0.8, 0.9, 1], [0.1, 0.2, 0.3]))).toBe(
      '<span class="outcome" data-outcome="worse">▼ worse</span>',
    );

    // And the parity page reads its quality comparisons by the same rule
    const parity = (weak: readonly number[]) =>
      parityPage(
        'T',
        paritySection(
          [
            ...parityRuns('baseline', 'strong', [1, 1, 1]),
            ...parityRuns('baseline', 'weak', [1, 1, 1]),
            ...parityRuns('wingfoil', 'weak', weak),
          ],
          'strong',
        ) as ParitySection,
      );
    expect(parity([0.9, 1, 1])).toContain('<span class="verdict">within the variance</span>');
    expect(parity([0.1, 0.2, 0.3])).toContain('<span class="verdict">worse</span>');
    expect(parity([1, 1, 1])).toContain('<span class="verdict">same (within variance)</span>');
  });
});

/** Three runs of an arm on a model for the parity page, each with its final M-Q1. */
function parityRuns(arm: string, model: string, mQ1s: readonly number[]): ParityRun[] {
  return mQ1s.map((mQ1, r) => ({
    name: `abcdef012345/1/runs/S1@1.0/${arm}/${model}/r${r + 1}`,
    scenario: 'S1',
    version: '1.0',
    arm,
    model,
    harness: arm === 'wingfoil',
    mQ1,
    holdout: 1,
    costEur: model === 'weak' ? 0.1 : 0.5,
    wallTimeMs: 300_000,
    tokens: { input: 1000, output: 600, cacheCreation: 2000, cacheRead: 30000 },
  }));
}

describe("the finding's template (REQ-RES-05 as amended in 1.49, task-130)", () => {
  /** A finding of `arms` on the fixture's execution, its campaign pinning WingFoil `version`. */
  async function finding(version: string, arms: string, edit?: (executionDir: string) => void) {
    const { root, executionDir } = await aggregatedExecution();
    const pins = join(executionDir, 'campaign.yaml');
    writeFileSync(
      pins,
      `${readFileSync(pins, 'utf8')}harnesses:\n  wingfoil: { tool: wingfoil, version: ${version} }\n`,
    );
    edit?.(executionDir);
    const { code, stdout } = await benchScoreLike(root, [
      'finding',
      EXECUTION,
      '--scenario',
      'T3@1.0',
      '--metric',
      'M-Q1',
      '--arms',
      arms,
      '--as',
      'bug',
    ]);
    expect(code, stdout).toBe(0);
    const note = readFileSync(join(root, stdout.replace(/^finding: /, '').trim()), 'utf8');
    return note.slice(note.indexOf('## For WingFoil: bug'));
  }

  it('@F5.4 A finding cites the template of the WingFoil the campaign pinned', async () => {
    // Given an execution whose campaign pins WingFoil v0.3.1 — When a finding is exported
    // Then its WingFoil section cites v0.3.1's template, with the commit its runs recorded, not a constant
    const pinned = await finding('v0.3.1', 'baseline,wingfoil');
    expect(pinned).toContain(`whose template is that of WingFoil v0.3.1 (${WINGFOIL_COMMIT.slice(0, 8)}):`);
    expect(pinned).not.toContain('v0.3.0');

    // Given a note whose arms ran two WingFoil versions, as in a bridge — the baseline's run made to record v0.2.2
    const bridge = await finding('v0.3.1', 'baseline,wingfoil', (executionDir) => {
      const file = join(executionDir, 'runs', 'T3@1.0', 'baseline', 'fake-model', 'r1', 'run.json');
      const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const harness = {
        tool: 'wingfoil',
        version: 'v0.2.2',
        commit: '12537b627ce0517222da762e8fa90997a1208a4b',
      };
      writeFileSync(file, JSON.stringify({ ...record, harness }));
    });
    // Then each arm's template is named
    expect(bridge).toContain(
      `whose template is that of the WingFoil each arm ran (baseline: v0.2.2 (12537b62); wingfoil: v0.3.1 (${WINGFOIL_COMMIT.slice(0, 8)})):`,
    );

    // Given a note of arms none of which ran WingFoil — Then its WingFoil section names no template
    const none = await finding('v0.3.1', 'baseline');
    expect(none).toContain('creates: the front matter');
    expect(none).not.toContain('whose template');
  });
});

describe('results.feature, the review loop (task-150, F4.9)', { timeout: 120_000 }, () => {
  const REVIEW = '# Review\n\nRead the change & report <findings> as JSON.\n';
  const FIX = '# Fix\n\nFix exactly the findings above, then commit.\n';
  const RUN_PAGE = 'abcdef012345/1/runs/TC@1.0/baseline/fake-model/r1/index.html';

  /**
   * The site fixture's execution with a review loop pinned: TC's baseline run closed `clean` at round 2 and its
   * wingfoil run `not clean at 5`, both reviewed by `reviewer`; re-aggregated, then built. `prompt` replaces the review
   * prompt on disk after its SHA-256 was pinned.
   */
  async function loopSite(
    options: {
      reviewer?: string;
      prompt?: string | null;
      committed?: boolean;
      slice?: boolean;
      noLoop?: boolean;
    } = {},
  ) {
    const { root, executionDir } = await siteExecution();
    mkdirSync(join(root, 'review'), { recursive: true });
    writeFileSync(join(root, 'review', 'prompt.md'), REVIEW);
    writeFileSync(join(root, 'review', 'fixer-prompt.md'), FIX);
    const pins = {
      agent: { name: 'claude-code', version: '2.1.0' },
      model: options.reviewer ?? 'fake-model',
      effort: 'high',
      prompt: { file: 'review/prompt.md', sha256: sha256Of(join(root, 'review', 'prompt.md')) },
      fixer_prompt: {
        file: 'review/fixer-prompt.md',
        sha256: sha256Of(join(root, 'review', 'fixer-prompt.md')),
      },
      max_rounds: 5,
      caps: { session_time_s: 600, session_tokens: 1000000, session_cost_eur: 2, fixer_interventions: 5 },
    };
    appendFileSync(join(executionDir, 'campaign.yaml'), stringify({ review_loop: pins }));
    if (options.committed === true) {
      // The repository's history holds the pinned prompts before the working tree changes them.
      gitIn(root, 'init', '--quiet');
      gitIn(root, 'config', 'user.name', 'Fixture Maintainer');
      gitIn(root, 'config', 'user.email', 'maintainer@example.test');
      gitIn(root, 'add', 'review');
      gitIn(root, 'commit', '--quiet', '-m', 'the review prompts');
    }
    if (options.prompt === null) rmSync(join(root, 'review', 'prompt.md'));
    else if (options.prompt !== undefined) writeFileSync(join(root, 'review', 'prompt.md'), options.prompt);
    const run = (arm: string) => join(executionDir, 'runs', 'TC@1.0', arm, 'fake-model', 'r1');
    writeReviewLoop(run('baseline'), {
      outcome: 'clean',
      model: pins.model,
      rounds: [
        {
          findings: [
            loopFinding('blocker', 'src/orders.ts', 12, 'Cancelling skips <the> refund'),
            loopFinding('should-fix', 'src/orders.ts', null, 'No test for a paid order'),
          ],
          fix: { patch: patchChanging('src/orders.ts', 10, 14) },
        },
        { findings: [loopFinding('nit', 'README.md', 3, 'A typo in the usage')] },
      ],
    });
    writeReviewLoop(
      run('wingfoil'),
      options.noLoop === true
        ? { outcome: 'no loop', reason: 'failed', model: pins.model }
        : { ...notCleanAt5(), model: pins.model },
    );
    if (options.slice === true) {
      // TC's baseline run again, as a run of another model: a slice (T14), with a loop that closed in round 1.
      const slice = join(executionDir, 'runs', 'TC@1.0', 'baseline', 'other-model', 'r1');
      cpSync(run('baseline'), slice, { recursive: true });
      rmSync(join(slice, 'review'), { recursive: true });
      const file = join(slice, 'run.json');
      const record = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, JSON.stringify({ ...record, model: 'other-model' }));
      writeReviewLoop(slice, { outcome: 'clean', model: pins.model, rounds: [{ findings: [] }] });
    }
    const aggregate = aggregateExecution(executionDir);
    if (!aggregate.ok) throw new Error(JSON.stringify(aggregate.issues));
    writeAggregate(executionDir, aggregate.value);
    const build = await benchSite(root, 'site', 'build', EXECUTION);
    const files = existsSync(join(root, 'site')) ? snapshotTree(join(root, 'site')) : {};
    const text = Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [path, Buffer.from(bytes, 'base64').toString('utf8')]),
    );
    return { build, files: text };
  }

  let built: ReturnType<typeof loopSite> | undefined;
  const site = () => (built ??= loopSite());

  it('@F4.9 The method page states the review loop', async () => {
    // When the site is built for an execution whose campaign pins a review loop
    const { build, files } = await site();
    expect(build.code, build.stderr).toBe(0);
    const method = files['abcdef012345/1/method.html'] ?? '';
    const section = method.slice(method.indexOf('id="review-loop"'));
    expect(method).toContain('id="review-loop"');

    // Then the method page names the reviewer, its model and effort, quotes its prompt with its SHA-256
    expect(section).toContain('<th scope="row">Reviewer</th><td>claude-code 2.1.0</td>');
    expect(section).toContain('<th scope="row">Reviewer model</th><td>fake-model, effort high</td>');
    expect(section).toContain('Read the change &amp; report &lt;findings&gt; as JSON.');
    expect(section).toContain(createHash('sha256').update(REVIEW).digest('hex'));
    expect(section).toContain('Fix exactly the findings above, then commit.');
    expect(section).toContain(createHash('sha256').update(FIX).digest('hex'));

    // And states the closing rule, the round cap and what the reviewer's copy lacks
    expect(section).toContain('a round with nits only, or no finding, closes the loop as clean');
    expect(section).toContain('<th scope="row">Round cap</th><td>5 rounds</td>');
    expect(section).toContain('every path the setup added');
    expect(section).toContain('the run’s history');
    // ... and what the loops cost, apart from the runs: 0.04 EUR for the baseline's, 0.13 EUR for wingfoil's
    expect(section).toContain('2 review loops cost 0.1700 EUR in all, apart from the runs’ cost.');
  });

  it("@F4.9 A run's page shows its rounds", async () => {
    // When the site is built for a run whose loop closed at round 2
    const { build, files } = await site();
    expect(build.code, build.stderr).toBe(0);
    const page = files[RUN_PAGE] ?? '';

    // Then the run's page lists both rounds, each finding's severity, file, line and title, and the outcome "clean"
    expect(page).toContain('<h2 id="round-1">Round 1</h2>');
    expect(page).toContain('<h2 id="round-2">Round 2</h2>');
    expect(page).toContain(
      '<li><span class="severity">blocker</span> <code>src/orders.ts:12</code> Cancelling skips &lt;the&gt; refund</li>',
    );
    expect(page).toContain(
      '<li><span class="severity">should-fix</span> <code>src/orders.ts</code> No test for a paid order</li>',
    );
    expect(page).toContain(
      '<li><span class="severity">nit</span> <code>README.md:3</code> A typo in the usage</li>',
    );
    expect(page).toContain('<p id="outcome">Outcome: <strong>clean</strong> at round 2.</p>');
    // ... the stylesheet reached from the run's depth, and the way back to the execution
    expect(page).toContain('href="../../../../../../../style.css"');
    expect(page).toContain('href="../../../../../category-c.html"');
  });

  it("shows M-V1 to M-V3 per arm on the category page, the reviewer's model marked (T16), and links each loop's page", async () => {
    const { build, files } = await site();
    expect(build.code, build.stderr).toBe(0);
    const category = files['abcdef012345/1/category-c.html'] ?? '';
    const block = category.slice(category.indexOf('id="review-loop-TC@1.0"'));
    expect(category).toContain('id="review-loop-TC@1.0"');
    expect(block).toContain('M-V1: rounds to clean');
    expect(block).toContain('M-V2: fix-induced findings');
    expect(block).toContain('M-V3: cost of the review loop');
    // M-V3 is the loop's M-K1 and M-K2: the baseline's three sessions, two reviews and a fix
    expect(block).toContain(
      'tokens 300 in, 60 out, 0 cache written, 30 cache read; 4 s, 8 turns, 0 interventions',
    );
    expect(block).toContain('reviewed by fake-model, the runs’ own model (T16)');
    // A side with a loop not clean is not compared on M-V1, and says why.
    expect(block).toContain('not compared: wingfoil has 1 loop not clean at 5');
    expect(category).toContain('<a href="runs/TC@1.0/baseline/fake-model/r1/index.html">review loop</a>');
    // A run with no loop record has no page.
    expect(Object.keys(files).filter((path) => path.includes('/runs/'))).toEqual([
      RUN_PAGE,
      'abcdef012345/1/runs/TC@1.0/wingfoil/fake-model/r1/index.html',
    ]);
  });

  it('marks another reviewer model, and refuses a prompt changed since its pin, naming the file', async () => {
    const other = await loopSite({ reviewer: 'reviewer-model' });
    expect(other.build.code, other.build.stderr).toBe(0);
    expect(other.files['abcdef012345/1/category-c.html']).toContain(
      'reviewed by reviewer-model, another model than the runs’ (T16)',
    );

    const changed = await loopSite({ prompt: '# Review\n\nAnother prompt.\n' });
    expect(changed.build.code).toBe(1);
    expect(changed.build.stderr).toContain('review/prompt.md');
    expect(changed.build.stderr).toContain('differs from the SHA-256 the campaign pinned');
  });

  it('says no loop ran for an arm whose runs all recorded no loop, and names a prompt missing from the tree', async () => {
    const { build, files } = await loopSite({ noLoop: true });
    expect(build.code, build.stderr).toBe(0);
    const category = files['abcdef012345/1/category-c.html'] ?? '';
    const block = category.slice(category.indexOf('id="review-loop-TC@1.0"'));
    const v3 = block.slice(block.indexOf('M-V3:'));
    const wingfoil = v3.slice(v3.indexOf('<li>wingfoil'), v3.indexOf('</li>', v3.indexOf('<li>wingfoil')));
    expect(wingfoil).toContain('<div class="value detail">no loop ran</div>');
    expect(wingfoil).not.toContain('tokens 0 in');

    const missing = await loopSite({ prompt: null });
    expect(missing.build.code).toBe(1);
    expect(missing.build.stderr).toContain('review/prompt.md');
    expect(missing.build.stderr).toContain(
      'not found in the working tree, and no commit of the repository holds',
    );
  });

  it('quotes a prompt the working tree has since changed from the commit that holds its pin', async () => {
    const later = await loopSite({ committed: true, prompt: '# Review\n\nA later prompt.\n' });
    expect(later.build.code, later.build.stderr).toBe(0);
    const method = later.files['abcdef012345/1/method.html'] ?? '';
    expect(method).toContain('Read the change &amp; report &lt;findings&gt; as JSON.');
    expect(method).not.toContain('A later prompt.');
  });

  it("shows a slice's loop apart, marked against the slice's model, with its run's page", async () => {
    const { build, files } = await loopSite({ slice: true });
    expect(build.code, build.stderr).toBe(0);
    const category = files['abcdef012345/1/category-c.html'] ?? '';
    const slices = category.slice(category.indexOf('Other models (slices)'));
    expect(slices).toContain('review loop: M-V1 median 1 (n = 1), M-V2 undefined, M-V3 0.0100 EUR (n = 1)');
    expect(slices).toContain('reviewed by fake-model, another model than the runs’ (T16)');
    expect(slices).toContain('<a href="runs/TC@1.0/baseline/other-model/r1/index.html">r1</a>');
    // The slice's run is in no category's comparisons: its page leads back to the landing page.
    const page = files['abcdef012345/1/runs/TC@1.0/baseline/other-model/r1/index.html'] ?? '';
    expect(page).toContain('href="../../../../../index.html"');
    expect(page).toContain('<p id="outcome">Outcome: <strong>clean</strong> at round 1.</p>');
  });
});

describe(
  'results.feature, repetition campaigns joined (dl-040, task-174, F5.5)',
  { timeout: 120_000 },
  () => {
    const REPETITIONS = ['abcdef012346/1', 'abcdef012347/1'] as const;
    const effort = 'agent:\n  name: fake\n  version: 1.0.0\n  effort:\n    fake-model: medium\n';

    /** The pins a repetition campaign's file records for the key: the model, the effort, the baseline's digest. */
    const pins = (digest: string) =>
      `models:\n  default: fake-model\ncurrency:\n  usd_to_eur: 0.5\n${effort}arm_digests:\n  baseline: ${digest}\n`;

    /**
     * The reference execution of TC's baseline and wingfoil arms (the site fixture's campaign, its pins added) and two
     * repetition campaigns of the same key, each scored on its own; the second one's baseline digest is `secondDigest`
     * (the reference's own when it is `undefined`).
     */
    async function campaigns(secondDigest?: string) {
      const base = await storedRun({ variant: STAND_INS[0], steps: [{}, CANCEL] });
      const { root, executionDir } = base;
      completeExecution(root, executionDir, ['TC']);
      const digest = armDigest(root, 'baseline').slice(0, 12);
      const campaign = readFileSync(join(executionDir, 'campaign.yaml'), 'utf8')
        .replace('agent:\n  name: fake\n  version: 1.0.0\n', effort)
        .concat(`arm_digests: { baseline: ${digest}, wingfoil: ${digest} }\n`);
      writeFileSync(join(executionDir, 'campaign.yaml'), campaign);
      const holdout = standInHoldout();
      const digests = [digest, secondDigest ?? digest];
      for (const [index, execution] of REPETITIONS.entries()) {
        const repetition = await storedRun({
          variant: STAND_INS[0],
          steps: [{}, CANCEL],
          into: { root, execution },
        });
        writeFileSync(join(repetition.executionDir, 'campaign.yaml'), pins(digests[index] as string));
        // The manual and arm the run recorded are the repository's, as completeExecution records them.
        const runFile = join(repetition.runDir, 'run.json');
        const record = JSON.parse(readFileSync(runFile, 'utf8')) as Record<string, unknown>;
        record.manual = {
          ...(record.manual as Record<string, unknown>),
          sha256: sha256Of(join(root, 'arms', 'baseline', 'manual.md')),
        };
        record.arm_digest = armDigest(root, 'baseline');
        writeFileSync(runFile, JSON.stringify(record));
        const scored = await benchSite(root, 'score', execution, '--holdout', holdout);
        expect(scored.code, scored.stderr).toBe(0);
      }
      return { root, holdout };
    }

    const joined = REPETITIONS.flatMap((execution) => ['--join', execution]);

    it('@F5.5 A joined group shows its n and loses the label at 3', async () => {
      // Given the reference campaign's run of one key and two repetition campaigns of the same key
      const { root, holdout } = await campaigns();
      // When the reference execution is aggregated with them and the site is built
      const scored = await benchSite(root, 'score', EXECUTION, '--holdout', holdout, ...joined);
      expect(scored.code, scored.stderr).toBe(0);
      const built = await benchSite(root, 'site', 'build', EXECUTION);
      expect(built.code, built.stderr).toBe(0);
      // Then the page shows n = 3 for the group, without the preliminary badge, and lists the three runs
      const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-c.html'), 'utf8');
      const baseline = page.slice(page.indexOf('TC@1.0'), page.indexOf('wingfoil', page.indexOf('TC@1.0')));
      expect(baseline).toContain('n = 3');
      expect(baseline).not.toContain('preliminary');
      for (const execution of ['abcdef012345/1', ...REPETITIONS]) {
        expect(page).toContain(`${execution}/runs/TC@1.0/baseline/fake-model/r1`);
      }
    });

    it("@F5.5 Each group's page reports the runs that kept every check beside the mean", async () => {
      // Given a group of three runs where one check fails once (its aggregate, as `bench score --join` writes it)
      const { root, executionDir } = await siteExecution();
      const file = join(executionDir, 'aggregate.json');
      const aggregate = JSON.parse(readFileSync(file, 'utf8')) as {
        groups: { scenario: string; arm: string; metrics: Record<string, unknown> }[];
      };
      for (const group of aggregate.groups) {
        group.metrics.pass_k = {
          checks: [
            { id: 'keep', step: 1, all_passed: true },
            { id: 'flaky', step: 1, all_passed: false },
          ],
          runs_all_checks: { passed: 2, total: 3 },
        };
      }
      writeFileSync(file, JSON.stringify(aggregate));
      // When the site is built
      const built = await benchSite(root, 'site', 'build', EXECUTION);
      expect(built.code, built.stderr).toBe(0);
      // Then the scenario's section reports two of three runs passing every check, and the check not passed in every run
      const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-c.html'), 'utf8');
      expect(page).toContain('Runs that passed every check (pass^k)');
      expect(page).toContain('2/3 runs passed every check; not passed in every run: flaky (step 1)');
    });

    it('@F5.5 A run that lacks a pin its key needs is refused, never joined', async () => {
      // Given a repetition campaign whose campaign file records no arm digest for the arm
      const { root, holdout } = await campaigns();
      const second = join(root, 'results', 'abcdef012347', '1', 'campaign.yaml');
      writeFileSync(second, `models:\n  default: fake-model\ncurrency:\n  usd_to_eur: 0.5\n${effort}`);
      // When the reference execution is aggregated with it
      const scored = await benchSite(root, 'score', EXECUTION, '--holdout', holdout, ...joined);
      // Then nothing is aggregated and the run and the missing pin are named
      expect(scored.code).toBe(1);
      expect(scored.stderr).toContain('abcdef012347/1/runs/TC@1.0/baseline/fake-model/r1');
      expect(scored.stderr).toContain('arm_digests.baseline');
      expect(existsSync(join(root, 'results', 'abcdef012345', '1', 'aggregate.json'))).toBe(false);
    });

    it('@F5.5 A run of another key is not joined', async () => {
      // Given a repetition campaign whose arm digest differs from the reference campaign's
      const { root, holdout } = await campaigns('0123456789ab');
      // When the reference execution is aggregated with the repetition campaigns
      const scored = await benchSite(root, 'score', EXECUTION, '--holdout', holdout, ...joined);
      expect(scored.code, scored.stderr).toBe(0);
      const aggregate = JSON.parse(
        readFileSync(join(root, 'results', 'abcdef012345', '1', 'aggregate.json'), 'utf8'),
      ) as { groups: { arm: string; n: number }[] };
      // Then that run is a group of its own (its digest sorts first), and the others read n = 2
      expect(aggregate.groups.filter((group) => group.arm === 'baseline').map((group) => group.n)).toEqual([
        1, 2,
      ]);
    });
  },
);

describe("results.feature, S7's metrics on D's page (task-198, requirements 1.70)", () => {
  it("@F6.7 D's page shows M-D1, M-D2 and the regression rates for the scenario that declares them", async () => {
    // Given an execution whose scenario of category D declares defects, non-defects and a shipped suite (TD's groups
    // given S7's metrics as `bench score` aggregates them)
    const { root, executionDir } = await siteExecution();
    const file = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(file, 'utf8')) as {
      groups: { scenario: string; runs: string[]; metrics: Record<string, unknown> }[];
    };
    for (const group of aggregate.groups.filter((candidate) => candidate.scenario === 'TD')) {
      const value = <T>(values: T[]) => ({
        n: values.length,
        runs: values.length === 0 ? [] : group.runs,
        values,
      });
      group.metrics.m_d1 = { share: value([{ passed: 1, total: 2 }]), not_reached: [] };
      group.metrics.m_d2 = { share: value([{ passed: 1, total: 1 }]), not_reached: [] };
      group.metrics.regression = {
        steps: [
          { step: 2, hidden: value([0.3333]), shipped: value([0]), not_comparable: [] },
          { step: 3, hidden: value([]), shipped: value([]), not_comparable: group.runs },
        ],
        zero_regression: { passed: 0, total: 1 },
        zero_regression_shipped: { passed: 1, total: 1 },
        shipped_changed: value([1]),
      };
    }
    writeFileSync(file, JSON.stringify(aggregate));
    // When the site is built
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    // Then D's page shows M-D1, M-D2 and the hidden and shipped regression rates per step and per arm, each with n
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-d.html'), 'utf8');
    expect(page).toContain('M-D1: the defects fixed');
    expect(page).toContain('M-D2: the non-defects left unchanged');
    expect(page).toContain('1/2 (n = 1)');
    expect(page).toContain('1/1 (n = 1)');
    expect(page).toContain('The regression rate per step');
    expect(page).toContain('step 2: hidden 0.3333 (n = 1), shipped 0 (n = 1)');
    expect(page).toContain('step 3: not comparable (r1 did not reach it)');
    // And the zero-regression counts beside them, and no EvoScore-like score
    expect(page).toContain('zero regression in 0/1 runs (hidden tests) and 1/1 runs (shipped tests)');
    expect(page).not.toMatch(/evoscore/i);
    // And the page of another scenario shows no M-D1 and no M-D2
    const other = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-c.html'), 'utf8');
    expect(other).not.toContain('M-D1');
    expect(other).not.toContain('M-D2');
  });
});

describe("results.feature, S5's page and the judge's figures (task-213, requirements 1.80, REQ-RES-13)", () => {
  /** TD's groups given S5's figures as `bench score` aggregates them: the wingfoil arm calibrated, the others not. */
  async function pageWith(
    over: { notJudged?: boolean; panel?: { vendors: string[]; third: string } } = {},
  ): Promise<string> {
    const { root, executionDir } = await siteExecution();
    const file = join(executionDir, 'aggregate.json');
    const aggregate = JSON.parse(readFileSync(file, 'utf8')) as {
      groups: { scenario: string; arm: string; runs: string[]; metrics: Record<string, unknown> }[];
    };
    for (const group of aggregate.groups.filter((candidate) => candidate.scenario === 'TD')) {
      const value = <T>(values: T[]) => ({
        n: values.length,
        runs: group.runs.slice(0, values.length),
        values,
      });
      const share = (passed: number) => ({ share: value([{ passed, total: 2 }]), unsettled: 1 });
      group.metrics.m_a =
        group.arm === 'wingfoil'
          ? {
              judge_version: 'j1',
              not_judged: [],
              not_calibrated: [],
              m_a1: share(1),
              m_a2: share(2),
              m_a3: value([3]),
              disputed: value([{ passed: 1, total: 4 }]),
              ...(over.panel === undefined ? {} : { panel: over.panel }),
              judges: [
                {
                  model: 'judge-a',
                  shares_vendor: true,
                  m_a1: value([{ passed: 1, total: 2 }]),
                  m_a2: value([{ passed: 2, total: 2 }]),
                  unanswered: 2,
                },
                {
                  model: 'judge-b',
                  shares_vendor: false,
                  m_a1: value([{ passed: 2, total: 2 }]),
                  m_a2: value([{ passed: 1, total: 2 }]),
                  unanswered: 0,
                },
              ],
            }
          : over.notJudged === true
            ? { not_judged: group.runs, not_calibrated: [], m_a3: value([0]), judges: [] }
            : {
                judge_version: 'j1',
                not_judged: [],
                not_calibrated: group.runs,
                m_a3: value([1]),
                judges: [],
              };
    }
    writeFileSync(file, JSON.stringify(aggregate));
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    return readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-d.html'), 'utf8');
  }

  it("@F6.5 @F4.6 S5's page shows the settled figures with their counts, M-A3, the disputed share and the judge version per arm", async () => {
    const page = await pageWith();
    expect(page).toContain('M-A1: the expected requirements covered');
    expect(page).toContain('1/2 (n = 1), 1 unsettled counted as not covered');
    expect(page).toContain('M-A2: the ambiguities flagged');
    expect(page).toContain('2/2 (n = 1), 1 unsettled counted as not flagged');
    expect(page).toContain('M-A3: the questions put to the approver');
    expect(page).toContain('3 (n = 1)');
    expect(page).toContain('Disputed items');
    expect(page).toContain('1/4 (n = 1)');
    expect(page).toContain('judge version j1, calibrated');
    // No item's text, verdict or reason
    expect(page).not.toMatch(/(?<![-\w])(R1|R2|A1|A2)(?!\w)/);
  });

  it("@F6.5 @F4.6 Each judge's figures are shown apart with its unanswered items, the judge of the run's vendor marked", async () => {
    const page = await pageWith();
    expect(page).toContain('judge-a (shares the run&#39;s vendor)');
    expect(page).toMatch(/judge-a[^<]*M-A1 1\/2[^<]*M-A2 2\/2[^<]*2 unanswered/);
    expect(page).toMatch(/judge-b: M-A1 2\/2[^<]*M-A2 1\/2[^<]*0 unanswered/);
    expect(page).not.toContain('judge-b (shares');
  });

  it("@F6.5 @F4.6 S5's page names the panel's vendors, and says when no judge of another vendor read the output", async () => {
    const alone = 'no judge of a vendor other than';
    const one = await pageWith({ panel: { vendors: ['anthropic', 'anthropic'], third: 'anthropic' } });
    expect(one).toMatch(/wingfoil[^<]*: two judges of Anthropic, third pass of Anthropic/);
    expect(one).toContain(`${alone} Anthropic read the output (T19)`);
    // A third model of another vendor reads the disputed items only
    const third = await pageWith({ panel: { vendors: ['openai', 'openai'], third: 'anthropic' } });
    expect(third).toMatch(/two judges of OpenAI, third pass of Anthropic/);
    expect(third).toContain(`${alone} OpenAI read the output, except on the disputed items (T19)`);
    const two = await pageWith({ panel: { vendors: ['anthropic', 'openai'], third: 'anthropic' } });
    expect(two).toMatch(/one judge of Anthropic and one of OpenAI, third pass of Anthropic/);
    expect(two).not.toContain(alone);
    // An aggregate written before the panel was recorded names none
    expect(await pageWith()).not.toContain('third pass of');
  });

  it('@F6.5 @F4.6 A judged value whose judge version is not calibrated is shown as not calibrated, a run with no judgment as not judged', async () => {
    const page = await pageWith();
    expect(page).toContain('not calibrated');
    expect(page).toMatch(/baseline[^<]*: M-A1 and M-A2 not calibrated/);
    // The runs are named, whichever figure the arm has (a group's runs are r1 of the fixture)
    expect(page).toMatch(/baseline[^<]*not calibrated \(judge version j1[^<]*; not calibrated: [^<]*r1/);
    const unjudged = await pageWith({ notJudged: true });
    expect(unjudged).toMatch(/baseline[^<]*: M-A1 and M-A2 not judged; not judged: [^<]*r1/);
  });

  it("@F6.5 @F4.6 The method page states the judge's panel, its blindness, its third-pass rule and the thresholds", () => {
    const method = readFileSync(repoPath('site-content/method.md'), 'utf8');
    expect(method).toContain('blind rubric judge');
    expect(method).toContain('third pass');
    // The panel in use, and what one vendor leaves unguarded (T19)
    const text = method.replace(/\s+/g, ' ');
    expect(text).toContain('one Anthropic and one OpenAI');
    expect(text).toContain('Judge version `j1` has three Anthropic models');
    expect(text).toContain('no judge of a vendor other than Anthropic');
    expect(method).toContain('kappa');
  });

  it('@F6.5 The page of a scenario with no judged items shows no S5 figure', async () => {
    const { root } = await siteExecution();
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const page = readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-d.html'), 'utf8');
    expect(page).not.toContain('M-A1');
  });
});

describe("results.feature, the comparison of S7's metrics with the baseline (task-203, requirements 1.70)", () => {
  /** TD's two groups given S7's metrics, the wingfoil arm's figures from `arm`, the baseline's from `base`. */
  async function builtWith(declare: boolean): Promise<string> {
    const { root, executionDir } = await siteExecution();
    if (declare) {
      const file = join(executionDir, 'aggregate.json');
      const aggregate = JSON.parse(readFileSync(file, 'utf8')) as {
        groups: { scenario: string; arm: string; runs: string[]; metrics: Record<string, unknown> }[];
      };
      for (const group of aggregate.groups.filter((candidate) => candidate.scenario === 'TD')) {
        const wing = group.arm === 'wingfoil';
        const value = <T>(values: T[]) => ({
          n: values.length,
          runs: values.length === 0 ? [] : group.runs,
          values,
        });
        group.metrics.m_d1 = { share: value([{ passed: wing ? 2 : 1, total: 2 }]), not_reached: [] };
        group.metrics.m_d2 = { share: value([{ passed: wing ? 1 : 0, total: 1 }]), not_reached: [] };
        group.metrics.regression = {
          steps: [
            {
              step: 2,
              hidden: value([wing ? 0.1 : 0.4]),
              shipped: value([wing ? 0.5 : 0.25]),
              not_comparable: [],
            },
            { step: 3, hidden: value([]), shipped: value([]), not_comparable: group.runs },
          ],
          zero_regression: { passed: 0, total: 1 },
          zero_regression_shipped: { passed: 1, total: 1 },
          shipped_changed: value([1]),
        };
      }
      writeFileSync(file, JSON.stringify(aggregate));
    }
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    return readFileSync(join(root, 'site', 'abcdef012345', '1', 'category-d.html'), 'utf8');
  }

  it("@F6.7 D's page compares each arm's M-D1, M-D2 and regression rates with the baseline's", async () => {
    // Given a scenario of D that declares them, the wingfoil arm differing from the baseline
    // When the site is built
    const page = await builtWith(true);
    // Then M-D1 and M-D2 (higher is better) are compared, with n
    expect(page).toMatch(/M-D1: [^<]*\(higher is better\)/);
    expect(page).toMatch(/M-D2: [^<]*\(higher is better\)/);
    expect(page).toContain('+50.0 pp');
    expect(page).toContain('+100.0 pp');
    // (one run each: preliminary, as every metric reads at n = 1; ▲/▼ come with n ≥ 3 and ranges apart)
    expect(page).toMatch(/\+50\.0 pp<\/span> <span class="outcome" data-outcome="preliminary">/);
    // And the hidden and the shipped rate at a step (lower is better) are compared, with n
    expect(page).toMatch(/hidden regression rate at step 2[^<]*\(lower is better\)/);
    expect(page).toMatch(/shipped regression rate at step 2[^<]*\(lower is better\)/);
    expect(page).toContain('−30.0 pp');
    expect(page).toContain('+25.0 pp');
    // And the runs not comparable at a step are named beside the rate
    expect(page).toContain('not comparable: r1 did not reach step 3');
  });

  it('@F6.7 A scenario that declares none of them has no such row', async () => {
    // Given a scenario of D that declares none
    // When the site is built
    const page = await builtWith(false);
    // Then its section shows no M-D1, no M-D2 and no regression-rate row
    expect(page).not.toContain('M-D1');
    expect(page).not.toContain('M-D2');
    expect(page).not.toContain('regression rate');
  });
});
