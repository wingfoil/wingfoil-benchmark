import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { fail, ok, parseWith } from '../core/index.js';
import type { Result } from '../core/index.js';

/**
 * A step's `launches.json` (REQ-FMT-06 as amended by task-185): the launches an external workflow runner made for the
 * step's request, in the order they started. The Benchmark made none of them: it records what the runner says of each,
 * with the usage and the models of the launch's own result, subagents included.
 */
const launchSchema = z.strictObject({
  /** The request's index, 1 for the scenario's first step: the step's number. */
  request: z.number().int(),
  instance: z.string(),
  step: z.string(),
  role: z.string(),
  session: z.string(),
  exit_status: z.union([z.number(), z.string()]),
  result: z.string(),
  /** What the launch's result reported: tokens of every model, and the session's cost at its end. */
  usage: z.strictObject({
    inputTokens: z.number(),
    outputTokens: z.number(),
    cacheCreationInputTokens: z.number(),
    cacheReadInputTokens: z.number(),
    costUsd: z.number(),
  }),
  models: z.array(z.string()),
});

const launchesSchema = z.strictObject({ launches: z.array(launchSchema) });

/** One launch of an external workflow runner, as `launches.json` records it. */
export type LaunchEntry = z.infer<typeof launchSchema>;

const FILE = 'launches.json';

/** Write a step's launches into its directory, `steps/<NN>/`. */
export function writeStepLaunches(stepDir: string, launches: readonly LaunchEntry[]): void {
  mkdirSync(stepDir, { recursive: true });
  writeFileSync(join(stepDir, FILE), `${JSON.stringify({ launches }, undefined, 2)}\n`);
}

/**
 * Read step `n`'s launches in the run in `runDir`; `undefined` for a step with none recorded, as every arm without a
 * workflow runner has. Issues name the file, relative to the run.
 */
export function readStepLaunches(runDir: string, n: number): Result<readonly LaunchEntry[] | undefined> {
  const file = `steps/${String(n).padStart(2, '0')}/${FILE}`;
  if (!existsSync(join(runDir, file))) return ok(undefined);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(join(runDir, file), 'utf8'));
  } catch (error) {
    return fail([{ path: file, message: `cannot be read: ${(error as Error).message}` }]);
  }
  const parsed = parseWith(launchesSchema, data, file);
  return parsed.ok
    ? ok(parsed.value.launches)
    : fail(parsed.issues.map((issue) => ({ ...issue, path: `${file}.${issue.path}` })));
}
