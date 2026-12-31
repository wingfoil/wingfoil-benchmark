import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import type { SessionRecord } from '../agents/index.js';
import type { Arm, Scenario } from '../core/index.js';

/** The record's file in the workspace (dl-039): the arm's instruction file names it. */
export const RECORD_FILE = 'SESSION_LOG.md';

/** Where a step keeps the record it was given, in its directory of the run's output: a held-out file for a held-out version. */
export const RECORD_COPY = 'session-record.md';

/**
 * The agents whose stored transcripts the extract reads: Claude Code's, and the fake agent's, which writes the same
 * shape. An allow-list, so that an agent added later is refused until the extract reads it (dl-039: Codex is not here).
 */
const READ_TRANSCRIPTS: ReadonlySet<string> = new Set(['claude-code', 'fake']);

/** The cap of the arm on a scenario version, in characters, or `undefined` when the arm declares none. */
export function capOf(
  arm: Pick<Arm, 'sessionRecord'>,
  scenario: Pick<Scenario, 'id' | 'version'>,
): number | undefined {
  return arm.sessionRecord?.caps[`${scenario.id}@${scenario.version}`]?.characters;
}

/**
 * Why the arm's record cannot be given on a scenario version with an agent, or `undefined` when it can (criterion 7):
 * a version with one step has no earlier session, one with no cap has no bound, and an agent whose transcripts the
 * extract does not read has nothing to extract.
 */
export function sessionRecordRefusal(
  arm: Pick<Arm, 'name' | 'sessionRecord'>,
  scenario: Pick<Scenario, 'id' | 'version' | 'steps'>,
  agent: string,
): string | undefined {
  if (arm.sessionRecord === undefined) return undefined;
  const version = `${scenario.id}@${scenario.version}`;
  if (scenario.steps.length < 2) {
    return `${arm.name} on ${version}: the version has one step, so no session comes before it and the arm would equal baseline`;
  }
  if (capOf(arm, scenario) === undefined) {
    return `${arm.name} on ${version}: the arm declares no cap for the version (session_record.caps), and its record is bounded by one`;
  }
  if (!READ_TRANSCRIPTS.has(agent)) {
    return `${arm.name} with the ${agent} agent: the extract reads Claude Code's transcripts, not ${agent}'s`;
  }
  return undefined;
}

/** What a step records of the record it was given (REQ-FMT-06): sizes and counts, never text. */
export interface SessionRecordFigures {
  readonly characters: number;
  readonly cap: number;
  readonly excess: number;
  readonly dropped: { readonly toolCalls: number; readonly messages: number };
  readonly perStep: readonly { readonly n: number; readonly toolCalls: number; readonly messages: number }[];
  /** Whether the agent changed or removed the file during the step. */
  readonly edited: boolean;
  /**
   * How many files the step's `diff.patch` adds the record's first line to: a copy, a move or a paste of the record from
   * its top. The scorer leaves those files' added lines out of the agent's own text; they are counted, never hidden.
   */
  readonly copiedFiles: number;
}

/**
 * The figures of the record as written: its size is the file's, that is the scrubbed text's, in UTF-16 code units
 * (the cap's unit).
 */
export function figuresOf(
  record: SessionRecord,
  cap: number,
  written: string,
): Omit<SessionRecordFigures, 'edited' | 'copiedFiles'> {
  return {
    characters: written.length,
    cap,
    excess: record.excess,
    dropped: {
      toolCalls: record.steps.reduce((sum, step) => sum + step.dropped.tools, 0),
      messages: record.steps.reduce((sum, step) => sum + step.dropped.messages, 0),
    },
    perStep: record.steps.map((step) => ({
      n: step.number,
      toolCalls: step.dropped.tools,
      messages: step.dropped.messages,
    })),
  };
}

/**
 * Takes the record out of the workspace before a step's snapshot, so that no patch, commit or tree holds it (criterion
 * 4), and says whether the agent changed or removed it (criterion 5).
 */
export function takeRecord(workspace: string, written: string): boolean {
  const file = join(workspace, RECORD_FILE);
  const edited = !existsSync(file) || readFileSync(file, 'utf8') !== written;
  rmSync(file, { force: true });
  return edited;
}
