import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import { validateScenario } from '../../../src/cli/scenario.js';
import { testCalls, testNamesIn } from '../../../src/core/index.js';
import { factLiterals } from '../../../src/scenario/leak-scan.js';
import { T4, t4Repository } from '../../support/regression-fixture.js';

/**
 * Review round 3 of task-198: one reader of test calls, on the JS-aware tokenizer (comments, strings, template
 * literals and regular expressions skipped), for `scenario validate`, scoring and the leak scan's fact literals.
 */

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
const REGEX_WITH_QUOTE = "expect(s.replace(/'/g, '')).toBe('ab'); // it('DF9: gone')";

describe('one reader of test calls, round 3 of task-198', () => {
  it('skips a comment after a regular expression that holds a quote', () => {
    expect(testNamesIn(`it('DF1: a', () => {});\n${REGEX_WITH_QUOTE}\n`)).toEqual(['DF1: a']);
    expect(testNamesIn("x = s.replace(/\"/g, ''); // it('DF9: gone')")).toEqual([]);
  });

  it('skips a backtick inside a regular expression across lines', () => {
    const text = ["const t = s.replace(/`/g, '');", "// it('DF9: gone')", "it('DF1: kept', () => {});"].join(
      '\n',
    );
    expect(testNamesIn(text)).toEqual(['DF1: kept']);
  });

  it('does not read a slash-star inside a regular expression as a block comment', () => {
    const text = "it('DF1: x', () => expect(p).toMatch(/a\\/*$/));\nit('DF2: y', () => {});\n";
    expect(testNamesIn(text)).toEqual(['DF1: x', 'DF2: y']);
  });

  it('does not read a call inside a string, a template or a block comment', () => {
    expect(testNamesIn("const a = \"it('DF1: s')\"; const b = `it('DF2: t')`;")).toEqual([]);
    expect(testNamesIn("/* it('DF1: c') */ it('DF2: kept', () => {});")).toEqual(['DF2: kept']);
  });

  it('gives where each call starts', () => {
    const text = "// no\nit('DF1: a', () => {});";
    expect(testCalls(text)).toEqual([{ index: text.indexOf('it('), name: 'DF1: a', complete: true }]);
  });

  it('validate refuses an id that only a commented-out call names, after a regular expression with a quote', () => {
    expect(issuesOf(withHiddenText(REGEX_WITH_QUOTE))).toEqual(NO_TEST);
    expect(issuesOf(withHiddenText("s.replace(/`/g, '');\n// it('DF9: gone')"))).toEqual(NO_TEST);
  });

  it('validate keeps a later test after a regular expression holding a slash-star', () => {
    expect(
      issuesOf(
        withHiddenText("it('DF1: x2', () => expect(p).toMatch(/a\\/*$/));\nit('DF9: real', () => {});"),
      ),
    ).toEqual([]);
  });

  it("the leak scan's fact literals do not count a commented-out or quoted call as a fact's", () => {
    const text = [
      "// it('F1: gone', () => { expect(x).toBe('secret-value'); });",
      "const s = \"it('F1: quoted', () => { expect(x).toBe('other-secret'); })\";",
      "it('F1: real', () => { expect(x).toBe('real-value'); });",
    ].join('\n');
    const split = factLiterals(text, ['F1'], 5);
    expect(split.facts.get('F1')).toEqual(['real-value']);
    expect(split.unclosed).toBeUndefined();
  });
});

describe('S7 declarations, round 3 nits of task-198', () => {
  it('A2: refuses a shipped directory whose test files declare no test', () => {
    const issues = issuesOf((dir) => {
      mkdirSync(join(dir, 'seed', 'hollow'));
      writeFileSync(join(dir, 'seed', 'hollow', 'a.test.ts'), '// nothing here\n');
      editOracle((oracle) => (oracle.shipped = { dir: 'hollow' }))(dir);
    });
    expect(issues.map((issue) => issue.path)).toEqual(['oracle.shipped.dir']);
    expect(issues[0]?.message).toContain('declares no test');
  });

  it("C3: a ' > ' in the name of a test no declared id names is not refused", () => {
    expect(issuesOf(withHiddenText("it('other > name', () => {});\nit('DF9: real', () => {});"))).toEqual([]);
  });

  it("C3: a ' > ' in the name of a declared id's test is refused", () => {
    const issues = issuesOf(withHiddenText("it('DF9: a > b', () => {});"));
    expect(issues.map((issue) => issue.message).join('\n')).toContain("' > '");
  });
});
