import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { judgeSchema, parseWith, readYamlFile } from '../core/index.js';
import type { Issue, Result } from '../core/index.js';

/**
 * The calibration's sample (REQ-CLI-15, REQ-SCO-22, task-213): `calibration/<id>/<version>/<judge-version>/
 * sample.yaml`, committed beside the digest of `ratings.json`. It holds ids and figures only, never an item's text or
 * a rating: the judge's models, the stored runs to judge, the ceiling, the exchange rate and the element whose
 * recorded consent the spending gate checks.
 */
export const RUN_PATH = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

export const sampleSchema = z.strictObject({
  judge: judgeSchema.omit({ version: true }),
  // Empty until the runs exist: the reference specification is judged before them (T20, task-220)
  runs: z.array(
    z.strictObject({
      // A campaign's execution or a dry run's: §4.8 takes the sample from a scenario's dry runs (task-220)
      execution: z
        .string()
        .regex(/^(?:[0-9a-f]{12}|dry-runs)\/[1-9]\d*$/, 'must be <campaign-id>/<n> or dry-runs/<n>'),
      // A run's path under its scenario's runs, `<arm>/<model>/r<n>`, whose segments name a file: no `..`, no root.
      run: z.string().regex(RUN_PATH, 'must be a run path such as baseline/model/r1'),
    }),
  ),
  ceiling_eur: z.number().positive(),
  // The rate the judges' prices in USD are counted against the ceiling with, as a campaign pins its own
  currency: z.strictObject({ usd_to_eur: z.number().positive() }),
  element: z.string().min(1),
});

/** A sample run's name: its judgment's file, without `.json`, and its `run` in `ratings.json`. */
export function sampleRunKey(entry: { readonly execution: string; readonly run: string }): string {
  // `~` is in no segment of a run path (RUN_PATH) nor of an execution: two runs never share a key (N-147, point 3)
  return `${entry.execution.replace('/', '~')}~${entry.run.replaceAll('/', '~')}`;
}

/** A sample as parsed. */
export type Sample = z.infer<typeof sampleSchema>;

/** Why a sample cannot be judged or calibrated when it lists no run (REQ-CLI-15, task-220). */
export const NO_RUN: Issue = {
  path: 'sample.yaml',
  message: 'lists no run: add the runs to judge before the sample is judged or calibrated',
};

/** The sample of a judge version, read from its committed directory. */
export function readSample(directory: string): Result<Sample> {
  const read = readYamlFile(join(directory, 'sample.yaml'));
  if (!read.ok) return read;
  return parseWith(sampleSchema, read.value, 'sample.yaml');
}

/** Where a scenario version's calibrations are committed: `<root>/calibration/<id>/<version>`. */
export function calibrationDirOf(root: string, id: string, version: string): string {
  return join(root, 'calibration', id, version);
}

/**
 * Where a scenario version's held-out calibration files are: `<holdout>/calibration/<id>/<version>`, the same path as the
 * committed ones under the hold-out's root (`ratings.json`, `judgments/`; ruling on N-145).
 */
export function heldCalibrationDir(holdout: string, id: string, version: string): string {
  return join(holdout, 'calibration', id, version);
}

/** The judge a campaign pins, as the gate compares it. */
export interface PinnedJudge {
  readonly version: string;
  readonly panel: readonly [
    { readonly vendor: 'anthropic' | 'openai'; readonly model: string },
    { readonly vendor: 'anthropic' | 'openai'; readonly model: string },
  ];
  readonly third: { readonly vendor: 'anthropic' | 'openai'; readonly model: string };
}

/** The gate's answer: calibrated, or the reason it is not. */
export type Gate = { readonly calibrated: true } | { readonly calibrated: false; readonly reason: string };

/**
 * REQ-SCO-22's gate: a judge is calibrated only when its version has a `passed` `result.json` and its panel and third
 * are the ones of that version's `sample.yaml`: the version's name alone is not enough, since a change of a model id
 * is a new version. `calibrationDir` is `calibration/<id>/<version>` of the repository: beside the scenario, not in it,
 * since the public tree of a version held out in full holds its card alone (REQ-ARC-03 as amended in 1.70) and its hash
 * covers that tree (a calibration written after the runs would otherwise change what the runs recorded).
 */
export function calibrationGate(calibrationDir: string, judge: PinnedJudge): Gate {
  const directory = join(calibrationDir, judge.version);
  const resultFile = join(directory, 'result.json');
  if (!existsSync(resultFile))
    return { calibrated: false, reason: `has no calibration record for '${judge.version}'` };
  let record: { result?: unknown; judge_version?: unknown };
  try {
    record = JSON.parse(readFileSync(resultFile, 'utf8')) as typeof record;
  } catch {
    return { calibrated: false, reason: `has a result.json for '${judge.version}' that is not JSON` };
  }
  if (record.judge_version !== judge.version || record.result !== 'passed') {
    return { calibrated: false, reason: `has no passed calibration for '${judge.version}'` };
  }
  const sample = readSample(directory);
  if (!sample.ok) return { calibrated: false, reason: `has no readable sample.yaml for '${judge.version}'` };
  const calibrated = sample.value.judge;
  // What the calibration was made with is what `result.json` records (from the judgments themselves), and the
  // sample.yaml must agree with it: editing the sample and the pin together does not move a calibration to new models.
  const made = recordedModels(record);
  const pinned = modelsOf(judge.panel, judge.third);
  const sampled = modelsOf(calibrated.panel, calibrated.third);
  if (made === undefined) {
    return { calibrated: false, reason: `has a result.json for '${judge.version}' that names no models` };
  }
  if (made !== idsOf(pinned) || sampled !== pinned) {
    const named = made === idsOf(pinned) ? idsOf(sampled) : made;
    return {
      calibrated: false,
      reason:
        `'${judge.version}' was calibrated with other models than the campaign's pin (${named.replaceAll('|', ', ')}): ` +
        'a change of a model id is a new judge version',
    };
  }
  return { calibrated: true };
}

/** A panel's models as one comparable text: the two panel models in any order, then the third. */
function modelsOf(
  panel: readonly { vendor: string; model: string }[],
  third: { vendor: string; model: string },
) {
  const named = panel.map((entry) => `${entry.vendor}:${entry.model}`).sort();
  return `${named.join('|')}|${third.vendor}:${third.model}`;
}

/** The model ids of a {@link modelsOf} text, without the vendors. */
function idsOf(models: string): string {
  const ids = models.split('|').map((entry) => entry.slice(entry.indexOf(':') + 1));
  return [...ids.slice(0, 2).sort(), ids[2]].join('|');
}

/** The models `result.json` records, in the form of {@link idsOf}: a judgment holds the ids, never the vendors. */
function recordedModels(record: object): string | undefined {
  const { judges, third } = record as { judges?: unknown; third?: { model?: unknown } };
  if (!Array.isArray(judges) || judges.length !== 2 || typeof third?.model !== 'string') return undefined;
  const models = judges.map((entry: { model?: unknown }) => entry.model);
  return models.every((model) => typeof model === 'string')
    ? `${(models as string[]).sort().join('|')}|${third.model}`
    : undefined;
}
