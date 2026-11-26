import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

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
  const ledger = join(repoRoot, 'docs', 'calibration', `${element.release ?? 'unreleased'}-ledger.md`);
  mkdirSync(dirname(ledger), { recursive: true });
  if (!existsSync(ledger)) {
    writeFileSync(
      ledger,
      `# Spending ledger — release ${element.release ?? 'unreleased'}\n\n${LEDGER_HEADER}`,
    );
  }
  const present = new Set(readFileSync(ledger, 'utf8').split('\n').map(ledgerIdentity));
  const fresh = run.stdout.split('\n').filter((line) => line !== '' && !present.has(ledgerIdentity(line)));
  if (fresh.length > 0) {
    const text = readFileSync(ledger, 'utf8');
    appendFileSync(ledger, `${text.endsWith('\n') ? '' : '\n'}${fresh.join('\n')}\n`);
  }
  return { written: fresh.length };
}
