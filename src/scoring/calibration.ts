import { createHash } from 'node:crypto';
import { z } from 'zod';

import { fail, ok, parseWith } from '../core/index.js';
import type { Result } from '../core/index.js';

import type { StoredVerdict } from './judge.js';

/**
 * The judge's calibration record (REQ-SCO-22, F4.6, task-213): `result.json` computed, deterministically, from the
 * approver's ratings and the judgments of the sample. The thresholds are constants of the judge version (experiment
 * design §4.8), never read from a campaign: a change of any of them is a new judge version.
 */
export const THRESHOLDS = {
  min_pairs: 100,
  min_each_side: 15,
  settled_agreement: 0.85,
  kappa: 0.6,
  judge_agreement: 0.8,
} as const;

const ratingsSchema = z.array(
  z.strictObject({
    run: z.string().min(1),
    item: z.string().min(1),
    kind: z.enum(['requirement', 'ambiguity']),
    yes: z.boolean(),
  }),
);

/** The approver's rating of one item of one run's output: yes (covered or flagged) or no. */
export type Rating = z.infer<typeof ratingsSchema>[number];

/** What the calibration reads of a stored judgment. */
export interface CalibrationJudgment {
  readonly judge_version: string;
  readonly judges: readonly [{ readonly model: string }, { readonly model: string }];
  readonly items: readonly {
    readonly id: string;
    readonly kind: 'requirement' | 'ambiguity';
    readonly verdicts: readonly [StoredVerdict, StoredVerdict];
    readonly settled: string;
  }[];
}

/** A sample's judgment, by the run it judged. */
export interface RatedJudgment {
  readonly run: string;
  readonly judgment: CalibrationJudgment;
}

/** What `calibrate` is given. */
export interface CalibrationInput {
  readonly judgeVersion: string;
  /** The text of `ratings.json`, as read, so that its SHA-256 is checked against the recorded one. */
  readonly ratingsText: string;
  readonly recordedSha256: string;
  readonly judgments: readonly RatedJudgment[];
}

/** One group of pairs' agreements. */
interface Agreements {
  readonly pairs: number;
  readonly settled_agreement: number;
  readonly judges: readonly [number, number];
}

/** `result.json` (REQ-SCO-22): counts, ratios and ids only, never an item's text, reason or verdict. */
export interface CalibrationResult {
  readonly judge_version: string;
  readonly ratings_sha256: string;
  readonly pairs: number;
  readonly approver_yes: number;
  readonly approver_no: number;
  readonly settled_agreement: number;
  readonly kappa: number;
  readonly judges: readonly { readonly model: string; readonly agreement: number }[];
  readonly by_kind: Readonly<
    Record<
      'requirement' | 'ambiguity',
      {
        readonly pairs: number;
        readonly settled_agreement: number;
        readonly judges: readonly { readonly model: string; readonly agreement: number }[];
      }
    >
  >;
  readonly thresholds: typeof THRESHOLDS;
  /** The thresholds that did not hold, by name; empty when `passed`. */
  readonly failed: readonly string[];
  readonly result: 'passed' | 'failed';
}

const POSITIVE = new Set(['covered', 'flagged']);

/** A ratio of integers, exact and stable: four decimals at most. */
function ratio(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 10000) / 10000;
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

interface Pair {
  readonly kind: 'requirement' | 'ambiguity';
  readonly yes: boolean;
  readonly settledYes: boolean;
  /** Whether each judge's own verdict agrees with the approver: `unanswered` never does. */
  readonly judgeAgrees: readonly [boolean, boolean];
}

function agreementsOf(pairs: readonly Pair[]): Agreements {
  return {
    pairs: pairs.length,
    settled_agreement: ratio(pairs.filter((pair) => pair.settledYes === pair.yes).length, pairs.length),
    judges: [
      ratio(pairs.filter((pair) => pair.judgeAgrees[0]).length, pairs.length),
      ratio(pairs.filter((pair) => pair.judgeAgrees[1]).length, pairs.length),
    ],
  };
}

/** Cohen's kappa of the settled verdict against the approver's rating. */
function kappaOf(pairs: readonly Pair[]): number {
  const n = pairs.length;
  if (n === 0) return 0;
  const observed = pairs.filter((pair) => pair.settledYes === pair.yes).length / n;
  const settledYes = pairs.filter((pair) => pair.settledYes).length / n;
  const approverYes = pairs.filter((pair) => pair.yes).length / n;
  const chance = settledYes * approverYes + (1 - settledYes) * (1 - approverYes);
  if (chance === 1) return observed === 1 ? 1 : 0;
  return Math.round(((observed - chance) / (1 - chance)) * 10000) / 10000;
}

/**
 * REQ-SCO-22: the record of a calibration. It refuses ratings whose SHA-256 differs from the recorded one, a rating
 * of an item no judgment holds and a judgment of another judge version. An item with no input is not rated and is in
 * no pair; an `unanswered` verdict is a disagreement in that judge's agreement and stays in the denominator; an
 * `unsettled` item takes the value not covered or not flagged.
 */
export function calibrate(input: CalibrationInput): Result<CalibrationResult> {
  const found = sha256(input.ratingsText);
  if (found !== input.recordedSha256) {
    return fail([
      {
        path: 'ratings.json',
        message: `its SHA-256 ${found} differs from the recorded SHA-256 ${input.recordedSha256}: the ratings changed after the judges ran`,
      },
    ]);
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(input.ratingsText);
  } catch {
    return fail([{ path: 'ratings.json', message: 'is not a JSON file' }]);
  }
  const ratings = parseWith(ratingsSchema, parsedJson, 'ratings.json');
  if (!ratings.ok) return ratings;
  const judgments = new Map(input.judgments.map((rated) => [rated.run, rated.judgment]));
  const pairs: Pair[] = [];
  const issues: { path: string; message: string }[] = [];
  let models: readonly [string, string] | undefined;
  for (const rating of ratings.value) {
    const judgment = judgments.get(rating.run);
    if (judgment === undefined) {
      issues.push({
        path: 'ratings.json',
        message: `rates the run '${rating.run}', which no judgment of the sample holds`,
      });
      continue;
    }
    if (judgment.judge_version !== input.judgeVersion) {
      issues.push({
        path: `judgment of ${rating.run}`,
        message: `is of the judge version '${judgment.judge_version}', not '${input.judgeVersion}'`,
      });
      continue;
    }
    models ??= [judgment.judges[0].model, judgment.judges[1].model];
    const item = judgment.items.find((candidate) => candidate.id === rating.item);
    if (item === undefined) {
      issues.push({
        path: 'ratings.json',
        message: `rates '${rating.item}' of '${rating.run}', which the judgment does not hold`,
      });
      continue;
    }
    if (item.verdicts[0] === 'no input' || item.verdicts[1] === 'no input') continue;
    pairs.push({
      kind: item.kind,
      yes: rating.yes,
      settledYes: POSITIVE.has(item.settled),
      judgeAgrees: [
        POSITIVE.has(item.verdicts[0]) === rating.yes && item.verdicts[0] !== 'unanswered',
        POSITIVE.has(item.verdicts[1]) === rating.yes && item.verdicts[1] !== 'unanswered',
      ],
    });
  }
  if (issues.length > 0) return fail(issues);
  const names = models ?? ['', ''];
  const all = agreementsOf(pairs);
  const kinds = {
    requirement: agreementsOf(pairs.filter((pair) => pair.kind === 'requirement')),
    ambiguity: agreementsOf(pairs.filter((pair) => pair.kind === 'ambiguity')),
  };
  const withModels = (agreements: Agreements) => [
    { model: names[0], agreement: agreements.judges[0] },
    { model: names[1], agreement: agreements.judges[1] },
  ];
  const yes = pairs.filter((pair) => pair.yes).length;
  const no = pairs.length - yes;
  const kappa = kappaOf(pairs);
  const failed = [
    ...(pairs.length < THRESHOLDS.min_pairs ? ['pairs'] : []),
    ...(Math.min(yes, no) < THRESHOLDS.min_each_side ? ['sides'] : []),
    ...(all.settled_agreement < THRESHOLDS.settled_agreement ? ['settled_agreement'] : []),
    ...(kappa < THRESHOLDS.kappa ? ['kappa'] : []),
    ...(Math.min(...all.judges) < THRESHOLDS.judge_agreement ? ['judge_agreement'] : []),
    ...(Object.values(kinds).some(
      (kind) => kind.pairs > 0 && kind.settled_agreement < THRESHOLDS.settled_agreement,
    )
      ? ['settled_agreement_by_kind']
      : []),
    ...(Object.values(kinds).some(
      (kind) => kind.pairs > 0 && Math.min(...kind.judges) < THRESHOLDS.judge_agreement,
    )
      ? ['judge_agreement_by_kind']
      : []),
  ];
  return ok({
    judge_version: input.judgeVersion,
    ratings_sha256: found,
    pairs: pairs.length,
    approver_yes: yes,
    approver_no: no,
    settled_agreement: all.settled_agreement,
    kappa,
    judges: withModels(all),
    by_kind: {
      requirement: {
        pairs: kinds.requirement.pairs,
        settled_agreement: kinds.requirement.settled_agreement,
        judges: withModels(kinds.requirement),
      },
      ambiguity: {
        pairs: kinds.ambiguity.pairs,
        settled_agreement: kinds.ambiguity.settled_agreement,
        judges: withModels(kinds.ambiguity),
      },
    },
    thresholds: THRESHOLDS,
    failed,
    result: failed.length === 0 ? 'passed' : 'failed',
  });
}
