import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { COST_COMPONENTS_FILE, componentsOfExecution, writeCostComponents } from '../scoring/index.js';

import { readerHoldout } from './preflight.js';
import { EXIT, report, USAGE } from './shared.js';
import type { Io } from './shared.js';

/** A campaign execution, `<campaign-id>/<n>`: the id is 12 hex digits (REQ-FMT-02), so never a path. */
const CAMPAIGN_EXECUTION = /^([0-9a-f]{12})\/([1-9]\d*)$/;

/**
 * `bench cost-components <campaign-id>/<n>` (REQ-CLI as amended in 1.62, dl-033, task-175): writes the execution's cost
 * by component beside its aggregate, from the stored runs and the transcripts on this machine, and says how many steps
 * a transcript attributed. The decomposition changes no published value: nothing else is written.
 */
export function costComponentsCommand(argv: readonly string[], io: Io, root: string): number {
  const match = argv.length === 1 ? CAMPAIGN_EXECUTION.exec(argv[0] ?? '') : null;
  if (match === null) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  const [, campaign = '', n = ''] = match;
  const executionDir = join(root, 'results', campaign, n);
  if (!existsSync(executionDir)) {
    return report([{ path: `results/${campaign}/${n}`, message: 'does not exist' }], io);
  }
  const holdout = readerHoldout(root);
  if (!holdout.ok) return report(holdout.issues, io);
  const read = componentsOfExecution(executionDir, {
    campaign,
    execution: Number(n),
    ...(holdout.value === undefined ? {} : { holdout: holdout.value }),
  });
  if (!read.ok) return report(read.issues, io);
  writeCostComponents(executionDir, read.value);
  const steps = read.value.comparisons.reduce((sum, entry) => sum + entry.coverage.steps, 0);
  const attributed = read.value.comparisons.reduce((sum, entry) => sum + entry.coverage.attributed_steps, 0);
  io.stdout(
    `cost components: results/${campaign}/${n}/${COST_COMPONENTS_FILE} (${read.value.comparisons.length} ` +
      `comparison${read.value.comparisons.length === 1 ? '' : 's'}, ${attributed} of ${steps} steps attributed from transcripts)\n`,
  );
  return EXIT.ok;
}
