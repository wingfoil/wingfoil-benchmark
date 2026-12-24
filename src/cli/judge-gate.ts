import type { Issue } from '../core/index.js';
import { calibrationGate } from '../scoring/index.js';
import type { PinnedJudge } from '../scoring/index.js';

/** What the gate needs of a loaded scenario: its id, version, directory and whether it has items to judge. */
export interface GatedScenario {
  readonly id: string;
  readonly version: string;
  readonly dir: string;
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
): Issue[] {
  if (judge === undefined) return [];
  return gateIssues(
    judge,
    scenarios.filter((scenario) => scenario.oracle.expected.length + scenario.oracle.ambiguities.length > 0),
  );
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
