import { spawnSync } from 'node:child_process';
import { statfsSync } from 'node:fs';
import { freemem } from 'node:os';

/** Where a quota message's reset is read from, and the notices and machine checks of dl-037 F. */

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/** The environment variable a campaign's wrapper sets while it holds a sleep inhibitor (`systemd-inhibit`). */
export const SLEEP_INHIBITED_VARIABLE = 'WINGFOIL_SLEEP_INHIBITED';

/**
 * The environment variable that turns the desktop notices off: at exactly `off`, {@link desktopNotice}'s default
 * spawner runs no `notify-send` and the notice is a log line. The three vitest configurations set it, so that no test
 * sends one (bug-061); a campaign run with it unset notifies the approver as before (REQ-NFR-08).
 */
export const NOTIFY_VARIABLE = 'WINGFOIL_BENCHMARK_NOTIFY';

/**
 * How long a campaign at the quota waits (REQ-RUN-13, dl-037 F), in milliseconds: until the reset the agent's `message`
 * states — an epoch in seconds after a bar (`…limit reached|1764151200`), an ISO time, or a duration (`in 3 hours`) —
 * else `fallbackHours` from now, the campaign file's. A reset already past is no reset. Undefined when neither exists.
 */
export function quotaWaitMs(
  message: string,
  now: number,
  fallbackHours: number | undefined,
): number | undefined {
  const fromMessage = resetOf(message, now);
  if (fromMessage !== undefined && fromMessage > 0) return fromMessage;
  return fallbackHours === undefined ? undefined : fallbackHours * HOUR_MS;
}

function resetOf(message: string, now: number): number | undefined {
  // The first reset still to come: one already past is no reset, and must not mask a later one.
  for (const [, epoch] of message.matchAll(/\|\s*(\d{10})\b/g)) {
    const left = Number(epoch) * 1000 - now;
    if (left > 0) return left;
  }
  for (const [, iso] of message.matchAll(
    /\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}))/g,
  )) {
    const left = Date.parse(iso as string) - now;
    if (left > 0) return left;
  }
  const duration = /\bin (\d+(?:\.\d+)?) (hours?|minutes?)\b/i.exec(message);
  if (duration !== null) {
    return Number(duration[1]) * (/^hour/i.test(duration[2] as string) ? HOUR_MS : MINUTE_MS);
  }
  return undefined;
}

/** Runs `command` with `args`; true when it ran and exited 0. */
export type Spawner = (command: string, args: readonly string[]) => boolean;

const spawnReal: Spawner = (command, args) => spawnSync(command, [...args], { stdio: 'ignore' }).status === 0;

/** {@link desktopNotice}'s default: {@link spawnReal}, unless {@link NOTIFY_VARIABLE}, read at each call, is `off`. */
const spawnNotice: Spawner = (command, args) =>
  process.env[NOTIFY_VARIABLE] !== 'off' && spawnReal(command, args);

/**
 * Tell the approver `text`: `notify-send` when it is present and succeeds, else a log line (dl-037 F). Never throws:
 * a notice that cannot be shown must not stop a campaign.
 */
export function desktopNotice(
  text: string,
  spawn: Spawner = spawnNotice,
  log: (line: string) => void = () => {},
): void {
  let shown: boolean;
  try {
    shown = spawn('notify-send', ['wingfoil benchmark', text]);
  } catch {
    shown = false;
  }
  if (!shown) log(`notice: ${text}`);
}

/** What the machine is asked for, from the campaign's `machine` field. */
export interface MachineMinimums {
  readonly sleep_inhibited?: boolean | undefined;
  readonly min_free_memory_mb?: number | undefined;
  readonly min_free_disk_gb?: number | undefined;
}

/** What the machine reports; injected in tests. */
export interface MachineProbes {
  readonly sleepInhibited: () => boolean;
  readonly freeMemoryMb: () => number;
  readonly freeDiskGb: (path: string) => number;
}

/** One check of the machine: whether it passed, and the line that says so (or why not). */
export interface MachineCheck {
  readonly ok: boolean;
  readonly line: string;
}

/** The real machine's probes. Free disk is that of the filesystem holding `path`. */
export const realProbes: MachineProbes = {
  sleepInhibited: () => process.env[SLEEP_INHIBITED_VARIABLE] === '1',
  freeMemoryMb: () => Math.floor(freemem() / 1024 / 1024),
  freeDiskGb: (path) => {
    const fs = statfsSync(path);
    return Math.floor((fs.bavail * fs.bsize) / 1024 / 1024 / 1024);
  },
};

/**
 * Check the machine against what the campaign states (dl-037 F): only what it states is checked. `path` is where the
 * results go, which free disk is measured at.
 */
export function checkMachine(
  machine: MachineMinimums | undefined,
  probes: MachineProbes,
  path = '.',
): MachineCheck[] {
  const checks: MachineCheck[] = [];
  if (machine?.sleep_inhibited === true) {
    const ok = probes.sleepInhibited();
    checks.push({
      ok,
      line: ok
        ? 'machine: sleep inhibited'
        : `machine: sleep is not inhibited (run under: systemd-inhibit --what=sleep env ${SLEEP_INHIBITED_VARIABLE}=1 …)`,
    });
  }
  if (machine?.min_free_memory_mb !== undefined) {
    const free = probes.freeMemoryMb();
    const ok = free >= machine.min_free_memory_mb;
    checks.push({
      ok,
      line: ok
        ? `machine: free memory ${free} MB, at least ${machine.min_free_memory_mb} MB`
        : `machine: free memory ${free} MB is below the ${machine.min_free_memory_mb} MB the campaign asks for`,
    });
  }
  if (machine?.min_free_disk_gb !== undefined) {
    const free = probes.freeDiskGb(path);
    const ok = free >= machine.min_free_disk_gb;
    checks.push({
      ok,
      line: ok
        ? `machine: free disk ${free} GB, at least ${machine.min_free_disk_gb} GB`
        : `machine: free disk ${free} GB is below the ${machine.min_free_disk_gb} GB the campaign asks for`,
    });
  }
  return checks;
}
