import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { checkCampaign, runCampaign } from '../../../src/runner/index.js';
import { completeCampaignYaml, writeRepo } from '../../support/campaign-fixture.js';
import { doubles } from '../../support/runner-doubles.js';
import { checkMachine, desktopNotice, quotaWaitMs } from '../../../src/runner/machine.js';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-11-26T10:00:00Z');

describe('the quota wait (dl-037 F, REQ-RUN-13)', () => {
  it('reads the reset from an epoch after a bar, in seconds', () => {
    const reset = (NOW + 2 * HOUR) / 1000;
    expect(quotaWaitMs(`Claude AI usage limit reached|${reset}`, NOW, 5)).toBe(2 * HOUR);
  });

  it('reads the reset from an ISO time', () => {
    expect(quotaWaitMs('usage limit, resets at 2026-11-26T13:30:00Z', NOW, 5)).toBe(3.5 * HOUR);
  });

  it('reads the reset from a duration', () => {
    expect(quotaWaitMs('You hit your limit, resets in 3 hours', NOW, 5)).toBe(3 * HOUR);
    expect(quotaWaitMs('limit reached, try again in 45 minutes', NOW, 5)).toBe(0.75 * HOUR);
  });

  it('falls back to the campaign file when the message says nothing, or a reset in the past', () => {
    expect(quotaWaitMs('you hit your limit', NOW, 5)).toBe(5 * HOUR);
    expect(quotaWaitMs(`limit|${(NOW - HOUR) / 1000}`, NOW, 5)).toBe(5 * HOUR);
  });

  it('is undefined with neither a message reset nor a campaign fallback', () => {
    expect(quotaWaitMs('you hit your limit', NOW, undefined)).toBeUndefined();
  });
});

describe('the desktop notice', () => {
  it('uses notify-send when it is present, else a log line', () => {
    const sent: string[][] = [];
    const logged: string[] = [];
    desktopNotice(
      'campaign stopped',
      (command, args) => {
        sent.push([command, ...args]);
        return true;
      },
      (line) => logged.push(line),
    );
    expect(sent).toEqual([['notify-send', 'wingfoil benchmark', 'campaign stopped']]);
    expect(logged).toEqual([]);

    desktopNotice(
      'campaign ended',
      () => false,
      (line) => logged.push(line),
    );
    expect(logged).toEqual(['notice: campaign ended']);
  });
});

describe('the machine check (dl-037 F)', () => {
  const probes = (over: Partial<Parameters<typeof checkMachine>[1]> = {}) => ({
    sleepInhibited: () => true,
    freeMemoryMb: () => 8000,
    freeDiskGb: () => 100,
    ...over,
  });

  it('passes a machine that holds the minimums, and says what it checked', () => {
    const checks = checkMachine(
      { sleep_inhibited: true, min_free_memory_mb: 4000, min_free_disk_gb: 20 },
      probes(),
    );
    expect(checks.map((c) => c.ok)).toEqual([true, true, true]);
    expect(checks.map((c) => c.line)).toEqual([
      'machine: sleep inhibited',
      'machine: free memory 8000 MB, at least 4000 MB',
      'machine: free disk 100 GB, at least 20 GB',
    ]);
  });

  it('refuses with the reason when sleep is not inhibited, or memory or disk is short', () => {
    const checks = checkMachine(
      { sleep_inhibited: true, min_free_memory_mb: 9000, min_free_disk_gb: 200 },
      probes({ sleepInhibited: () => false }),
    );
    expect(checks.every((c) => !c.ok)).toBe(true);
    expect(checks[0]?.line).toContain('sleep is not inhibited');
    expect(checks[1]?.line).toContain('free memory 8000 MB is below the 9000 MB');
    expect(checks[2]?.line).toContain('free disk 100 GB is below the 200 GB');
  });

  it('checks nothing a campaign does not state', () => {
    expect(checkMachine(undefined, probes())).toEqual([]);
  });
});

describe('a campaign that waits out the quota (dl-037 F, REQ-RUN-13)', () => {
  /** S1 (two steps) twice, with `extra` campaign fields. */
  function campaign(extra: Record<string, unknown>) {
    const { file } = writeRepo(
      {
        ...completeCampaignYaml(),
        harnesses: {},
        arms: ['baseline'],
        scenarios: [{ id: 'S1', version: '1.0' }],
        repetitions: { S1: 2 },
        agent: { name: 'fake', version: '1.0.0' },
        models: { default: 'fake-model' },
        caps: { step_time_s: 60, step_tokens: 1000, run_cost_eur: 3 },
        budget: { warn_eur: 100, ceiling_eur: 100 },
        currency: { usd_to_eur: 1 },
        ...extra,
      },
      ['S1@1.0'],
    );
    const checked = checkCampaign(file);
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    return checked.value;
  }

  /** The agent meets the quota once, in step 1, and says when it resets (or does not). */
  const quotaOnce = (message = `Claude AI usage limit reached|${(NOW + 2 * HOUR) / 1000}`) => {
    let met = 0;
    return {
      stopOf: (request: { step: number }) => {
        if (request.step !== 1 || met >= 1) return undefined;
        met += 1;
        return 'quota exhausted' as const;
      },
      transcriptOf: () => [`{"result":"${message}"}`],
    };
  };

  it('waits until the reset read from the message, runs the run again and keeps the first attempt', async () => {
    const waits: number[] = [];
    const logs: string[] = [];
    const summary = await runCampaign(campaign({ quota_wait: true }), {
      ...doubles(quotaOnce()),
      date: () => new Date(NOW),
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      log: (line) => logs.push(line),
    });

    expect(waits).toEqual([2 * HOUR]);
    expect(summary.outcome).toBe('completed');
    expect(summary.runs.map((run) => run.outcome)).toEqual(['completed', 'completed']);
    expect(summary.runs[0]?.attempts).toBe(2);
    const run1 = join(summary.resultsDir, 'runs', 'S1@1.0', 'baseline', 'fake-model', 'r1');
    expect(existsSync(join(run1, 'attempts', '1', 'run.json'))).toBe(true);
    expect(logs.some((line) => line.includes('quota wait starts at 2026-11-26T10:00:00.000Z'))).toBe(true);
    expect(logs.some((line) => line.includes('quota wait ends at'))).toBe(true);
  });

  it('uses the campaign file when the message names no reset, and stops past quota_wait_max_hours', async () => {
    const waits: number[] = [];
    const sleep = (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    };
    const waited = await runCampaign(campaign({ quota_wait: true, quota_reset_hours: 3 }), {
      ...doubles(quotaOnce('you hit your limit')),
      date: () => new Date(NOW),
      sleep,
    });
    expect(waits).toEqual([3 * HOUR]);
    expect(waited.outcome).toBe('completed');

    waits.length = 0;
    const tooLong = await runCampaign(
      campaign({ quota_wait: true, quota_reset_hours: 3, quota_wait_max_hours: 2 }),
      { ...doubles(quotaOnce('you hit your limit')), date: () => new Date(NOW), sleep },
    );
    expect(waits).toEqual([]);
    expect(tooLong.outcome).toBe('quota exhausted');
  });

  it('stops as before without quota_wait', async () => {
    const summary = await runCampaign(campaign({}), {
      ...doubles(quotaOnce()),
      sleep: () => Promise.resolve(),
    });
    expect(summary.outcome).toBe('quota exhausted');
  });

  it('sends a notice when it stops, when a run fails and when it ends', async () => {
    const notices: string[] = [];
    await runCampaign(campaign({ fail_fast: { same_error: 2 }, repetitions: { S1: 3 } }), {
      ...doubles({ errorOf: () => 'boom' }),
      notify: (text) => notices.push(text),
    });
    expect(notices.filter((text) => /^run .* failed: .*boom$/.test(text))).toHaveLength(2);
    expect(notices.some((text) => text.includes('stopped (fail_fast)'))).toBe(true);
    expect(notices.at(-1)).toContain('ended: fail_fast');

    const logs: string[] = [];
    await runCampaign(campaign({}), { ...doubles(), log: (line) => logs.push(line) });
    expect(logs.some((line) => line.startsWith('notice: ') && line.includes('ended: completed'))).toBe(true);
  });
});
