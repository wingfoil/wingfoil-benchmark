// task-205 — the CI the runner's line waits for (dl-047 C). The full suites' stages run on GitHub's runners in
// .github/workflows/ci.yml: the review step and the integration wait for its run of their commit (config/runner.yaml).
// The hold-out is private and never reaches the workflow; its tests skip there as they do on the runner's line.
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { repoPath } from '../../support/paths.js';

type Step = { name?: string; run?: string; shell?: string; uses?: string; with?: Record<string, unknown> };
type Job = {
  name?: string;
  needs?: string | string[];
  'runs-on'?: string;
  'timeout-minutes'?: number;
  steps?: Step[];
};
type Workflow = {
  name?: string;
  on?: { push?: { branches?: string[] }; workflow_dispatch?: unknown };
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  jobs?: Record<string, Job>;
};

const file = repoPath('.github', 'workflows', 'ci.yml');
const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
const workflow = (text ? parse(text) : {}) as Workflow;
const runs = (job: string) =>
  (workflow.jobs?.[job]?.steps ?? []).map((step) => step.run ?? '').filter(Boolean);

describe('the CI workflow (task-205, dl-047 C)', () => {
  it('is named ci, as the runner waits for it, and runs on main, the runner’s CI refs and the task branches', () => {
    expect(existsSync(file), '.github/workflows/ci.yml').toBe(true);
    expect(workflow.name).toBe('ci');
    expect(workflow.on?.push?.branches).toEqual(['main', 'runner/ci/**', 'task/**']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it("runs the full suites' stages in their order, docker in a job of its own after them", () => {
    const suites = runs('suites');
    // The typecheck sits right after the lint (task-219, bug-072): a type error turns the CI red.
    const order = [
      'npm run lint',
      'npm run typecheck',
      'npm test',
      'npm run build',
      'npm run test:bin',
      'npm run test:runner',
    ];
    expect(order.map((command) => suites.indexOf(command))).toEqual(
      [...order.map((command) => suites.indexOf(command))].sort((a, b) => a - b),
    );
    for (const command of order) expect(suites, command).toContain(command);
    expect(suites.indexOf('npm run typecheck'), 'the typecheck right after the lint').toBe(
      suites.indexOf('npm run lint') + 1,
    );
    expect(workflow.jobs?.suites?.['timeout-minutes'], 'the bound of the suites job').toBe(15);
    expect(workflow.jobs?.suites?.name, 'the job name lists the typecheck').toContain('typecheck');
    expect(suites, 'no docker in the first job').not.toContain('npm run test:docker');
    expect(workflow.jobs?.docker?.needs).toBe('suites');
    expect(runs('docker')).toContain('npm run test:docker');
    // docker waits for suites, so the two bounds add up: under the runner's wait (40 minutes, config/runner.yaml), a
    // hung job is a red run, not an environment halt (task-205's review round 1). The queue counts against it too.
    const bound = (job: string) => workflow.jobs?.[job]?.['timeout-minutes'] ?? Infinity;
    expect(bound('suites') + bound('docker'), 'suites + docker').toBeLessThanOrEqual(35);
  });

  it('builds the WingFoil under test and Spec Kit from their public repositories at the pinned tags', () => {
    const docker = readFileSync(repoPath('test', 'docker', 'run.test.ts'), 'utf8');
    const underTest = /const WINGFOIL_UNDER_TEST = '([^']+)'/.exec(docker)?.[1];
    expect(workflow.env?.WINGFOIL_REF, 'the WingFoil of test/docker/run.test.ts').toBe(underTest);
    expect(workflow.env?.WINGFOIL_URL).toBe('https://github.com/wingfoil/wingfoil.git');
    expect(workflow.env?.SPECKIT_URL).toBe('https://github.com/github/spec-kit.git');
    expect(readFileSync(repoPath('arms', 'speckit', 'arm.yaml'), 'utf8')).toContain(
      `Spec Kit ${workflow.env?.SPECKIT_REF ?? '<none>'}`,
    );
    const dockerRuns = runs('docker').join('\n');
    expect(dockerRuns).toContain('BENCH_WINGFOIL_REPO=');
    expect(dockerRuns).toContain('BENCH_SPECKIT_REPO=');
  });

  it("runs the docker job as the runner's own user: no uid-1000 user, no custom shell (bug-070, task-209)", () => {
    const steps = workflow.jobs?.docker?.steps ?? [];
    expect(steps.filter((step) => step.shell !== undefined)).toEqual([]);
    const body = steps.map((step) => `${step.name ?? ''}\n${step.run ?? ''}`).join('\n');
    expect(body).not.toMatch(/useradd|usermod|uid-1000|as-uid|sudo/);
  });

  it('reads no secret, no hold-out and no machine path', () => {
    expect(text).not.toMatch(/secrets\./);
    expect(text).not.toMatch(/BENCH_HOLDOUT_PATH|holdout/i);
    expect(text).not.toMatch(/\/home\/|~\/|\/Users\//);
  });
});
