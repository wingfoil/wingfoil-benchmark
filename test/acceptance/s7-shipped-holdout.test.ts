import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import type { ProcessResult } from '../../src/core/index.js';
import { heldOutDigests } from '../../src/scenario/held-out.js';
import { loadScenario } from '../../src/scenario/load.js';
import { HX, HX_STEP_1, HX_STEP_2, hxHoldout, judgeHX } from '../support/held-out-fixture.js';
import { repoPath } from '../support/paths.js';
import { tempDir } from '../support/scenario-fixture.js';
import { EXECUTION, reporterLine, scoringDocker, storedRun } from '../support/score-fixture.js';
import type { Files } from '../support/score-fixture.js';

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

/** HX's shipped test, as the hold-out's seed holds it (a directory of the seed, test files only). */
const SHIPPED_DIR = 'tests';
const SHIPPED_TEST = { file: 'seed/tests/recipe.test.ts', path: ['the shipped recipe', 'keeps the title'] };

/** The hidden tests of HX, and the shipped one, which always passes. */
function judge(snapshot: string, command: readonly string[]): ProcessResult {
  if (command.some((argument) => argument.startsWith('seed/tests/'))) {
    return { code: 0, stdout: reporterLine(SHIPPED_TEST, 'pass'), stderr: '' };
  }
  return judgeHX(snapshot);
}

interface Changes {
  readonly card?: (oracle: Record<string, unknown>) => void;
  readonly holdout?: (versionDir: string) => void;
}

/** A card and a hold-out of HX that say a shipped suite exists: `shipped: true` on the card, its directory in the hold-out. */
function withShipped(change: Changes = {}) {
  const holdout = hxHoldout((dir) => {
    mkdirSync(join(dir, 'seed', SHIPPED_DIR), { recursive: true });
    writeFileSync(
      join(dir, 'seed', SHIPPED_DIR, 'recipe.test.ts'),
      "import { it } from 'node:test';\nit('keeps the title', () => {});\n",
    );
    writeFileSync(join(dir, 'oracle', 'shipped.yaml'), `dir: ${SHIPPED_DIR}\n`);
    change.holdout?.(dir);
  });
  const root = tempDir('bench-s7-shipped-');
  cpSync(repoPath('test/fixtures/scenarios/HX'), join(root, 'scenarios', HX.id), { recursive: true });
  const cardFile = join(root, 'scenarios', HX.id, HX.version, 'scenario.yaml');
  const card = parse(readFileSync(cardFile, 'utf8')) as {
    oracle: Record<string, unknown>;
    holdout_digest: unknown;
  };
  card.oracle.defects = [{ id: 'D1' }];
  card.oracle.non_defects = [{ id: 'D3' }];
  card.oracle.shipped = true;
  change.card?.(card.oracle);
  card.holdout_digest = heldOutDigests(join(holdout, 'scenarios', HX.id, HX.version));
  writeFileSync(cardFile, stringify(card));
  return { holdout, root, cardFile, versionDir: join(holdout, 'scenarios', HX.id, HX.version) };
}

describe("scenarios.feature, a full hold-out version's card names its shipped suite (task-202)", () => {
  it('@F6.7 a card with the flag loads, and the shipped directory is the hold-out file`s', () => {
    const { holdout, root, versionDir } = withShipped();
    const loaded = loadScenario(join(root, 'scenarios'), HX.id, HX.version, { holdout });
    expect(loaded.ok).toBe(true);
    const shipped = loaded.ok ? loaded.value.oracle.shipped : undefined;
    expect(shipped?.dir).toBe(join(versionDir, 'seed', SHIPPED_DIR));
  });

  it('@F6.7 a card that holds a path for its shipped suite is refused', () => {
    const { holdout, root } = withShipped({ card: (oracle) => (oracle.shipped = { dir: SHIPPED_DIR }) });
    const loaded = loadScenario(join(root, 'scenarios'), HX.id, HX.version, { holdout });
    expect(loaded.ok).toBe(false);
    expect(JSON.stringify(loaded)).toContain('shipped');
  });

  it('@F6.7 a card with the flag and a hold-out without the file is refused, naming the version', () => {
    const { holdout, root, versionDir } = withShipped();
    writeFileSync(join(versionDir, 'oracle', 'shipped.yaml'), '');
    const loaded = loadScenario(join(root, 'scenarios'), HX.id, HX.version, { holdout });
    expect(loaded.ok).toBe(false);
    expect(JSON.stringify(loaded)).toContain(`${HX.id}@${HX.version}`);
  });

  it('@F6.7 a shipped file in the hold-out of a card without the flag is refused', () => {
    const { holdout, root, cardFile } = withShipped();
    const card = parse(readFileSync(cardFile, 'utf8')) as { oracle: Record<string, unknown> };
    delete card.oracle.shipped;
    writeFileSync(cardFile, stringify(card));
    const loaded = loadScenario(join(root, 'scenarios'), HX.id, HX.version, { holdout });
    expect(loaded.ok).toBe(false);
    expect(JSON.stringify(loaded)).toContain(`${HX.id}@${HX.version}`);
  });

  it('@F6.7 a run opens nothing of the shipped file (read: inputs)', () => {
    const { holdout, root, versionDir } = withShipped();
    writeFileSync(join(versionDir, 'oracle', 'shipped.yaml'), 'not: [valid');
    const loaded = loadScenario(join(root, 'scenarios'), HX.id, HX.version, { holdout, read: 'inputs' });
    expect(loaded.ok).toBe(true);
  });
});

describe('scoring.feature, the regression rate of a full hold-out version (task-202)', () => {
  async function scored(step2: Files) {
    const { holdout, root } = withShipped();
    const fixture = await storedRun({ scenario: HX.id, holdout, steps: [HX_STEP_1, step2], into: { root } });
    const { docker } = scoringDocker(judge);
    let stderr = '';
    const code = await main(
      ['score', EXECUTION, '--holdout', holdout],
      { stdout: () => undefined, stderr: (text) => (stderr += text) },
      { docker, git: gitCli(systemProcess), agent: NO_AGENT },
      fixture.root,
    );
    if (code !== 0) throw new Error(stderr);
    return readFileSync(join(fixture.runDir, 'score.json'), 'utf8');
  }

  it('@F6.7 stores the regression rate per step and the two flags, and the public score names no seed path', async () => {
    const text = await scored(HX_STEP_2.recorded);
    const score = JSON.parse(text) as { regression?: Record<string, unknown> };
    expect(score.regression).toMatchObject({
      zero_regression_hidden: true,
      zero_regression_shipped: true,
      shipped_changed: 0,
    });
    expect(text).not.toContain(`${SHIPPED_DIR}/`);
    expect(text).not.toContain('seed/');
    expect(text).not.toContain('oracle/');
  });
});
