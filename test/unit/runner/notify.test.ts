import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { main } from '../../../src/cli/index.js';
import { desktopNotice } from '../../../src/runner/machine.js';
import binConfig from '../../../vitest.bin.config.js';
import suiteConfig from '../../../vitest.config.js';
import dockerConfig from '../../../vitest.docker.config.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { priceCampaign } from '../../support/dry-run-fixture.js';
import { repoPath } from '../../support/paths.js';
import { doubles } from '../../support/runner-doubles.js';
import { tempDir } from '../../support/scenario-fixture.js';

/**
 * No test reaches the real `notify-send` (bug-061, task-190). Every case that can reach the default spawner first
 * puts a recording `notify-send` first on `PATH`, so that not even a regression sends a real notice.
 */
const VARIABLE = 'WINGFOIL_BENCHMARK_NOTIFY';

/** Puts a `notify-send` that records its arguments and exits `status` first on `PATH`; answers the calls so far. */
function recordingNotifySend(status = 0): () => string[][] {
  const bin = tempDir('bench-notify-');
  const log = join(bin, 'calls');
  const script = join(bin, 'notify-send');
  // One line per call, its arguments separated by tabs: no notice here holds a tab or a newline.
  writeFileSync(
    script,
    `#!/bin/sh\n(IFS="$(printf '\\t')"; printf '%s\\n' "$*") >> '${log}'\nexit ${status}\n`,
  );
  chmodSync(script, 0o755);
  vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH ?? ''}`);
  return () =>
    existsSync(log)
      ? readFileSync(log, 'utf8')
          .trimEnd()
          .split('\n')
          .map((line) => line.split('\t'))
      : [];
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the suite sends no desktop notice (bug-061)', () => {
  it('runs a campaign through the command line, with no notify port, without one call of notify-send', async () => {
    const calls = recordingNotifySend();
    vi.stubEnv('BENCH_FAKE_SCRIPT', repoPath('test/fixtures/fake-script.json'));
    const { file } = writeRepo(
      {
        ...completeCampaignYaml(),
        harnesses: {},
        arms: ['baseline'],
        scenarios: [{ id: 'S1', version: '1.0' }],
        repetitions: { S1: 1 },
        agent: { name: 'fake', version: '1.0.0' },
        models: { default: 'fake-model' },
      },
      ['S1@1.0'],
    );
    priceCampaign(file);
    let stdout = '';
    let stderr = '';
    const io = { stdout: (text: string) => (stdout += text), stderr: (text: string) => (stderr += text) };
    const { docker, git, agent } = doubles();

    const code = await main(['campaign', 'run', file], io, { docker, git, agent });

    expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
    expect(calls()).toEqual([]);
    // The campaign did tell of its end: with no notice sent, it is a log line.
    expect(stdout).toMatch(/^notice: \S+ ended: completed, 1 run$/m);
  });

  it.each([
    ['npm test', suiteConfig],
    ['npm run test:bin', binConfig],
    ['npm run test:docker', dockerConfig],
  ])('turns the desktop notices off for every test of %s', (_suite, config) => {
    expect(config.test?.env?.[VARIABLE]).toBe('off');
  });
});

describe("the desktop notice's default spawner", () => {
  function tell(text: string): string[] {
    const logged: string[] = [];
    desktopNotice(text, undefined, (line) => logged.push(line));
    return logged;
  }

  it('does not spawn notify-send when the variable is off, and writes the log line', () => {
    const calls = recordingNotifySend();
    vi.stubEnv(VARIABLE, 'off');

    expect(tell('campaign stopped')).toEqual(['notice: campaign stopped']);
    expect(calls()).toEqual([]);
  });

  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['anything but off', 'on'],
  ])('calls notify-send with its title when the variable is %s (REQ-NFR-08)', (_case, value) => {
    const calls = recordingNotifySend();
    vi.stubEnv(VARIABLE, value);

    expect(tell('campaign stopped')).toEqual([]);
    expect(calls()).toEqual([['wingfoil benchmark', 'campaign stopped']]);
  });

  it('writes the log line when notify-send fails', () => {
    const calls = recordingNotifySend(1);
    vi.stubEnv(VARIABLE, undefined);

    expect(tell('campaign ended')).toEqual(['notice: campaign ended']);
    expect(calls()).toHaveLength(1);
  });
});
