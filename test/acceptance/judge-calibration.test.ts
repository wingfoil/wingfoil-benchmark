import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { calibrate, THRESHOLDS } from '../../src/scoring/calibration.js';
import type { CalibrationInput, Rating, RatedJudgment } from '../../src/scoring/calibration.js';

/**
 * scoring.feature, the calibration record and its gate (REQ-SCO-22, task-213), from fixture ratings and judgments:
 * nothing here calls a judge.
 */

const VERSION = 'j1';

interface Pair {
  readonly kind: 'requirement' | 'ambiguity';
  /** The approver's rating. */
  readonly rating: boolean;
  /** What each judge said (`true` positive, `false` negative, `null` unanswered) and the settled verdict. */
  readonly first: boolean | null;
  readonly second: boolean | null;
  readonly settled: boolean | 'unsettled';
}

/** A sample of `pairs`, each pair one item of its own run. */
function sample(pairs: readonly Pair[]): { ratings: Rating[]; judgments: RatedJudgment[] } {
  const ratings: Rating[] = [];
  const judgments: RatedJudgment[] = [];
  pairs.forEach((pair, index) => {
    const run = `run-${index}`;
    const positive = pair.kind === 'requirement' ? 'covered' : 'flagged';
    const negative = pair.kind === 'requirement' ? 'not covered' : 'not flagged';
    const verdict = (value: boolean | null) => (value === null ? 'unanswered' : value ? positive : negative);
    ratings.push({ run, item: 'X', kind: pair.kind, yes: pair.rating });
    judgments.push({
      run,
      judgment: {
        judge_version: VERSION,
        judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
        third: { model: 'judge-c' },
        items: [
          {
            id: 'X',
            kind: pair.kind,
            verdicts: [verdict(pair.first), verdict(pair.second)],
            settled: pair.settled === 'unsettled' ? 'unsettled' : pair.settled ? positive : negative,
          },
        ],
      },
    });
  });
  return { ratings, judgments };
}

/** `n` pairs the judges and the approver agree on, half yes and half no, split between the two kinds. */
function agreeing(n: number): Pair[] {
  return Array.from({ length: n }, (_, index) => {
    const yes = index % 2 === 0;
    return {
      kind: index % 4 < 2 ? 'requirement' : 'ambiguity',
      rating: yes,
      first: yes,
      second: yes,
      settled: yes,
    } satisfies Pair;
  });
}

function input(pairs: readonly Pair[], over: Partial<CalibrationInput> = {}): CalibrationInput {
  const { ratings, judgments } = sample(pairs);
  const text = JSON.stringify(ratings);
  return {
    judgeVersion: VERSION,
    ratingsText: text,
    recordedSha256: createHash('sha256').update(text).digest('hex'),
    judgments,
    ...over,
  };
}

/** Flips `count` of the pairs whose index is in `which` against the approver, in the settled verdict and in a judge. */
function flip(pairs: readonly Pair[], which: readonly number[], where: 'settled' | 'first'): Pair[] {
  return pairs.map((pair, index) => {
    if (!which.includes(index)) return pair;
    return where === 'settled'
      ? { ...pair, settled: !pair.settled }
      : { ...pair, first: pair.first === null ? null : !pair.first };
  });
}

function outcome(result: ReturnType<typeof calibrate>) {
  if (!result.ok) throw new Error(result.issues.map((issue) => issue.message).join('; '));
  return result.value;
}

describe('scoring.feature, the judge calibration (REQ-SCO-22)', () => {
  it('@F4.6 A sample at or above every threshold passes and records counts, ratios and ids only', () => {
    const record = outcome(calibrate(input(agreeing(100))));
    expect(record.result).toBe('passed');
    expect(record.judge_version).toBe(VERSION);
    expect(record.pairs).toBe(100);
    expect(record.approver_yes).toBe(50);
    expect(record.approver_no).toBe(50);
    expect(record.settled_agreement).toBe(1);
    expect(record.kappa).toBe(1);
    expect(record.judges.map((judge) => [judge.model, judge.agreement])).toEqual([
      ['judge-a', 1],
      ['judge-b', 1],
    ]);
    expect(record.third).toEqual({ model: 'judge-c' });
    expect(record.by_kind.requirement.pairs + record.by_kind.ambiguity.pairs).toBe(100);
    expect(JSON.stringify(record)).not.toContain('covered');
    expect(record.thresholds).toEqual(THRESHOLDS);
  });

  it('@F4.6 A ratings file edited after its digest was recorded is refused', () => {
    const calibration = input(agreeing(100));
    const result = calibrate({ ...calibration, ratingsText: `${calibration.ratingsText} ` });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues[0]?.message).toContain('differs from the recorded SHA-256');
  });

  it("@F4.6 The ratings' digest is of the file's bytes, whether they are given as bytes or as a text", () => {
    const calibration = input(agreeing(100));
    const bytes = calibrate({ ...calibration, ratingsText: Buffer.from(String(calibration.ratingsText)) });
    expect(bytes.ok).toBe(true);
    // Bytes that are not UTF-8 are hashed as they are: a decoded text would hash otherwise
    const other = calibrate({ ...calibration, ratingsText: Buffer.from([0x5b, 0xff, 0x5d]) });
    expect(!other.ok && other.issues[0]?.message).toContain(
      createHash('sha256')
        .update(Buffer.from([0x5b, 0xff, 0x5d]))
        .digest('hex'),
    );
  });

  it('@F4.6 A sample below 100 pairs fails', () => {
    const record = outcome(calibrate(input(agreeing(98))));
    expect(record.result).toBe('failed');
    expect(record.failed).toEqual(['pairs']);
  });

  it('@F4.6 A sample with fewer than 15 pairs on a side fails', () => {
    const lopsided = agreeing(100).map((pair, index) => ({
      ...pair,
      rating: index < 10,
      first: index < 10,
      second: index < 10,
      settled: index < 10,
    }));
    const record = outcome(calibrate(input(lopsided)));
    expect(record.failed).toEqual(['sides']);
  });

  it('@F4.6 A settled agreement below 0.85 fails, alone', () => {
    // 16 flips in 100 pairs: 0.84, with the judges' own agreement untouched
    const record = outcome(calibrate(input(flip(agreeing(100), range(16), 'settled'))));
    expect(record.settled_agreement).toBe(0.84);
    expect(record.failed).toContain('settled_agreement');
    expect(record.failed).not.toContain('judge_agreement');
  });

  it('@F4.6 A kappa below 0.60 fails even when the agreement holds', () => {
    // Nine in ten rated yes and the settled verdict says yes throughout: 0.90 agreement and kappa 0
    const skewed = agreeing(100).map((pair, index) => ({
      ...pair,
      rating: index < 85,
      first: index < 85,
      second: index < 85,
      settled: true,
    }));
    const record = outcome(calibrate(input(skewed)));
    expect(record.settled_agreement).toBe(0.85);
    expect(record.kappa).toBe(0);
    expect(record.failed).toContain('kappa');
    expect(record.failed).not.toContain('settled_agreement');
  });

  it('@F4.6 A judge whose own agreement is below 0.80 fails', () => {
    const record = outcome(calibrate(input(flip(agreeing(100), range(21), 'first'))));
    expect(record.judges[0]?.agreement).toBe(0.79);
    expect(record.failed).toContain('judge_agreement');
    expect(record.failed).not.toContain('settled_agreement');
  });

  it('@F4.6 An item kind below its threshold fails although the whole sample holds', () => {
    // 15 of the 50 ambiguity pairs wrong in the settled verdict: 0.70 for the kind, 0.85 overall
    const pairs = agreeing(100);
    const ambiguities = pairs
      .flatMap((pair, index) => (pair.kind === 'ambiguity' ? [index] : []))
      .slice(0, 15);
    const record = outcome(calibrate(input(flip(pairs, ambiguities, 'settled'))));
    expect(record.settled_agreement).toBe(0.85);
    expect(record.failed).toEqual(['settled_agreement_by_kind']);
  });

  it('@F4.6 A pair a judge left unanswered is a disagreement in its agreement and stays in the denominator', () => {
    const pairs = agreeing(100).map((pair, index) =>
      index < 10 ? { ...pair, first: null, settled: pair.rating } : pair,
    );
    const record = outcome(calibrate(input(pairs)));
    expect(record.pairs).toBe(100);
    expect(record.judges[0]?.agreement).toBe(0.9);
    expect(record.judges[1]?.agreement).toBe(1);
    expect(record.settled_agreement).toBe(1);
  });

  it('@F4.6 An unsettled item takes the not covered or not flagged value and stays in the pairs', () => {
    const pairs = agreeing(100).map((pair, index) =>
      index < 2 ? { ...pair, rating: true, settled: 'unsettled' as const } : pair,
    );
    // Pair 0 was rated yes and pair 1 yes: both unsettled count as no, so as two disagreements
    const record = outcome(calibrate(input(pairs)));
    expect(record.pairs).toBe(100);
    expect(record.settled_agreement).toBeLessThan(1);
  });

  it('@F4.6 An item with no input is not rated and is in no pair', () => {
    const calibration = input(agreeing(100));
    const withNoInput: CalibrationInput = {
      ...calibration,
      judgments: calibration.judgments.map((rated, index) =>
        index === 0
          ? {
              ...rated,
              judgment: {
                ...rated.judgment,
                items: rated.judgment.items.map((item) => ({
                  ...item,
                  verdicts: ['no input', 'no input'] as const,
                  settled: 'not covered' as const,
                })),
              },
            }
          : rated,
      ),
    };
    expect(outcome(calibrate(withNoInput)).pairs).toBe(99);
  });

  it('@F4.6 A sample of fewer than 10 rated outputs fails although it holds 100 pairs', () => {
    // 100 pairs from 4 runs, 25 items each, every judge and the approver agreeing
    const kinds = ['requirement', 'ambiguity'] as const;
    const ratings: Rating[] = [];
    const judgments: RatedJudgment[] = [];
    for (let run = 0; run < 4; run += 1) {
      const items = Array.from({ length: 25 }, (_, index) => {
        const kind = kinds[index % 2] as 'requirement' | 'ambiguity';
        const yes = index % 4 < 2;
        const positive = kind === 'requirement' ? 'covered' : 'flagged';
        const negative = kind === 'requirement' ? 'not covered' : 'not flagged';
        ratings.push({ run: `run-${run}`, item: `X${index}`, kind, yes });
        const verdict = yes ? positive : negative;
        return { id: `X${index}`, kind, verdicts: [verdict, verdict] as const, settled: verdict };
      });
      judgments.push({
        run: `run-${run}`,
        judgment: {
          judge_version: VERSION,
          judges: [{ model: 'judge-a' }, { model: 'judge-b' }],
          third: { model: 'judge-c' },
          items,
        },
      });
    }
    const text = JSON.stringify(ratings);
    const record = outcome(
      calibrate({
        judgeVersion: VERSION,
        ratingsText: text,
        recordedSha256: createHash('sha256').update(text).digest('hex'),
        judgments,
      }),
    );
    expect(record.pairs).toBe(100);
    expect(record.failed).toEqual(['outputs']);
  });

  it('@F4.6 Judgments made with different models are refused, whichever of them comes first', () => {
    const calibration = input(agreeing(100));
    const mixed = calibration.judgments.map((rated, index) =>
      index === 7
        ? { ...rated, judgment: { ...rated.judgment, third: { model: 'judge-z' } } }
        : index === 8
          ? {
              ...rated,
              judgment: { ...rated.judgment, judges: [{ model: 'judge-a' }, { model: 'judge-y' }] as const },
            }
          : rated,
    );
    const result = calibrate({ ...calibration, judgments: mixed });
    const said = !result.ok ? result.issues.map((issue) => issue.message).join(' ') : '';
    expect(result.ok).toBe(false);
    expect(said).toContain('judge-y');
    expect(said).toContain('judge-z');
  });

  it('@F4.6 The record names the panel and the third model it was made with', () => {
    const record = outcome(calibrate(input(agreeing(100))));
    expect(record.judges.map((judge) => judge.model)).toEqual(['judge-a', 'judge-b']);
    expect(record.third.model).toBe('judge-c');
  });

  it('@F4.6 A rating given twice for one item of one run is refused', () => {
    const calibration = input(agreeing(100));
    const ratings = JSON.parse(String(calibration.ratingsText)) as Rating[];
    const text = JSON.stringify([...ratings, ratings[0]]);
    const result = calibrate({
      ...calibration,
      ratingsText: text,
      recordedSha256: createHash('sha256').update(text).digest('hex'),
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues[0]?.message).toContain('more than once');
  });

  it('@F4.6 A ratio is compared with its threshold before it is rounded', () => {
    // 16 999 of 20 000 is 0.84995, which rounds to 0.85 but is below it
    const record = outcome(calibrate(input(flip(agreeing(20000), range(3001), 'settled'))));
    expect(record.settled_agreement).toBe(0.85);
    expect(record.failed).toContain('settled_agreement');
  });

  it('@F4.6 A kind with no pair at all fails, not passes', () => {
    const onlyRequirements = agreeing(100).map((pair) => ({ ...pair, kind: 'requirement' as const }));
    const record = outcome(calibrate(input(onlyRequirements)));
    expect(record.failed).toContain('settled_agreement_by_kind');
  });

  it('@F4.6 A rating of an item no judgment holds is refused', () => {
    const calibration = input(agreeing(100));
    const result = calibrate({ ...calibration, judgments: calibration.judgments.slice(1) });
    expect(result.ok).toBe(false);
  });
});

function range(n: number): number[] {
  return Array.from({ length: n }, (_, index) => index);
}
