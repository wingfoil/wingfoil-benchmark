import { join } from 'node:path';
import { z } from 'zod';

import { fail, ok, parseWith, readYamlFile } from '../core/index.js';
import type { Result } from '../core/index.js';

import { escapeHtml as e, page, title } from './render.js';
import type { SiteModel } from './model.js';

/** Where the register of external sources is versioned, in the repository (REQ-RES-02 and REQ-RES-09 as amended in 1.64, task-181). */
export const EXTERNAL_EVIDENCE_FILE = 'site-content/external-evidence.yaml';

/** The page's name, beside the method page that links it. */
export const EXTERNAL_EVIDENCE_PAGE = 'external-evidence.html';

/** The grades of the vision note X_external-benchmarks-2026-11-25.md, best first. */
export const GRADES = ['A', 'B', 'C', 'D'] as const;

/** What each grade says, as the page prints it. */
export const GRADE_MEANING: Readonly<Record<(typeof GRADES)[number], string>> = {
  A: 'primary, independent, method stated',
  B: 'primary, preprint or single run or small n',
  C: 'secondary write-up, or primary with commercial interest',
  D: 'vendor-run claims about its own product',
};

/** The marks the vision note puts on a figure: S from a model-made summary of a page, 2nd second-hand. */
const MARKS = { S: 'from a model-made summary of the page, not verbatim', '2nd': 'second-hand' } as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const figureSchema = z.strictObject({
  label: z.string().min(1),
  value: z.union([z.string().min(1), z.number()]).transform(String),
  mark: z.enum(['S', '2nd']).optional(),
  verified: z.union(
    [z.literal('unverified'), z.string().regex(DATE, "must be a date, YYYY-MM-DD, or 'unverified'")],
    {
      error: "is required: a figure is 'verified: <date>' or 'unverified'",
    },
  ),
});

const sourceSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, 'must be kebab-case'),
  name: z.string().min(1),
  url: z.url(),
  more_urls: z.array(z.url()).optional(),
  kind: z.string().min(1),
  date: z.string().min(1),
  run_by: z.string().min(1),
  grade: z.enum(GRADES, { error: 'is required: a source has a grade A, B, C or D' }),
  grade_note: z.string().min(1).optional(),
  measured: z.string().min(1),
  figures: z.array(figureSchema),
});

const registerSchema = z
  .strictObject({ sources: z.array(sourceSchema).min(1) })
  .refine(
    (register) => new Set(register.sources.map((source) => source.id)).size === register.sources.length,
    {
      message: 'must not name a source twice',
      path: ['sources'],
    },
  );

export type ExternalSource = z.output<typeof sourceSchema>;
export type ExternalFigure = ExternalSource['figures'][number];

/**
 * The register of external sources of `root` (REQ-RES-09 as amended in 1.64, task-181). A source without a grade, or a figure without
 * its verification state, is refused naming the field; so is a file that cannot be read.
 */
export function loadExternalEvidence(root: string): Result<ExternalSource[]> {
  const read = readYamlFile(join(root, EXTERNAL_EVIDENCE_FILE));
  if (!read.ok)
    return fail(read.issues.map((issue) => ({ path: EXTERNAL_EVIDENCE_FILE, message: issue.message })));
  const parsed = parseWith(registerSchema, read.value, EXTERNAL_EVIDENCE_FILE);
  if (!parsed.ok) {
    return fail(
      parsed.issues.map((issue) => ({
        path: `${EXTERNAL_EVIDENCE_FILE}: ${issue.path}`.replace(/: $/, ''),
        message: issue.message,
      })),
    );
  }
  return ok(parsed.value.sources);
}

/** The day a source's figures were last read at the primary source: the latest date among them, else none. */
export function lastVerified(source: ExternalSource): string | undefined {
  const dates = source.figures.flatMap((figure) =>
    figure.verified === 'unverified' ? [] : [figure.verified],
  );
  return dates.length === 0 ? undefined : dates.sort().at(-1);
}

/**
 * One figure as the page shows it. Only a verified figure shows its number (REQ-RES-09 as amended in 1.64): an unverified one shows
 * its label and "not yet verified", so no unchecked number reaches a reader.
 */
export function figureHtml(figure: ExternalFigure): string {
  if (figure.verified === 'unverified')
    return `<li class="unverified">${e(figure.label)}: <em>not yet verified</em></li>\n`;
  const mark =
    figure.mark === undefined
      ? ''
      : ` <span class="mark" title="${e(MARKS[figure.mark])}">[${figure.mark}]</span>`;
  return (
    `<li class="verified">${e(figure.label)}: <strong>${e(figure.value)}</strong>${mark} ` +
    `(verified ${e(figure.verified)} at its primary source)</li>\n`
  );
}

function sourceHtml(source: ExternalSource): string {
  const verified = lastVerified(source);
  const urls = [source.url, ...(source.more_urls ?? [])]
    .map((url) => `<a href="${e(url)}">${e(url)}</a>`)
    .join(' · ');
  const figures =
    source.figures.length === 0
      ? '<p>This source gives no figures.</p>\n'
      : `<ul>\n${source.figures.map(figureHtml).join('')}</ul>\n`;
  return (
    `<section id="${e(source.id)}">\n<h3>${e(source.name)}</h3>\n<dl>\n` +
    `<dt>Kind</dt><dd>${e(source.kind)}</dd>\n` +
    `<dt>Run by</dt><dd>${e(source.run_by)}</dd>\n` +
    `<dt>Date</dt><dd>${e(source.date)}</dd>\n` +
    `<dt>Grade</dt><dd class="grade">${source.grade} — ${e(GRADE_MEANING[source.grade])}` +
    `${source.grade_note === undefined ? '' : `; ${e(source.grade_note)}`}</dd>\n` +
    `<dt>What it measured</dt><dd>${e(source.measured)}</dd>\n` +
    `<dt>Last verified at its primary source</dt><dd>${verified === undefined ? 'not yet verified' : e(verified)}</dd>\n` +
    `<dt>Where</dt><dd>${urls}</dd>\n</dl>\n` +
    `<h4>Figures cited</h4>\n${figures}</section>\n`
  );
}

/**
 * The external-evidence page body (REQ-RES-09 as amended in 1.64, task-181): the statement that these figures are not this benchmark's
 * results, the grades, then each source. No result page reads the register, and nothing here is a result.
 */
export function externalEvidenceHtml(sources: readonly ExternalSource[]): string {
  const grades = GRADES.map(
    (grade) => `<li><strong>${grade}</strong> — ${e(GRADE_MEANING[grade])}</li>\n`,
  ).join('');
  return (
    '<h1>External evidence</h1>\n' +
    '<p class="statement"><strong>These figures are not the results of this benchmark.</strong> They come from other ' +
    'people&#39;s work, are context and a source of hypotheses, and are never mixed with a result. Every figure is ' +
    'shown as a number only after it was re-read at its primary source, on the date given; until then the page says ' +
    '“not yet verified”. A source is always named with its grade.</p>\n' +
    `<h2>Grades</h2>\n<ul>\n${grades}</ul>\n<h2>Sources</h2>\n${sources.map(sourceHtml).join('')}`
  );
}

/**
 * The external-evidence page, written beside the method page (REQ-RES-09 as amended in 1.64, task-181). The register is read from
 * `site-content/external-evidence.yaml`; a missing or invalid one refuses the build, as the eligibility page's does.
 * No date from the build: the verification dates are the register's.
 */
export function externalEvidencePage(root: string, model: SiteModel): Result<string> {
  const sources = loadExternalEvidence(root);
  if (!sources.ok) return sources;
  return ok(
    page(
      `External evidence — ${title(model)}`,
      `<p><a href="method.html">← How the benchmark works</a></p>\n${externalEvidenceHtml(sources.value)}`,
      2,
    ),
  );
}
