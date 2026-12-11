import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { Scenario } from '../../../src/core/index.js';
import { addHeldOut, HELD_OUT, sealHeldOut } from '../../../src/runner/index.js';
import { HX_DIGEST } from '../../support/held-out-fixture.js';
import { tempDir } from '../../support/scenario-fixture.js';

const RUN = 'results/abc/1/runs/HX@1.0/baseline/m/r1';

function write(root: string, files: Readonly<Record<string, string>>): void {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
}

/** A full hold-out scenario as the seal reads it: its hold-out's root and its card's digests. */
function scenarioWith(holdoutRoot: string): Scenario {
  return {
    heldOut: {
      root: holdoutRoot,
      dir: join(holdoutRoot, 'scenarios/HX/1.0'),
      read: 'inputs',
      digest: HX_DIGEST,
    },
  } as unknown as Scenario;
}

describe('sealing a full hold-out run (REQ-RES-06 as amended in 1.70, task-197)', () => {
  it("mirrors the run in the private copy: an earlier attempt's file moved by a resume is not left at the top", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    // The private copy as the first attempt's seal left it.
    write(join(holdout, RUN), { 'steps/02/transcript.jsonl': 'first attempt\n', 'launches.json': '[]\n' });
    // The resumed run: the first attempt moved under attempts/1/, the second at the top with one step only.
    write(join(repo, RUN), {
      'run.json': '{}\n',
      'attempts/1/run.json': '{}\n',
      'attempts/1/steps/02/transcript.jsonl': 'first attempt\n',
      'attempts/1/launches.json': '[]\n',
      'steps/01/transcript.jsonl': 'second attempt\n',
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    expect(existsSync(join(holdout, RUN, 'steps/02/transcript.jsonl'))).toBe(false);
    expect(existsSync(join(holdout, RUN, 'launches.json'))).toBe(false);
    expect(readFileSync(join(holdout, RUN, 'attempts/1/steps/02/transcript.jsonl'), 'utf8')).toBe(
      'first attempt\n',
    );
    expect(readFileSync(join(holdout, RUN, 'steps/01/transcript.jsonl'), 'utf8')).toBe('second attempt\n');
    const record = JSON.parse(readFileSync(join(repo, RUN, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toEqual([
      'attempts/1/launches.json',
      'attempts/1/steps/02/transcript.jsonl',
      'steps/01/transcript.jsonl',
    ]);
  });

  it("keeps a fixer's usage committed with its error and the approver's replies held out", () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(repo, RUN), {
      'run.json': '{}\n',
      'review/1/fixer-usage.json': JSON.stringify({
        usage: { turns: 2 },
        interventions: ['use the party table', 'go on'],
        outcome: 'failed',
        error: 'the rule on rounding stopped it',
      }),
    });

    sealHeldOut(join(repo, RUN), scenarioWith(holdout), repo);

    expect(JSON.parse(readFileSync(join(repo, RUN, 'review/1/fixer-usage.json'), 'utf8'))).toEqual({
      usage: { turns: 2 },
      interventions: [HELD_OUT, HELD_OUT],
      outcome: 'failed',
      error: HELD_OUT,
    });
    expect(readFileSync(join(repo, RUN, '.gitignore'), 'utf8')).toBe('');
  });

  it('adds a later file to the held-out list and the copy without shrinking either', () => {
    const repo = tempDir('bench-seal-repo-');
    const holdout = tempDir('bench-seal-holdout-');
    write(join(holdout, RUN), { 'launches.json': '[]\n' });
    // Scored on a machine where the run's own held-out files are absent: only run.json and the new file are there.
    write(join(repo, RUN), {
      'run.json': `${JSON.stringify({ holdout: 'full', held_out: ['launches.json'] })}\n`,
      'score.private.json': '{}\n',
    });

    addHeldOut(join(repo, RUN), scenarioWith(holdout), repo, ['score.private.json']);

    const record = JSON.parse(readFileSync(join(repo, RUN, 'run.json'), 'utf8')) as { held_out: string[] };
    expect(record.held_out).toEqual(['launches.json', 'score.private.json']);
    expect(readFileSync(join(repo, RUN, '.gitignore'), 'utf8')).toBe('/launches.json\n/score.private.json\n');
    expect(existsSync(join(holdout, RUN, 'launches.json'))).toBe(true);
    expect(existsSync(join(holdout, RUN, 'score.private.json'))).toBe(true);
  });
});
