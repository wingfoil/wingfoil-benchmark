import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';

import { validateScenario } from '../../src/cli/scenario.js';
import { HX, HX_DIGEST, hxHoldout, hxRepository } from '../support/held-out-fixture.js';
import { S5_ANSWERS, judgedHX } from '../support/s5-fixture.js';

/**
 * scenarios.feature, S5's oracle and answers file (task-211, requirements 1.73, REQ-FMT-15), on the fixture HX with an
 * invented items file and answers file.
 */
describe('scenarios.feature, the oracle items and the answers file (task-211, REQ-FMT-15)', () => {
  beforeEach(() => {
    vi.stubEnv('BENCH_HOLDOUT_PATH', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const check = (fixture: { root: string; holdout: string }) =>
    validateScenario({ ...HX, holdout: fixture.holdout }, fixture.root);
  const issues = (result: ReturnType<typeof check>) =>
    result.ok ? [] : result.issues.map((issue) => `${issue.path}: ${issue.message}`);

  it('@F6.5 A full hold-out version declares its expected requirements, its ambiguities and an answers file', () => {
    const result = check(judgedHX());
    expect(issues(result)).toEqual([]);
    expect(result.ok && result.line).toMatch(/^scenario HX@1\.0 is valid \(hold-out: full, inputs sha256:/);
    // The digests cover the items (oracle) and the answers file (inputs): they differ from the fixture's own
    expect(result.ok && result.line).not.toContain(HX_DIGEST.inputs);
    expect(result.ok && result.line).not.toContain(HX_DIGEST.oracle);
  });

  it('@F6.5 Judged items and an answers file need a version held out in full', () => {
    const root = hxRepository();
    const card = join(root, 'scenarios', 'HX', '1.0', 'scenario.yaml');
    writeFileSync(
      card,
      stringify({
        id: 'HX',
        version: '1.0',
        categories: { primary: 'F', secondary: [] },
        profiles: ['solo-developer'],
        gqm: ['Q-F1'],
        capabilities: [],
        seed: 'seed',
        steps: [{ n: 1, prompt_file: 'prompts/01.md' }],
        oracle: {
          suites: [],
          expected: [{ id: 'R1', kind: 'requirement' }],
          ambiguities: [{ id: 'A1', kind: 'ambiguity', question_counts: true }],
        },
        answers: { file: 'answers.yaml' },
        holdout: 'additions',
      }),
    );
    const result = validateScenario(HX, root);
    expect(issues(result).sort()).toEqual(
      [
        'answers: is declared by a scenario that is not held out in full (holdout: full)',
        'oracle.ambiguities: is declared by a scenario that is not held out in full (holdout: full)',
        'oracle.expected: is declared by a scenario that is not held out in full (holdout: full)',
      ].sort(),
    );
  });

  it("@F6.5 The oracle's items have unique ids, are not an empty list and have their text in the hold-out", () => {
    const repeated = judgedHX({
      card: (card) => {
        card.oracle.ambiguities = [{ id: 'R1', kind: 'ambiguity', question_counts: true }];
      },
    });
    expect(issues(check(repeated))).toEqual([
      "oracle.ambiguities[0]: repeats the id 'R1' of oracle.expected[0]",
    ]);
    const empty = judgedHX({
      card: (card) => {
        card.oracle.expected = [];
      },
    });
    expect(issues(check(empty))).toEqual(['oracle.expected: is declared and empty: list at least one item']);
    const noText = judgedHX({ items: { R1: 'One.', R2: 'Two.', A1: 'Three.' } });
    expect(issues(check(noText))).toEqual([
      "oracle.ambiguities[1]: has no text for 'A2' in the hold-out's oracle/items.yaml",
    ]);
    const noItemsFile = judgedHX({ items: false });
    expect(issues(check(noItemsFile))).toEqual([
      "oracle: the hold-out has no oracle/items.yaml, which holds the items' text",
    ]);
  });

  it('@F6.5 An answers file needs a default, and every entry needs a phrase and an id of its own', () => {
    const noDefault = judgedHX({ answers: { entries: S5_ANSWERS.entries } });
    expect(issues(check(noDefault))).toEqual(['answers: the answers file has no default reply']);
    const emptyMatch = judgedHX({
      answers: { ...S5_ANSWERS, entries: [{ id: 'a', match: [], reply: 'x' }] },
    });
    expect(issues(check(emptyMatch))).toEqual(["answers.entries[0].match: entry 'a' has no phrase to match"]);
    const emptyPhrase = judgedHX({
      answers: { ...S5_ANSWERS, entries: [{ id: 'a', match: ['  '], reply: 'x' }] },
    });
    expect(issues(check(emptyPhrase))).toEqual([
      "answers.entries[0].match[0]: entry 'a' has an empty phrase",
    ]);
    const sameId = judgedHX({
      answers: {
        ...S5_ANSWERS,
        entries: [
          { id: 'a', match: ['one'], reply: 'x' },
          { id: 'a', match: ['two'], reply: 'y' },
        ],
      },
    });
    expect(issues(check(sameId))).toEqual(["answers.entries[1]: repeats the id 'a' of answers.entries[0]"]);
    // The default check trims the id (REQ-FMT-15): so does the repeat check
    const sameTrimmedId = judgedHX({
      answers: {
        ...S5_ANSWERS,
        entries: [
          { id: 'a', match: ['one'], reply: 'x' },
          { id: 'a ', match: ['two'], reply: 'y' },
        ],
      },
    });
    expect(issues(check(sameTrimmedId))).toEqual([
      "answers.entries[1]: repeats the id 'a ' of answers.entries[0]",
    ]);
  });

  it('@F6.5 A card declares both lists of items or neither, so no ratio is over an empty list', () => {
    const noAmbiguities = judgedHX({
      card: (card) => {
        delete card.oracle.ambiguities;
      },
    });
    expect(issues(check(noAmbiguities))).toEqual([
      'oracle.ambiguities: is not declared: the card declares one list of items and not the other (list both)',
    ]);
    const noExpected = judgedHX({
      card: (card) => {
        delete card.oracle.expected;
      },
    });
    expect(issues(check(noExpected))).toEqual([
      'oracle.expected: is not declared: the card declares one list of items and not the other (list both)',
    ]);
  });

  it("@F6.5 An answers entry has an id that is not empty and not 'default', and a reply", () => {
    const bad = judgedHX({
      answers: {
        ...S5_ANSWERS,
        entries: [
          { id: '', match: ['one'], reply: 'x' },
          { id: 'default', match: ['two'], reply: 'y' },
          { id: 'c', match: ['three'], reply: '  ' },
          { id: ' default ', match: ['four'], reply: 'z' },
        ],
      },
    });
    expect(issues(check(bad))).toEqual([
      "answers.entries[0].id: has the id '': an id is not empty and is not 'default', which names the default reply",
      "answers.entries[1].id: has the id 'default': an id is not empty and is not 'default', which names the default reply",
      "answers.entries[2].reply: entry 'c' has an empty reply",
      "answers.entries[3].id: has the id ' default ': an id is not empty and is not 'default', which names the default reply",
      "answers.entries[3]: repeats the id ' default ' of answers.entries[1]",
    ]);
  });

  it('@F6.5 A judged card names the one file the judge reads, and every unusable path is refused naming the field', () => {
    const none = judgedHX({
      card: (card) => {
        delete card.oracle.judged_file;
      },
    });
    expect(issues(check(none))).toEqual([
      'oracle.judged_file: is not declared: a judged card names the one file the scenario asks for',
    ]);
    const bad: [string, string][] = [
      ['/etc/answer.md', 'must be a relative path inside the workspace'],
      ['../answer.md', 'must be a relative path inside the workspace'],
      ['out/../../answer.md', 'must be a relative path inside the workspace'],
      // A file, not the workspace itself, a folder or the repository's own records
      ['.', 'must name a file of the workspace, not the workspace itself'],
      ['./', 'must name a file of the workspace, not the workspace itself'],
      ['out/', 'must name a file, not a folder: it does not end in a separator'],
      ['.git/config', "is inside '.git', which is the repository's own and never the agent's answer"],
      ['out/CLAUDE.md', "has the reserved name 'CLAUDE.md', which a run's setup reserves"],
      ['.claude/answer.md', "has the reserved name '.claude', which a run's setup reserves"],
      ['PROJECT_RULES.md', "has the reserved name 'PROJECT_RULES.md', which a run's setup reserves"],
      ['.mcp.json', "has the reserved name '.mcp.json', which a run's setup reserves"],
    ];
    for (const [path, message] of bad) {
      const fixture = judgedHX({
        card: (card) => {
          card.oracle.judged_file = path;
        },
      });
      expect(issues(check(fixture)), path).toEqual([`oracle.judged_file: ${message}`]);
    }
    // A name reserved at the root only is a fine name below it
    const below = judgedHX({
      card: (card) => {
        card.oracle.judged_file = 'out/PROJECT_RULES.md';
      },
    });
    expect(issues(check(below))).toEqual([]);
  });

  it('@F6.5 A version not held out in full may not declare a judged file', () => {
    const root = hxRepository();
    const card = join(root, 'scenarios', 'HX', '1.0', 'scenario.yaml');
    writeFileSync(
      card,
      stringify({
        id: 'HX',
        version: '1.0',
        categories: { primary: 'F', secondary: [] },
        profiles: ['solo-developer'],
        gqm: ['Q-F1'],
        capabilities: [],
        seed: 'seed',
        steps: [{ n: 1, prompt_file: 'prompts/01.md' }],
        oracle: { suites: [], judged_file: 'out/answer.md' },
        holdout: 'additions',
      }),
    );
    expect(issues(validateScenario(HX, root))).toEqual([
      'oracle.judged_file: is declared by a scenario that is not held out in full (holdout: full)',
    ]);
  });

  it('@F6.5 A version that declares none of it validates as before', () => {
    const result = validateScenario({ ...HX, holdout: hxHoldout() }, hxRepository());
    expect(result).toEqual({
      ok: true,
      line: `scenario HX@1.0 is valid (hold-out: full, inputs ${HX_DIGEST.inputs}, oracle ${HX_DIGEST.oracle})`,
    });
  });
});
