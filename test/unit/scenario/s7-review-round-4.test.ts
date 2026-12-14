import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { describe, expect, it } from 'vitest';

import { validateScenario } from '../../../src/cli/scenario.js';
import { namesId, testCalls, testNameOf, testsDecision } from '../../../src/core/index.js';
import { T4, t4Repository } from '../../support/regression-fixture.js';

/**
 * Review round 4 of task-198: validate derives a name through the function scoring applies to a key, so that a name
 * naming an id (a defect, a non-defect or a decision) under either reading holds no `' > '`; a name joined from
 * several literals is refused; a chain of modifiers is read.
 */

function issuesOf(change: (dir: string) => void) {
  const result = validateScenario(T4, t4Repository(change));
  return result.ok ? [] : result.issues;
}

/** The hidden suite of T4 with `text` appended, `DF9` declared as a defect and, if `decision`, `F1` as a decision. */
function withHiddenText(text: string, decision = false): (dir: string) => void {
  return (dir) => {
    const spec = parse(readFileSync(join(dir, 'scenario.yaml'), 'utf8')) as {
      oracle: { defects: unknown[]; decisions?: unknown[] };
    };
    spec.oracle.defects.push({ id: 'DF9' });
    if (decision) spec.oracle.decisions = [...(spec.oracle.decisions ?? []), { id: 'F1' }];
    writeFileSync(join(dir, 'scenario.yaml'), stringify(spec));
    const file = join(dir, 'oracle', 'hidden', 'ledger.test.ts');
    writeFileSync(file, `${readFileSync(file, 'utf8')}\n${text}\n`);
  };
}

const messages = (issues: readonly { message: string }[]) => issues.map((issue) => issue.message).join('\n');

describe('one rule for a name, round 4 of task-198', () => {
  it("namesId reads a name as validate does and as scoring reads its key's last part", () => {
    expect(namesId('DF9: x', 'DF9')).toBe(true);
    expect(namesId('note > DF9: stray', 'DF9')).toBe(true);
    expect(testsDecision('note > DF9: stray', 'DF9')).toBe(false);
    expect(testsDecision(testNameOf('note > DF9: stray'), 'DF9')).toBe(true);
    expect(namesId('other > name', 'DF9')).toBe(false);
  });

  it("refuses a name that starts after a ' > ' with a declared id", () => {
    const issues = issuesOf(withHiddenText("it('note > DF9: stray', () => {});\nit('DF9: real', () => {});"));
    expect(messages(issues)).toContain("' > '");
  });

  it("refuses a decision's test named with a ' > ' (M-F1 reads the last part)", () => {
    const issues = issuesOf(withHiddenText("it('F1: b > c', () => {});\nit('DF9: real', () => {});", true));
    expect(messages(issues)).toContain("' > '");
  });

  it("does not refuse a ' > ' in a name no id names", () => {
    expect(
      issuesOf(withHiddenText("it('other > name', () => {});\nit('DF9: real', () => {});", true)),
    ).toEqual([]);
  });

  it('refuses a name joined from several literals when it names an id', () => {
    const issues = issuesOf(withHiddenText("it('DF9: ' + 'x > y', () => {});\nit('DF9: real', () => {});"));
    expect(messages(issues)).toContain('one string literal');
  });

  it('marks a joined name or a template placeholder as incomplete', () => {
    const calls = testCalls("it('A: ' + b, f);\nit(`B: ${n}`, f);\nit('C: whole', f);");
    expect(calls.map((call) => call.complete)).toEqual([false, false, true]);
  });

  it('reads a chain of modifiers', () => {
    expect(testCalls("test.concurrent.skip('DF1: a', f);").map((call) => call.name)).toEqual(['DF1: a']);
  });
});
