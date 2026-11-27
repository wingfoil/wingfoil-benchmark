import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { checkCampaign, runCampaign } from '../../src/runner/index.js';
import { completeCampaignYaml, writeRepo } from '../support/campaign-fixture.js';
import { doubles, NO_USAGE } from '../support/runner-doubles.js';
import { interruptibleWait } from '../../src/runner/run.js';
import { checkMachine, desktopNotice, quotaWaitMs } from '../../src/runner/machine.js';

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

describe('runner.feature, a campaign that waits out the quota and tells the approver (dl-037 F, REQ-RUN-13, REQ-RUN-08, REQ-RUN-19, REQ-NFR-08)', () => {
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

  /**
   * The agent meets the quota once, in step 1, and says when it resets (or does not): in the limit message the adapter
   * classified. The transcript may hold anything before it, as a tool's output does.
   */
  const quotaOnce = (
    message = `Claude AI usage limit reached|${(NOW + 2 * HOUR) / 1000}`,
    transcript: readonly string[] = [],
    costUsd = 0,
  ) => {
    let met = 0;
    return {
      stopOf: (request: { step: number }) => {
        if (request.step !== 1 || met >= 1) return undefined;
        met += 1;
        return 'quota exhausted' as const;
      },
      limitMessageOf: () => message,
      transcriptOf: () => [...transcript, `{"result":"${message}"}`],
      usageOf: () => ({ ...NO_USAGE, costUsd, costEur: costUsd }),
    };
  };

  it('@F1.3 A campaign with quota_wait waits for the reset and runs the run again', async () => {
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

  it('@F1.3 A quota wait reads the reset only from the limit message, else from the campaign file', async () => {
    const waits: number[] = [];
    // Decoys in the future and sooner than the real reset: a read of the transcript (not the limit message) would wait
    // 1 h, not 2 h (or not the campaign file's 4 h), so a past-reset filter cannot hide the defect.
    const soon = new Date(NOW + HOUR).toISOString();
    const decoy = `{"type":"tool_result","content":"| id | ts |\\n| 1 | ${(NOW + HOUR) / 1000} |\\n ${soon}"}`;
    const isoDecoy = `{"type":"tool_result","content":"retry at ${soon}"}`;
    await runCampaign(campaign({ quota_wait: true }), {
      ...doubles(quotaOnce(undefined, [decoy])),
      date: () => new Date(NOW),
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    expect(waits).toEqual([2 * HOUR]);

    // No limit message at all: the transcript's decoys are not read, the campaign file's fallback is.
    waits.length = 0;
    await runCampaign(campaign({ quota_wait: true, quota_reset_hours: 4 }), {
      ...doubles({ ...quotaOnce('', [decoy, isoDecoy]), limitMessageOf: () => undefined }),
      date: () => new Date(NOW),
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    expect(waits).toEqual([4 * HOUR]);
  });

  it('@F1.3 A run again after a quota wait starts no run past the ceiling or the interrupt', async () => {
    // The quota-hit attempt's cost reaches the ceiling: no wait, no rerun, the run's results kept.
    const waits: number[] = [];
    const capped = await runCampaign(
      campaign({ quota_wait: true, budget: { warn_eur: 0.5, ceiling_eur: 1 } }),
      {
        ...doubles(quotaOnce(undefined, [], 2)),
        date: () => new Date(NOW),
        sleep: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      },
    );
    expect(waits).toEqual([]);
    expect(capped.outcome).toBe('budget exhausted');
    expect(capped.runs.map((run) => run.outcome)).toEqual(['quota exhausted']);

    // An interrupt during the wait stops the campaign as an interrupt, not as the quota, and nothing is run again.
    const abort = new AbortController();
    const interrupted = await runCampaign(campaign({ quota_wait: true }), {
      ...doubles(quotaOnce()),
      date: () => new Date(NOW),
      signal: abort.signal,
      sleep: () => {
        abort.abort();
        return new Promise<void>(() => {});
      },
    });
    expect(interrupted.outcome).toBe('interrupted');
    expect(interrupted.runs.map((run) => run.outcome)).toEqual(['quota exhausted']);
  });

  it('@F1.3 An interrupt cuts any wait short', async () => {
    const abort = new AbortController();
    const waiting = interruptibleWait(HOUR, {
      sleep: () => new Promise<void>(() => {}),
      signal: abort.signal,
    });
    abort.abort();
    await expect(waiting).resolves.toBeUndefined();
    await expect(
      interruptibleWait(HOUR, { sleep: () => Promise.resolve(), signal: undefined }),
    ).resolves.toBeUndefined();
  });

  it('@F1.3 A campaign stops at the quota past its wait maximum', async () => {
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

  it('@F1.3 A campaign tells the approver when it stops, when a run fails and when it ends', async () => {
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
