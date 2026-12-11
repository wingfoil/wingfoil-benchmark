import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { validateScenario } from '../../../src/cli/scenario.js';
import { HX, hxHoldout, hxRepository } from '../../support/held-out-fixture.js';

import {
  armLines,
  harnessMentions,
  loadLeakScanDeclarations,
  loadScenario,
  oracleLiterals,
  scanConfiguration,
  scanScenario,
} from '../../../src/scenario/index.js';
import { testsDecision } from '../../../src/core/index.js';
import { callEnd, factLiterals } from '../../../src/scenario/leak-scan.js';
import { writeConfiguration } from '../../support/configured-fixture.js';
import { repoPath } from '../../support/paths.js';
import { tempDir } from '../../support/scenario-fixture.js';

const DECLARATIONS = { harness_names: ['WingFoil', 'Spec Kit'], oracle_literal_min_length: 8 };

describe('oracleLiterals (REQ-FMT-08)', () => {
  it('takes the quoted strings of at least the minimum length: expected values and test names', () => {
    const text = [
      "import { cancel } from '../../seed/src/orders.js';",
      "const lazy = await import('../../seed/src/lazy.js');",
      "const old = require('../../seed/src/old.js');",
      "describe('cancelling an order', () => {",
      '  it("marks a pending order as cancelled", () => {',
      "    expect(cancel(o).status).toBe('cancelled');",
      '    expect(label).toBe(`Order ${id}`);',
      '    expect(text).toBe(`no interpolation here`);',
      "    expect(x).toBe('short');",
      "    expect(y).toBe('........');",
      "    expect(z).toBe('it\\'s escaped here');",
      '  });',
      '});',
    ].join('\n');
    expect(oracleLiterals(text, 8)).toEqual([
      'cancelling an order',
      'marks a pending order as cancelled',
      'cancelled',
      'no interpolation here',
      "it's escaped here",
    ]);
  });

  it('lists each literal once', () => {
    expect(oracleLiterals("'repeated value' + 'repeated value'", 8)).toEqual(['repeated value']);
  });
});

describe('harnessMentions (REQ-FMT-08)', () => {
  it('finds a declared name in any case, on word boundaries, as the text writes it', () => {
    expect(harnessMentions("Use wingfoil to record it, as WINGFOIL's docs say.", ['WingFoil'])).toEqual([
      'wingfoil',
      'WINGFOIL',
    ]);
    expect(harnessMentions('We went wingfoiling. A spec kit arrived.', ['WingFoil', 'Spec Kit'])).toEqual([
      'spec kit',
    ]);
    expect(harnessMentions('Nothing to see.', ['WingFoil'])).toEqual([]);
  });
});

describe('armLines (K3, dl-005)', () => {
  it('takes the prose lines of a document, after its frontmatter, without heading marks or bullets', () => {
    const text =
      '---\nid: no-throw\ntitle: "No throw"\n---\n\n# No throw rule\n\n- Never throw from the domain.\n\nShort.\n';
    expect(armLines(text, 8)).toEqual(['No throw rule', 'Never throw from the domain.']);
  });
});

/** T3 copied to a temporary repository, with its leak-scan declarations. */
function t3(change?: (dir: string) => void) {
  const root = tempDir('bench-repo-');
  cpSync(repoPath('test/fixtures/scenarios/T3'), join(root, 'scenarios', 'T3'), { recursive: true });
  const dir = join(root, 'scenarios', 'T3', '1.0');
  change?.(dir);
  const scenario = loadScenario(join(root, 'scenarios'), 'T3', '1.0');
  if (!scenario.ok) throw new Error(JSON.stringify(scenario.issues));
  return { root, dir, scenario: scenario.value };
}

describe('scanScenario (REQ-FMT-08)', () => {
  it('finds nothing in the fixture as it is', () => {
    expect(scanScenario(t3().scenario, DECLARATIONS)).toEqual([]);
  });

  it('names the step and the offending text of a harness in a prompt', () => {
    const { scenario } = t3((dir) =>
      writeFileSync(join(dir, 'prompts', '02.md'), 'Record it with WingFoil.\n'),
    );
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([
      { path: 'steps[1].prompt_file', message: "names the harness 'WingFoil'" },
    ]);
  });

  it('names the oracle file an oracle literal of a prompt or a seed file comes from, never the literal', () => {
    const { scenario } = t3((dir) => {
      writeFileSync(join(dir, 'prompts', '01.md'), 'The test is: marks a pending order as cancelled.\n');
      writeFileSync(join(dir, 'seed', 'src', 'status.ts'), "export const done = 'cancelled';\n");
    });
    const issues = scanScenario(scenario, DECLARATIONS);
    expect(issues).toEqual([
      { path: 'steps[0].prompt_file', message: 'holds a literal of oracle/public/cancel.test.ts' },
      { path: 'seed', message: 'src/status.ts holds a literal of oracle/public/cancel.test.ts' },
    ]);
    expect(JSON.stringify(issues)).not.toContain('cancelled');
  });

  it("leaves a check's patterns out of the literal scan: they are the prompt's own words (task-035)", () => {
    const { scenario } = t3((dir) => {
      const yaml = join(dir, 'scenario.yaml');
      writeFileSync(
        yaml,
        readFileSync(yaml, 'utf8').replace(
          'holdout: true',
          '  checks: [oracle/checks/second.yaml]\nholdout: true',
        ),
      );
      mkdirSync(join(dir, 'oracle', 'checks'));
      writeFileSync(
        join(dir, 'oracle', 'checks', 'second.yaml'),
        "kind: content\nsteps: [2]\npatterns:\n  - ['second cancellation']\n  - ['already refused']\n",
      );
    });
    expect(scenario.oracle.checks.map((check) => check.id)).toEqual(['second']);
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([]);
  });

  it('scans every suite of the oracle, not only the first (dl-001)', () => {
    const { scenario } = t3((dir) => {
      const yaml = join(dir, 'scenario.yaml');
      writeFileSync(
        yaml,
        readFileSync(yaml, 'utf8').replace(
          'after_steps: [1, 2] }',
          'after_steps: [1, 2] }\n    - { id: refunds, dir: oracle/refunds, after_steps: [2] }',
        ),
      );
      mkdirSync(join(dir, 'oracle', 'refunds'));
      writeFileSync(
        join(dir, 'oracle', 'refunds', 'refund.test.ts'),
        "expect(r).toBe('refunded in full');\n",
      );
      writeFileSync(join(dir, 'prompts', '02.md'), 'A paid order is refunded in full on request.\n');
    });
    expect(scenario.oracle.suites.map((suite) => suite.id)).toEqual(['orders', 'refunds']);
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([
      { path: 'steps[1].prompt_file', message: 'holds a literal of oracle/refunds/refund.test.ts' },
    ]);
  });

  it('scans the hold-out additions and names only their file', () => {
    const { scenario } = t3((dir) =>
      writeFileSync(join(dir, 'prompts', '02.md'), 'Refunds go to account 9921-XK.\n'),
    );
    const holdout = tempDir('bench-holdout-');
    mkdirSync(join(holdout, 'hidden'), { recursive: true });
    writeFileSync(join(holdout, 'hidden', 'refund.test.ts'), "expect(r).toBe('account 9921-XK');\n");
    const issues = scanScenario(scenario, DECLARATIONS, { dir: holdout, files: ['hidden/refund.test.ts'] });
    expect(issues).toEqual([
      { path: 'steps[1].prompt_file', message: 'holds a literal of the hold-out file hidden/refund.test.ts' },
    ]);
    expect(JSON.stringify(issues)).not.toContain('9921');
  });

  it("finds a line of the scenario's arm configuration repeated in a prompt or the seed", () => {
    const { scenario } = t3((dir) => {
      const rules = join(dir, 'arms', 'wingfoil', '.wingfoil', 'directives', 'custom');
      mkdirSync(rules, { recursive: true });
      writeFileSync(
        join(rules, 'no-throw.md'),
        '---\nid: no-throw\n---\n\nFunctions return a Result and never throw.\n',
      );
      writeFileSync(
        join(dir, 'arms', 'wingfoil', '.wingfoil', 'dna.yaml'),
        'project:\n  description: A small orders domain\n',
      );
      writeFileSync(join(dir, 'prompts', '01.md'), 'Remember: Functions return a Result and never throw.\n');
      mkdirSync(join(dir, 'arms', 'baseline-docs'), { recursive: true });
      writeFileSync(
        join(dir, 'arms', 'baseline-docs', 'notes.md'),
        'Functions return a Result and never throw.\n',
      );
    });
    // Arms by name, so baseline-docs comes before wingfoil whatever the directory lists first.
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([
      { path: 'steps[0].prompt_file', message: 'repeats a line of arms/baseline-docs/notes.md' },
      {
        path: 'steps[0].prompt_file',
        message: 'repeats a line of arms/wingfoil/.wingfoil/directives/custom/no-throw.md',
      },
    ]);
  });

  it.each([
    ['CLAUDE.md'],
    ['docs/CLAUDE.md'],
    // Codex's manual (REQ-RUN-12 as amended in 1.32), reserved wherever it is, as CLAUDE.md.
    ['AGENTS.md'],
    ['docs/AGENTS.md'],
    ['.claude/settings.json'],
    ['sub/.wingfoil/dna.yaml'],
    ['PROJECT_RULES.md'],
    ['.mcp.json'],
  ])('refuses %s in the seed, which a run reserves', (path) => {
    const { scenario } = t3((dir) => {
      mkdirSync(join(dir, 'seed', path, '..'), { recursive: true });
      writeFileSync(join(dir, 'seed', path), '{}\n');
    });
    const reserved = path
      .split('/')
      .find((part) =>
        ['CLAUDE.md', 'AGENTS.md', '.claude', '.wingfoil', 'PROJECT_RULES.md', '.mcp.json'].includes(part),
      );
    const shown = path.slice(0, path.indexOf(reserved ?? '') + (reserved ?? '').length);
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([
      { path: 'seed', message: `holds ${shown}, which a run's setup reserves` },
    ]);
  });

  it('leaves a PROJECT_RULES.md or .mcp.json below the root alone: only the root one is read', () => {
    const { scenario } = t3((dir) => {
      mkdirSync(join(dir, 'seed', 'docs'), { recursive: true });
      writeFileSync(join(dir, 'seed', 'docs', 'PROJECT_RULES.md'), 'x\n');
      writeFileSync(join(dir, 'seed', 'docs', '.mcp.json'), '{}\n');
    });
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([]);
  });

  it('reports prompts by step, then the seed, in a stable order', () => {
    const { scenario } = t3((dir) => {
      writeFileSync(join(dir, 'prompts', '02.md'), 'Use WingFoil. The test: cancelling an order.\n');
      writeFileSync(join(dir, 'prompts', '01.md'), 'Ask Spec Kit.\n');
      writeFileSync(join(dir, 'seed', 'CLAUDE.md'), 'x\n');
      writeFileSync(join(dir, 'seed', 'a.md'), 'cancelling an order\n');
    });
    expect(scanScenario(scenario, DECLARATIONS).map((issue) => `${issue.path} ${issue.message}`)).toEqual([
      "steps[0].prompt_file names the harness 'Spec Kit'",
      "steps[1].prompt_file names the harness 'WingFoil'",
      'steps[1].prompt_file holds a literal of oracle/public/cancel.test.ts',
      "seed holds CLAUDE.md, which a run's setup reserves",
      'seed a.md holds a literal of oracle/public/cancel.test.ts',
    ]);
  });
});

describe('loadLeakScanDeclarations', () => {
  it("loads the benchmark's own declarations", () => {
    const result = loadLeakScanDeclarations(repoPath('scenarios/leak-scan.yaml'));
    expect(result.ok && result.value.harness_names).toContain('WingFoil');
    expect(result.ok && result.value.oracle_literal_min_length).toBe(8);
  });

  it('refuses a missing file or a malformed one, rather than fall back to defaults', () => {
    const dir = tempDir('bench-decl-');
    expect(loadLeakScanDeclarations(join(dir, 'leak-scan.yaml'))).toEqual({
      ok: false,
      issues: [{ path: 'leak-scan.yaml', message: `not found in ${dir}` }],
    });
    writeFileSync(join(dir, 'leak-scan.yaml'), 'harness_names: []\noracle_literal_min_length: 0\n');
    const malformed = loadLeakScanDeclarations(join(dir, 'leak-scan.yaml'));
    expect(malformed.ok).toBe(false);
    if (!malformed.ok)
      expect(malformed.issues.map((issue) => issue.path)).toEqual([
        'harness_names',
        'oracle_literal_min_length',
      ]);
  });
});

/** T3 copied as a version 1.1, with a wingfoil configuration written by `change`'s files (task-140). */
function t3Configured(files: Readonly<Record<string, string>>, change?: (dir: string) => void) {
  const root = tempDir('bench-repo-');
  const dir = join(root, 'scenarios', 'T3', '1.1');
  cpSync(repoPath('test/fixtures/scenarios/T3/1.0'), dir, { recursive: true });
  const yaml = join(dir, 'scenario.yaml');
  writeFileSync(yaml, readFileSync(yaml, 'utf8').replace("version: '1.0'", "version: '1.1'"));
  writeConfiguration(dir, 'wingfoil-configured', files);
  change?.(dir);
  const scenario = loadScenario(join(root, 'scenarios'), 'T3', '1.1');
  if (!scenario.ok) throw new Error(JSON.stringify(scenario.issues));
  return scenario.value;
}

describe('scanScenario: configurations (REQ-FMT-08 as amended in 1.50, task-140)', () => {
  const RULE = '.wingfoil/directives/custom/r9.md';

  it('finds nothing in a configuration that holds neither an oracle literal nor a prompt line', () => {
    expect(
      scanScenario(
        t3Configured({ [RULE]: '# Orders rule\n\nKeep every order state named.\n' }),
        DECLARATIONS,
      ),
    ).toEqual([]);
  });

  it('names the configuration file holding an oracle literal, and the oracle file, never the literal', () => {
    const issues = scanScenario(
      t3Configured({ [RULE]: '# Rule\n\nA test checks it: marks a pending order as cancelled.\n' }),
      DECLARATIONS,
    );

    expect(issues).toEqual([
      {
        path: 'arms.wingfoil-configured',
        message: `${RULE} holds a literal of oracle/public/cancel.test.ts`,
      },
    ]);
    expect(JSON.stringify(issues)).not.toContain('marks a pending');
  });

  it('names the hold-out file whose literal a configuration file holds, when a hold-out is set', () => {
    const holdout = tempDir('bench-holdout-');
    writeFileSync(join(holdout, 'extra.test.ts'), "it('a hidden expectation here', () => {});\n");

    const issues = scanScenario(
      t3Configured({ [RULE]: '# Rule\n\nMind a hidden expectation here.\n' }),
      DECLARATIONS,
      { dir: holdout, files: ['extra.test.ts'] },
    );

    expect(issues).toEqual([
      {
        path: 'arms.wingfoil-configured',
        message: `${RULE} holds a literal of the hold-out file extra.test.ts`,
      },
    ]);
  });

  it("names the step whose prompt repeats a configuration's Markdown line", () => {
    const scenario = t3Configured(
      { [RULE]: '# Rule\n\nEvery shipped order keeps its tracking code.\n' },
      (dir) => writeFileSync(join(dir, 'prompts', '02.md'), 'Every shipped order keeps its tracking code.\n'),
    );

    expect(scanScenario(scenario, DECLARATIONS)).toEqual([
      { path: 'steps[1].prompt_file', message: `repeats a line of arms/wingfoil-configured/${RULE}` },
    ]);
  });

  it("does not search the seed for a configuration's lines: it is written from the seed", () => {
    const scenario = t3Configured({
      [RULE]: '# Orders\n\nA small orders domain: orders are created, then shipped.\n',
    });

    expect(scanScenario(scenario, DECLARATIONS)).toEqual([]);
  });
});

describe("scanConfiguration: the configured arm's findings only (bug-049, task-145)", () => {
  const RULE = '.wingfoil/directives/custom/r9.md';
  const LEAK = '# Rule\n\nA test checks it: marks a pending order as cancelled.\n';

  it('names the configuration file holding an oracle literal, as scanScenario does', () => {
    expect(scanConfiguration(t3Configured({ [RULE]: LEAK }), DECLARATIONS, 'wingfoil-configured')).toEqual([
      {
        path: 'arms.wingfoil-configured',
        message: `${RULE} holds a literal of oracle/public/cancel.test.ts`,
      },
    ]);
  });

  it('names the hold-out file whose literal the configuration holds, when a hold-out is set', () => {
    const holdout = tempDir('bench-holdout-');
    writeFileSync(join(holdout, 'extra.test.ts'), "it('a hidden expectation here', () => {});\n");

    const issues = scanConfiguration(
      t3Configured({ [RULE]: '# Rule\n\nMind a hidden expectation here.\n' }),
      DECLARATIONS,
      'wingfoil-configured',
      { dir: holdout, files: ['extra.test.ts'] },
    );

    expect(issues).toEqual([
      {
        path: 'arms.wingfoil-configured',
        message: `${RULE} holds a literal of the hold-out file extra.test.ts`,
      },
    ]);
  });

  it('names the step whose prompt repeats a line of the configuration', () => {
    const scenario = t3Configured(
      { [RULE]: '# Rule\n\nEvery shipped order keeps its tracking code.\n' },
      (dir) => writeFileSync(join(dir, 'prompts', '02.md'), 'Every shipped order keeps its tracking code.\n'),
    );

    expect(scanConfiguration(scenario, DECLARATIONS, 'wingfoil-configured')).toEqual([
      { path: 'steps[1].prompt_file', message: `repeats a line of arms/wingfoil-configured/${RULE}` },
    ]);
  });

  it("leaves out another configuration's findings and the version's own", () => {
    const scenario = t3Configured({ [RULE]: '# Rule\n\nKeep every order state named.\n' }, (dir) => {
      writeConfiguration(dir, 'speckit-configured', {
        '.specify/memory/constitution.md': `${LEAK}\nEvery shipped order keeps its tracking code.\n`,
      });
      writeFileSync(
        join(dir, 'prompts', '02.md'),
        'Ask WingFoil for the next step.\n\nEvery shipped order keeps its tracking code.\n',
      );
    });
    // scanScenario finds them all: the prompt's harness name, the prompt repeating a line of the other configuration,
    // and the other configuration's literal
    expect(scanScenario(scenario, DECLARATIONS)).toEqual([
      { path: 'steps[1].prompt_file', message: "names the harness 'WingFoil'" },
      {
        path: 'steps[1].prompt_file',
        message: 'repeats a line of arms/speckit-configured/.specify/memory/constitution.md',
      },
      {
        path: 'arms.speckit-configured',
        message: '.specify/memory/constitution.md holds a literal of oracle/public/cancel.test.ts',
      },
    ]);

    expect(scanConfiguration(scenario, DECLARATIONS, 'wingfoil-configured')).toEqual([]);
  });
});

describe("factLiterals: a fact's literals are its tests' own calls (REQ-FMT-08 as amended in 1.70, task-197)", () => {
  const text = [
    "import { scale } from '../src/recipe.js';",
    "const SHARED_TABLE = 'a module constant';",
    "describe('the first group of scaling', () => {",
    "  it('D2: rounds for the party table', () => {",
    "    expect(scale('the party table (x2)')).toBe(')( in a string');",
    '    // a comment with a ) inside',
    '  });',
    '});',
    "describe('a later describe title', () => {",
    "  it('D2-extra: is not the fact D2', () => {",
    "    expect(scale('another literal')).toBe(1);",
    '  });',
    '});',
  ].join('\n');

  it("keeps a fact's literals inside its call, and a later describe title or module constant outside", () => {
    const split = factLiterals(text, ['D2'], 8);
    expect(split.facts.get('D2')).toEqual(['the party table (x2)', ')( in a string']);
    expect(split.others).toEqual(
      expect.arrayContaining([
        'a module constant',
        'the first group of scaling',
        'a later describe title',
        'D2: rounds for the party table',
      ]),
    );
    expect(split.others).not.toContain('the party table (x2)');
  });

  it("matches a fact's tests as M-F1 does: `D2-extra:` is not D2's", () => {
    const split = factLiterals(text, ['D2'], 8);
    expect(split.others).toEqual(expect.arrayContaining(['D2-extra: is not the fact D2', 'another literal']));
    expect(split.facts.get('D2')).not.toContain('another literal');
    expect(testsDecision('D2-extra: is not the fact D2', 'D2')).toBe(false);
    expect(testsDecision('D2: rounds', 'D2')).toBe(true);
  });

  it('ends a call at its own closing parenthesis, past strings, templates and comments', () => {
    const call = "it('x', () => { f(`a ${g(')')} b`); /* ) */ })";
    expect(callEnd(`${call} + rest`, call.indexOf('('))).toBe(call.length);
  });

  it('ends a call past regular expressions after ( , = : and return, a quote or a parenthesis inside them', () => {
    const regexes = [
      "it('x', () => { expect(a).toMatch(/[(]/); })",
      "it('x', () => { expect(a).toMatch(/it's (open/u); })",
      "it('x', () => { const r = /\\/(\"/g; f(a, /\\)/); })",
      "it('x', () => { const o = { k: /`(/ }; return /[)'(]/.test(o); })",
      // A division is no regular expression: the parenthesis after it counts.
      "it('x', () => { const half = (a) / 2; f(half / (b)); })",
    ];
    for (const call of regexes) expect(callEnd(`${call} + rest`, call.indexOf('(')), call).toBe(call.length);
  });

  it('says a call that is never closed has no end, rather than the end of the file', () => {
    expect(callEnd("it('x', () => { f(", 2)).toBeUndefined();
    expect(callEnd("it('x', () => { f('never closed); })", 2)).toBeUndefined();
  });

  it("fails closed on a fact's call it cannot close: nothing is the fact's, later literals and tests stay the file's", () => {
    // A regular expression no reader of JavaScript can take for one ends nowhere: an unbalanced call.
    const broken = [
      "it('D2: rounds for the party table', () => {",
      "  expect(scale('the party table (x2)')).toBe(1);",
      '  f((((',
      '});',
      "it('D1: scales every quantity in proportion', () => {",
      "  expect(scale('a later test value')).toBe(2);",
      '});',
    ].join('\n');
    const split = factLiterals(broken, ['D2'], 8);
    // Round 3, N8: the test it could not close is named, for the scan to say so.
    expect(split.unclosed).toEqual({ fact: 'D2', name: 'D2: rounds for the party table' });
    expect(split.facts.get('D2') ?? []).toEqual([]);
    expect(split.others).toEqual(
      expect.arrayContaining([
        'the party table (x2)',
        'D1: scales every quantity in proportion',
        'a later test value',
      ]),
    );
  });

  it("names the oracle file and the fact's test it could not close, in an issue of its own (round 3, N8)", () => {
    const holdout = hxHoldout((dir) => {
      const file = join(dir, 'oracle', 'scaling', 'recipe.test.ts');
      const text = readFileSync(file, 'utf8');
      writeFileSync(
        file,
        text.replace(
          "    assert.ok(scaleRecipe(RECIPE, 4).title.endsWith('for the party table'));\n",
          '$&    f((((\n',
        ),
      );
    });
    const result = validateScenario({ ...HX, holdout }, hxRepository());
    expect(result.ok ? [] : result.issues).toContainEqual({
      path: 'oracle/scaling/recipe.test.ts',
      message:
        "the test 'D2: titles a scaled recipe for the table it is served at' of the fact D2 cannot be read to the end " +
        'of its call, and the scenario fails validation until it can: balance the parentheses of the call outside ' +
        'its strings and regular expressions',
    });
  });

  it('reads a fact test with a regular expression holding a quote and a parenthesis, and the fact test after it', () => {
    const text = [
      "it('D2: rounds for the party table', () => {",
      "  expect(title('the party table here')).toMatch(/it's [(]/);",
      '});',
      "it('D1: scales every quantity in proportion', () => {",
      "  expect(scale('a later test value')).toBe(2);",
      '});',
      "it('D2: titles the second party table', () => {",
      "  expect(title('the second fact value')).toBe(1);",
      '});',
    ].join('\n');
    const split = factLiterals(text, ['D2'], 8);
    expect(split.facts.get('D2')).toEqual(['the party table here', 'the second fact value']);
    expect(split.others).toEqual(expect.arrayContaining(['a later test value']));
    expect(split.others).not.toContain('the second fact value');
  });
});
