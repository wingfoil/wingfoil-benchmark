import { heldOutPaths } from '../core/index.js';
import type { Issue, Scenario } from '../core/index.js';
import { heldOutDigests } from '../scenario/index.js';

/**
 * A full hold-out version whose hold-out no longer digests to its card's (requirements 1.70): scoring reads the oracle
 * and, for M-D3 and M-Q2, the held-out seed, and a judge reads the oracle's items, so either one changed since the runs
 * were made would measure something other than what they ran. It is refused, naming each field that differs. One check
 * for `bench score` and the judge's commands (REQ-CLI-15, task-220).
 */
export function heldOutDigestIssues(scenario: Scenario): Issue[] {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined) return [];
  const name = `${scenario.id}@${scenario.version}`;
  if (heldOut.digest === undefined)
    return [{ path: 'holdout_digest', message: `is missing from ${name}'s card` }];
  const card = heldOut.digest;
  const found = heldOutDigests(heldOutPaths(heldOut).dir);
  return (['inputs', 'oracle'] as const)
    .filter((part) => found[part] !== card[part])
    .map((part) => ({
      path: `holdout_digest.${part}`,
      message: `is ${card[part]} in ${name}'s card, and the hold-out's ${part} digest to ${found[part]}`,
    }));
}

/**
 * A run made on another content of its version than the card's (REQ-CLI-15, task-220): the digests its `run.json`
 * recorded are not the card's, or it recorded none, so its output is not one to judge against this oracle.
 */
export function runDigestIssues(
  scenario: Scenario,
  recorded: { readonly inputs: string; readonly oracle: string } | undefined,
): Issue[] {
  const card = scenario.heldOut?.digest;
  if (card === undefined) return [];
  const name = `${scenario.id}@${scenario.version}`;
  if (recorded === undefined) {
    return [
      {
        path: 'run.json holdout_digest',
        message: `is missing: nothing says that the run was made on ${name}'s content`,
      },
    ];
  }
  return (['inputs', 'oracle'] as const)
    .filter((part) => recorded[part] !== card[part])
    .map((part) => ({
      path: `run.json holdout_digest.${part}`,
      message: `is ${recorded[part]}, and ${card[part]} in ${name}'s card: the run was made on another content`,
    }));
}
