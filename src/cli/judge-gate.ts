import { join } from 'node:path';

import { judgeSchema, readYamlFile } from '../core/index.js';
import type { Issue } from '../core/index.js';
import { calibrationDirOf, calibrationGate } from '../scoring/index.js';
import type { PinnedJudge } from '../scoring/index.js';

/** What the gate needs of a loaded scenario: its id, version and whether it has items to judge. */
export interface GatedScenario {
  readonly id: string;
  readonly version: string;
  readonly oracle: { readonly expected: readonly unknown[]; readonly ambiguities: readonly unknown[] };
}

/**
 * REQ-SCO-22's gate in `campaign validate`: a campaign that pins a judge and runs a scenario with items to judge needs
 * that scenario version's calibration of the judge version, `passed` and made with the pinned models. One issue per
 * scenario that lacks it.
 */
export function judgeGateIssues(
  judge: PinnedJudge | undefined,
  scenarios: readonly GatedScenario[],
  root: string,
): Issue[] {
  if (judge === undefined) return [];
  return gateIssues(
    judge,
    scenarios
      .filter((scenario) => scenario.oracle.expected.length + scenario.oracle.ambiguities.length > 0)
      // The repository's `calibration/<id>/<version>`, from the root the caller gives: a loaded scenario's directory is
      // the hold-out's for a version held out in full, so it never says where the calibration is.
      .map((scenario) => ({
        id: scenario.id,
        version: scenario.version,
        dir: calibrationDirOf(root, scenario.id, scenario.version),
      })),
  );
}

/**
 * REQ-SCO-22's gate in `score`: whether the judge pinned by the execution's own `campaign.yaml` has a `passed`
 * calibration, made with those models, for the scenario version. An execution that pins no judge, or whose pin cannot
 * be read, has none: a judgment found beside its runs is `not calibrated`.
 */
export function executionJudgeCalibrated(
  executionDir: string,
  root: string,
  scenario: { readonly id: string; readonly version: string },
): boolean {
  const file = readYamlFile(join(executionDir, 'campaign.yaml'));
  if (!file.ok || typeof file.value !== 'object' || file.value === null) return false;
  const pin = judgeSchema.safeParse((file.value as { judge?: unknown }).judge);
  if (!pin.success) return false;
  return calibrationGate(calibrationDirOf(root, scenario.id, scenario.version), pin.data).calibrated;
}

/**
 * The gate for the scenarios given, whatever their items: the one computation `campaign validate` and `bench judge` share,
 * from `calibrationGate` and the files of each scenario's directory, never from a port.
 */
export function gateIssues(
  judge: PinnedJudge,
  scenarios: readonly { readonly id: string; readonly version: string; readonly dir: string }[],
): Issue[] {
  return scenarios.flatMap((scenario): Issue[] => {
    const gate = calibrationGate(scenario.dir, judge);
    return gate.calibrated
      ? []
      : [
          {
            path: 'judge.version',
            message: `${scenario.id}@${scenario.version} ${gate.reason} (REQ-SCO-22): its judged figures would be not calibrated`,
          },
        ];
  });
}
