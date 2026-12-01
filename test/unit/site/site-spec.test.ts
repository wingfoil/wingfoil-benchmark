import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';

/**
 * Every page the site writes and every file it reads from `site-content/` is named by a requirement of
 * `docs/02_specification/requirements.md` (REQ-RES-02 and its siblings; task-181's review). The source of `src/site/`
 * is read for the literals: a page or a file added without its requirement fails here, as a method anchor without its
 * source fails `method-statements.test.ts`.
 */
const requirements = readFileSync(repoPath('docs', '02_specification', 'requirements.md'), 'utf8');
const sources = readdirSync(repoPath('src', 'site'))
  .filter((name) => name.endsWith('.ts'))
  .map((name) => [name, readFileSync(repoPath('src', 'site', name), 'utf8')] as const);

/** The pages written under a fixed name (`index.html` is the landing page, named everywhere). */
function fixedPages(): string[] {
  const names = new Set<string>();
  for (const [, text] of sources) {
    for (const match of text.matchAll(/'([A-Za-z0-9_-]+\.html)'/g)) names.add(match[1] as string);
  }
  names.delete('index.html');
  return [...names].sort();
}

/** The families of pages whose name is built from a prefix, e.g. `compare-<id>-<n>.html`. */
function pagePrefixes(): string[] {
  const prefixes = new Set<string>();
  for (const [, text] of sources) {
    for (const match of text.matchAll(/`([a-z]+(?:-[a-z]+)*-)\$\{[^`]*\.html`/g))
      prefixes.add(match[1] as string);
  }
  return [...prefixes].sort();
}

function siteContentLiterals(): string[] {
  const names = new Set<string>();
  for (const [, text] of sources) {
    for (const match of text.matchAll(/'(site-content\/[^']+)'/g)) names.add(match[1] as string);
  }
  return [...names].sort();
}

describe('the site and its specification (REQ-RES-02)', () => {
  it('finds the pages and files to check', () => {
    expect(fixedPages()).toContain('external-evidence.html');
    expect(pagePrefixes()).toContain('category-');
    expect(siteContentLiterals()).toContain('site-content/external-evidence.yaml');
  });

  it.each(fixedPages())('a requirement names the page %s', (page) => {
    expect(requirements).toContain(page);
  });

  it.each(pagePrefixes())('a requirement names the pages of the family %s…', (prefix) => {
    expect(requirements).toContain(`${prefix}`);
  });

  it.each(readdirSync(repoPath('site-content')).map((name) => `site-content/${name}`))(
    'a requirement names the file %s',
    (file) => {
      expect(requirements).toContain(file.replace(/^site-content\//, ''));
    },
  );

  it.each(siteContentLiterals())('a requirement names the file %s the build reads', (file) => {
    expect(requirements).toContain(file.replace(/^site-content\//, ''));
  });

  it('every file of site-content/ is one the source reads', () => {
    const read = new Set(siteContentLiterals());
    for (const name of readdirSync(repoPath('site-content'))) {
      expect(read, `site-content/${name} is read by no module of src/site/`).toContain(
        `site-content/${name}`,
      );
    }
  });
});
