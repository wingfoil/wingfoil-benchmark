/**
 * The names of a run's records (REQ-FMT-06), written once: the writers build their paths from these, and the held-out
 * rule's closed list (REQ-RES-06 as amended in 1.70) is derived from them, so that a writer's file and the list cannot
 * name the same record two ways (task-197's review, round 1).
 */
export const RUN_FILES = {
  /** `run.json`, at the run's top and at an earlier attempt's. */
  run: 'run.json',
  /** `score.json`, beside `run.json`. */
  score: 'score.json',
  /** The full score of a held-out run, held out (REQ-SCO-07 as amended in 1.70). */
  scorePrivate: 'score.private.json',
  /**
   * The interventions of a held-out run with their questions and replies as they were, held out: the committed
   * `run.json` redacts them, and the judge reads the questions the agent asked from here (REQ-SCO-20, 1.80).
   */
  interventionsPrivate: 'interventions.private.json',
  /** A step's usage, `steps/<NN>/usage.json`. */
  usage: 'usage.json',
  /** The review loop's directory, `review/`. */
  reviewDir: 'review',
  /** `review/loop.json`. */
  loop: 'loop.json',
  /** `review/<n>/reviewer-usage.json`. */
  reviewerUsage: 'reviewer-usage.json',
  /** `review/<n>/fixer-usage.json`. */
  fixerUsage: 'fixer-usage.json',
  /** Where a run's earlier attempts lie, `attempts/<k>/` (REQ-FMT-06 as amended in 1.26). */
  attempts: 'attempts',
  /** The `.gitignore` a held-out run writes. */
  gitignore: '.gitignore',
} as const;
