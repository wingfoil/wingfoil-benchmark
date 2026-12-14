import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import { validateScenario } from '../../../src/cli/scenario.js';
import { testNamesIn } from '../../../src/core/index.js';
import { loadScenario } from '../../../src/scenario/load.js';
import { HX, hxHoldout } from '../../support/held-out-fixture.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';
import { T4, t4Repository } from '../../support/regression-fixture.js';

function issuesOf(change: (dir: string) => void) {
  const result = validateScenario(T4, t4Repository(change));
  return result.ok ? [] : result.issues;
}

function editOracle(edit: (oracle: Record<string, unknown>) => void): (dir: string) => void {
  return (dir) => {
    const spec = parse(readFileSync(join(dir, 'scenario.yaml'), 'utf8')) as {
      oracle: Record<string, unknown>;
    };
    edit(spec.oracle);
    writeFileSync(join(dir, 'scenario.yaml'), stringify(spec));
  };
}

/** The hidden suite of T4 with `text` appended, and defect DF9 declared. */
function withHiddenText(text: string): (dir: string) => void {
  return (dir) => {
    editOracle((oracle) => (oracle.defects as unknown[]).push({ id: 'DF9' }))(dir);
    const file = join(dir, 'oracle', 'hidden', 'ledger.test.ts');
    writeFileSync(file, `${readFileSync(file, 'utf8')}\n${text}\n`);
  };
}

const NO_TEST = [{ path: 'oracle.defects[2]', message: "has no hidden test named 'DF9: …' in the suites" }];

describe('S7 declarations, review round 2 of task-198', () => {
  it('A: refuses a shipped directory that holds no test file: the census would be empty', () => {
    const issues = issuesOf((dir) => {
      mkdirSync(join(dir, 'seed', 'bare'));
      editOracle((oracle) => (oracle.shipped = { dir: 'bare' }))(dir);
    });
    expect(issues.map((issue) => issue.path)).toEqual(['oracle.shipped.dir']);
    expect(issues[0]?.message).toContain('no test file');
  });

  it('D: accepts a seed subdirectory whose name starts with two dots; it is not outside the seed', () => {
    const issues = issuesOf((dir) => {
      mkdirSync(join(dir, 'seed', '..shipped'));
      writeFileSync(join(dir, 'seed', '..shipped', 'a.test.ts'), "it('a', () => {});\n");
      editOracle((oracle) => (oracle.shipped = { dir: '..shipped' }))(dir);
    });
    expect(issues).toEqual([]);
  });

  it('B: refuses a hold-out card whose suites are not bound to every step, on every read', () => {
    const holdout = hxHoldout();
    const root = tempDir('bench-s7-r2-card-');
    cpSync(repoPath('test/fixtures/scenarios/HX'), join(root, 'scenarios', HX.id), { recursive: true });
    const cardFile = join(root, 'scenarios', HX.id, HX.version, 'scenario.yaml');
    const card = parse(readFileSync(cardFile, 'utf8')) as {
      oracle: { defects?: unknown; suites: { after_steps: number[] }[] };
    };
    card.oracle.defects = [{ id: 'D1' }];
    card.oracle.suites.forEach((suite) => (suite.after_steps = [1]));
    writeFileSync(cardFile, stringify(card));
    for (const read of ['card', 'inputs', 'all'] as const) {
      const loaded = loadScenario(join(root, 'scenarios'), HX.id, HX.version, { holdout, read });
      expect(loaded.ok, read).toBe(false);
      const issues = loaded.ok ? [] : loaded.issues;
      expect(
        issues.map((issue) => issue.path),
        read,
      ).toContain('oracle.suites[0].after_steps');
    }
  });

  it('C: does not read a commented-out test or a method call as a test name', () => {
    expect(testNamesIn("// it('DF1: gone', () => {});")).toEqual([]);
    expect(testNamesIn("/* it('DF1: gone', () => {}); */")).toEqual([]);
    expect(testNamesIn("expect(/re/.test('DF1: x')).toBe(true);")).toEqual([]);
    expect(testNamesIn("it('DF1: kept', () => {}); // it('DF2: gone')")).toEqual(['DF1: kept']);
  });

  it('C: validate refuses an id that only a comment or a method call names', () => {
    expect(issuesOf(withHiddenText("// it('DF9: commented out', () => {});"))).toEqual(NO_TEST);
    expect(issuesOf(withHiddenText("it('other', () => { /re/.test('DF9: x'); });"))).toEqual(NO_TEST);
  });

  it("C: refuses a test name holding ' > ', which scoring would read as its last part", () => {
    const issues = issuesOf(withHiddenText("it('DF9: a > b', () => {});"));
    expect(issues.map((issue) => issue.message).join('\n')).toContain("' > '");
  });
});
