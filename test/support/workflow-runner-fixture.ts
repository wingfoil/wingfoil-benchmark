// task-185 (REQ-RUN-22): what the tests of an arm run by an external workflow runner share. The container is a double
// that answers as the runner does: an exit code, waiting.json and the launch records.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import type { ProcessResult, RunOnceRequest } from '../../src/core/index.js';
import type { CheckedCampaign } from '../../src/runner/index.js';
import { writeArmsNamed } from './arm-fixture.js';
import { repoPath } from './paths.js';
import { loopCampaign } from './review-fixture.js';
import { doubles } from './runner-doubles.js';
import type { Doubles } from './runner-doubles.js';
import { tempDir } from './scenario-fixture.js';

/** The instance the runner opens for each of the two requests. */
export const OPEN = ['sw-life-cycle-1-plan', 'sw-life-cycle-1-2-plan'] as const;

/** A launch record as the runner writes it (lib.launchRecord). */
export function launch(request: number, step: string, session: string, tokens: number, started: number) {
  const instance = OPEN[request - 1] as string;
  return {
    record: {
      id: `${instance}/${step}/1`,
      role: 'developer',
      session,
      notes: `line=trunk started=2026-12-03T10:00:0${started}.000Z`,
    },
    instance,
    step: `kanban-delivery.${step}`,
    request: { index: request, count: 2, set: 'set' },
    exit_status: 0,
    result: 'completed',
    stdout: JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: false,
      num_turns: 1,
      duration_ms: 10,
      total_cost_usd: 0.5,
      session_id: session,
      result: 'RESULT: completed',
      usage: { input_tokens: tokens, output_tokens: 1 },
      modelUsage: {
        'claude-sonnet-5-5': { inputTokens: tokens, outputTokens: 1, costUSD: 0.4 },
        'claude-haiku-5-5': { inputTokens: 2, outputTokens: 0, costUSD: 0.1 },
      },
    }),
    stderr: '',
  };
}

export const LAUNCHES = [
  launch(1, 'plan', 's-1', 10, 1),
  launch(1, 'build', 's-2', 20, 2),
  launch(2, 'plan', 's-3', 30, 3),
];

export const waiting = (done: boolean, current: number | null, items: unknown[] = []) => ({
  items,
  requests: {
    count: 2,
    started: current ?? 2,
    current: current === null ? null : { index: current, instance: OPEN[current - 1] },
    done,
  },
});

export const GATE = { id: 'N-001', kind: 'gate', verified: true, element: `trunk:${OPEN[0]}` };

/** A decision notice as the runner lists it: verified, with the command that rules it (task-191). */
export const decision = (id: string, request = 1) => ({
  id,
  kind: 'decision',
  verified: true,
  element: `trunk:${OPEN[request - 1] as string}`,
  reason: 'decision (run x): which way?',
  cwd: '/home/node/runner-home',
  argv: ['node', 'scripts/runner/gate.mjs', '--container', '--line', 'trunk', id, '--reason'],
});

/** A gate notice with the command that rules it. */
export const gate = (id: string, request = 1) => ({
  ...decision(id, request),
  kind: 'gate',
  reason: 'a gate waits',
});

/**
 * The arm's own gate-wrapper.mjs, run as the container would run it, with the arguments the campaign's runner gave it:
 * only gate.mjs, the external runner's, is a stub that accepts every ruling (task-191).
 */
export function armWrapper(command: readonly string[], said: { items: unknown[] }): ProcessResult {
  const home = tempDir('bench-wrapper-');
  mkdirSync(join(home, 'scripts', 'runner'), { recursive: true });
  writeFileSync(join(home, 'scripts', 'runner', 'gate.mjs'), '');
  const file = join(home, 'waiting.json');
  const items = said.items.map((item) => ({ ...(item as object), cwd: home }));
  writeFileSync(file, JSON.stringify({ ...said, items }));
  const at = command.findIndex((word) => word.endsWith('/gate-wrapper.mjs'));
  const ran = spawnSync(
    process.execPath,
    [repoPath('arms/wingfoil-runner/gate-wrapper.mjs'), file, ...command.slice(at + 2)],
    { encoding: 'utf8' },
  );
  return { code: ran.status ?? -1, stdout: ran.stdout, stderr: ran.stderr };
}

/** Each call of run.mjs: its exit code, the launches it leaves, and what it says waits. */
export interface Round {
  readonly code: number;
  readonly launches: number;
  readonly waiting: ReturnType<typeof waiting>;
}

// With --until-idle the runner ends a call with exit 0 even when every request is served: it never says 10 then
// (task-185's container run), so served requests with nothing waiting are its idle.
export const SERVED: readonly Round[] = [
  { code: 12, launches: 2, waiting: waiting(false, 1, [GATE]) },
  { code: 0, launches: 3, waiting: waiting(true, null) },
];

const ok = (stdout: string): ProcessResult => ({ code: 0, stdout, stderr: '' });

/**
 * The doubles of a container the runner works in: each call of run.mjs takes the next of `rounds` (the last one again
 * after them). `onCall` hears each call, numbered from 1, before it answers: a test interrupts from there.
 */
export function runnerDoubles(
  rounds: readonly Round[],
  extra: { wrapper?: ProcessResult | 'arm'; onCall?: (n: number) => void } = {},
): Doubles {
  let round = -1;
  const ran = () => rounds[Math.min(round, rounds.length - 1)] as Round;
  return doubles({
    onRunOnce: buildHarness,
    execResultOf: (command) => {
      const text = command.join(' ');
      if (text.includes('scripts/runner/run.mjs')) {
        round += 1;
        extra.onCall?.(round + 1);
        return { code: ran().code, stdout: '', stderr: '' };
      }
      if (text.includes('gate-wrapper.mjs')) {
        if (extra.wrapper === 'arm') return armWrapper(command, ran().waiting);
        const ruled = '"node" "gate.mjs" "N-001" "--reason" "Approved by the fixed approver"';
        return extra.wrapper ?? ok(`wrapper: ruling N-001 (gate): ${ruled}\n`);
      }
      if (command[0] === 'cat') return ok(JSON.stringify(ran().waiting));
      if (command[0] === 'node') return ok(JSON.stringify(LAUNCHES.slice(0, ran().launches)));
      if (command[0] === 'sh') return ok(`{"type":"user","session":"${command.at(-1) ?? ''}"}\n`);
      return ok('');
    },
    // The commits since the setup: the second request's instance is opened by the third.
    messagesOf: () => [
      `wf(plan): add ${OPEN[0]}`,
      'feat: one',
      `wf(plan): add ${OPEN[1]}`,
      'feat: two',
      'step 02',
    ],
    // None in a review loop's copy, which a reviewer must leave as it was.
    commitsOf: (directory) =>
      directory.split(sep).includes('review')
        ? []
        : ['c1', 'c2', 'c3', 'c4', 'c5'].map((sha) => ({ sha, authorEmail: 'a@x', committerEmail: 'a@x' })),
    patchOf: (_directory, from, to) => `${from}..${to}\n`,
    treeOf: (_directory, ref) => `tree of ${ref}`,
  });
}

/** A harness build as the real one leaves its mount: the tool's package and its installed artefact. */
function buildHarness(request: RunOnceRequest): void {
  const out = join(request.mount.source, 'out');
  mkdirSync(out, { recursive: true });
  const tool = request.command.join(' ').includes('MANIFEST.sha256') ? 'wingfoil-runner' : 'wingfoil';
  writeFileSync(join(out, `${tool}.tgz`), `${tool} package`);
  writeFileSync(join(out, 'installed.tgz'), `${tool} installed`);
}

export const WINGFOIL_COMMIT = '3df305e'.padEnd(40, '0');
export const RUNNER_COMMIT = 'abc1234'.padEnd(40, '0');

/** A campaign of S1 (two steps) in the baseline and the wingfoil-runner arms, with a review loop when `loop` is given. */
export function runnerCampaign(options: { loop?: Record<string, unknown> } = {}): {
  checked: CheckedCampaign;
  root: string;
} {
  return loopCampaign({
    arms: ['baseline', 'wingfoil-runner'],
    loop: options.loop ?? null,
    yaml: (yaml) => {
      yaml.harnesses = {
        wingfoil: { tool: 'wingfoil', version: '3df305e' },
        'wingfoil-runner': { tool: 'wingfoil-runner', version: '1.2.11', commit: RUNNER_COMMIT },
      };
    },
    arrange: (root) => {
      writeArmsNamed(root, ['wingfoil']);
      writeFileSync(
        join(root, 'arms', 'wingfoil-runner', 'arm.yaml'),
        'name: wingfoil-runner\nstep_of: wingfoil\nsetup: setup.sh\nmanual: manual.md\n' +
          'workflow_runner: wingfoil-runner\n',
      );
    },
  });
}
