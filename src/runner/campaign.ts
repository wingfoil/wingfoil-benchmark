import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { docsGeneratorOf } from '../arms/index.js';
import { loadCampaign } from '../campaign/index.js';
import type { Campaign } from '../campaign/index.js';
import {
  answersPolicyIssue,
  baseArmOf,
  fail,
  harnessCoverage,
  heldOutPaths,
  ok,
  verdictPolicyIssue,
} from '../core/index.js';
import type { Arm, Issue, Result, Scenario } from '../core/index.js';
import { versionChange } from '../results/index.js';
import { inputsDigest, loadScenario, reviewPromptIssues } from '../scenario/index.js';
import type { LoadOptions } from '../scenario/index.js';

import { configuredIssues } from './configured-pins.js';
import { harnessPinIssues } from './harness-pins.js';
import { loadPinnedArm, pinnedDigestIssue } from './pinned-arm.js';
import { sessionRecordRefusal } from './session-record.js';

/** A valid campaign with every scenario and every arm it names loaded, in the campaign's order. */
export interface CheckedCampaign {
  /** The campaign file, validated, with its identity. */
  readonly campaign: Campaign;
  /** The scenarios it names, loaded, in the campaign's order. */
  readonly scenarios: readonly Scenario[];
  /** The arm definitions it names (REQ-FMT-05), loaded, in the campaign's order. */
  readonly arms: readonly Arm[];
}

/**
 * Load the campaign file `file` and every scenario and arm it names (REQ-CLI-01, REQ-FMT-05). A
 * scenario or an arm that does not load is one issue at its campaign entry, `scenarios[<i>]` or
 * `arms[<i>]`, naming it and its own issues. Once every arm has loaded, its `requires` decides which
 * harnesses the campaign must pin (REQ-FMT-01). `options` say what of a full hold-out version is read, and where
 * (REQ-CLI-10 as amended in 1.70): without the hold-out path such a version is refused.
 */
export function checkCampaign(file: string, options: LoadOptions = {}): Result<CheckedCampaign> {
  const loaded = loadCampaign(file);
  if (!loaded.ok) return loaded;
  const campaign = loaded.value;

  const scenarios: Scenario[] = [];
  const issues: Issue[] = [];
  campaign.spec.scenarios.forEach(({ id, version }, index) => {
    const scenario = loadScenario(campaign.scenariosRoot, id, version, options);
    // A version that changed since stored results ran it never runs under its old name (REQ-FMT-09); a full hold-out
    // version read for its run, whose held-out inputs changed since its card was built, never runs either (1.70).
    const changed = scenario.ok
      ? (versionChange(campaign.resultsRoot, campaign.repoRoot, scenario.value) ??
        heldOutInputsIssue(scenario.value))
      : undefined;
    if (changed !== undefined) issues.push({ path: `scenarios[${index}]`, message: changed });
    else if (scenario.ok) {
      // A verdict a policy does not read would be answered "Approved. Proceed." (task-117): refused, not ignored.
      const unread =
        verdictPolicyIssue(scenario.value, campaign.spec.approver_policy) ??
        answersPolicyIssue(scenario.value, campaign.spec.approver_policy);
      if (unread !== undefined) issues.push({ path: `scenarios[${index}]`, message: unread });
      else scenarios.push(scenario.value);
    } else {
      issues.push({
        path: `scenarios[${index}]`,
        message: `${id}@${version}: ${reasonsOf(scenario.issues)}`,
      });
    }
  });
  const arms: Arm[] = [];
  campaign.spec.arms.forEach((name, index) => {
    // REQ-FMT-13 as amended in 1.33: an arm whose working tree no longer digests to its pin is read from the newest
    // commit that does; when none does, it is the tree's, and the digest check below refuses it.
    const arm = loadPinnedArm(campaign.repoRoot, name, campaign.spec.arm_digests?.[name]);
    if (!arm.ok) {
      issues.push({ path: `arms[${index}]`, message: `${name}: ${reasonsOf(arm.issues)}` });
      return;
    }
    // What v0.2 asks of an arm definition (REQ-FMT-05 as amended): a harness arm says how its tool's telemetry is
    // turned off; a docs control names an existing arm, and requires no tool.
    const own = armIssues(campaign.armsRoot, arm.value);
    if (own.length > 0)
      issues.push(...own.map((message) => ({ path: `arms[${index}]`, message: `${name}: ${message}` })));
    else arms.push(arm.value);
  });
  // task-185: a workflow runner's gates are ruled by the arm's wrapper, as the Benchmark's fixed approver; a scenario
  // with a separate approver delivers its verdicts through that approver, whom the wrapper is not.
  for (const arm of arms.filter((candidate) => candidate.workflowRunner !== undefined)) {
    for (const scenario of scenarios.filter((candidate) => candidate.approver !== undefined)) {
      issues.push({
        path: 'arms',
        message:
          `includes ${arm.name}, whose steps a workflow runner launches, and ${scenario.id}@${scenario.version}, ` +
          "which has a separate approver: the runner's gates are ruled by the Benchmark's fixed approver alone",
      });
    }
  }
  // dl-039 (task-224): the log arm's record is given where an earlier session exists, a cap bounds it and the extract
  // reads the agent's transcripts; refused here, by name, before an image is built.
  for (const arm of arms.filter((candidate) => candidate.sessionRecord !== undefined)) {
    for (const scenario of scenarios) {
      const refused = sessionRecordRefusal(arm, scenario, campaign.spec.agent.name);
      if (refused !== undefined) issues.push({ path: 'arms', message: `includes ${refused}` });
    }
  }
  if (arms.length === campaign.spec.arms.length) {
    // A `harnesses` entry no arm reads, by its name or as its base (REQ-FMT-01).
    for (const key of Object.keys(campaign.spec.harnesses).sort()) {
      if (!arms.some((arm) => arm.name === key || baseArmOf(arm) === key || arm.workflowRunner === key)) {
        issues.push({
          path: `harnesses.${key}`,
          message: "is not one of the campaign's arms, nor the base of a configured one",
        });
      }
    }
    const coverage = harnessCoverage(campaign.spec, arms);
    issues.push(...coverage);
    // Every harness arm pins a tool the eligibility register admits at that version (REQ-FMT-01, F7.4): checked once
    // the pins are right, so that a wrong or missing pin is reported once.
    if (coverage.length === 0)
      issues.push(...harnessPinIssues(campaign.spec.harnesses, arms, campaign.repoRoot));
  }
  // The review loop's prompts: present, as pinned, and scanned as the configuring prompt is (REQ-FMT-01 and REQ-FMT-08
  // as amended in 1.58), against the scenario versions that loaded.
  if (campaign.spec.review_loop !== undefined) {
    issues.push(...reviewPromptIssues(campaign.repoRoot, campaign.spec.review_loop, scenarios));
  }
  // Every arm's files still digest to what the campaign pins (REQ-FMT-01 as amended, REQ-FMT-13, F7.2): a changed arm
  // is a new campaign, never a silent change under the old identity.
  for (const arm of arms) {
    const issue = pinnedDigestIssue(campaign.repoRoot, arm, campaign.spec.arm_digests?.[arm.name]);
    if (issue !== undefined) issues.push(issue);
  }
  // A docs control is generated from the configuration of the arm its docs_of names (REQ-RUN-11), by that arm's
  // tool's docs generator: without that arm, or without a generator, there is nothing to generate it from. Refused
  // here, before an image is built.
  for (const arm of arms) {
    if (arm.docsOf === undefined) continue;
    const source = arms.find((candidate) => candidate.name === arm.docsOf);
    // In the campaign but refused on its own: its own issue says why, and nothing is generated from it.
    if (source === undefined && campaign.spec.arms.includes(arm.docsOf)) continue;
    if (source === undefined) {
      issues.push({
        path: 'arms',
        message: `includes ${arm.name}, which is generated from the ${arm.docsOf} arm's configuration: add the ${arm.docsOf} arm`,
      });
    } else if (docsGeneratorOf(source.requires) === undefined) {
      issues.push({
        path: 'arms',
        message:
          `includes ${arm.name}, which is generated from the ${source.name} arm's configuration, but ` +
          (source.requires === undefined
            ? `${source.name} has no harness`
            : `the ${source.requires} harness has no docs generator`),
      });
    }
  }
  // A configured arm's configuration, and the pins its record holds (REQ-FMT-01 as amended in 1.50): checked once
  // every scenario and arm loaded, so that a wrong one is reported by its own issue first.
  if (arms.length === campaign.spec.arms.length && scenarios.length === campaign.spec.scenarios.length) {
    issues.push(...configuredIssues(campaign.spec, scenarios, arms, campaign.repoRoot));
  }
  return issues.length > 0 ? fail(issues) : ok({ campaign, scenarios, arms });
}

/**
 * The variables an arm's `telemetry_off` may not set (REQ-RUN-18, the parity rules): the agent's and the runner's —
 * the credential, the agent's own settings — which would change the agent every arm shares, not a tool's telemetry.
 */
const OWNED_VARIABLES = /^(ANTHROPIC_|CLAUDE_|BENCH_)/;

/** What an arm definition misses of REQ-FMT-05 as amended, one sentence each naming the field. */
function armIssues(armsRoot: string, arm: Arm): string[] {
  const issues: string[] = [];
  if (arm.requires !== undefined && arm.telemetryOff === undefined) {
    issues.push(
      "telemetry_off is required: a harness arm says how its tool's telemetry is turned off ([] when it has none)",
    );
  }
  (arm.telemetryOff ?? []).forEach((setting, index) => {
    const name = setting.slice(0, setting.indexOf('='));
    if (OWNED_VARIABLES.test(name)) {
      issues.push(
        `telemetry_off[${index}] sets ${name}, which the runner or the agent owns: only a tool's own telemetry is set here`,
      );
    }
  });
  if (arm.docsOf !== undefined) {
    if (!existsSync(join(armsRoot, arm.docsOf, 'arm.yaml')))
      issues.push(`docs_of names '${arm.docsOf}', which is not an arm under arms/`);
    if (arm.requires !== undefined) issues.push('docs_of and requires: a docs control runs the plain agent');
  }
  return issues;
}

/**
 * A full hold-out version read for its run (REQ-CLI-10 as amended in 1.70): its inputs (REQ-FMT-04) digest to the card's
 * `inputs`, or the version is refused, naming the digest; a card with none is refused too. `undefined` when it holds, or
 * when the version is not read for a run.
 */
export function heldOutInputsIssue(scenario: Scenario): string | undefined {
  const heldOut = scenario.heldOut;
  if (heldOut === undefined || heldOut.read !== 'inputs') return undefined;
  const name = `${scenario.id}@${scenario.version}`;
  const actual = inputsDigest(heldOutPaths(heldOut).dir);
  if (heldOut.digest === undefined) return `${name}: holdout_digest is missing from its card`;
  return heldOut.digest.inputs === actual
    ? undefined
    : `${name}: holdout_digest.inputs is ${heldOut.digest.inputs} in the card, and the hold-out's inputs digest to ${actual}`;
}

/** A loader's issues in one line: `path message; path message`, the path being a field or the file. */
function reasonsOf(issues: readonly Issue[]): string {
  return issues.map((issue) => `${issue.path} ${issue.message}`).join('; ');
}
