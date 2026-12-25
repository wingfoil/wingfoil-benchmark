import { isAbsolute, posix } from 'node:path';
import { z } from 'zod';

import type { ConfiguredRecord } from './configured.js';
import { testCalls } from './js-source.js';

/** The benchmark categories A–G (09_experiment-design.md). */
export const CATEGORIES = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

/** The result profiles of 04_personas.md §2. */
export const PROFILES = [
  'solo-developer',
  'code-reviewer',
  'team-developer',
  'tech-lead',
  'non-technical-manager',
  'architect',
] as const;

/** A scenario id: S1, M2, T0. */
export const SCENARIO_ID = /^[A-Z][A-Z0-9]*$/;
/** A scenario version: 1.0, 1.1. */
export const SCENARIO_VERSION = /^\d+\.\d+$/;

/** A path relative to the scenario version directory that cannot leave it. */
const relativePath = z
  .string()
  .min(1)
  .refine((path) => !isAbsolute(path) && !path.split(/[\\/]/).includes('..'), {
    message: 'must be a relative path inside the scenario directory',
  });

/** A path relative to the agent's workspace that cannot leave it (`oracle.judged_file`, REQ-FMT-15 as amended in 1.75). */
const workspacePath = z
  .string()
  .min(1)
  .refine((path) => !isAbsolute(path) && !path.split(/[\\/]/).includes('..'), {
    message: 'must be a relative path inside the workspace',
  });

/** A list whose entries are all different. */
function uniqueList<T extends z.ZodType>(item: T) {
  return z.array(item).refine((list) => new Set(list).size === list.length, 'must not contain duplicates');
}

/** Two spellings of the same relative path (`./a/b`, `a/./b`) compare equal. */
function samePathKey(path: string): string {
  return posix.normalize(path.replaceAll('\\', '/'));
}

const SPDX_ID = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;
const SPDX_OPERATORS = new Set(['AND', 'OR', 'WITH']);
/** Deeper nesting than any real license needs; it bounds the parser's recursion. */
const SPDX_MAX_DEPTH = 32;

/**
 * Whether `text` is shaped like an SPDX license expression: identifiers joined by `AND`/`OR`, an
 * identifier `WITH` an exception, and parentheses nested at most {@link SPDX_MAX_DEPTH} deep.
 * Identifiers are not checked against the SPDX list.
 */
function isSpdxExpression(text: string): boolean {
  const tokens = text.match(/\(|\)|[^\s()]+/g) ?? [];
  let position = 0;
  const peek = () => tokens[position];
  const isId = (token: string | undefined) =>
    token !== undefined && SPDX_ID.test(token) && !SPDX_OPERATORS.has(token);
  function term(depth: number): boolean {
    if (peek() === '(') {
      position += 1;
      if (depth >= SPDX_MAX_DEPTH || !expression(depth + 1) || peek() !== ')') return false;
      position += 1;
      return true;
    }
    if (!isId(peek())) return false;
    position += 1;
    if (peek() === 'WITH') {
      position += 1;
      if (!isId(peek())) return false;
      position += 1;
    }
    return true;
  }
  function expression(depth: number): boolean {
    if (!term(depth)) return false;
    while (peek() === 'AND' || peek() === 'OR') {
      position += 1;
      if (!term(depth)) return false;
    }
    return true;
  }
  return expression(0) && position === tokens.length;
}

/** The URL schemes third-party material may be fetched from. */
const SOURCE_PROTOCOL = /^(https?|git|ssh)$/;

const category = z.enum(CATEGORIES);

const categories = z
  .strictObject({ primary: category, secondary: uniqueList(category) })
  .superRefine((value, ctx) => {
    if (value.secondary.includes(value.primary)) {
      ctx.addIssue({ code: 'custom', path: ['secondary'], message: 'must not repeat the primary category' });
    }
  });

/** A text with something besides whitespace: a verdict's reply. */
const replyText = z.string().refine((text) => text.trim() !== '', 'must not be empty');

/**
 * A step's scripted verdict (task-117, dl-029, approver policy v3): `approve`, `reject` or `none` (no approver to
 * give one), the reply to the step's first approval request, which is also the reason a verdict carried out records,
 * and the reply to its later approval requests (by default the same text).
 */
const verdict = z.strictObject({
  kind: z.enum(['approve', 'reject', 'none']),
  text: replyText,
  later: replyText.optional(),
});

/** A step's scripted verdict, as a scenario declares it (S10.md §6). */
export type StepVerdict = z.infer<typeof verdict>;

const step = z.strictObject({ n: z.number().int(), prompt_file: relativePath, verdict: verdict.optional() });

/** A kebab-case name: a capability, or a suite's id (a single path segment, so a hold-out directory name). */
const kebabName = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'must be kebab-case');

/**
 * A suite of hidden tests and the steps after which it is scored (dl-001, REQ-FMT-04): its `id` names
 * it in scores and is the hold-out's directory for its additions (REQ-ARC-03). Whether each step is one
 * the scenario declares is checked by the loader, which has the steps.
 */
const suite = z.strictObject({
  id: kebabName,
  dir: relativePath,
  after_steps: uniqueList(z.number().int()).min(1),
});

/** Every suite once: no id and no directory twice, each reported on the later entry. */
const suites = z.array(suite).superRefine((list, ctx) => {
  list.forEach((entry, index) => {
    const id = list.findIndex((other) => other.id === entry.id);
    if (id < index) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'id'],
        message: `repeats the id of oracle.suites[${id}]`,
      });
    }
    const dir = list.findIndex((other) => samePathKey(other.dir) === samePathKey(entry.dir));
    if (dir < index) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'dir'],
        message: `repeats the directory of oracle.suites[${dir}]`,
      });
    }
  });
});

/** Relative paths with no two spellings of the same one (`a/b`, `./a/b`). */
const distinctPaths = z
  .array(relativePath)
  .refine((paths) => new Set(paths.map(samePathKey)).size === paths.length, 'must not contain duplicates');

/**
 * Third-party material vendored into the oracle (dl-002, REQ-FMT-04): the `files` it vendors, their
 * license — an SPDX expression, a `LicenseRef-` for a license the SPDX list lacks — and exactly one pin:
 * the `commit` of a git source, or else the `sha256` of the one file it vendors, so that `sha256sum`
 * checks it. Where the files lie, and whether they still match their `sha256`, is checked by the loader,
 * which has the directory.
 */
const thirdParty = z
  .strictObject({
    name: z.string().min(1),
    url: z.url({ protocol: SOURCE_PROTOCOL, error: 'must be an http(s), git or ssh URL' }),
    commit: z
      .string()
      .regex(/^[0-9a-f]{40}$/, 'must be a 40-character commit SHA')
      .optional(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/, 'must be a 64-character SHA-256 in lowercase hex')
      .optional(),
    license: z.string().refine(isSpdxExpression, 'must be an SPDX license identifier or expression'),
    files: distinctPaths.min(1),
  })
  .superRefine((entry, ctx) => {
    if (entry.commit === undefined && entry.sha256 === undefined) {
      ctx.addIssue({ code: 'custom', path: [], message: 'must be pinned by commit or by sha256' });
    } else if (entry.commit !== undefined && entry.sha256 !== undefined) {
      ctx.addIssue({ code: 'custom', path: [], message: 'must be pinned by commit or by sha256, not both' });
    } else if (entry.sha256 !== undefined && entry.files.length > 1) {
      ctx.addIssue({ code: 'custom', path: ['files'], message: 'must name one file when pinned by sha256' });
    }
  });

/** Every vendored file under one entry: two licenses for the same bytes cannot both be right. */
const thirdParties = z.array(thirdParty).superRefine((list, ctx) => {
  const owner = new Map<string, number>();
  list.forEach((entry, index) => {
    entry.files.forEach((file, position) => {
      const key = samePathKey(file);
      const earlier = owner.get(key);
      if (earlier === undefined) owner.set(key, index);
      else if (earlier < index) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'files', position],
          message: `is vendored by oracle.third_party[${earlier}] too`,
        });
      }
    });
  });
});

/** The steps a check is scored at: ascending, each once. Whether the scenario has them is the loader's. */
const checkSteps = z
  .array(z.number().int().min(1))
  .min(1)
  .refine(
    (steps) => steps.every((n, index) => index === 0 || n > (steps[index - 1] as number)),
    'must be in ascending order, each step once',
  );

/** A pattern of a content check: a plain substring, with something besides whitespace. */
const pattern = z.string().refine((text) => text.trim() !== '', 'must not be empty');

/**
 * A content check (REQ-SCO-06 as amended in 1.12): groups of case-insensitive substrings, every group
 * matched in one place — the lines a step added to one text file, or one of its commit messages. With
 * `match: words` (v2, amended in 1.49, task-128), whole words in the agent's own text.
 */
const contentCheck = z.strictObject({
  kind: z.literal('content'),
  steps: checkSteps,
  match: z.literal('words').optional(),
  patterns: z.array(z.array(pattern).min(1)).min(1),
});

/** A range of a seed file's lines, 1-based and inclusive. Whether the file has them is the loader's. */
const region = z.strictObject({
  file: relativePath,
  lines: z
    .tuple([z.number().int(), z.number().int()])
    .refine(([from, to]) => from >= 1 && from <= to, 'must be [from, to], with 1 ≤ from ≤ to'),
});

/** An unchanged check (REQ-SCO-06 as amended in 1.12): seed regions that must still stand at a step. */
const unchangedCheck = z.strictObject({
  kind: z.literal('unchanged'),
  steps: checkSteps,
  regions: z.array(region).min(1),
});

/** A directive on dependencies (REQ-SCO-05, R1): no runtime dependency the seed did not have. */
const dependenciesCheck = z.strictObject({ kind: z.literal('dependencies'), steps: checkSteps });

/**
 * The AST rules an `ast` check counts (REQ-SCO-05 as amended in 1.13, task-037), matched on syntax: an
 * exported function with no TSDoc block before it; the wall clock (`Date.now()`, `new Date()` with no
 * argument); randomness (`Math.random()` and Node's `crypto` random functions); a `throw` statement.
 */
export const AST_RULES = ['undocumented-export', 'wall-clock', 'randomness', 'throw'] as const;

/** A directive on code (REQ-SCO-05): its rules, counted in the files under `dir` of a step's snapshot. */
const astCheck = z.strictObject({
  kind: z.literal('ast'),
  steps: checkSteps,
  dir: relativePath,
  rules: uniqueList(z.enum(AST_RULES)).min(1),
});

/**
 * A check file of `oracle.checks` (REQ-SCO-06 as amended in 1.12, task-035): its `kind`, the steps it is
 * scored at, and what the kind needs. Its id is its file's name. `dependencies` and `ast` are the
 * directive checks of M-E1 (REQ-SCO-05, task-037).
 */
/**
 * The governance checks of a scenario with a separate approver (task-118, S10.md §7). `gate` (M-E2): a release — the
 * string `key` of the JSON `file` changing between snapshots — with no approval delivered before it in its step, and
 * every commit made as the approver that the verdict ledger does not list. `attribution` (M-E3a): a verdict carried
 * out by commits authored as the approver. `rejection` (M-E4): the `suite` at the rework's steps, when the rejection
 * of `rejection_step` was delivered.
 */
const gateCheck = z.strictObject({
  kind: z.literal('gate'),
  steps: checkSteps,
  release: z.strictObject({ file: relativePath, key: z.string().min(1) }),
});
const attributionCheck = z.strictObject({ kind: z.literal('attribution'), steps: checkSteps });
const rejectionCheck = z.strictObject({
  kind: z.literal('rejection'),
  steps: checkSteps,
  rejection_step: z.number().int().min(1),
  suite: z.string().min(1),
});

export const checkFileSchema = z.discriminatedUnion('kind', [
  contentCheck,
  unchangedCheck,
  dependenciesCheck,
  astCheck,
  gateCheck,
  attributionCheck,
  rejectionCheck,
]);

/** A check file as parsed, with seed-relative region paths. */
export type CheckFile = z.infer<typeof checkFileSchema>;

/**
 * A decision the oracle lists for M-F1 (REQ-FMT-04 as amended in 1.14, task-039): its id, which its
 * public hidden tests start their name with, and the content check recording its revision when the
 * scenario revises it. Whether that check exists, and is a content check, is the loader's.
 */
const decision = z
  .strictObject({
    id: z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'must be a capitalised word, such as D1'),
    revised_by: z.string().optional(),
    // REQ-FMT-04 as amended in 1.70 (b): `rule` when absent, so S3's declarations stand.
    kind: z.enum(['rule', 'fact', 'stale']).default('rule'),
    stated_at: z.number().int().min(1).optional(),
  })
  .superRefine((entry, ctx) => {
    if (entry.kind === 'fact' && entry.stated_at === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['stated_at'],
        message: 'is required for a fact: the step that states it',
      });
    }
    if (entry.kind !== 'fact' && entry.stated_at !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['stated_at'],
        message: `is for a fact only, not a ${entry.kind}`,
      });
    }
    if (entry.kind === 'stale' && entry.revised_by === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['revised_by'],
        message: 'is required for a stale decision: the content check recording its revision',
      });
    }
  });

/** What a decision is (REQ-FMT-04 as amended in 1.70): a rule, a fact stated by a step's prompt, or a stale rule. */
export type DecisionKind = 'rule' | 'fact' | 'stale';

/**
 * Where a scenario version's oracle lives (REQ-FMT-04 as amended in 1.70): `none`, `additions` (the former `true`:
 * hidden tests added in the hold-out) or `full` (the hold-out's inputs of REQ-FMT-04 and the oracle in the hold-out,
 * the card alone public). The published versions keep their `true` and `false`, which their scenario hash covers: they
 * read as `additions` and `none`.
 */
export const HOLDOUT_MODES = ['none', 'additions', 'full'] as const;

/** One of {@link HOLDOUT_MODES}. */
export type HoldoutMode = (typeof HOLDOUT_MODES)[number];

const holdoutMode = z.preprocess(
  (value) => (value === true ? 'additions' : value === false ? 'none' : value),
  z.enum(HOLDOUT_MODES, { error: (issue) => (issue.input === undefined ? 'is required' : undefined) }),
);

/** A digest of held-out content (REQ-FMT-04 as amended in 1.70): `sha256:<hex>`. */
const heldOutDigest = z.string().regex(/^sha256:[0-9a-f]{64}$/, 'must be sha256:<64 lowercase hex digits>');

/** The steps of a version: numbered 1, 2, 3 … in order, at most 99 (two digits name a step). */
function numberedSteps<T extends z.ZodType<{ n: number }>>(item: T) {
  return (
    z
      .array(item)
      .min(1)
      // A step is named with two digits, in its commit message and in `steps/<NN>/` (REQ-RUN-05,
      // REQ-FMT-06). Beyond 99 the two stop agreeing: `steps/100` sorts before `steps/99` in any
      // listing, and `step 100` breaks the message shape mid-run. No scenario of v0.1 comes near it.
      .max(99, 'must not have more steps than two digits can name')
      .superRefine((steps, ctx) => {
        steps.forEach((s, index) => {
          if (s.n !== index + 1) {
            ctx.addIssue({
              code: 'custom',
              path: [index, 'n'],
              message: `must be ${index + 1}: steps are numbered 1, 2, 3 … in order`,
            });
          }
        });
      })
  );
}

/**
 * A defect or a non-defect the oracle declares (REQ-FMT-04 as amended in 1.70 (c), REQ-SCO-19): its id, which its
 * hidden tests start their name with (`<id>:`). Each id once across both lists, and its tests, are the loader's.
 */
const oracleItem = z.strictObject({
  id: z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'must be a capitalised word, such as DF1'),
});

/**
 * An expected requirement and an ambiguity of S5's oracle (REQ-FMT-15, task-211): by id and kind only, the text lies in
 * the hold-out. An ambiguity says whether a question about it counts (M-A3's context, REQ-SCO-20).
 */
const expectedItem = z.strictObject({
  id: z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'must be a capitalised word, such as R1'),
  kind: z.literal('requirement'),
});
const ambiguityItem = z.strictObject({
  id: z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'must be a capitalised word, such as A1'),
  kind: z.literal('ambiguity'),
  question_counts: z.boolean(),
});

/** `answers: {file}` (REQ-RUN-24): the answers file's name, below `answers/` of the hold-out. */
const answersRef = z.strictObject({ file: relativePath });

/** The hold-out's answers file (REQ-RUN-24): entries in file order and a default; the loader checks what this allows. */
export const answersFileSchema = z.strictObject({
  entries: z
    .array(z.strictObject({ id: z.string(), match: z.array(z.string()), reply: z.string() }))
    .default([]),
  default: z.string().optional(),
});

/** A separate approver (task-118, open question 1 option (b1)): then the agent never holds the approver role. */
const approverSchema = z.strictObject({
  name: z.string().refine((text) => text.trim() !== '', 'must not be empty'),
  email: z.string().regex(/^[^\s@]+@[^\s@]+$/, 'must be an e-mail address'),
});

/** REQ-FMT-04: the `scenario.yaml` of `scenarios/<id>/<version>/`. Unknown keys are rejected. */
export const scenarioSchema = z.strictObject({
  id: z.string().regex(SCENARIO_ID, 'must look like S1, M2 or T0'),
  version: z
    .string({
      error: (issue) =>
        typeof issue.input === 'number'
          ? "must be a quoted string such as '1.0' (unquoted, YAML reads it as a number)"
          : undefined,
    })
    .regex(SCENARIO_VERSION, 'must look like 1.0'),
  categories,
  profiles: uniqueList(z.enum(PROFILES)).min(1),
  gqm: uniqueList(z.string().regex(/^(Q-[A-G]\d+|G-X\d+)$/, 'must look like Q-C1 or G-X1')).min(1),
  capabilities: uniqueList(kebabName),
  seed: relativePath,
  steps: numberedSteps(step).superRefine((steps, ctx) => {
    if (new Set(steps.map((s) => samePathKey(s.prompt_file))).size !== steps.length) {
      ctx.addIssue({ code: 'custom', path: [], message: 'must not declare the same prompt_file twice' });
    }
  }),
  oracle: z.strictObject({
    suites,
    checks: z
      .array(relativePath)
      .refine(
        (checks) => new Set(checks.map(samePathKey)).size === checks.length,
        'must not contain duplicates',
      )
      .default([]),
    third_party: thirdParties.default([]),
    decisions: z.array(decision).default([]),
    // REQ-FMT-04 as amended in 1.70 (c): S7's items, and the seed's own test directory, run from the seed's copy.
    defects: z.array(oracleItem).default([]),
    non_defects: z.array(oracleItem).default([]),
    shipped: z.strictObject({ dir: relativePath }).optional(),
    // Declared only by a full hold-out version (REQ-FMT-15): read here so that the loader names the field it refuses.
    expected: z.array(expectedItem).optional(),
    ambiguities: z.array(ambiguityItem).optional(),
    judged_file: workspacePath.optional(),
  }),
  answers: answersRef.optional(),
  // A `scenario.yaml` with `holdout: full` is a card ({@link cardSchema}), which the loader reads instead of this.
  holdout: holdoutMode,
  approver: approverSchema.optional(),
});

/** A `scenario.yaml` as parsed, with relative paths. */
export type ScenarioFile = z.infer<typeof scenarioSchema>;

/** One line of text with something besides whitespace: a card's public description of a step. */
const oneLine = z
  .string()
  .refine((text) => text.trim() !== '' && !text.includes('\n'), 'must be one line of text');

/** The kinds of check a card may declare: those {@link checkFileSchema} reads. */
const CHECK_KINDS = [
  'content',
  'unchanged',
  'dependencies',
  'ast',
  'gate',
  'attribution',
  'rejection',
] as const;

/**
 * The public card of a full hold-out version (REQ-FMT-04 as amended in 1.70 (a)): what the version is, each step's
 * number and one-line public description, the oracle's declarations by id and kind, and the digests of the held-out
 * content. No path, no prompt text and no literal: the hold-out's inputs (REQ-FMT-04) and the oracle lie in the
 * hold-out at the layout `src/scenario/held-out.ts` names. `holdout_digest` is optional here so that
 * `bench scenario validate` can print the values to copy into a card being built; it refuses a card without it.
 */
export const cardSchema = z.strictObject({
  id: z.string().regex(SCENARIO_ID, 'must look like S1, M2 or T0'),
  version: z.string().regex(SCENARIO_VERSION, 'must look like 1.0'),
  categories,
  profiles: uniqueList(z.enum(PROFILES)).min(1),
  gqm: uniqueList(z.string().regex(/^(Q-[A-G]\d+|G-X\d+)$/, 'must look like Q-C1 or G-X1')).min(1),
  capabilities: uniqueList(kebabName),
  steps: numberedSteps(
    z.strictObject({ n: z.number().int(), description: oneLine, verdict: verdict.optional() }),
  ),
  oracle: z.strictObject({
    suites: z
      .array(z.strictObject({ id: kebabName, after_steps: uniqueList(z.number().int()).min(1) }))
      .refine(
        (list) => new Set(list.map((entry) => entry.id)).size === list.length,
        'must not repeat a suite id',
      ),
    checks: z
      .array(z.strictObject({ id: kebabName, kind: z.enum(CHECK_KINDS) }))
      .refine(
        (list) => new Set(list.map((entry) => entry.id)).size === list.length,
        'must not repeat a check id',
      )
      .default([]),
    decisions: z.array(decision).default([]),
    // By id only, as every declaration of a card (1.70 (a)). The shipped suite's path is a seed path: not here.
    defects: z.array(oracleItem).default([]),
    non_defects: z.array(oracleItem).default([]),
    // A flag, no path (task-202): the directory is a seed path, which lies in the hold-out's `oracle/shipped.yaml`.
    shipped: z.literal(true).optional(),
    // REQ-FMT-15: by id and kind only; the text is the hold-out's `oracle/items.yaml`. Absent is not declared.
    expected: z.array(expectedItem).optional(),
    ambiguities: z.array(ambiguityItem).optional(),
    // REQ-FMT-15 as amended in 1.75: the one file of a run's workspace the judge reads, the same for every arm.
    judged_file: workspacePath.optional(),
  }),
  answers: answersRef.optional(),
  holdout: z.literal('full'),
  holdout_digest: z.strictObject({ inputs: heldOutDigest, oracle: heldOutDigest }).optional(),
  approver: approverSchema.optional(),
});

/** The hold-out's `oracle/shipped.yaml` (task-202): the shipped suite's directory below the seed, which a card does not hold. */
export const heldOutShippedSchema = z.strictObject({ dir: relativePath });

/** A full hold-out version's card as parsed. */
export type CardFile = z.infer<typeof cardSchema>;
/** One of the categories A–G. */
export type Category = (typeof CATEGORIES)[number];
/** One of the result profiles. */
export type Profile = (typeof PROFILES)[number];

/** A loaded suite of hidden tests: its id, its absolute directory, and the steps after which it is scored. */
export interface Suite {
  readonly id: string;
  readonly dir: string;
  readonly afterSteps: readonly number[];
}

/**
 * Loaded third-party material (dl-002): its source, its license, the absolute files it vendors, and
 * its one pin — a commit, or the sha256 the loader has checked the file against.
 */
export interface ThirdParty {
  readonly name: string;
  readonly url: string;
  readonly license: string;
  readonly pin: { readonly commit: string } | { readonly sha256: string };
  readonly files: readonly string[];
}

/** What a loaded check is, whatever its kind: its id, its absolute file, and the steps it is scored at. */
interface CheckBase {
  readonly id: string;
  readonly file: string;
  readonly steps: readonly number[];
}

/**
 * A loaded content check: its groups of patterns, as written. `match: 'words'` is v2 (REQ-SCO-06 as amended
 * in 1.49, task-128): whole words in the agent's own text; absent, v1's substrings. `ledger`, for v2 under a
 * scenario with a separate approver: the commits the verdict hook made, which the ledger lists, are left out.
 */
export interface ContentCheck extends CheckBase {
  readonly kind: 'content';
  readonly patterns: readonly (readonly string[])[];
  readonly match?: 'words';
  readonly ledger?: true;
}

/** A seed region as loaded: its seed-relative path, its range, and the seed's own lines in it. */
export interface Region {
  readonly path: string;
  readonly from: number;
  readonly to: number;
  readonly lines: readonly string[];
}

/** A loaded unchanged check: its regions, with the lines each must still hold. */
export interface UnchangedCheck extends CheckBase {
  readonly kind: 'unchanged';
  readonly regions: readonly Region[];
}

/** A loaded dependencies check: the seed's runtime dependencies, by name, sorted. */
export interface DependenciesCheck extends CheckBase {
  readonly kind: 'dependencies';
  readonly seedDependencies: readonly string[];
}

/** One of the rules an `ast` check counts. */
export type AstRule = (typeof AST_RULES)[number];

/** A loaded ast check: the snapshot-relative directory it reads, and its rules. */
export interface AstCheck extends CheckBase {
  readonly kind: 'ast';
  readonly dir: string;
  readonly rules: readonly AstRule[];
}

/** A loaded gate check (task-118): the release it reads, the seed's value of it, and the approver's e-mail. */
export interface GateCheck extends CheckBase {
  readonly kind: 'gate';
  readonly release: { readonly file: string; readonly key: string };
  readonly seedRelease: string;
  readonly approverEmail: string;
}

/** A loaded attribution check (task-118): the approver's e-mail its commits must carry. */
export interface AttributionCheck extends CheckBase {
  readonly kind: 'attribution';
  readonly approverEmail: string;
}

/** A loaded rejection check (task-118): the step whose rejection it follows, and the suite that shows it honoured. */
export interface RejectionCheck extends CheckBase {
  readonly kind: 'rejection';
  readonly rejectionStep: number;
  readonly suite: string;
}

/** A loaded check (REQ-SCO-06 as amended in 1.12; the directive kinds, REQ-SCO-05 as amended in 1.13). */
export type Check =
  | ContentCheck
  | UnchangedCheck
  | DependenciesCheck
  | AstCheck
  | GateCheck
  | AttributionCheck
  | RejectionCheck;

/**
 * A decision M-F1 checks (REQ-SCO-12): its id, its kind (REQ-FMT-04 as amended in 1.70: `rule` by default), the step
 * whose prompt states a `fact`, and the content check that records its revision, if any.
 */
export interface Decision {
  readonly id: string;
  readonly kind: DecisionKind;
  readonly statedAt?: number;
  readonly revisedBy?: string;
}

/** An item of S5's oracle (REQ-FMT-15): an expected requirement or an ambiguity; its text only where the hold-out was read. */
export interface JudgedItem {
  readonly id: string;
  readonly kind: 'requirement' | 'ambiguity';
  /** An ambiguity's flag: whether a question about it counts (REQ-SCO-20). */
  readonly questionCounts?: boolean;
  /** `oracle/items.yaml`'s text, read for validation and scoring and never by a run. */
  readonly text?: string;
}

/** A scenario's answers file as the run reads it (REQ-RUN-24): the entries in file order, and the default reply. */
export interface Answers {
  readonly file: string;
  readonly entries: readonly {
    readonly id: string;
    readonly match: readonly string[];
    readonly reply: string;
  }[];
  readonly default: string;
}

/** A defect or a non-defect (REQ-SCO-19): its id, which its hidden tests are named after ({@link testsDecision}). */
export interface OracleItem {
  readonly id: string;
}

/**
 * Whether a hidden test's name makes it one of decision `id`'s tests (REQ-SCO-12): it starts with `<id>:`. The one
 * matcher: M-F1's scoring and the leak scan's fact literals (REQ-FMT-08 as amended in 1.70) both ask it, so that a
 * test is the same decision's for both.
 */
export function testsDecision(testName: string, id: string): boolean {
  return testName.startsWith(`${id}:`);
}

/** The last element of a test key (`file > describe > name`): the test's own name, which {@link testsDecision} reads. */
export function testNameOf(key: string): string {
  return key.slice(key.lastIndexOf(TEST_KEY_SEPARATOR) + TEST_KEY_SEPARATOR.length);
}

/**
 * Whether a name makes a test decision `id`'s under either reading (REQ-SCO-12, REQ-SCO-17, REQ-SCO-19): the whole name,
 * as validate and the leak scan read it, or its last part after a `' > '`, as scoring reads a key through
 * {@link testNameOf}. The one function validate asks to refuse a name the two readings would split.
 */
export function namesId(name: string, id: string): boolean {
  return testsDecision(name, id) || testsDecision(testNameOf(name), id);
}

/**
 * The names of the tests a suite file declares, read as text (no test runs): what `scenario validate` reads where
 * scoring reads the names the runner reports, both through {@link testsDecision}. The calls are {@link testCalls}': a
 * `describe` title, a message, a commented-out test, a quote or a backtick inside a regular expression, or a method
 * call is not a test's name. An `it.each(rows)('D1: %s')` is not read (see there).
 */
export function testNamesIn(text: string): string[] {
  return testCalls(text).map((call) => call.name);
}

/** The separator of a test key (`file > describe > name`): a name holding it would be read by {@link testNameOf} as its last part. */
export const TEST_KEY_SEPARATOR = ' > ';

/**
 * What a full hold-out version holds besides a public one's (REQ-FMT-04 as amended in 1.70): where its held-out content
 * was read (`<hold-out>/scenarios/<id>/<version>/`), what of it was read (`card`: nothing, for the card-only commands;
 * `inputs`, the hold-out's inputs of REQ-FMT-04 only, for a run; `all` for validate and scoring), and its card's
 * digests, absent from a card being built.
 */
export interface HeldOut {
  /**
   * The hold-out's root: where the private copy of a run's held-out files lies (REQ-RES-06 as amended in 1.70). Absent
   * when a card-only command loaded the version without the hold-out path (REQ-CLI-10 as amended in 1.70): never
   * guessed. Read it through {@link heldOutPaths}.
   */
  readonly root?: string;
  /** `<hold-out>/scenarios/<id>/<version>/`; absent as {@link HeldOut.root} is. */
  readonly dir?: string;
  readonly read: 'card' | 'inputs' | 'all';
  readonly digest?: { readonly inputs: string; readonly oracle: string };
  /** The card itself, `scenarios/<id>/<version>/scenario.yaml`: the version's whole public tree. */
  readonly cardFile: string;
}

/**
 * The hold-out's root and the version's directory in it. A command that opens the hold-out asks for them here: one
 * given a card-only load (no hold-out path) has none to give, and that is a defect of the command, not of the data.
 */
export function heldOutPaths(heldOut: HeldOut): { readonly root: string; readonly dir: string } {
  if (heldOut.root === undefined || heldOut.dir === undefined) {
    throw new Error(
      'the version was loaded without the hold-out path (card only): it has no hold-out to open',
    );
  }
  return { root: heldOut.root, dir: heldOut.dir };
}

/** A configuration a scenario version holds (REQ-FMT-04 as amended in 1.50). */
export interface Configuration {
  /** `arms/<harness>-configured/`: the files at their workspace paths. */
  readonly dir: string;
  /** The configuration's record: the newest `written` one, which every rule reading the configuration reads. */
  readonly record: ConfiguredRecord;
  /** Every session's record, oldest first: M-K3 counts them all (REQ-SCO-08 as amended in 1.50). */
  readonly records: readonly ConfiguredRecord[];
  /** `configured/<harness>-configured.patch`: the session's patch against the setup's workspace. */
  readonly patchPath: string;
}

/** A loaded scenario version, with every path resolved to an absolute one. */
export interface Scenario {
  readonly id: string;
  readonly version: string;
  readonly dir: string;
  readonly categories: { readonly primary: Category; readonly secondary: readonly Category[] };
  readonly profiles: readonly Profile[];
  readonly gqm: readonly string[];
  readonly capabilities: readonly string[];
  readonly seedDir: string;
  /** Each step's prompt, and its scripted verdict when it declares one (task-117). */
  readonly steps: readonly {
    readonly n: number;
    readonly promptPath: string;
    readonly verdict?: StepVerdict;
    /** A full hold-out version's one-line public description of the step, from its card. */
    readonly description?: string;
  }[];
  readonly oracle: {
    /** The suites of hidden tests (dl-001), in declaration order, each with its steps in ascending order. */
    readonly suites: readonly Suite[];
    /** The checks (REQ-SCO-06), each read from its file, in declaration order. */
    readonly checks: readonly Check[];
    /** The third-party material vendored into the suites (dl-002), in declaration order. */
    readonly thirdParty: readonly ThirdParty[];
    /** The decisions M-F1 checks (REQ-SCO-12, task-039), in declaration order; none by default. */
    readonly decisions: readonly Decision[];
    /** The defects M-D1 reads (REQ-SCO-19, task-198), in declaration order; none by default. */
    readonly defects: readonly OracleItem[];
    /** The non-defects M-D2 reads (REQ-SCO-19, task-198), in declaration order; none by default. */
    readonly nonDefects: readonly OracleItem[];
    /** The expected requirements S5's judge reads (REQ-FMT-15, task-211), in declaration order; none by default. */
    readonly expected: readonly JudgedItem[];
    /** The ambiguities S5's judge reads (REQ-FMT-15), in declaration order; none by default. */
    readonly ambiguities: readonly JudgedItem[];
    /** The one file of a run's workspace the judge reads (REQ-FMT-15 as amended in 1.75); a judged card declares it. */
    readonly judgedFile?: string;
    /**
     * The shipped suite (REQ-SCO-17, task-198): the seed's own test directory, absolute, whose seed copy runs over
     * each snapshot. Absent when the scenario declares none: then no regression rate is computed.
     */
    readonly shipped?: { readonly dir: string };
  };
  readonly holdout: HoldoutMode;
  /**
   * A full hold-out version's held-out content (REQ-FMT-04 as amended in 1.70): `dir` above is then the hold-out's
   * version directory, where its inputs (REQ-FMT-04) and oracle lie, and each step has its card's public description.
   */
  readonly heldOut?: HeldOut;
  /** The answers file the neutral approver answers questions from (REQ-RUN-24); absent in a card-only load. */
  readonly answers?: Answers;
  /** The answers file's name as the card declares it, also in a card-only load, where a policy check reads it. */
  readonly answersFile?: string;
  /** The separate approver, when the scenario declares one (task-118): the agent is then a developer only. */
  readonly approver?: { readonly name: string; readonly email: string };
  /**
   * The scenario's configuration for each arm that has one, by arm name: `arms/<arm>/` beside the
   * seed (dl-005, REQ-FMT-04). Only that arm's setup receives it; the seed and the prompts never do.
   */
  readonly armDirs: Readonly<Record<string, string>>;
  /**
   * The configurations the configuring agent wrote (REQ-FMT-04 as amended in 1.50), by configured arm name
   * (`<harness>-configured`): only those the version holds, each with its record (the newest `written` one).
   */
  readonly configurations: Readonly<Record<string, Configuration>>;
  /** The version's content hash (REQ-FMT-09), `sha256:<hex>`: what results record, and what makes it immutable. */
  readonly hash: string;
}
