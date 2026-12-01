import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import {
  EXTERNAL_EVIDENCE_FILE,
  externalEvidenceHtml,
  figureHtml,
  lastVerified,
  loadExternalEvidence,
} from '../../../src/site/external-evidence.js';
import type { ExternalSource } from '../../../src/site/external-evidence.js';
import { costByComponentSection } from '../../../src/site/method.js';
import { EXECUTION } from '../../support/score-fixture.js';
import { benchSite, siteExecution } from '../../support/site-fixture.js';

type Raw = Record<string, unknown>;

function source(overrides: Raw = {}, figures: Raw[] = [figure()]): Raw {
  return {
    id: 'a-source',
    name: 'A source',
    url: 'https://example.org/a',
    kind: 'a study',
    date: '2026-01-01',
    run_by: 'someone',
    grade: 'B',
    measured: 'something',
    figures,
    ...overrides,
  };
}

function figure(overrides: Raw = {}): Raw {
  return { label: 'a rate', value: '12%', verified: 'unverified', ...overrides };
}

function rootWith(sources: Raw[]): string {
  const root = mkdtempSync(join(tmpdir(), 'external-evidence-'));
  mkdirSync(join(root, 'site-content'));
  writeFileSync(join(root, EXTERNAL_EVIDENCE_FILE), stringify({ sources }));
  return root;
}

function load(...sources: Raw[]) {
  const root = rootWith(sources);
  try {
    return loadExternalEvidence(root);
  } finally {
    rmSync(root, { recursive: true });
  }
}

function sourceOf(...figures: Raw[]): ExternalSource {
  const loaded = load(source({}, figures));
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
  return loaded.value[0] as ExternalSource;
}

describe('the external-evidence register loader', () => {
  it('reads a source with its grade and figures', () => {
    const loaded = load(source({}, [figure({ verified: '2026-11-30', mark: 'S' })]));
    expect(loaded).toMatchObject({
      ok: true,
      value: [{ grade: 'B', figures: [{ verified: '2026-11-30' }] }],
    });
  });

  it('refuses a source without a grade, naming the field', () => {
    // An undefined field is not written to the YAML: the source has no grade.
    const loaded = load(source({ grade: undefined }));
    expect(loaded.ok).toBe(false);
    expect(JSON.stringify(loaded)).toContain('sources[0].grade');
  });

  it('refuses a grade outside A-D', () => {
    expect(load(source({ grade: 'E' })).ok).toBe(false);
  });

  it('refuses a figure without its verification state, naming the field', () => {
    const loaded = load(source({}, [figure({ verified: undefined })]));
    expect(loaded.ok).toBe(false);
    expect(JSON.stringify(loaded)).toContain('figures[0].verified');
  });

  it('refuses a verification state that is neither a date nor unverified', () => {
    expect(load(source({}, [figure({ verified: 'yes' })])).ok).toBe(false);
  });

  it('refuses a source named twice and a register without sources', () => {
    expect(load(source(), source()).ok).toBe(false);
    expect(load().ok).toBe(false);
  });

  it('reports a missing file at its path', () => {
    const root = mkdtempSync(join(tmpdir(), 'external-evidence-'));
    try {
      const loaded = loadExternalEvidence(root);
      expect(loaded.ok).toBe(false);
      expect(JSON.stringify(loaded)).toContain(EXTERNAL_EVIDENCE_FILE);
    } finally {
      rmSync(root, { recursive: true });
    }
  });
});

describe('the figures as the page shows them', () => {
  it('shows an unverified figure as "not yet verified", never as its number', () => {
    const html = figureHtml(sourceOf(figure({ label: 'a rate', value: '12%' })).figures[0] as never);
    expect(html).toContain('a rate');
    expect(html).toContain('not yet verified');
    expect(html).not.toContain('12%');
  });

  it('shows a verified figure with its number, its mark and its date', () => {
    const html = figureHtml(
      sourceOf(figure({ value: '12%', mark: '2nd', verified: '2026-11-30' })).figures[0] as never,
    );
    expect(html).toContain('<strong>12%</strong>');
    expect(html).toContain('[2nd]');
    expect(html).toContain('verified 2026-11-30');
  });

  it('escapes what the register says', () => {
    const html = figureHtml(
      sourceOf(figure({ label: '<b>x</b>', value: '<i>1</i>', verified: '2026-11-30' })).figures[0] as never,
    );
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<i>');
  });

  it("gives a source's last verification as its latest figure date, or none", () => {
    expect(
      lastVerified(
        sourceOf(figure(), figure({ verified: '2026-11-01' }), figure({ verified: '2026-11-30' })),
      ),
    ).toBe('2026-11-30');
    expect(lastVerified(sourceOf(figure()))).toBeUndefined();
  });

  it("states that the figures are not the benchmark's results, and names each source with its grade", () => {
    const html = externalEvidenceHtml([sourceOf(figure())]);
    expect(html).toContain('These figures are not the results of this benchmark.');
    expect(html).toContain('<dd class="grade">B — primary, preprint or single run or small n');
    expect(html).toContain('<dt>Last verified at its primary source</dt><dd>not yet verified</dd>');
  });
});

describe('the repository register', () => {
  it("holds the vision note's 17 sources, every figure unverified but imec's two hit rates (N-069)", () => {
    const loaded = loadExternalEvidence(process.cwd());
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    expect(loaded.value).toHaveLength(17);
    for (const entry of loaded.value)
      for (const f of entry.figures)
        expect(f.verified).toBe(
          entry.id === 'imec-harness-cost' && /^(29\.84|97\.36)%$/.test(f.value)
            ? '2026-12-01'
            : 'unverified',
        );
  });
});

describe('the external-evidence page in the build', () => {
  it('is written, linked from the method page, and says it holds no result', async () => {
    const { root } = await siteExecution();
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code, built.stderr).toBe(0);
    const dir = join(root, 'site', 'abcdef012345', '1');
    const text = readFileSync(join(dir, 'external-evidence.html'), 'utf8');
    expect(text).toContain('These figures are not the results of this benchmark.');
    expect(text).toContain('not yet verified');
    expect(readFileSync(join(dir, 'method.html'), 'utf8')).toContain('href="external-evidence.html"');
    // Nothing of the register reaches a results page.
    expect(readFileSync(join(dir, 'category-c.html'), 'utf8')).not.toContain('external-evidence');
  }, 120_000);

  it('is written the same twice', async () => {
    const { root } = await siteExecution();
    const read = () =>
      readFileSync(join(root, 'site', 'abcdef012345', '1', 'external-evidence.html'), 'utf8');
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    const first = read();
    expect((await benchSite(root, 'site', 'build', EXECUTION)).code).toBe(0);
    expect(read()).toBe(first);
  }, 120_000);

  it('is refused without the register or with an invalid one, and writes nothing', async () => {
    const { root } = await siteExecution();
    writeFileSync(
      join(root, EXTERNAL_EVIDENCE_FILE),
      stringify({ sources: [{ ...source(), grade: undefined }] }),
    );
    const built = await benchSite(root, 'site', 'build', EXECUTION);
    expect(built.code).toBe(1);
    expect(built.stderr).toMatch(/^site-content\/external-evidence\.yaml: sources\[0\]\.grade/);
    rmSync(join(root, EXTERNAL_EVIDENCE_FILE));
    const missing = await benchSite(root, 'site', 'build', EXECUTION);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toMatch(/^site-content\/external-evidence\.yaml/);
  }, 120_000);
});

describe('the method page cites only figures the register verifies (REQ-RES-09 as amended in 1.64, REQ-RES-02 as amended in 1.65, N-069)', () => {
  const root = join(import.meta.dirname, '..', '..', '..');

  it("lists every hit rate of the cache-evidence citation as a verified figure of imec's entry", () => {
    const loaded = loadExternalEvidence(root);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const imec = loaded.value.find((entry) => entry.id === 'imec-harness-cost');
    expect(imec).toBeDefined();
    const citation = /<p id="cache-evidence">[\s\S]*?<\/p>/.exec(costByComponentSection())?.[0] ?? '';
    // The headline figures: a hit rate with two decimals (the p10 to p90 ranges are context of them).
    const printed = citation.match(/\d+\.\d{2}%/g) ?? [];
    expect(printed.length).toBeGreaterThanOrEqual(2);
    for (const value of printed) {
      const figure = imec?.figures.find((entry) => entry.value === value);
      expect(figure, `${value} is in the register`).toBeDefined();
      expect(figure?.verified, `${value} is verified`).not.toBe('unverified');
    }
  });
});
