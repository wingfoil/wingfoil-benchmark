import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { RUN_FILES } from '../core/index.js';

import type { CheckScore } from './checks.js';
import type { DecisionScore, MD3Score, MF1Score } from './continuity.js';
import type { MQ2Score } from './quality.js';
import { SCORE_FILE_KEYS } from './score.js';
import type { FinalScore, ScoreFile, SeedScore, StepScore, SuiteScore, SuiteTally } from './score.js';

/** The full score of a full hold-out version's run, beside its public `score.json` and never committed. */
export const PRIVATE_SCORE_FILE = RUN_FILES.scorePrivate;

/** A check on one step, in the public score of a full hold-out version: its verdict, nothing of where. */
export type PublicCheckStep =
  { readonly n: number; readonly passed: boolean } | { readonly n: number; readonly not_reached: true };

/** One decision in the public score of a full hold-out version: its id, kind, outcome and failure mode. */
export type PublicDecision = Pick<DecisionScore, 'id' | 'kind' | 'outcome' | 'failure_mode'>;

/**
 * The committed `score.json` of a full hold-out version's run (REQ-FMT-06 and REQ-RES-06 as amended in 1.70): counts,
 * ids, kinds and outcomes. No test name, file path, matched text or interface name: those stay in
 * {@link PRIVATE_SCORE_FILE}. M-R2's and M-R3's inputs (`determinism`) are paths and names, so they are absent here.
 */
export type PublicScoreFile = Omit<
  ScoreFile,
  'seed' | 'steps' | 'final' | 'checks' | 'm_f1' | 'm_d3' | 'm_q2' | 'determinism'
> & {
  readonly seed: SeedScore<SuiteTally>;
  readonly steps: readonly StepScore<SuiteTally>[];
  readonly final: FinalScore<SuiteTally>;
  readonly checks: readonly (Omit<CheckScore, 'steps'> & { readonly steps: readonly PublicCheckStep[] })[];
  readonly m_f1?:
    | (Omit<Exclude<MF1Score, { not_reached: true }>, 'decisions'> & {
        readonly decisions: readonly PublicDecision[];
      })
    | { readonly not_reached: true };
  readonly m_d3: { readonly count: number } | { readonly not_reached: true };
  readonly m_q2:
    MQ2Score | Omit<Extract<MQ2Score, { measured: readonly string[] }>, 'measured' | 'coverage_targets'>;
};

const tallies = (suites: readonly SuiteScore[]): SuiteTally[] =>
  suites.map(({ id, passed, total }) => ({ id, passed, total }));

/**
 * The public score of a full hold-out version's run: `score` with every name and path taken out and `determinism`
 * dropped, built as a {@link PublicScoreFile} so that the compiler checks each field, then put in `score.json`'s
 * fixed order ({@link SCORE_FILE_KEYS}, REQ-SCO-03).
 */
export function publicScore(score: ScoreFile): PublicScoreFile {
  const { seed, steps, final, checks, m_f1, m_d3, m_q2 } = score;
  const reached = (s: FinalScore): FinalScore<SuiteTally> =>
    'not_reached' in s ? s : { ...s, suites: tallies(s.suites) };
  const built: PublicScoreFile = {
    ...without(score, ['seed', 'steps', 'final', 'checks', 'm_f1', 'm_d3', 'm_q2', 'determinism']),
    seed: { ...seed, suites: tallies(seed.suites) },
    steps: steps.map((step) => ('not_reached' in step ? step : { ...step, suites: tallies(step.suites) })),
    final: reached(final),
    checks: checks.map((check) => ({
      ...check,
      steps: check.steps.map((step): PublicCheckStep =>
        'not_reached' in step ? { n: step.n, not_reached: true } : { n: step.n, passed: step.passed },
      ),
    })),
    ...(m_f1 === undefined ? {} : { m_f1: publicMF1(m_f1) }),
    m_d3: publicMD3(m_d3),
    m_q2: 'measured' in m_q2 ? withoutPaths(m_q2) : m_q2,
  };
  return inScoreOrder(built);
}

/** `value` with its keys in `score.json`'s order; a key it lacks is left out. */
function inScoreOrder<T extends object>(value: T): T {
  const entries = new Map(Object.entries(value));
  return Object.fromEntries(
    SCORE_FILE_KEYS.filter((key) => entries.has(key)).map((key) => [key, entries.get(key)]),
  ) as T;
}

function publicMF1(m_f1: MF1Score): NonNullable<PublicScoreFile['m_f1']> {
  if ('not_reached' in m_f1) return m_f1;
  return {
    ...m_f1,
    decisions: m_f1.decisions.map(({ id, kind, outcome, failure_mode }) => ({
      id,
      ...(kind === undefined ? {} : { kind }),
      outcome,
      ...(failure_mode === undefined ? {} : { failure_mode }),
    })),
  };
}

function publicMD3(m_d3: MD3Score): PublicScoreFile['m_d3'] {
  return 'not_reached' in m_d3 ? m_d3 : { count: m_d3.count };
}

function withoutPaths(m_q2: Extract<MQ2Score, { measured: readonly string[] }>): PublicScoreFile['m_q2'] {
  return without(m_q2, ['measured', 'coverage_targets']);
}

/** A copy of `value` without `keys`. */
function without<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Omit<T, K> {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !(keys as readonly PropertyKey[]).includes(key)),
  ) as Omit<T, K>;
}

/** Write the full score of a full hold-out version's run beside its public `score.json`. */
export function writePrivateScore(runDir: string, score: ScoreFile): void {
  writeFileSync(join(runDir, PRIVATE_SCORE_FILE), `${JSON.stringify(score, undefined, 2)}\n`);
}
