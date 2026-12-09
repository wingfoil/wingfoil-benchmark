// task-173 (dl-037 B, REQ-FMT-05, REQ-FMT-13, REQ-RUN-17): the wingfoil-runner arm, step B on the external runner.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { loadArm } from '../../../src/arms/load.js';
import { repoPath } from '../../support/paths.js';

const read = (path: string) => readFileSync(repoPath(path), 'utf8');
const flat = (text: string) => text.replace(/\s+/g, ' ');

/** The runner release the arm pins: runner-1.2.16 (task-193, dl-045), its manifest digest. */
const RUNNER_TAG = 'runner-1.2.16';
const RUNNER_DIGEST = 'sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7';

const HYPOTHESIS =
  "per-role launches with a distinct reviewer catch more of the scenario's checks than step A's single session, at a cost not above step A's by more than the variance";

describe('the wingfoil-runner arm (task-173)', () => {
  it('loads as a harness arm of WingFoil, with the capabilities of the wingfoil arm', () => {
    const loaded = loadArm(repoPath('arms'), 'wingfoil-runner');
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    expect(loaded.value.requires).toBe('wingfoil');
    expect(loaded.value.provides['workflow-engine']).toBe(true);
    expect(loaded.value.telemetryOff).toEqual([]);
    expect(loaded.value.verdictHook).toBe('wingfoil/verdict.sh');
    expect(loaded.value.stepOf).toBe('wingfoil');
  });

  it("pins the runner's tag and manifest digest in arm.yaml and in the setup", () => {
    for (const file of ['arms/wingfoil-runner/arm.yaml', 'arms/wingfoil-runner/setup.sh']) {
      const text = read(file);
      expect(text, file).toContain(RUNNER_TAG);
      expect(text, file).toContain(RUNNER_DIGEST);
    }
  });

  it("holds dl-021's row B on the runner to the pin in setup.sh (task-195, bug-065)", () => {
    const setup = read('arms/wingfoil-runner/setup.sh');
    const tag = /^RUNNER_TAG=(\S+)$/m.exec(setup)?.[1];
    const digest = /^RUNNER_DIGEST=(\S+)$/m.exec(setup)?.[1];
    if (!tag || !digest) throw new Error('RUNNER_TAG or RUNNER_DIGEST is missing from setup.sh');
    const missing = (row: string) => [tag, digest].filter((value) => !row.includes(value));

    const dir = repoPath('docs/memory/decision-log');
    const file = readdirSync(dir).find((name) => name.startsWith('dl-021-'));
    if (!file) throw new Error('the dl-021 file is missing');
    const row = readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .find((line) => line.startsWith('| **B on the runner**'));
    if (!row) throw new Error("dl-021's row B on the runner is missing");

    // The row as it stood with the pin of runner-1.2.11: the check notices it (the red case, on a fixture).
    const stale = row.replaceAll(tag, 'runner-1.2.11').replaceAll(digest, 'sha256:stale');
    expect(missing(stale)).toEqual([tag, digest]);
    // The amended row holds today's pin.
    expect(missing(row)).toEqual([]);
  });

  it('states the hypothesis and its failure rule in the manual, before any run', () => {
    const manual = flat(read('arms/wingfoil-runner/manual.md'));
    expect(manual).toContain(HYPOTHESIS);
    expect(manual).toContain('A failure is published as a finding');
    expect(flat(read('docs/01_vision/09_experiment-design.md'))).toContain(HYPOTHESIS);
  });

  it("sets the runner's requests input, one instance per request, with one adapter and no push", () => {
    const config = parse(read('arms/wingfoil-runner/runner.yaml')) as Record<string, unknown> & {
      requests: { workflow: string };
      lines: { trunk: { tiers: Record<string, string> } };
    };
    expect(config.requests).toEqual({ workflow: 'sw-life-cycle' });
    expect(config['push']).toBe(false);
    expect(new Set(Object.values(config.lines.trunk.tiers)).size).toBe(1);
    // task-185's dry run: a request's instance starts at sw-life-cycle.inception, so the runner launches it too, or it
    // waits there with nothing launched.
    expect(config['launch']).toEqual({ allow: ['sw-life-cycle', 'kanban-delivery'] });
  });

  it("reuses the wingfoil arm's verdict hook, MCP file and setup prelude, and copies none of them (review F2)", () => {
    const files = readdirSync(repoPath('arms/wingfoil-runner')).sort();
    expect(files).toEqual(['arm.yaml', 'gate-wrapper.mjs', 'manual.md', 'runner.yaml', 'setup.sh']);
    const setup = read('arms/wingfoil-runner/setup.sh');
    expect(setup).toContain('source "$HOME/arm/wingfoil/prelude.sh"');
    expect(read('arms/wingfoil/setup.sh')).toContain('prelude.sh');
    // Steps 1 to 4 live once, in the prelude: neither setup carries their commands
    for (const text of [setup, read('arms/wingfoil/setup.sh')]) {
      expect(text).not.toContain('wingfoil init --template Kanban');
      expect(text).not.toContain('dna add team.members');
    }
    expect(read('arms/wingfoil/prelude.sh')).toContain('wingfoil init --template Kanban');
  });

  it("keeps the driver thin: the wrapper rules the runner's signed gates and nothing else (T1, T12)", async () => {
    const path = join(repoPath('arms/wingfoil-runner'), 'gate-wrapper.mjs');
    const wrapper = (await import(path)) as {
      planRulings: (waiting: unknown) => { rule: { argv: string[] }[]; leave: { id: string }[] };
    };
    const gate = {
      id: 'N-001',
      kind: 'gate',
      verified: true,
      reason: 'kanban-delivery.review waits for the approver',
      cwd: '/home/node/runner-home',
      argv: ['node', 'scripts/runner/gate.mjs', '--container', '--line', 'trunk', 'N-001', '--reason'],
    };
    const plan = wrapper.planRulings({
      items: [gate, { ...gate, id: 'N-002', verified: false }, { ...gate, id: 'N-003', kind: 'block' }],
    });
    expect(plan.rule.map((r) => r.argv.length)).toEqual([gate.argv.length + 1]);
    expect(plan.leave.map((l) => l.id)).toEqual(['N-002', 'N-003']);
  });
});
