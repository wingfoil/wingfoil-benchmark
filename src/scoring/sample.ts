import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { judgeSchema, parseWith, readYamlFile } from '../core/index.js';
import type { Result } from '../core/index.js';

/**
 * The calibration's sample (REQ-CLI-15, REQ-SCO-22, task-213): `scenarios/<id>/<version>/calibration/<judge-version>/
 * sample.yaml`, committed beside the digest of `ratings.json`. It holds ids and figures only, never an item's text or
 * a rating: the judge's models, the stored runs to judge, the ceiling and the element whose recorded consent the
 * spending gate checks.
 */
export const sampleSchema = z.strictObject({
  judge: judgeSchema.omit({ version: true }),
  runs: z
    .array(
      z.strictObject({
        execution: z.string().regex(/^[0-9a-f]{12}\/[1-9]\d*$/, 'must be <campaign-id>/<n>'),
        run: z.string().min(1),
      }),
    )
    .min(1),
  ceiling_eur: z.number().positive(),
  element: z.string().min(1),
});

/** A sample as parsed. */
export type Sample = z.infer<typeof sampleSchema>;

/** The sample of a judge version, read from its committed directory. */
export function readSample(directory: string): Result<Sample> {
  const read = readYamlFile(join(directory, 'sample.yaml'));
  if (!read.ok) return read;
  return parseWith(sampleSchema, read.value, 'sample.yaml');
}

/** The judge a campaign pins, as the gate compares it. */
export interface PinnedJudge {
  readonly version: string;
  readonly panel: readonly [
    { readonly vendor: string; readonly model: string },
    { readonly vendor: string; readonly model: string },
  ];
  readonly third: { readonly vendor: string; readonly model: string };
}

/** The gate's answer: calibrated, or the reason it is not. */
export type Gate = { readonly calibrated: true } | { readonly calibrated: false; readonly reason: string };

const same = (a: { vendor: string; model: string }, b: { vendor: string; model: string }): boolean =>
  a.vendor === b.vendor && a.model === b.model;

/**
 * REQ-SCO-22's gate: a judge is calibrated only when its version has a `passed` `result.json` and its panel and third
 * are the ones of that version's `sample.yaml`: the version's name alone is not enough, since a change of a model id
 * is a new version. `scenarioDir` is `scenarios/<id>/<version>`.
 */
export function calibrationGate(scenarioDir: string, judge: PinnedJudge): Gate {
  const directory = join(scenarioDir, 'calibration', judge.version);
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
  if (
    !same(calibrated.panel[0], judge.panel[0]) ||
    !same(calibrated.panel[1], judge.panel[1]) ||
    !same(calibrated.third, judge.third)
  ) {
    return {
      calibrated: false,
      reason:
        `'${judge.version}' was calibrated with other models than the campaign's pin ` +
        `(${calibrated.panel[0].model}, ${calibrated.panel[1].model}, ${calibrated.third.model}): ` +
        'a change of a model id is a new judge version',
    };
  }
  return { calibrated: true };
}
