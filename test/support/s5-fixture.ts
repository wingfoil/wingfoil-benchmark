import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';

import { heldOutDigests } from '../../src/scenario/held-out.js';

import { hxHoldout, hxRepository } from './held-out-fixture.js';

/**
 * S5's runner task (task-211, requirements 1.73): the fixture HX with the oracle's `expected[]` and `ambiguities[]` and
 * an answers file, invented for these tests. The interview, the items and the answers are not S5's: they are about
 * the recipe scaler and say nothing of any real scenario.
 */
export const S5_ITEMS = {
  R1: 'The scaled recipe keeps every ingredient.',
  R2: 'A quantity is shown with one decimal place.',
  A1: 'It is not said whether servings may be zero.',
  A2: 'It is not said what a scaled title looks like.',
};

/** The answers file's content: two entries that can match one question, and a default. */
export const S5_ANSWERS = {
  entries: [
    { id: 'zero', match: ['servings be zero', 'zero servings'], reply: 'Servings are always at least one.' },
    { id: 'zero-late', match: ['zero'], reply: 'This reply is never reached for a zero question.' },
    { id: 'title', match: ['TITLE'], reply: 'The title names the table.' },
  ],
  default: 'The brief says no more than it says.',
};

/** A reason a judge gave, one sentence: it never reaches `score.json`. */
export const REASON = 'The brief states it plainly in its second paragraph.';

/** One item of an invented `judgment.json`: its two judges' verdicts, the third pass's where it ran, the settled one. */
export interface JudgmentItem {
  readonly id: string;
  readonly kind: 'requirement' | 'ambiguity';
  readonly verdicts: readonly [string, string];
  readonly third?: string;
  readonly settled: string;
}

/**
 * A `judgment.json` as the judge's task will write it, as far as scoring reads it (REQ-SCO-20, REQ-SCO-21): the judge
 * version, the two judges' model ids, and each item's verdicts and settled verdict; reasons and usage are in it too,
 * which scoring ignores.
 */
export function judgmentOf(items: readonly JudgmentItem[]): Record<string, unknown> {
  return {
    judge_version: 'j1',
    judges: [{ model: 'judge-model-a' }, { model: 'judge-model-b' }],
    items: items.map((item) => ({ ...item, reasons: [REASON, REASON] })),
    usage: [{ calls: 3, costEur: 0.01 }],
  };
}

type Card = Record<string, unknown> & { oracle: Record<string, unknown> };

export interface S5Options {
  /** Edits the card (a parsed object) before it is written. */
  readonly card?: (card: Card) => void;
  /** The items file's content; `false` writes none. */
  readonly items?: Record<string, string> | false;
  /** The answers file's content; `false` writes none and the card declares none. */
  readonly answers?: unknown;
  /** Leave the card's digests as the card holds them, instead of recomputing them. */
  readonly keepDigests?: boolean;
}

/** A repository (the card) and a hold-out (its content) of a judged HX; digests recomputed unless `keepDigests`. */
export function judgedHX(options: S5Options = {}): { root: string; holdout: string; dir: string } {
  const holdout = hxHoldout();
  const versionDir = join(holdout, 'scenarios', 'HX', '1.0');
  if (options.items !== false) {
    writeFileSync(join(versionDir, 'oracle', 'items.yaml'), stringify(options.items ?? S5_ITEMS));
  }
  const answers = 'answers' in options ? options.answers : S5_ANSWERS;
  if (answers !== false) {
    mkdirSync(join(versionDir, 'answers'), { recursive: true });
    writeFileSync(join(versionDir, 'answers', 'answers.yaml'), stringify(answers));
  }
  const root = hxRepository((dir) => {
    const file = join(dir, 'scenario.yaml');
    const card = parse(readFileSync(file, 'utf8')) as Card;
    card.oracle.expected = [
      { id: 'R1', kind: 'requirement' },
      { id: 'R2', kind: 'requirement' },
    ];
    card.oracle.ambiguities = [
      { id: 'A1', kind: 'ambiguity', question_counts: true },
      { id: 'A2', kind: 'ambiguity', question_counts: false },
    ];
    card.oracle.judged_file = 'out/answer.md';
    if (answers !== false) card.answers = { file: 'answers.yaml' };
    options.card?.(card);
    if (options.keepDigests !== true) card.holdout_digest = heldOutDigests(versionDir);
    writeFileSync(file, stringify(card));
  });
  return { root, holdout, dir: versionDir };
}
