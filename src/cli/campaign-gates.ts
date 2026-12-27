import { spawnSync } from 'node:child_process';
import {
  accessSync,
  appendFileSync,
  constants,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

import { loadCampaign } from '../campaign/index.js';
import type { Issue } from '../core/index.js';

/** Where the campaign elements live, under the repository (the memory's `campaign` type). */
const ELEMENTS_DIR = join('docs', 'memory', 'campaign');

/**
 * The states of a campaign element after its spending gate (campaign-cycle: draft → pending (gate: spend) → approved →
 * running → scored → reviewed → published): a run starts from `approved`, a resume from `running`, and the later
 * states are kept so that a rerun of a scored campaign is not refused for its progress.
 */
const PAST_SPENDING_GATE = ['approved', 'running', 'scored', 'reviewed', 'published'];

/** The campaign element that names a campaign file, as the gate reads it. */
export interface CampaignElement {
  readonly id: string;
  readonly status: string;
  readonly release: string | undefined;
  /** The element's file, relative to the repository. */
  readonly path: string;
}

/** The frontmatter of a Markdown element, or undefined without one. */
function frontmatter(text: string): Record<string, unknown> | undefined {
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  if (match === null) return undefined;
  try {
    const data: unknown = parse(match[1] ?? '');
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The campaign elements of `repoRoot` whose `campaign_file` is `campaignFile` (relative, `/`-separated). */
function elementsNaming(repoRoot: string, campaignFile: string): CampaignElement[] {
  const directory = join(repoRoot, ELEMENTS_DIR);
  if (!existsSync(directory)) return [];
  const found: CampaignElement[] = [];
  for (const name of readdirSync(directory).sort()) {
    if (!name.endsWith('.md')) continue;
    const data = frontmatter(readFileSync(join(directory, name), 'utf8'));
    if (data === undefined || data['campaign_file'] !== campaignFile) continue;
    found.push({
      id: typeof data['id'] === 'string' ? data['id'] : name.replace(/\.md$/, ''),
      status: typeof data['status'] === 'string' ? data['status'] : '',
      release: typeof data['release'] === 'string' ? data['release'] : undefined,
      path: join(ELEMENTS_DIR, name).split('\\').join('/'),
    });
  }
  return found;
}

/**
 * The campaign element of the campaign with identity `campaignId` (REQ-FMT-02): the one whose `campaign_file` resolves
 * to it. A judgment of an execution is covered by that element's spending gate (REQ-CLI-15, dl-022). More than one is
 * returned when several files resolve to the same campaign.
 */
export function elementsOfCampaign(repoRoot: string, campaignId: string): CampaignElement[] {
  const directory = join(repoRoot, ELEMENTS_DIR);
  if (!existsSync(directory)) return [];
  const found: CampaignElement[] = [];
  for (const name of readdirSync(directory).sort()) {
    if (!name.endsWith('.md')) continue;
    const data = frontmatter(readFileSync(join(directory, name), 'utf8'));
    const file = data?.['campaign_file'];
    if (typeof file !== 'string' || file.includes('..') || !existsSync(join(repoRoot, file))) continue;
    const loaded = loadCampaign(join(repoRoot, file));
    if (!loaded.ok || loaded.value.id !== campaignId) continue;
    found.push({
      id: typeof data?.['id'] === 'string' ? data['id'] : name.replace(/\.md$/, ''),
      status: typeof data?.['status'] === 'string' ? data['status'] : '',
      release: typeof data?.['release'] === 'string' ? data['release'] : undefined,
      path: join(ELEMENTS_DIR, name).split('\\').join('/'),
    });
  }
  return found;
}

/** Whether a campaign element is past its spending gate (REQ-CLI-03). */
export function pastSpendingGate(element: Pick<CampaignElement, 'status'>): boolean {
  return PAST_SPENDING_GATE.includes(element.status);
}

/**
 * The statuses that record the approver's consent to spend (requirements 1.81): a task in backlog, in-progress or
 * in-review, a bug approved. Any other status (done, approved task, deprecated, fixed, unknown, empty) records none.
 */
const CONSENTED: Readonly<Record<string, readonly string[]>> = {
  task: ['backlog', 'in-progress', 'in-review'],
  bug: ['approved'],
};

/**
 * The task or bug `id` (`docs/memory/task/<id>.md` or `docs/memory/bug/<id>.md`) and whether it records the approver's
 * consent to spend (dl-022): its file exists and its status is one that records consent (an allow list per type).
 * `undefined` when no such element exists. An id that is not a file name is none.
 */
export function workElementConsent(
  repoRoot: string,
  id: string,
): { readonly status: string; readonly consent: boolean } | undefined {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(id)) return undefined;
  for (const type of ['task', 'bug']) {
    const file = join(repoRoot, 'docs', 'memory', type, `${id}.md`);
    if (!existsSync(file)) continue;
    const status = frontmatter(readFileSync(file, 'utf8'))?.['status'];
    const text = typeof status === 'string' ? status : '';
    return { status: text, consent: CONSENTED[type]?.includes(text) ?? false };
  }
  return undefined;
}

/**
 * The gates of `bench campaign run` (REQ-CLI-03 as amended, task-166), before anything is estimated or built: the
 * campaign file names an element (a campaign element whose `campaign_file` it is), exactly one, and that element is
 * past its spending gate. The approver's gates are the element's; the runner no longer launches around them.
 */
export function campaignGate(
  repoRoot: string,
  campaignFile: string,
): { readonly element?: CampaignElement; readonly issues: readonly Issue[] } {
  const file = relative(repoRoot, campaignFile).split('\\').join('/');
  const elements = elementsNaming(repoRoot, file);
  const refuse = (message: string) => ({
    issues: [{ path: 'campaign', message: `not started: ${message}` }],
  });
  if (elements.length === 0) {
    return refuse(
      `no campaign element in ${ELEMENTS_DIR.split('\\').join('/')}/ names ${file} as its campaign_file: ` +
        'file the element and pass its spending gate (pending → approved) first',
    );
  }
  if (elements.length > 1) {
    return refuse(`${elements.map((e) => e.id).join(', ')} all name ${file}: one campaign file, one element`);
  }
  const [element] = elements as [CampaignElement];
  if (!PAST_SPENDING_GATE.includes(element.status)) {
    return refuse(
      `${element.id} is ${element.status === '' ? 'without a status' : element.status}, and records no spending ` +
        `consent: its spending gate (pending → approved) must pass first (${PAST_SPENDING_GATE.join(', ')} are past it)`,
    );
  }
  return { element, issues: [] };
}

/** The ledger's table header, as docs/calibration/<release>-ledger.md opens its table. */
const LEDGER_HEADER =
  '| Date | Element | Kind | Consent | Model | Ceiling | Cost | Source |\n|---|---|---|---|---|---|---|---|\n';

/**
 * A ledger line's stable identity: its Source cell (the run directory) and its attempt. The other cells change between
 * calls (the Consent cell names the element's status at the time), so a line is never compared whole. A line without a
 * run directory (the header, prose) is its own identity.
 */
export function ledgerIdentity(line: string): string {
  const source = /`(results\/[^`]+?)\/`/.exec(line)?.[1];
  if (source === undefined) return line;
  return `${source}#${/; attempt (\d+)/.exec(line)?.[1] ?? '1'}`;
}

/**
 * Append the ledger line of every run of the execution `results/<execution>/` to the release's ledger
 * (`docs/calibration/<release>-ledger.md`), through `scripts/ledger-lines.mjs`'s format (task-166, task-161): one line
 * per run, whatever the agent. A line whose run directory and attempt are already in the ledger is not written again, so that a resume adds only the
 * runs it ran and the attempts it added (a run's line names its attempt). Returns the lines written.
 */
export function appendLedgerLines(
  repoRoot: string,
  element: CampaignElement,
  execution: string,
  ceilingEur: number,
): { readonly written: number; readonly error?: string } {
  const script = fileURLToPath(new URL('../../scripts/ledger-lines.mjs', import.meta.url));
  // The element's file is known: link it from the ledger (docs/calibration/) rather than rebuilding its path.
  const link = `[${element.id.split('-').slice(0, 2).join('-')}](../../${element.path})`;
  const run = spawnSync(
    process.execPath,
    [
      script,
      'campaign',
      repoRoot,
      '--element',
      link,
      '--consent',
      `${element.id} ${element.status} at launch (spending gate passed)`,
      '--ceiling',
      `${ceilingEur} € for the campaign`,
      '--execution',
      execution,
    ],
    { encoding: 'utf8' },
  );
  if (run.status !== 0) return { written: 0, error: `ledger-lines.mjs failed: ${run.stderr.trim()}` };
  const ledger = ledgerFile(repoRoot, element.release);
  const present = new Set(readFileSync(ledger, 'utf8').split('\n').map(ledgerIdentity));
  const fresh = run.stdout.split('\n').filter((line) => line !== '' && !present.has(ledgerIdentity(line)));
  if (fresh.length > 0) appendLines(ledger, fresh);
  return { written: fresh.length };
}

/** The ledger of `release`, `docs/calibration/<release>-ledger.md`, created with its header when it is not there. */
function ledgerFile(repoRoot: string, release: string | undefined): string {
  const ledger = join(repoRoot, 'docs', 'calibration', `${release ?? 'unreleased'}-ledger.md`);
  mkdirSync(dirname(ledger), { recursive: true });
  if (!existsSync(ledger)) {
    writeFileSync(ledger, `# Spending ledger — release ${release ?? 'unreleased'}\n\n${LEDGER_HEADER}`);
  }
  return ledger;
}

function appendLines(ledger: string, lines: readonly string[]): void {
  const text = readFileSync(ledger, 'utf8');
  appendFileSync(ledger, `${text.endsWith('\n') ? '' : '\n'}${lines.join('\n')}\n`);
}

/** What a judging that made a call says in the release's ledger (REQ-NFR-06, task-217): counts and ids only. */
export interface JudgingLine {
  readonly date: string;
  /** The element whose recorded consent covered it (a campaign element, a task or a bug). */
  readonly element: string;
  readonly kind: string;
  readonly models: readonly string[];
  readonly ceilingEur: number;
  readonly costUsd: number;
  readonly costEur: number;
  /** The calls whose usage never arrived, counted at their highest possible cost. */
  readonly countedAtMost: number;
  readonly source: string;
}

/** The file of the campaign element, task or bug `id`, if any, and its frontmatter's texts. */
function elementOf(repoRoot: string, id: string) {
  const found = ['campaign', 'task', 'bug']
    .map((type) => join('docs', 'memory', type, `${id}.md`))
    .find((path) => existsSync(join(repoRoot, path)));
  const data = found === undefined ? undefined : frontmatter(readFileSync(join(repoRoot, found), 'utf8'));
  return { found, text: (key: string) => (typeof data?.[key] === 'string' ? data[key] : undefined) };
}

/** Why the ledger of `element`'s release cannot be written, if so: nothing is created here. */
export function judgingLedgerIssue(repoRoot: string, element: string): Issue | undefined {
  const release = elementOf(repoRoot, element).text('release');
  let path = join(repoRoot, 'docs', 'calibration', `${release ?? 'unreleased'}-ledger.md`);
  while (!existsSync(path) && dirname(path) !== path) path = dirname(path);
  try {
    accessSync(path, constants.W_OK);
    return undefined;
  } catch {
    return { path: 'ledger', message: `${path} cannot be written: a judging's cost would not be recorded` };
  }
}

/** Appends a judging's line to the ledger of its element's release: one per judging, stopped ones included. */
export function appendJudgingLine(repoRoot: string, line: JudgingLine): void {
  const { found, text } = elementOf(repoRoot, line.element);
  const short = line.element.split('-').slice(0, 2).join('-');
  const cells = [
    line.date,
    found === undefined ? line.element : `[${short}](../../${found.split('\\').join('/')})`,
    line.kind,
    `${line.element} ${text('status') ?? 'without a status'} at launch (spending gate passed)`,
    line.models.join(', '),
    `${line.ceilingEur.toFixed(4)} € left at launch`,
    `${line.costUsd.toFixed(4)} USD (${line.costEur.toFixed(4)} €), billed by the vendors' APIs (\`price-table\`)` +
      (line.countedAtMost === 0
        ? ''
        : `; ${line.countedAtMost} call${line.countedAtMost === 1 ? '' : 's'} counted at the highest possible cost`),
    `\`${line.source}\``,
  ];
  appendLines(ledgerFile(repoRoot, text('release')), [`| ${cells.join(' | ')} |`]);
}
