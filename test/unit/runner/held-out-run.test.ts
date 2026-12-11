import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { checkCampaign, checkResume, runCampaign } from '../../../src/runner/index.js';
import { HELD_OUT } from '../../../src/runner/index.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { HX, hxHoldout } from '../../support/held-out-fixture.js';
import { repoPath } from '../../support/paths.js';
import {
  FIXER_PROMPT,
  finding,
  findingsMessage,
  REVIEW_PROMPT,
  reviewerDouble,
  reviewLoopYaml,
} from '../../support/review-fixture.js';
import { doubles } from '../../support/runner-doubles.js';

/** Every file below `dir`, relative to it with `/`, sorted. */
function filesOf(dir: string, below = ''): string[] {
  return readdirSync(join(dir, below))
    .flatMap((name) => {
      const path = below === '' ? name : `${below}/${name}`;
      return statSync(join(dir, path)).isDirectory() ? filesOf(dir, path) : [path];
    })
    .sort();
}

/** HX's campaign in the baseline arm with the fake agent and a review loop, checked with a copy of the hold-out. */
function hxLoopCampaign() {
  const yaml = completeCampaignYaml();
  yaml.harnesses = {};
  yaml.arms = ['baseline'];
  yaml.scenarios = [{ id: HX.id, version: HX.version }];
  yaml.repetitions = { [HX.id]: 1 };
  yaml.agent = { name: 'fake', version: '1.0.0' };
  yaml.models = { default: 'fake-model' };
  yaml.review_loop = reviewLoopYaml();
  const { root, file } = writeRepo(yaml, []);
  const dir = join(root, 'scenarios', HX.id, HX.version);
  mkdirSync(dir, { recursive: true });
  copyFileSync(repoPath('test/fixtures/scenarios/HX/1.0/scenario.yaml'), join(dir, 'scenario.yaml'));
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
  mkdirSync(join(root, 'review'), { recursive: true });
  writeFileSync(join(root, 'review', 'prompt.md'), REVIEW_PROMPT);
  writeFileSync(join(root, 'review', 'fixer-prompt.md'), FIXER_PROMPT);
  const holdout = hxHoldout();
  const checked = checkCampaign(file, { holdout, read: 'inputs' });
  if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
  return { root, holdout, checked: checked.value };
}

describe("a full hold-out run's files, as a run with a review loop and a resume writes them (task-197, review round 2)", () => {
  /**
   * A first attempt failed by the infrastructure at step 2, its held-out files then removed from the run's directory as
   * a checkout on another machine holds it (the committed files only), resumed there, the resume reviewed in two rounds.
   */
  async function resumedElsewhere() {
    const { root, holdout, checked } = hxLoopCampaign();
    const first = await runCampaign(checked, {
      ...doubles({ errorOf: (request) => (request.step === 2 ? 'the network failed' : undefined) }),
      reviewer: { agent: reviewerDouble(() => findingsMessage()) },
    });
    const outputDir = first.runs[0]?.outputDir ?? '';
    const firstRecord = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as {
      outcome: string;
      held_out: string[];
    };
    const firstHeld = new Map(
      firstRecord.held_out.map((path) => [path, readFileSync(join(outputDir, path), 'utf8')]),
    );
    for (const path of firstRecord.held_out) rmSync(join(outputDir, path));

    const reviewer = reviewerDouble((n) =>
      n === 1 ? findingsMessage(finding('should-fix', 'README.md', 1)) : findingsMessage(),
    );
    await runCampaign(checked, { ...doubles(), reviewer: { agent: reviewer } }, { resume: first.execution });
    const record = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as {
      outcome: string;
      held_out: string[];
      attempts: number;
    };
    return { root, holdout, outputDir, firstRecord, firstHeld, record };
  }

  it("keeps the first attempt's held-out files in the private copy, under attempts/1/, and in the list", async () => {
    const { root, holdout, outputDir, firstRecord, firstHeld, record } = await resumedElsewhere();
    expect(firstRecord.outcome).toBe('failed');
    expect(record).toMatchObject({ outcome: 'completed', attempts: 2 });
    const copy = join(holdout, relative(root, outputDir));
    for (const [path, content] of firstHeld) {
      expect(record.held_out).toContain(`attempts/1/${path}`);
      expect(readFileSync(join(copy, 'attempts', '1', path), 'utf8')).toBe(content);
    }
    // And the copy holds nothing of the first attempt at its top: the move was carried over.
    for (const path of firstHeld.keys()) {
      if (!record.held_out.includes(path)) expect(filesOf(copy)).not.toContain(path);
    }
  });

  it('commits exactly the closed list of the files the writers produced, and holds out every other', async () => {
    const { outputDir, record } = await resumedElsewhere();
    const committed = filesOf(outputDir).filter((path) => !record.held_out.includes(path));
    // Written by hand from REQ-RES-06 as amended in 1.70, not from the names the code uses.
    expect(committed).toEqual([
      '.gitignore',
      'attempts/1/review/loop.json',
      'attempts/1/run.json',
      'attempts/1/steps/01/usage.json',
      'attempts/1/steps/02/usage.json',
      'review/1/fixer-usage.json',
      'review/1/reviewer-usage.json',
      'review/2/reviewer-usage.json',
      'review/loop.json',
      'run.json',
      'steps/01/usage.json',
      'steps/02/usage.json',
    ]);
    expect(record.held_out.length).toBeGreaterThan(0);
    expect(readFileSync(join(outputDir, '.gitignore'), 'utf8')).toBe(
      record.held_out.map((path) => `/${path}\n`).join(''),
    );
  });

  it("refuses a resume, before anything runs, where neither the checkout nor the copy holds attempt 1's files (round 3, SF-E)", async () => {
    const { root, holdout, checked } = hxLoopCampaign();
    const first = await runCampaign(checked, {
      ...doubles({ errorOf: (request) => (request.step === 2 ? 'the network failed' : undefined) }),
      reviewer: { agent: reviewerDouble(() => findingsMessage()) },
    });
    const outputDir = first.runs[0]?.outputDir ?? '';
    const record = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as { held_out: string[] };
    // Another machine whose copy lacks attempt 1: its files are in neither place.
    const copy = join(holdout, relative(root, outputDir));
    for (const path of record.held_out) {
      rmSync(join(outputDir, path));
      rmSync(join(copy, path));
    }
    const ports = doubles();

    await expect(
      runCampaign(
        checked,
        { ...ports, reviewer: { agent: reviewerDouble(() => findingsMessage()) } },
        { resume: first.execution },
      ),
    ).rejects.toThrow(
      `${relative(root, outputDir)} cannot be resumed: neither this checkout nor the private copy holds the held-out ` +
        `files its records list: ${record.held_out.join(', ')}.`,
    );
    expect(ports.recorded.steps).toEqual([]);
    // The run's directory and the copy are as they were: nothing moved to attempts/.
    expect(filesOf(outputDir).some((path) => path.startsWith('attempts/'))).toBe(false);
    expect(readdirSync(copy).includes('attempts')).toBe(false);
  });

  it('refuses the same resume in checkResume, which `campaign run --resume --dry-run` runs before its gates (round 4, N9)', async () => {
    const { root, holdout, checked } = hxLoopCampaign();
    const first = await runCampaign(checked, {
      ...doubles({ errorOf: (request) => (request.step === 2 ? 'the network failed' : undefined) }),
      reviewer: { agent: reviewerDouble(() => findingsMessage()) },
    });
    const outputDir = first.runs[0]?.outputDir ?? '';
    const record = JSON.parse(readFileSync(join(outputDir, 'run.json'), 'utf8')) as { held_out: string[] };
    const copy = join(holdout, relative(root, outputDir));
    for (const path of record.held_out) {
      rmSync(join(outputDir, path));
      rmSync(join(copy, path));
    }

    const result = checkResume(checked, `${checked.campaign.id}/${first.execution}`);

    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.issues).toEqual([
      {
        path: '--resume',
        message: expect.stringContaining(
          `${relative(root, outputDir)} cannot be resumed: neither this checkout nor the private copy holds`,
        ) as unknown as string,
      },
    ]);
  });

  it("redacts the text of every committed record, an earlier attempt's included", async () => {
    const { outputDir } = await resumedElsewhere();
    const earlier = JSON.parse(readFileSync(join(outputDir, 'attempts', '1', 'run.json'), 'utf8')) as {
      error?: string;
    };
    expect(earlier.error).toBe(HELD_OUT);
  });
});
