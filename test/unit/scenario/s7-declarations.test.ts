import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import { validateScenario } from '../../../src/cli/scenario.js';
import { testNameOf, testNamesIn, testsDecision } from '../../../src/core/index.js';
import { T4, t4Repository } from '../../support/regression-fixture.js';

/** What `scenario validate` reports of T4 once `change` has edited its version directory. */
function issuesOf(change: (dir: string) => void) {
  const result = validateScenario(T4, t4Repository(change));
  return result.ok ? [] : result.issues;
}

/** T4's scenario.yaml, its oracle edited by `edit`. */
function editOracle(edit: (oracle: Record<string, unknown>) => void): (dir: string) => void {
  return (dir) => {
    const spec = parse(readFileSync(join(dir, 'scenario.yaml'), 'utf8')) as {
      oracle: Record<string, unknown>;
    };
    edit(spec.oracle);
    writeFileSync(join(dir, 'scenario.yaml'), stringify(spec));
  };
}

describe("S7's declarations, the review round 1 of task-198", () => {
  it('names the tests a suite declares as scoring names them, and no describe title or message', () => {
    const text = [
      "describe('DF9: a title', () => {",
      "  it('DF1: rounds', () => { assert.equal(1, 1, 'DF8: a message'); });",
      '  test.skip("ND1: keeps", () => {});',
      '});',
    ].join('\n');
    expect(testNamesIn(text)).toEqual(['DF1: rounds', 'ND1: keeps']);
    expect(testNameOf('file.test.ts > the ledger > DF1: rounds')).toBe('DF1: rounds');
    expect(testsDecision(testNameOf('f > g > DF1: rounds'), 'DF1')).toBe(true);
  });

  it('refuses an id that only a describe title or a message names: scoring would refuse it after a full run', () => {
    const issues = issuesOf((dir) => {
      editOracle((oracle) => (oracle.defects as unknown[]).push({ id: 'DF9' }))(dir);
      const file = join(dir, 'oracle', 'hidden', 'ledger.test.ts');
      writeFileSync(
        file,
        `${readFileSync(file, 'utf8')}\ndescribe('DF9: only a title', () => { it('other', () => { assert.ok('"DF9: a message"'); }); });\n`,
      );
    });
    expect(issues).toEqual([
      { path: 'oracle.defects[2]', message: "has no hidden test named 'DF9: …' in the suites" },
    ]);
  });

  it("refuses a shipped directory that is the seed's root, whatever way it is written", () => {
    // '.' reaches the loader; the schema's own path rule refuses the other spellings before it.
    expect(issuesOf(editOracle((oracle) => (oracle.shipped = { dir: '.' })))).toEqual([
      {
        path: 'oracle.shipped.dir',
        message: "directory '.' must be a directory below the seed's root, not the root itself",
      },
    ]);
    for (const dir of ['./', 'test/..']) {
      const issues = issuesOf(editOracle((oracle) => (oracle.shipped = { dir })));
      expect(issues.map((issue) => issue.path)).toEqual(['oracle.shipped.dir']);
    }
  });

  it('refuses a shipped directory that holds a file that is not a test file', () => {
    const issues = issuesOf((dir) => {
      mkdirSync(join(dir, 'seed', 'test', 'helpers'), { recursive: true });
      writeFileSync(join(dir, 'seed', 'test', 'helpers', 'build.ts'), 'export const x = 1;\n');
    });
    expect(issues).toEqual([
      {
        path: 'oracle.shipped.dir',
        message: "directory 'test' holds files that are not test files: helpers/build.ts",
      },
    ]);
  });

  it('refuses a scenario with defects, non-defects or a shipped suite whose hidden suite is not bound to every step', () => {
    const issues = issuesOf(
      editOracle((oracle) => {
        (oracle.suites as { after_steps: number[] }[]).forEach((suite) => (suite.after_steps = [1, 3]));
      }),
    );
    expect(issues).toEqual([
      {
        path: 'oracle.suites[0].after_steps',
        message: expect.stringContaining('missing 2') as unknown as string,
      },
    ]);
  });

  it('accepts T4 as it is', () => {
    expect(issuesOf(() => undefined)).toEqual([]);
  });
});
