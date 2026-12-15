import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { heldOutPaths, SCENARIO_ID, SCENARIO_VERSION } from '../core/index.js';
import { versionChange } from '../results/index.js';
import type { Issue, Scenario } from '../core/index.js';
import {
  checkHoldoutRoot,
  heldOutDigests,
  holdoutSuiteIssues,
  loadHoldoutAdditions,
  loadLeakScanDeclarations,
  loadScenario,
  scanPrompt,
  scanScenario,
} from '../scenario/index.js';
import type { HoldoutAdditions } from '../scenario/index.js';

import { HOLDOUT_VARIABLE, variableValue } from './preflight.js';

/** Where the hold-out path comes from when no `--holdout` is given (REQ-CLI-10): one name, the preflight's. */
export { HOLDOUT_VARIABLE };

/** The option that names the hold-out on the command line (REQ-CLI-04). */
export const HOLDOUT_OPTION = '--holdout';

/** `<id>@<version>`, as a scenario is named on the command line. */
const SCENARIO_REF = new RegExp(
  `^(${SCENARIO_ID.source.slice(1, -1)})@(${SCENARIO_VERSION.source.slice(1, -1)})$`,
);

/** What `bench scenario validate` concluded: a line for stdout, or the issues for stderr. */
export type ScenarioValidation =
  { readonly ok: true; readonly line: string } | { readonly ok: false; readonly issues: readonly Issue[] };

/** `<id>@<version>` parsed, or `undefined` when `ref` is not one. */
export function parseScenarioRef(ref: string | undefined): { id: string; version: string } | undefined {
  const match = ref === undefined ? null : SCENARIO_REF.exec(ref);
  return match === null ? undefined : { id: match[1] ?? '', version: match[2] ?? '' };
}

/** A scenario reference and a hold-out option, parsed; `undefined` for a usage error. */
export interface ScenarioArguments {
  readonly id: string;
  readonly version: string;
  readonly holdout?: string;
}

/** `<id>@<version> [--holdout <path>]`, or `undefined` when the arguments are not that. */
export function parseScenarioArguments(args: readonly string[]): ScenarioArguments | undefined {
  const [ref, ...rest] = args;
  const reference = parseScenarioRef(ref);
  if (reference === undefined) return undefined;
  if (rest.length === 0) return reference;
  const [option, path, ...extra] = rest;
  if (
    option !== HOLDOUT_OPTION ||
    path === undefined ||
    path === '' ||
    path.startsWith('-') ||
    extra.length > 0
  ) {
    return undefined;
  }
  return { ...reference, holdout: path };
}

/** Where the review loop's prompts live: every campaign pins its own under it (REQ-FMT-01 as amended in 1.58). */
const REVIEW_DIR = 'review';

/**
 * REQ-CLI-04: `bench scenario validate <id>@<version> [--holdout <path>]`, reading `scenarios/` under
 * `root` (REQ-ARC-03). The scenario's own checks (REQ-FMT-04), its immutability against the results under
 * `root` (REQ-FMT-09), then its hold-out's consistency with
 * `holdout:` when a hold-out is configured — from the option, or else from {@link HOLDOUT_VARIABLE}
 * (REQ-CLI-10) — and every addition under a declared suite's id (dl-001). Then the leak scan (REQ-FMT-08) with the declarations of `scenarios/leak-scan.yaml`,
 * the hold-out's additions included; with a hold-out, also every review prompt under `review/` (REQ-FMT-08 as amended
 * in 1.58). Its findings name files and steps, never content.
 */
export function validateScenario(args: ScenarioArguments, root: string): ScenarioValidation {
  const name = `${args.id}@${args.version}`;
  const configured = configuredHoldout(args);
  // A full hold-out version is read at the hold-out (REQ-FMT-04 as amended in 1.70); a public one reads none here.
  const checkedRoot = configured === undefined ? undefined : checkHoldoutRoot(configured.path, root);
  const scenario = loadScenario(join(root, 'scenarios'), args.id, args.version, {
    ...(checkedRoot?.ok === true && configured !== undefined ? { holdout: configured.path } : {}),
  });
  if (!scenario.ok) {
    // An unusable hold-out path is the reason a full version cannot load: said as the path's own issue.
    if (configured !== undefined && checkedRoot?.ok === false && isHeldOutRefusal(scenario.issues)) {
      return {
        ok: false,
        issues: checkedRoot.issues.map((issue) => ({
          path: configured.source,
          message: `${issue.path} ${issue.message}`,
        })),
      };
    }
    return { ok: false, issues: scenario.issues };
  }
  if (scenario.value.heldOut !== undefined) return validateHeldOut(scenario.value, root);
  const changed = versionChange(join(root, 'results'), root, scenario.value);
  if (changed !== undefined) return { ok: false, issues: [{ path: 'scenario', message: changed }] };
  const declarations = loadLeakScanDeclarations(join(root, 'scenarios', 'leak-scan.yaml'));
  if (!declarations.ok) return { ok: false, issues: declarations.issues };
  const scan = (additions?: HoldoutAdditions): ScenarioValidation | undefined => {
    const leaks = scanScenario(scenario.value, declarations.value, additions);
    // With a hold-out, the review loop's prompts are scanned against its additions too (REQ-FMT-08 as amended in 1.58,
    // task-148): a campaign's check scans them against the oracle, and never reads a hold-out.
    if (additions !== undefined) {
      const dir = join(root, REVIEW_DIR);
      const prompts = existsSync(dir)
        ? readdirSync(dir, { withFileTypes: true })
            .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
            .map((entry) => entry.name)
            .sort()
        : [];
      for (const prompt of prompts.map((name) => `${REVIEW_DIR}/${name}`)) {
        const text = readFileSync(join(root, prompt), 'utf8');
        leaks.push(...scanPrompt(prompt, text, scenario.value, declarations.value, additions));
      }
    }
    return leaks.length > 0 ? { ok: false, issues: leaks } : undefined;
  };

  if (configured === undefined) {
    return scan() ?? { ok: true, line: `scenario ${name} is valid (hold-out: not configured)` };
  }
  const { source, path } = configured;
  if (checkedRoot !== undefined && !checkedRoot.ok) {
    return {
      ok: false,
      issues: checkedRoot.issues.map((issue) => ({
        path: source,
        message: `${issue.path} ${issue.message}`,
      })),
    };
  }
  const additions = loadHoldoutAdditions(path, args.id, args.version);
  if (!additions.ok) return additions;
  const found = additions.value.files.length;
  if (scenario.value.holdout === 'additions' && found === 0) {
    return {
      ok: false,
      issues: [
        {
          path: 'holdout',
          message: `the scenario expects hold-out additions, and ${path} has none for ${name}`,
        },
      ],
    };
  }
  if (scenario.value.holdout !== 'additions' && found > 0) {
    return {
      ok: false,
      issues: [
        {
          path: 'holdout',
          message: `the scenario declares no hold-out additions, and ${path} has ${files(found)} for ${name}`,
        },
      ],
    };
  }
  const strays = holdoutSuiteIssues(scenario.value.oracle.suites, additions.value);
  if (strays.length > 0) return { ok: false, issues: strays };
  return (
    scan(additions.value) ?? {
      ok: true,
      line: `scenario ${name} is valid (hold-out: ${found === 0 ? 'none' : files(found)})`,
    }
  );
}

function files(n: number): string {
  return `${n} file${n === 1 ? '' : 's'}`;
}

/** The hold-out path a command was given (REQ-CLI-10): `--holdout`, or else {@link HOLDOUT_VARIABLE}, and which. */
export function configuredHoldout(args: {
  readonly holdout?: string;
}): { readonly source: string; readonly path: string } | undefined {
  if (args.holdout !== undefined) return { source: HOLDOUT_OPTION, path: args.holdout };
  const variable = variableValue(HOLDOUT_VARIABLE);
  return variable === undefined ? undefined : { source: HOLDOUT_VARIABLE, path: variable };
}

/** Whether a loader refused a full hold-out version for want of its hold-out path. */
function isHeldOutRefusal(issues: readonly Issue[]): boolean {
  return issues.some((issue) => issue.path === 'holdout' && issue.message.includes('is held out in full'));
}

/**
 * `bench scenario validate` of a full hold-out version (REQ-FMT-04, REQ-FMT-08 and REQ-FMT-09 as amended in 1.70), its
 * card and held-out content loaded: its immutability against the stored results, the leak scan of its held-out seed
 * and prompts and of its card, then its held-out content against the card's digests, each recomputed and named. A card
 * without digests is refused with the values to copy into it; a valid version's line prints them.
 */
function validateHeldOut(scenario: Scenario, root: string): ScenarioValidation {
  const name = `${scenario.id}@${scenario.version}`;
  const heldOut = scenario.heldOut;
  if (heldOut === undefined)
    return { ok: false, issues: [{ path: 'holdout', message: `${name} is not held out` }] };
  const changed = versionChange(join(root, 'results'), root, scenario);
  if (changed !== undefined) return { ok: false, issues: [{ path: 'scenario', message: changed }] };
  const declarations = loadLeakScanDeclarations(join(root, 'scenarios', 'leak-scan.yaml'));
  if (!declarations.ok) return { ok: false, issues: declarations.issues };
  const issues = [...scanScenario(scenario, declarations.value)];
  const actual = heldOutDigests(heldOutPaths(heldOut).dir);
  const stated = heldOut.digest;
  if (stated === undefined) {
    issues.push({
      path: 'holdout_digest',
      message: `is missing: write inputs ${actual.inputs} and oracle ${actual.oracle} into the card`,
    });
  } else {
    for (const key of ['inputs', 'oracle'] as const) {
      if (stated[key] !== actual[key]) {
        issues.push({
          path: `holdout_digest.${key}`,
          message: `is ${stated[key]} in the card, and the hold-out's ${key} digests to ${actual[key]}`,
        });
      }
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    line: `scenario ${name} is valid (hold-out: full, inputs ${actual.inputs}, oracle ${actual.oracle})`,
  };
}
