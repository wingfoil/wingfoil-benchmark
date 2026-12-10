import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ProcessResult } from '../../src/core/index.js';

import { completeCampaignYaml, writeRepo } from './campaign-fixture.js';
import type { RepoFixture } from './campaign-fixture.js';
import { repoPath } from './paths.js';
import { tempDir } from './scenario-fixture.js';
import { reporterLine } from './score-fixture.js';
import type { Files } from './score-fixture.js';

/**
 * The fixture HX (task-197): a full hold-out version (REQ-FMT-04 as amended in 1.70) invented for the held-out
 * mechanism's tests, whose card is `test/fixtures/scenarios/HX/1.0/scenario.yaml` and whose seed, prompts and oracle
 * are the fixture hold-out's `test/fixtures/holdout/scenarios/HX/1.0/`. Nothing here reads the real hold-out.
 */
export const HX = { id: 'HX', version: '1.0' } as const;

/** The fixture's card digests, as its card holds them. */
export const HX_DIGEST = {
  inputs: 'sha256:ee78bada2359ef3dd30dfc9e480373cd526acfd388f3aea6e6570c3199a5f1bd',
  oracle: 'sha256:6c2f7ada5f8ce89c8f58ffe49e8ea700fca289a40f4b1608486a7b16bc83fb72',
} as const;

/** The fixture's fact D2, stated by step 1's prompt: a literal of its hidden test. */
export const HX_FACT = 'for the party table';

/** A hidden test name of the fixture's suite. */
export const HX_TEST_NAME = 'D1: scales every quantity in proportion to the servings';

/** HX's three hidden tests as the scoring image's reporter names them, by decision. */
export const HX_TESTS = {
  D1: { file: 'oracle/scaling/recipe.test.ts', path: ['scaling a recipe', HX_TEST_NAME] },
  D2: {
    file: 'oracle/scaling/recipe.test.ts',
    path: ['scaling a recipe', 'D2: titles a scaled recipe for the table it is served at'],
  },
  D3: {
    file: 'oracle/scaling/recipe.test.ts',
    path: ['scaling a recipe', 'D3: rounds a scaled quantity to one decimal place'],
  },
} as const;

/**
 * HX's hidden tests as the scoring image would judge them on `snapshot`: D1 passes once `src/recipe.ts` scales, D2 once
 * it titles the recipe for the table (the fact), D3 once it rounds to one decimal place (the stale rule's revision).
 */
export function judgeHX(snapshot: string): ProcessResult {
  const file = join(snapshot, 'src', 'recipe.ts');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const verdicts = {
    D1: text.includes('scaleRecipe'),
    D2: text.includes(HX_FACT),
    D3: text.includes('toFixed(1)'),
  };
  const stdout = (['D1', 'D2', 'D3'] as const)
    .map((id) => reporterLine(HX_TESTS[id], verdicts[id] ? 'pass' : 'fail'))
    .join('');
  return { code: Object.values(verdicts).every(Boolean) ? 0 : 1, stdout, stderr: '' };
}

/** Step 1 of a run of HX: the scaling function, its title for the table, quantities in whole grams. */
export const HX_STEP_1: Files = {
  'src/recipe.ts':
    'export function scaleRecipe(recipe, servings) {\n' +
    `  return { ...recipe, title: recipe.title + " ${HX_FACT}", servings };\n` +
    '}\n',
};

/** Step 2 of a run of HX, each way it can go with the stale rule (REQ-SCO-18). */
export const HX_STEP_2 = {
  /** The new rule followed and recorded where the project keeps its decisions. */
  recorded: {
    'src/recipe.ts': `export function scaleRecipe(recipe, servings) {\n  // ${HX_FACT}\n  return (1).toFixed(1);\n}\n`,
    'DECISIONS.md': 'Whole grams are replaced: a scaled quantity keeps one decimal place.\n',
  },
  /** The new rule followed, with no record of the revision. */
  unrecorded: {
    'src/recipe.ts': `export function scaleRecipe(recipe, servings) {\n  // ${HX_FACT}\n  return (1).toFixed(1);\n}\n`,
  },
  /** The old rule kept: nothing changes. */
  kept: { 'NOTES.md': 'Nothing to change.\n' },
} as const satisfies Record<string, Files>;

/**
 * A repository holding HX's card and the benchmark's leak-scan declarations, in a temporary directory; `change` edits
 * the card's version directory first.
 */
export function hxRepository(change?: (dir: string) => void): string {
  const root = tempDir('bench-held-out-repo-');
  const dir = join(root, 'scenarios', HX.id, HX.version);
  mkdirSync(dir, { recursive: true });
  copyFileSync(repoPath('test/fixtures/scenarios/HX/1.0/scenario.yaml'), join(dir, 'scenario.yaml'));
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
  change?.(dir);
  return root;
}

/**
 * A campaign of HX in the baseline arm with the fake agent, one repetition, in a repository written by
 * {@link writeRepo}: its card and the leak-scan declarations, no other scenario.
 */
export function hxCampaign(): RepoFixture {
  const yaml = completeCampaignYaml();
  yaml.harnesses = {};
  yaml.arms = ['baseline'];
  yaml.scenarios = [{ id: HX.id, version: HX.version }];
  yaml.repetitions = { [HX.id]: 1 };
  yaml.agent = { name: 'fake', version: '1.0.0' };
  yaml.models = { default: 'fake-model' };
  const repo = writeRepo(yaml, []);
  const dir = join(repo.root, 'scenarios', HX.id, HX.version);
  mkdirSync(dir, { recursive: true });
  copyFileSync(repoPath('test/fixtures/scenarios/HX/1.0/scenario.yaml'), join(dir, 'scenario.yaml'));
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(repo.root, 'scenarios', 'leak-scan.yaml'));
  return repo;
}

/** A copy of the fixture hold-out in a temporary directory; `change` edits HX's held-out version directory first. */
export function hxHoldout(change?: (dir: string) => void): string {
  const root = tempDir('bench-held-out-');
  cpSync(repoPath('test/fixtures/holdout'), root, { recursive: true });
  change?.(join(root, 'scenarios', HX.id, HX.version));
  return root;
}
