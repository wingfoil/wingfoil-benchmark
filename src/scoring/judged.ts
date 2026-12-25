import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { fail, ok, parseWith, RUN_FILES } from '../core/index.js';
import type { JudgedItem, Result } from '../core/index.js';

/**
 * S5's metrics from a stored judgment (REQ-SCO-21, task-211): M-A1 (expected requirements settled `covered` ÷ expected
 * requirements), M-A2 (ambiguities settled `flagged` ÷ ambiguities), M-A3 (the questions put to the approver) and each
 * judge's own M-A1 and M-A2. Scoring reads the newest `judgment.json` of the run and never calls a judge, so the same
 * judgment is the same figures (REQ-SCO-03). No verdict by item and no reason leaves this module: counts and ratios only.
 */

/** A figure that needs a judgment, when the run has none: never zero (REQ-SCO-21). */
export const NOT_JUDGED = 'not judged';

/**
 * A judged figure whose judge version has no passed calibration with the campaign's pinned models (REQ-SCO-22): stored
 * as this value, never as a result. M-A3 is not a judge's value and is kept.
 */
export const NOT_CALIBRATED = 'not calibrated';

/**
 * A ratio over no item: never a measured zero. A defensive value (REQ-SCO-21 as amended in 1.74): loading refuses one
 * list without the other and any empty list (REQ-FMT-15), so no run reaches it.
 */
export const NOT_MEASURED = 'not measured';

/** A ratio with the counts behind it, and the number of unsettled items counted as not covered or not flagged. */
export interface SettledFigure {
  readonly covered?: number;
  readonly flagged?: number;
  readonly total: number;
  readonly unsettled: number;
  readonly ratio: number | typeof NOT_MEASURED;
}

/** One judge's own figure, from its first verdicts: an `unanswered` item counts as not covered or not flagged. */
export interface JudgeFigure {
  readonly covered?: number;
  readonly flagged?: number;
  readonly total: number;
  readonly unanswered: number;
  readonly ratio: number | typeof NOT_MEASURED;
}

/** `score.json`'s `m_a` (REQ-SCO-21): present for a scenario that declares judged items. */
export interface MAScore {
  /** The judge's version; absent when there is no judgment. */
  readonly judge_version?: string;
  readonly m_a1: SettledFigure | typeof NOT_JUDGED | typeof NOT_CALIBRATED;
  readonly m_a2: SettledFigure | typeof NOT_JUDGED | typeof NOT_CALIBRATED;
  /** The questions the agent put to the approver, from the run's interventions that carry answers-file entry ids. */
  readonly m_a3: { readonly questions: number };
  /** The items sent to the third pass, and all the items: the share of disputed ones (REQ-RES-13); absent when withheld. */
  readonly disputed?: { readonly count: number; readonly total: number };
  /** Each judge's own figures, in the judgment's order (REQ-RES-13 shows them apart); absent with no judgment. */
  readonly judges?: readonly {
    readonly model: string;
    readonly m_a1: JudgeFigure;
    readonly m_a2: JudgeFigure;
  }[];
}

const VERDICTS = ['covered', 'not covered', 'flagged', 'not flagged', 'unanswered'] as const;

/** What scoring reads of `judgment.json` (the judge's task owns the writer, REQ-SCO-20): extra fields are ignored. */
const judgmentSchema = z.object({
  judge_version: z.string().min(1),
  judges: z.tuple([z.object({ model: z.string().min(1) }), z.object({ model: z.string().min(1) })]),
  items: z.array(
    z.object({
      id: z.string().min(1),
      kind: z.enum(['requirement', 'ambiguity']),
      // `no input`: an item REQ-SCO-20's table settles with no call; it counts as not covered or not flagged.
      verdicts: z.tuple([z.enum([...VERDICTS, 'no input']), z.enum([...VERDICTS, 'no input'])]),
      settled: z.enum([...VERDICTS, 'unsettled']),
      // The third pass's verdict: present for an item the judges differed on or either left unanswered (REQ-SCO-20).
      third: z.unknown().optional(),
    }),
  ),
});

type Judgment = z.infer<typeof judgmentSchema>;

/** `judgment.json` is the first judgment of a run, `judgment-<n>.json` the nth (REQ-SCO-20: never overwritten). */
const JUDGMENT_FILE = /^judgment(?:-([2-9]|[1-9]\d+))?\.json$/;

/** The newest judgment file of a run's directory, by number; undefined when it has none. */
export function newestJudgmentFile(runDir: string): string | undefined {
  if (!existsSync(runDir)) return undefined;
  const found = readdirSync(runDir)
    .map((name) => ({ name, n: JUDGMENT_FILE.exec(name) }))
    .filter((entry): entry is { name: string; n: RegExpExecArray } => entry.n !== null)
    .map(({ name, n }) => ({ name, number: n[1] === undefined ? 1 : Number(n[1]) }))
    .sort((a, b) => b.number - a.number);
  return found[0]?.name;
}

/**
 * The questions the run put to the approver: its interventions that carry answers-file entry ids, one per message
 * however many entries replied (REQ-RUN-24).
 */
export function questionsOf(runDir: string): Result<number> {
  const file = join(runDir, RUN_FILES.run);
  let record: unknown;
  try {
    record = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fail([
      { path: RUN_FILES.run, message: 'cannot be read to count the questions put to the approver' },
    ]);
  }
  const interventions = (record as { interventions?: unknown }).interventions;
  if (interventions === undefined) return ok(0);
  if (!Array.isArray(interventions)) {
    return fail([{ path: `${RUN_FILES.run}: interventions`, message: 'must be a list' }]);
  }
  return ok(
    interventions.filter(
      (entry: unknown) =>
        typeof entry === 'object' &&
        entry !== null &&
        Array.isArray((entry as { entries?: unknown }).entries),
    ).length,
  );
}

/** A ratio from two integers, computed once; `not measured` over no item, never a zero. */
function ratioOf(count: number, total: number): number | typeof NOT_MEASURED {
  return total === 0 ? NOT_MEASURED : count / total;
}

/**
 * M-A1 to M-A3 of a run (REQ-SCO-21) for a scenario that declares `expected` and `ambiguities`: from the newest
 * judgment of its directory, or `not judged` for both of the first two when it has none. A judgment that is not one, or
 * that holds no verdict for a declared item, is refused naming its file.
 */
export function scoreJudged(
  runDir: string,
  expected: readonly JudgedItem[],
  ambiguities: readonly JudgedItem[],
  calibrated = true,
  judgmentDir = runDir,
): Result<MAScore> {
  const questions = questionsOf(runDir);
  if (!questions.ok) return questions;
  const m_a3 = { questions: questions.value };
  // A run held out in full keeps its judgments in its private copy, which is read and not the run's directory (REQ-RES-06)
  const name = newestJudgmentFile(judgmentDir);
  if (name === undefined) return ok({ m_a1: NOT_JUDGED, m_a2: NOT_JUDGED, m_a3 });
  const read = readJudgment(join(judgmentDir, name), name);
  if (!read.ok) return read;
  const judgment = read.value;
  const repeated = judgment.items.filter(
    (item, index) => judgment.items.findIndex((other) => other.id === item.id) < index,
  );
  if (repeated.length > 0) {
    return fail(
      repeated.map((item) => ({
        path: name,
        message: `holds more than one verdict for the item '${item.id}'`,
      })),
    );
  }
  // The judgment is read and checked all the same; only its values are withheld (REQ-SCO-22): a judge version with no
  // passed calibration made with the pinned models produces no result.
  const withheld = calibrated
    ? undefined
    : ok<MAScore>({
        judge_version: judgment.judge_version,
        m_a1: NOT_CALIBRATED,
        m_a2: NOT_CALIBRATED,
        m_a3,
      });
  const byId = new Map(judgment.items.map((item) => [item.id, item]));
  const declared = [...expected, ...ambiguities];
  const missing = declared.filter((item) => !byId.has(item.id));
  const wrongKind = declared.filter((item) => {
    const found = byId.get(item.id);
    return found !== undefined && found.kind !== item.kind;
  });
  if (missing.length > 0 || wrongKind.length > 0) {
    return fail([
      ...missing.map((item) => ({ path: name, message: `holds no verdict for the item '${item.id}'` })),
      ...wrongKind.map((item) => ({
        path: name,
        message: `holds the item '${item.id}' as a ${byId.get(item.id)?.kind ?? ''}, the card declares a ${item.kind}`,
      })),
    ]);
  }
  if (withheld !== undefined) return withheld;
  const lookup = (items: readonly JudgedItem[]) =>
    items.map((item) => byId.get(item.id) as Judgment['items'][number]);
  const requirements = lookup(expected);
  const flaggable = lookup(ambiguities);
  const settled = (items: typeof requirements, positive: string, key: 'covered' | 'flagged') => {
    const count = items.filter((item) => item.settled === positive).length;
    return {
      [key]: count,
      total: items.length,
      unsettled: items.filter((item) => item.settled === 'unsettled').length,
      ratio: ratioOf(count, items.length),
    } as unknown as SettledFigure;
  };
  const own = (items: typeof requirements, judge: 0 | 1, positive: string, key: 'covered' | 'flagged') => {
    const count = items.filter((item) => item.verdicts[judge] === positive).length;
    return {
      [key]: count,
      total: items.length,
      unanswered: items.filter((item) => item.verdicts[judge] === 'unanswered').length,
      ratio: ratioOf(count, items.length),
    } as unknown as JudgeFigure;
  };
  return ok({
    judge_version: judgment.judge_version,
    m_a1: settled(requirements, 'covered', 'covered'),
    m_a2: settled(flaggable, 'flagged', 'flagged'),
    m_a3,
    // The items that went to the third pass, over every item (REQ-RES-13's share of disputed items)
    disputed: {
      count: [...requirements, ...flaggable].filter((item) => item.third !== undefined).length,
      total: requirements.length + flaggable.length,
    },
    judges: ([0, 1] as const).map((judge) => ({
      model: (judgment.judges[judge] as { model: string }).model,
      m_a1: own(requirements, judge, 'covered', 'covered'),
      m_a2: own(flaggable, judge, 'flagged', 'flagged'),
    })),
  });
}

function readJudgment(path: string, name: string): Result<Judgment> {
  let text: unknown;
  try {
    text = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fail([{ path: name, message: 'is not a JSON file' }]);
  }
  const parsed = parseWith(judgmentSchema, text, name);
  if (parsed.ok) return parsed;
  return fail(
    parsed.issues.map((issue) => ({ path: name, message: `${issue.path} ${issue.message}`.trim() })),
  );
}
