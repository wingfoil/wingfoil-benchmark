import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';
import { readScenarios } from '../../support/traceability.js';

const requirements = readFileSync(repoPath('docs/02_specification/requirements.md'), 'utf8');
const scenarios = readScenarios(repoPath('docs/02_specification/acceptance'));

describe('the rows of requirements 1.70 name their scenarios (task-201, AC4, requirements 1.72)', () => {
  it('no row still leaves its scenario to be written by the S4 or S7 task', () => {
    const left = requirements
      .split('\n')
      .flatMap((line, index) =>
        /scenarios? written by S[47]'s task/.test(line) ? [`requirements.md:${index + 1}`] : [],
      );
    expect(left).toEqual([]);
  });

  it('every scenario of the held-out mechanism is cited by its title in a requirement row', () => {
    // The scenarios of F6.4 and F6.7 that task-201 holds are the ones its readers and pages added: each is a row's
    // acceptance, so a scenario nobody cites is a behaviour no requirement states.
    const held = scenarios.filter(
      (scenario) =>
        scenario.features.includes('F6.4') &&
        scenario.features.includes('F6.7') &&
        ['results.feature', 'runner.feature', 'scoring.feature', 'comparison.feature'].includes(
          scenario.file,
        ),
    );
    expect(held.length).toBeGreaterThan(0);
    const uncited = held
      .filter((scenario) => !requirements.includes(`"${scenario.title.replace(/"/g, '\\"')}"`))
      .map((scenario) => `${scenario.file}: ${scenario.title}`);
    expect(uncited).toEqual([]);
  });

  it("every title a row cites after a feature file's name exists in that file (round 2, nit 5)", () => {
    // `results.feature` scenario "X" / `scoring.feature` scenarios "A", "B" and "C": a citation to a title that was
    // renamed or never written is a row that points at nothing.
    const cited: { file: string; title: string }[] = [];
    const quoted = String.raw`"(?:[^"\\]|\\.)+"`;
    const list = new RegExp(String.raw`\`(\w+\.feature)\` scenarios? ((?:${quoted}(?:, | and )?)+)`, 'g');
    for (const match of requirements.matchAll(list)) {
      for (const title of (match[2] ?? '').matchAll(/"((?:[^"\\]|\\.)+)"/g))
        cited.push({ file: match[1] ?? '', title: (title[1] ?? '').replace(/\\"/g, '"') });
    }
    expect(cited.length).toBeGreaterThan(0);
    const missing = cited
      .filter(
        ({ file, title }) =>
          !scenarios.some((scenario) => scenario.file === file && scenario.title === title),
      )
      .map(({ file, title }) => `${file}: ${title}`);
    expect(missing).toEqual([]);
  });
});
