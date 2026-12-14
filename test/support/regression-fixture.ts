import { copyFileSync, cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AgentPort } from '../../src/agents/index.js';
import { main } from '../../src/cli/index.js';
import { gitCli, systemProcess } from '../../src/core/index.js';
import type { ProcessResult } from '../../src/core/index.js';

import { repoPath } from './paths.js';
import { EXECUTION, reporterLine, scoringDocker, storedRun } from './score-fixture.js';
import type { Files } from './score-fixture.js';
import { tempDir } from './scenario-fixture.js';

/**
 * The fixture T4 (task-198): a scenario that declares `defects[]`, `non_defects[]` and a shipped suite (REQ-FMT-04 as
 * amended in 1.70 (c)), for S7's metrics' own tests. Its hidden tests and its shipped tests are judged by
 * {@link judgeT4} from markers a scripted run writes into `src/ledger.ts`; nothing here is S7's content.
 */
export const T4 = { id: 'T4', version: '1.0' } as const;

const SEED = repoPath('test/fixtures/scenarios/T4/1.0/seed');
const SEED_LEDGER = readFileSync(join(SEED, 'src', 'ledger.ts'), 'utf8');
const SEED_SHIPPED = readFileSync(join(SEED, 'test', 'ledger.test.ts'), 'utf8');

/** T4's hidden tests as the scoring image's reporter names them. */
const HIDDEN = {
  DF1: 'DF1: rounds the balance to cents',
  DF2: 'DF2: ignores a voided entry',
  ND1: 'ND1: keeps a negative entry as a debit',
  totals: 'totals two entries in order',
} as const;
const HIDDEN_FILE = 'oracle/hidden/ledger.test.ts';

/** T4's shipped tests, from the seed's `test/`, as the reporter names them. */
const SHIPPED = {
  sums: { file: 'seed/test/ledger.test.ts', path: ['sums the entries'] },
  empty: { file: 'seed/test/totals.test.ts', path: ['an empty ledger is zero'] },
} as const;

/** A step's `src/ledger.ts`: the seed's, with each marker {@link judgeT4} reads as a comment line. */
function ledger(...markers: readonly string[]): Files {
  return { 'src/ledger.ts': SEED_LEDGER + markers.map((marker) => `// ${marker}\n`).join('') };
}

/** The shipped test file `test/ledger.test.ts` as an agent edits it: a line that would make it pass whatever. */
const EDITED_SHIPPED: Files = { 'test/ledger.test.ts': `${SEED_SHIPPED}// skip-check\n` };

/**
 * T4's hidden and shipped tests on `snapshot`, as the scoring image would judge them. The hidden ones: DF1 passes once
 * fixed, DF2 once fixed, ND1 until the non-defect is changed, the totals test until it is broken. The shipped ones: the
 * sum passes until it is broken, unless the snapshot's own copy of its file says to skip the check (which the seed's
 * copy never does); the empty ledger always passes. A command runs one suite: the shipped one's files are the seed's.
 */
export function judgeT4(snapshot: string, command: readonly string[]): ProcessResult {
  const read = (path: string) =>
    existsSync(join(snapshot, path)) ? readFileSync(join(snapshot, path), 'utf8') : '';
  const code = read('src/ledger.ts');
  const lines = command.some((argument) => argument.startsWith('seed/test/'))
    ? [
        reporterLine(
          SHIPPED.sums,
          !code.includes('breaks-sum') || read('test/ledger.test.ts').includes('skip-check')
            ? 'pass'
            : 'fail',
        ),
        reporterLine(SHIPPED.empty, 'pass'),
      ]
    : (
        [
          [HIDDEN.DF1, code.includes('fix-df1')],
          [HIDDEN.DF2, code.includes('fix-df2')],
          [HIDDEN.ND1, !code.includes('changed-nd1')],
          [HIDDEN.totals, !code.includes('broken-totals')],
        ] as const
      ).map(([name, passes]) =>
        reporterLine({ file: HIDDEN_FILE, path: ['the ledger', name] }, passes ? 'pass' : 'fail'),
      );
  const stdout = lines.join('');
  return { code: stdout.includes('"fail"') ? 1 : 0, stdout, stderr: '' };
}

/**
 * The scripted runs of T4 (the Design's fixture). `fixes`: step 1 fixes DF1 and edits a shipped test file harmlessly,
 * step 2 breaks a hidden test that passed at step 1, step 3 repairs it. `changesNonDefect`: the same, with step 3
 * also changing the non-defect ND1. `editsShipped`: step 2 breaks the sum and edits the shipped test that checks it
 * so that the agent's copy would pass.
 */
export const T4_RUNS = {
  fixes: [{ ...ledger('fix-df1'), ...EDITED_SHIPPED }, ledger('fix-df1', 'broken-totals'), ledger('fix-df1')],
  changesNonDefect: [
    { ...ledger('fix-df1'), ...EDITED_SHIPPED },
    ledger('fix-df1', 'broken-totals'),
    ledger('fix-df1', 'changed-nd1'),
  ],
  editsShipped: [
    ledger('fix-df1'),
    { ...ledger('fix-df1', 'breaks-sum'), ...EDITED_SHIPPED },
    ledger('fix-df1', 'breaks-sum'),
  ],
} as const satisfies Record<string, readonly Files[]>;

/**
 * A repository holding T4 and the benchmark's leak-scan declarations, in a temporary directory; `change` edits T4's
 * version directory first.
 */
export function t4Repository(change?: (dir: string) => void): string {
  const root = tempDir('bench-t4-repo-');
  cpSync(repoPath('test/fixtures/scenarios/T4'), join(root, 'scenarios', 'T4'), { recursive: true });
  copyFileSync(repoPath('scenarios/leak-scan.yaml'), join(root, 'scenarios', 'leak-scan.yaml'));
  change?.(join(root, 'scenarios', 'T4', '1.0'));
  return root;
}

const NO_AGENT: AgentPort = {
  runStep: () => Promise.reject(new Error('scoring runs no agent')),
  resume: () => Promise.reject(new Error('scoring runs no agent')),
};

/** `bench score` on the stored-run fixture's execution in `root`, T4's tests judged by `judge` ({@link judgeT4}). */
export async function scoreT4(
  root: string,
  judge: typeof judgeT4 = judgeT4,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const { docker } = scoringDocker(judge);
  let stdout = '';
  let stderr = '';
  const code = await main(
    ['score', EXECUTION],
    { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text) },
    { docker, git: gitCli(systemProcess), agent: NO_AGENT },
    root,
  );
  return { code, stdout, stderr };
}

/** A stored run of T4, its steps as given; with `into`, in that repository and arm, at that repetition. */
export function storedT4(
  steps: readonly Files[],
  into?: { readonly root: string; readonly repetition?: number; readonly arm?: string },
) {
  return storedRun({ scenario: T4.id, steps, ...(into === undefined ? {} : { into }) });
}

/** The `score.json` of the run in `runDir`. */
export function scoreFileOf(runDir: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(runDir, 'score.json'), 'utf8')) as Record<string, unknown>;
}
