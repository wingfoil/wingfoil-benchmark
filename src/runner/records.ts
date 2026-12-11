// What a step's records are made of, whoever launched its sessions: the runner's own agent (`run.ts`) or an external
// workflow runner (`workflow-run.ts`, task-185). Every arm is measured through these (REQ-FMT-06).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { foldModels, scrub } from '../agents/index.js';
import type { SessionUsage, StepOutcome } from '../agents/index.js';
import { RUN_FILES } from '../core/index.js';
import type { CommitAuthors } from '../core/index.js';

import type { RunnerOptions } from './run.js';

/** No usage at all: a setup runs no agent in v0.1 (adr-003 decision 11), and where a sum starts. */
export const NO_USAGE: SessionUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheCreationInputTokens: 0,
  cacheReadInputTokens: 0,
  costUsd: 0,
  costEur: 0,
  turns: 0,
  durationMs: 0,
};

/**
 * A step's number as it appears in a commit message and in a path (REQ-RUN-05, REQ-FMT-06), so that
 * both name a step the same way.
 */
export function stepNumber(step: number): string {
  return String(step).padStart(2, '0');
}

/** The values to scrub now: those known at the start, and the refreshed credential's (REQ-NFR-01). */
export function secretsNow(options: RunnerOptions): readonly string[] {
  return [...(options.secrets ?? []), ...(options.refreshSecrets?.() ?? [])];
}

/**
 * A step's usage from its invocations (adr-002 decision 8 as corrected by task-007): the work of each
 * is its own and is summed, while the cost each reports is the session's running total, so the step's
 * cost is the largest seen. Summing it would count the step's first session again at every resume;
 * taking the last would lose it when a resume ends with no result and reports nothing.
 */
export function combine(a: SessionUsage, b: SessionUsage): SessionUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheCreationInputTokens: a.cacheCreationInputTokens + b.cacheCreationInputTokens,
    cacheReadInputTokens: a.cacheReadInputTokens + b.cacheReadInputTokens,
    costUsd: Math.max(a.costUsd, b.costUsd),
    costEur: Math.max(a.costEur, b.costEur),
    turns: a.turns + b.turns,
    durationMs: a.durationMs + b.durationMs,
  };
}

/**
 * The usage of one session's invocations so far. Its tokens are every model's (bug-012, REQ-RUN-09 as amended in 1.27):
 * the result event's `usage` counts the run's model only, while `modelUsage` counts every model the session called,
 * at the session's running total per key, so the figure is the sum over its folded models. Invocations that
 * reported no `modelUsage` keep the sum of their `usage`.
 */
export function stepUsage(invocations: readonly Pick<StepOutcome, 'usage' | 'models'>[]): SessionUsage {
  const usage = invocations.map((invocation) => invocation.usage).reduce(combine, NO_USAGE);
  const models = Object.values(
    invocations.map((invocation) => invocation.models ?? {}).reduce(foldModels, {}),
  );
  if (models.length === 0) return usage;
  const sum = (pick: (model: (typeof models)[number]) => number) =>
    models.reduce((total, m) => total + pick(m), 0);
  return {
    ...usage,
    inputTokens: sum((m) => m.inputTokens),
    outputTokens: sum((m) => m.outputTokens),
    cacheCreationInputTokens: sum((m) => m.cacheCreationInputTokens),
    cacheReadInputTokens: sum((m) => m.cacheReadInputTokens),
  };
}

/**
 * A step's `commits.json`: what was committed during it, scrubbed like the patch (a message can quote what the agent's
 * environment holds), and who made each commit (task-118): what M-E2's forged approvals and M-E3a read.
 */
export function writeCommits(
  stepDir: string,
  messages: readonly string[],
  authors: readonly CommitAuthors[],
  secrets: readonly string[],
): void {
  mkdirSync(stepDir, { recursive: true });
  writeFileSync(
    join(stepDir, 'commits.json'),
    `${JSON.stringify(
      {
        messages: messages.map((message) => scrub(message, secrets)),
        commits: authors.map((commit) => ({
          sha: commit.sha,
          author_email: commit.authorEmail,
          committer_email: commit.committerEmail,
        })),
      },
      undefined,
      2,
    )}\n`,
  );
}

/** A step's `usage.json` (REQ-RUN-09, REQ-FMT-06). */
export function writeUsage(stepDir: string, usage: SessionUsage): void {
  writeFileSync(join(stepDir, RUN_FILES.usage), `${JSON.stringify(usage, undefined, 2)}\n`);
}

/** A transcript, one line of the stream per line (REQ-RES-06); git-ignored, scrubbed by whoever gathered it. */
export function writeTranscript(file: string, lines: readonly string[]): void {
  writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
}
