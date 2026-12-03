import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { armDigest } from '../../../src/arms/index.js';
import { CANCEL, EXECUTION, storedRun } from '../../support/score-fixture.js';
import {
  benchSite,
  completeExecution,
  sha256Of,
  STAND_INS,
  standInHoldout,
} from '../../support/site-fixture.js';

const PAGE = join('site', 'abcdef012345', '1');
const standIn = STAND_INS[0] as (typeof STAND_INS)[number];
const RUNNER_COMMIT = 'c'.repeat(40);

/** A built site of TC with the baseline and `arms`; `wingfoil-runner`'s run records the external runner it ran with. */
async function builtSite(arms: readonly string[], baselineOnly: readonly (typeof STAND_INS)[number][] = []) {
  const first = await storedRun({ variant: standIn, steps: [{}, CANCEL] });
  const { root, executionDir } = first;
  for (const arm of arms) await storedRun({ variant: standIn, steps: [{}, CANCEL], into: { root, arm } });
  for (const variant of baselineOnly) await storedRun({ variant, steps: [{}, CANCEL], into: { root } });
  completeExecution(root, executionDir, [standIn.id, ...baselineOnly.map((variant) => variant.id)]);
  const campaign = join(executionDir, 'campaign.yaml');
  writeFileSync(
    campaign,
    readFileSync(campaign, 'utf8')
      .replace('arms: [baseline, wingfoil]', `arms: [baseline, ${arms.join(', ')}]`)
      .replace(
        'harnesses:\n',
        `harnesses:\n  wingfoil-runner:\n    tool: wingfoil-runner\n    version: 1.2.11\n`,
      ),
  );
  if (arms.includes('wingfoil-runner')) {
    const file = join(
      executionDir,
      'runs',
      `${standIn.id}@1.0`,
      'wingfoil-runner',
      'fake-model',
      'r1',
      'run.json',
    );
    const run = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(
      file,
      JSON.stringify({
        ...run,
        arm_digest: armDigest(root, 'wingfoil-runner'),
        manual: {
          ...(run.manual as object),
          sha256: sha256Of(join(root, 'arms', 'wingfoil-runner', 'manual.md')),
        },
        harness: { tool: 'wingfoil', commit: 'b'.repeat(40), version: '3df305e' },
        workflow_runner: { tool: 'wingfoil-runner', commit: RUNNER_COMMIT, version: '1.2.11' },
      }),
    );
  }
  const scored = await benchSite(root, 'score', EXECUTION, '--holdout', standInHoldout());
  expect(scored.code, scored.stdout + scored.stderr).toBe(0);
  const built = await benchSite(root, 'site', 'build', EXECUTION);
  expect(built.code, built.stdout + built.stderr).toBe(0);
  const read = (name: string) => readFileSync(join(root, PAGE, name), 'utf8');
  return { read, stdout: built.stdout };
}

/** `page` before and from its "reported apart" section. */
function split(page: string): { main: string; apart: string } {
  const at = page.indexOf('<h2 id="reported-apart">');
  expect(at, 'the page has a "reported apart" section').toBeGreaterThan(0);
  return { main: page.slice(0, at), apart: page.slice(at) };
}

describe('the results pages report the wingfoil-runner arm apart (task-186, dl-037 B)', () => {
  it("keeps it out of the landing page's framing, headline, chart and table, in a section of its own", async () => {
    const { read, stdout } = await builtSite(['wingfoil', 'wingfoil-runner']);
    const { main, apart } = split(read('index.html'));
    expect(main).toContain('Against the baseline, <strong>wingfoil</strong>');
    expect(main).not.toContain('wingfoil-runner');
    expect(apart).toContain('Against the baseline, <strong>wingfoil-runner</strong>');
    expect(apart).not.toContain('Against the baseline, <strong>wingfoil</strong>');
    expect(apart).toContain('wingfoil-runner 1.2.11 · ccccccc');
    expect(apart).toContain("never the wingfoil arm's headline");
    expect(apart).toContain('href="method.html#wingfoil-runner-arm"');
    expect(apart).toMatch(/<th scope="col">wingfoil-runner /);
    expect(apart).not.toMatch(/<th scope="col">wingfoil </);
    // The headlines `bench site` prints say which one is apart
    expect(stdout).toMatch(/^Reported apart: Against the baseline, wingfoil-runner /m);
    expect(stdout).not.toMatch(/^Against the baseline, wingfoil-runner /m);
    // A profile's page is the landing page's content, restricted: the same split
    const profile = split(read('profile-solo-developer.html'));
    expect(profile.main).not.toContain('wingfoil-runner');
  }, 120_000);

  it("keeps it apart from the wingfoil arm's values on a category page", async () => {
    const { read } = await builtSite(['wingfoil', 'wingfoil-runner']);
    const { main, apart } = split(read('category-c.html'));
    expect(main).toContain('TC@1.0/wingfoil/fake-model/r1');
    expect(main).not.toContain('wingfoil-runner');
    expect(apart).toContain('TC@1.0/wingfoil-runner/fake-model/r1');
    expect(apart).not.toContain('TC@1.0/wingfoil/fake-model/r1');
    expect(apart).toContain('M-Q1');
  }, 120_000);

  it('publishes its manual and setup, and the commit its runs recorded of the runner', async () => {
    const { read } = await builtSite(['wingfoil', 'wingfoil-runner']);
    const method = read('method.html');
    expect(method).toContain('href="material/manual-wingfoil-runner.html"');
    expect(method).toContain(`wingfoil-runner 1.2.11; commits recorded by its runs: ${RUNNER_COMMIT}`);
  }, 120_000);

  it('says the only harness arm is apart, never that the execution is baseline only', async () => {
    const { read } = await builtSite(['wingfoil-runner']);
    const { main, apart } = split(read('index.html'));
    expect(main).not.toContain('Baseline only');
    expect(main).toContain('The only arm with a harness here is reported apart, below.');
    expect(apart).toContain('Against the baseline, <strong>wingfoil-runner</strong>');
  }, 120_000);

  it('adds no section to a category whose scenarios the arm did not run', async () => {
    const { read } = await builtSite(['wingfoil-runner'], [STAND_INS[1] as (typeof STAND_INS)[number]]);
    expect(read('category-c.html')).toContain('<h2 id="reported-apart">');
    expect(read('category-d.html')).toContain('TD@1.0/baseline/fake-model/r1');
    expect(read('category-d.html')).not.toContain('reported-apart');
  }, 120_000);

  it('adds no section to an execution without such an arm', async () => {
    const { read, stdout } = await builtSite(['wingfoil']);
    for (const name of ['index.html', 'category-c.html']) expect(read(name)).not.toContain('reported-apart');
    expect(stdout).not.toContain('Reported apart:');
  }, 120_000);
});
