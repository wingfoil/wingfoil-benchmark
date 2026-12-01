import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { stringify } from 'yaml';

import { writeArmsNamed } from './arm-fixture.js';
import {
  COMPLETE_FILES,
  completeScenarioYaml,
  promptFile,
  stepNumbers,
  tempDir,
  writeScenarioAt,
} from './scenario-fixture.js';

/** The campaign of campaign.feature "A campaign file pins every variable" (REQ-FMT-01). */
export function completeCampaignYaml(): Record<string, unknown> {
  return {
    harnesses: { wingfoil: { tool: 'wingfoil', version: '3df305e' } },
    scenarios: [
      { id: 'S1', version: '1.0' },
      { id: 'S2', version: '1.0' },
      { id: 'S3', version: '1.0' },
      { id: 'S8', version: '1.0' },
    ],
    arms: ['baseline', 'baseline-docs', 'wingfoil'],
    // A real agent runs every model at a pinned effort (dl-015, task-069).
    agent: {
      name: 'claude-code',
      version: '2.1.221',
      effort: { 'claude-sonnet-5': 'high', 'claude-opus-5': 'high' },
    },
    models: {
      default: 'claude-sonnet-5',
      slices: [
        {
          model: 'claude-opus-5',
          scenarios: ['S1'],
          arms: ['baseline', 'baseline-docs', 'wingfoil'],
          repetitions: 1,
        },
      ],
    },
    repetitions: { S1: 3, S2: 1, S3: 1, S8: 1 },
    approver_policy: 'v1',
    caps: { step_time_s: 1800, step_tokens: 2_000_000, run_cost_eur: 3 },
    budget: { warn_eur: 30, ceiling_eur: 100 },
    currency: { usd_to_eur: 0.92 },
  };
}

/** A repository layout in a fresh temporary directory: `campaigns/`, `scenarios/`, `arms/`, `results/`. */
export interface RepoFixture {
  readonly root: string;
  /** The campaign file, `campaigns/campaign.yaml`. */
  readonly file: string;
}

/**
 * Write `yaml` as `campaigns/campaign.yaml` (a string verbatim) and a complete scenario version for
 * each of `scenarios` (`id@version`) under `scenarios/`. Removed when the current test finishes.
 */
export function writeRepo(
  yaml: Record<string, unknown> | string = completeCampaignYaml(),
  scenarios: readonly string[] = ['S1@1.0', 'S2@1.0', 'S3@1.0', 'S8@1.0'],
  steps = 2,
): RepoFixture {
  const root = tempDir('bench-repo-');
  for (const entry of scenarios) {
    const [id = '', version = ''] = entry.split('@');
    const scenario = completeScenarioYaml(id, version, steps);
    const files = [
      ...COMPLETE_FILES.filter((file) => !file.startsWith('prompts/')),
      ...stepNumbers(steps).map(promptFile),
    ];
    writeScenarioAt(join(root, 'scenarios'), scenario, files, id, version);
  }
  // Every arm the campaign names gets a definition (REQ-FMT-05): wingfoil requires its harness, the
  // others run the plain agent. A test that wants an arm missing removes its directory.
  const named = typeof yaml === 'string' ? [] : ((yaml.arms as unknown[] | undefined) ?? []);
  writeArmsNamed(
    root,
    named.filter((arm): arm is string => typeof arm === 'string'),
  );
  mkdirSync(join(root, 'campaigns'));
  const file = join(root, 'campaigns', 'campaign.yaml');
  writeFileSync(file, typeof yaml === 'string' ? yaml : stringify(yaml));
  writeCampaignElement(root, 'approved');
  return { root, file };
}

/**
 * File the approved campaign element of the campaign file `file` (`<root>/campaigns/<name>.yaml`) in its repository
 * `<root>` (bug-056, task-182): for the fixtures of `test:bin` and `test:docker` that copy or write a campaign file
 * without {@link writeRepo}. Idempotent.
 */
export function approveCampaignFile(file: string): void {
  writeCampaignElement(dirname(dirname(file)), 'approved', `campaigns/${basename(file)}`);
}

/**
 * The campaign element of `campaigns/campaign.yaml` (task-166): the gate of `bench campaign run` reads it. `approved`
 * by default in {@link writeRepo}; a test of the gate rewrites it or removes it.
 */
export function writeCampaignElement(
  root: string,
  status: string,
  campaignFile = 'campaigns/campaign.yaml',
): void {
  const directory = join(root, 'docs', 'memory', 'campaign');
  mkdirSync(directory, { recursive: true });
  const name =
    campaignFile === 'campaigns/campaign.yaml'
      ? 'campaign-001-fixture'
      : `campaign-fixture-${campaignFile.replace(/^.*\//, '').replace(/\.yaml$/, '')}`;
  writeFileSync(
    join(directory, `${name}.md`),
    `---\nid: ${name}\ntype: campaign\nstatus: ${status}\nrelease: v0.0\ncampaign_file: ${campaignFile}\n---\n\n## Purpose\n`,
  );
}
