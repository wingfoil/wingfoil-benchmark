import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';

import {
  ARM_NAME,
  cardSchema,
  checkFileSchema,
  dependenciesOf,
  fail,
  hasUnclosedFence,
  heldOutShippedSchema,
  linesOf,
  ok,
  parseWith,
  readYamlFile,
  satisfies,
  satisfiesWords,
  scenarioSchema,
  namesId,
  TEST_KEY_SEPARATOR,
  testCalls,
  testNamesIn,
  testsDecision,
} from '../core/index.js';
import type {
  CardFile,
  Check,
  Configuration,
  HeldOut,
  HoldoutMode,
  Decision,
  Issue,
  Result,
  Scenario,
  ScenarioFile,
  ThirdParty,
} from '../core/index.js';

import { CONFIGURED_DIR, CONFIGURED_SUFFIX, loadConfigurations } from './configurations.js';
import { scenarioHash } from './hash.js';
import { cardJudgedIssues, judgedItemsOf, loadAnswers, loadItemTexts, publicJudgedIssues } from './judged.js';
import {
  HELD_OUT_LAYOUT,
  heldOutCheckFile,
  heldOutPromptFile,
  heldOutShippedFile,
  heldOutSuiteDir,
  heldOutVersionDir,
} from './held-out.js';

const SCENARIO_FILE = 'scenario.yaml';

/** Where a scenario keeps its configuration per arm, one directory per arm name (dl-005). */
const ARMS_DIR = 'arms';

type Kind = 'file' | 'directory';

/** A path declared by `scenario.yaml`: the field that declares it, its value, and what it must be. */
interface Declared {
  readonly path: string;
  readonly relative: string;
  readonly kind: Kind;
}

/**
 * Load `<scenariosRoot>/<id>/<version>/scenario.yaml` (REQ-ARC-03, REQ-FMT-04) and return it with
 * absolute paths. Issues are reported in a stable order: schema issues in schema order; then id and
 * version against their directories; then every suite's steps against the declared steps (dl-001);
 * then every declared path on disk, in declaration order; then the entries of `arms/`; then every
 * overlap between what the agent sees and what it must not see, and between the oracle's own paths;
 * then the third-party files outside every suite and those that no longer match their `sha256` (dl-002);
 * then the configurations the configuring agent wrote (REQ-FMT-04 as amended in 1.50); then each check file's own
 * issues, in declaration order (REQ-SCO-06, task-035).
 */
export function loadScenario(
  scenariosRoot: string,
  id: string,
  version: string,
  options: LoadOptions = {},
): Result<Scenario> {
  const dir = resolve(scenariosRoot, id, version);
  // A version that is itself a link, dangling or not, is refused; one that is not a directory fails below, reading its
  // scenario.yaml. The scenarios root and an id directory may be links: the rule is the version's (REQ-FMT-04).
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink() === true) {
    return fail([{ path: SCENARIO_FILE, message: `'${id}/${version}' is a symbolic link` }]);
  }
  const links = existsSync(dir) && statSync(dir).isDirectory() ? linksUnder(dir) : [];
  if (links.length > 0)
    return fail(links.map((link) => ({ path: link, message: `'${link}' is a symbolic link` })));
  const read = readYamlFile(resolve(dir, SCENARIO_FILE));
  if (!read.ok) return read;
  if (isCard(read.value)) return loadHeldOut(dir, id, version, read.value, options);
  const parsed = parseWith(scenarioSchema, read.value, SCENARIO_FILE);
  if (!parsed.ok) return parsed;
  const spec = parsed.value;
  const judged = publicJudgedIssues(spec);
  if (judged.length > 0) return fail(judged);
  return assemble(spec, dir, {
    hash: scenarioHash(dir),
    checkDecisions: true,
    checkItemTests: true,
    issues: [
      ...identityIssues(spec, id, version),
      ...suiteStepIssues(spec),
      ...everyStepIssues(spec, spec.oracle.shipped !== undefined),
    ],
  });
}

/**
 * What the loader reads of a full hold-out version (REQ-CLI-10 as amended in 1.70): the hold-out's root, and whether
 * it reads the hold-out's inputs only (REQ-FMT-04; `inputs`: `campaign run` and `scenario dry-run`, which never open
 * the oracle) or the whole of it (`all`, the default: `scenario validate` and scoring). A public version reads neither.
 */
export interface LoadOptions {
  readonly holdout?: string;
  /** `card`: nothing under the hold-out is opened (the card-only commands); `inputs`; `all`, the default. */
  readonly read?: 'card' | 'inputs' | 'all';
}

/** Whether a `scenario.yaml` as read is a full hold-out version's card (REQ-FMT-04 as amended in 1.70). */
function isCard(value: unknown): boolean {
  return typeof value === 'object' && value !== null && (value as { holdout?: unknown }).holdout === 'full';
}

/**
 * A full hold-out version (REQ-FMT-04 as amended in 1.70): its card, checked on its own (its public tree holds the card
 * alone, its decisions name declared steps and content checks), then its inputs (REQ-FMT-04) and oracle read from the
 * hold-out at {@link HELD_OUT_LAYOUT}, as a public version's are, with the card's digests. Without the hold-out path it
 * is refused, naming the version. With `read: 'inputs'` no file of the oracle is opened: the suites are the card's,
 * unread, and the checks none. The digests are not compared here: each command compares those it reads.
 */
function loadHeldOut(
  dir: string,
  id: string,
  version: string,
  value: unknown,
  options: LoadOptions,
): Result<Scenario> {
  const parsed = parseWith(cardSchema, value, SCENARIO_FILE);
  if (!parsed.ok) return parsed;
  const card = parsed.value;
  const issues = [
    ...identityIssues(card, id, version),
    ...suiteStepIssues(card),
    ...everyStepIssues(card, card.oracle.shipped === true),
    ...publicTreeIssues(dir),
    ...cardDecisionIssues(card),
    ...cardJudgedIssues(card),
  ];
  if (issues.length > 0) return fail(issues);
  // The card-only commands (REQ-CLI-10 as amended in 1.70) need no hold-out path: the card alone is loaded, and the
  // hold-out's paths are absent, never guessed.
  if (options.holdout === undefined && options.read === 'card') {
    return ok(
      cardScenario(card, dir, {
        read: 'card',
        cardFile: resolve(dir, SCENARIO_FILE),
        ...(card.holdout_digest === undefined ? {} : { digest: card.holdout_digest }),
      }),
    );
  }
  if (options.holdout === undefined) {
    return fail([
      {
        path: 'holdout',
        message: `${id}@${version} is held out in full: it needs the hold-out path (--holdout or BENCH_HOLDOUT_PATH)`,
      },
    ]);
  }
  const heldDir = heldOutVersionDir(options.holdout, id, version);
  const read = options.read ?? 'all';
  const heldOut = {
    root: options.holdout,
    dir: heldDir,
    read,
    cardFile: resolve(dir, SCENARIO_FILE),
    ...(card.holdout_digest === undefined ? {} : { digest: card.holdout_digest }),
  };
  // The card-only commands (REQ-CLI-10 as amended in 1.70) open nothing under the hold-out: its paths, unread.
  if (read === 'card') return ok(cardScenario(card, dir, heldOut));
  if (!exists(heldDir, 'directory')) {
    return fail([{ path: 'holdout', message: `the hold-out has no scenarios/${id}/${version}/ directory` }]);
  }
  const heldLinks = linksUnder(heldDir);
  if (heldLinks.length > 0)
    return fail(heldLinks.map((link) => ({ path: 'holdout', message: `'${link}' is a symbolic link` })));
  const all = read === 'all';
  // The items' text is the oracle's (validation and scoring read it); the answers file is a run's input (REQ-RUN-24).
  const texts = all ? loadItemTexts(card, heldDir) : ok(undefined);
  const answers = loadAnswers(card, heldDir);
  const judgedIssues = [...(texts.ok ? [] : texts.issues), ...(answers.ok ? [] : answers.issues)];
  if (judgedIssues.length > 0) return fail(judgedIssues);
  const shipped = all ? heldOutShippedDir(card, heldDir, id, version) : ok(undefined);
  if (!shipped.ok) return shipped;
  const spec: ScenarioFile = {
    id: card.id,
    version: card.version,
    categories: card.categories,
    profiles: card.profiles,
    gqm: card.gqm,
    capabilities: card.capabilities,
    seed: HELD_OUT_LAYOUT.seed,
    steps: card.steps.map((step) => ({
      n: step.n,
      prompt_file: heldOutPromptFile(step.n),
      ...(step.verdict === undefined ? {} : { verdict: step.verdict }),
    })),
    oracle: {
      suites: all
        ? card.oracle.suites.map((suite) => ({
            id: suite.id,
            dir: heldOutSuiteDir(suite.id),
            after_steps: suite.after_steps,
          }))
        : [],
      checks: all ? card.oracle.checks.map((check) => heldOutCheckFile(check.id)) : [],
      third_party: [],
      decisions: card.oracle.decisions,
      defects: card.oracle.defects,
      non_defects: card.oracle.non_defects,
      ...(shipped.value === undefined ? {} : { shipped: { dir: shipped.value } }),
    },
    holdout: 'full',
    ...(card.approver === undefined ? {} : { approver: card.approver }),
  };
  const loaded = assemble(spec, heldDir, {
    hash: scenarioHash(dir),
    checkDecisions: false,
    checkItemTests: all,
    issues: [],
  });
  if (!loaded.ok) return loaded;
  const kinds = all ? checkKindIssues(card, loaded.value.oracle.checks) : [];
  if (kinds.length > 0) return fail(kinds);
  const scenario = loaded.value;
  const items = judgedItemsOf(card, texts.ok ? texts.value : undefined);
  return ok({
    ...scenario,
    steps: scenario.steps.map((step, index) => ({
      ...step,
      description: card.steps[index]?.description ?? '',
    })),
    oracle: {
      ...(all
        ? scenario.oracle
        : {
            ...scenario.oracle,
            suites: card.oracle.suites.map((suite) => ({
              id: suite.id,
              dir: resolve(heldDir, heldOutSuiteDir(suite.id)),
              afterSteps: [...suite.after_steps].sort((a, b) => a - b),
            })),
          }),
      ...items,
    },
    ...(answers.ok && answers.value !== undefined ? { answers: answers.value } : {}),
    ...(card.answers === undefined ? {} : { answersFile: card.answers.file }),
    heldOut,
  });
}

/**
 * The shipped suite's directory of a full hold-out version (task-202): the card's flag and the hold-out's
 * `oracle/shipped.yaml` agree (a flag with no file, or a file with no flag, is refused, naming the version); the
 * directory is then checked as a public version's is, by `assemble`. Undefined without the flag.
 */
function heldOutShippedDir(
  card: CardFile,
  heldDir: string,
  id: string,
  version: string,
): Result<string | undefined> {
  const file = resolve(heldDir, heldOutShippedFile());
  const present = exists(file, 'file');
  const flagged = card.oracle.shipped === true;
  if (flagged !== present) {
    const message = flagged
      ? `${id}@${version} declares a shipped suite: the hold-out has no ${heldOutShippedFile()}`
      : `${id}@${version} declares no shipped suite, but the hold-out holds ${heldOutShippedFile()}`;
    return fail([{ path: 'oracle.shipped', message }]);
  }
  if (!flagged) return ok(undefined);
  const read = readYamlFile(file);
  if (!read.ok) return read;
  const parsed = parseWith(heldOutShippedSchema, read.value, heldOutShippedFile());
  return parsed.ok ? ok(parsed.value.dir) : parsed;
}

/**
 * A full hold-out version as its card alone says it (REQ-CLI-10 as amended in 1.70, the card-only group): the steps,
 * the suites and the decisions the card declares, at the hold-out's paths, none of which is opened; no check.
 */
function cardScenario(card: CardFile, dir: string, heldOut: HeldOut): Scenario {
  // Without the hold-out path (the card-only commands) the paths are the card's own version directory, which holds none
  // of the content: nothing opens them.
  const base = heldOut.dir ?? dir;
  return {
    id: card.id,
    version: card.version,
    dir: base,
    categories: card.categories,
    profiles: card.profiles,
    gqm: card.gqm,
    capabilities: card.capabilities,
    seedDir: resolve(base, HELD_OUT_LAYOUT.seed),
    steps: card.steps.map((step) => ({
      n: step.n,
      promptPath: resolve(base, heldOutPromptFile(step.n)),
      description: step.description,
      ...(step.verdict === undefined ? {} : { verdict: step.verdict }),
    })),
    oracle: {
      suites: card.oracle.suites.map((suite) => ({
        id: suite.id,
        dir: resolve(base, heldOutSuiteDir(suite.id)),
        afterSteps: [...suite.after_steps].sort((a, b) => a - b),
      })),
      checks: [],
      thirdParty: [],
      decisions: card.oracle.decisions.map(({ id, kind, stated_at: statedAt, revised_by: revisedBy }) => ({
        id,
        kind,
        ...(statedAt === undefined ? {} : { statedAt }),
        ...(revisedBy === undefined ? {} : { revisedBy }),
      })),
      defects: card.oracle.defects.map(({ id }) => ({ id })),
      nonDefects: card.oracle.non_defects.map(({ id }) => ({ id })),
      ...judgedItemsOf(card, undefined),
    },
    holdout: 'full',
    heldOut,
    ...(card.answers === undefined ? {} : { answersFile: card.answers.file }),
    ...(card.approver === undefined ? {} : { approver: card.approver }),
    armDirs: {},
    configurations: {},
    hash: scenarioHash(dir),
  };
}

/**
 * The `holdout` a scenario version declares, read from its `scenario.yaml` alone (REQ-FMT-04 as amended in 1.70), or
 * `undefined` when it cannot be read: what a command that refuses a full hold-out version asks before loading it.
 */
export function holdoutModeOf(scenariosRoot: string, id: string, version: string): HoldoutMode | undefined {
  const read = readYamlFile(resolve(scenariosRoot, id, version, SCENARIO_FILE));
  if (!read.ok || typeof read.value !== 'object' || read.value === null) return undefined;
  const value = (read.value as { holdout?: unknown }).holdout;
  if (value === true) return 'additions';
  if (value === false) return 'none';
  return value === 'none' || value === 'additions' || value === 'full' ? value : undefined;
}

/** A full hold-out version's public tree holds its card alone (REQ-ARC-03 as amended in 1.70): one issue per other file. */
function publicTreeIssues(dir: string): Issue[] {
  return filesOf(dir, '')
    .filter((file) => file !== SCENARIO_FILE)
    .map((file) => ({
      path: 'scenario',
      message: `'${file}' is in the public tree of a full hold-out version, which holds ${SCENARIO_FILE} only`,
    }));
}

/** Every file below `dir`, as a path relative to it, sorted by code unit. */
function filesOf(dir: string, prefix: string): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      return entry.isDirectory() ? filesOf(dir, relative) : [relative];
    });
}

/**
 * A card's decisions (REQ-FMT-04 as amended in 1.70 (b)): each id once, a fact's `stated_at` a declared step, and a
 * `revised_by` naming a content check the card declares. The card says each check's kind; the held-out file is checked
 * against it once read ({@link checkKindIssues}).
 */
function cardDecisionIssues(card: CardFile): Issue[] {
  const issues: Issue[] = [];
  card.oracle.decisions.forEach((decision, index) => {
    const at = `oracle.decisions[${index}]`;
    const earlier = card.oracle.decisions.findIndex((other) => other.id === decision.id);
    if (earlier < index)
      issues.push({ path: at, message: `repeats the id '${decision.id}' of oracle.decisions[${earlier}]` });
    if (decision.stated_at !== undefined && decision.stated_at > card.steps.length) {
      issues.push({
        path: `${at}.stated_at`,
        message: `must be a declared step: the scenario has steps 1–${card.steps.length}`,
      });
    }
    if (decision.revised_by === undefined) return;
    const check = card.oracle.checks.find((candidate) => candidate.id === decision.revised_by);
    if (check === undefined) {
      issues.push({
        path: `${at}.revised_by`,
        message: `names no check of oracle.checks: '${decision.revised_by}'`,
      });
    } else if (check.kind !== 'content') {
      issues.push({
        path: `${at}.revised_by`,
        message: `names the ${check.kind} check '${check.id}': a revision is recorded by a content check`,
      });
    }
  });
  return issues;
}

/** Each held-out check file is of the kind its card declares. */
function checkKindIssues(card: CardFile, checks: readonly Check[]): Issue[] {
  return card.oracle.checks.flatMap((declared, index): Issue[] => {
    const loaded = checks.find((check) => check.id === declared.id);
    return loaded === undefined || loaded.kind === declared.kind
      ? []
      : [
          {
            path: `oracle.checks[${index}].kind`,
            message: `is ${declared.kind}, and the hold-out's check '${declared.id}' is a ${loaded.kind} check`,
          },
        ];
  });
}

/**
 * A parsed version's content, read under `dir` (REQ-FMT-04): a public version's own directory, or a full hold-out
 * version's held-out directory with its card's hash. `checkDecisions` checks the decisions against the loaded checks:
 * a card's are checked against its own declarations instead. `checkItemTests` looks for each defect's and non-defect's
 * hidden test in the suites, which a run that reads the inputs only never opens.
 */
function assemble(
  spec: ScenarioFile,
  dir: string,
  options: {
    readonly hash: string;
    readonly checkDecisions: boolean;
    readonly checkItemTests: boolean;
    readonly issues: readonly Issue[];
  },
): Result<Scenario> {
  const seed: Declared = { path: 'seed', relative: spec.seed, kind: 'directory' };
  const others = otherPaths(spec);
  const arms = armEntries(dir);
  const issues = [
    ...options.issues,
    ...fileIssues([seed, ...others], dir),
    ...arms.issues,
    ...fenceIssues(arms.declared, dir),
  ];
  const hidden = existsSync(resolve(dir, CONFIGURED_DIR))
    ? [...arms.declared, { path: CONFIGURED_DIR, relative: CONFIGURED_DIR, kind: 'directory' } as const]
    : arms.declared;
  // A run's first commit is the seed's: with no file git would refuse it in its own words (bug-033).
  if (issues.length === 0 && !holdsFile(resolve(dir, spec.seed))) {
    issues.push({
      path: seed.path,
      message: `directory '${spec.seed}' holds no file: a run's first commit needs at least one`,
    });
  }
  if (issues.length === 0) issues.push(...overlapIssues(seed, others, hidden, dir));
  if (issues.length === 0) issues.push(...vendoredIssues(spec, dir));
  if (issues.length > 0) return fail(issues);
  // The configurations the configuring agent wrote (REQ-FMT-04 as amended in 1.50): not an arm's configuration.
  const configured = arms.declared.filter(({ relative }) => relative.endsWith(CONFIGURED_SUFFIX));
  const configurations = loadConfigurations(
    dir,
    spec.version,
    configured.map(({ relative }) => relative.slice(ARMS_DIR.length + 1)),
  );
  if (!configurations.ok) return configurations;
  const armDirs = arms.declared.filter((entry) => !configured.includes(entry));
  const checks = loadChecks(spec, dir);
  if (!checks.ok) return checks;
  const decisions = loadDecisions(spec, options.checkDecisions ? checks.value : undefined);
  if (!decisions.ok) return decisions;
  const items = itemIssues(spec, dir, options.checkItemTests);
  if (items.length > 0) return fail(items);
  return ok(
    toScenario(spec, dir, armDirs, configurations.value, checks.value, decisions.value, options.hash),
  );
}

/**
 * The defects and non-defects (REQ-FMT-04 as amended in 1.70 (c), REQ-SCO-19), and the shipped suite (REQ-SCO-17):
 * each id once across both lists; with `checkTests`, each id named by some hidden test of the suites, read as text (a
 * quoted name that starts with `<id>:`, as M-D1 reads it), since validate runs no test; the shipped suite a directory
 * of the seed. Scoring checks the tests again on the census, where a name is what the test reports.
 */
function itemIssues(spec: ScenarioFile, dir: string, checkTests: boolean): Issue[] {
  const issues: Issue[] = [];
  const lists = [
    ['defects', spec.oracle.defects],
    ['non_defects', spec.oracle.non_defects],
  ] as const;
  const declared = lists.flatMap(([field, list]) =>
    list.map((item, index) => ({ id: item.id, at: `oracle.${field}[${index}]` })),
  );
  // The calls the suites' tests make, through the one reader every rule uses (testCalls): not any quoted text.
  const perSuite = checkTests
    ? spec.oracle.suites.map((suite) =>
        testFilesBelow(resolve(dir, suite.dir)).flatMap((file) => testCalls(readText(file))),
      )
    : [];
  const names = perSuite.flat().map((call) => call.name);
  // Every id a hidden test may name: a defect, a non-defect or a decision (M-F1 reads a decision's tests as M-D1 reads a
  // defect's). A name that names one, under either reading (namesId: scoring reads the last part after the separator,
  // validate the whole name), must hold no key separator.
  const ids = [...declared.map(({ id }) => id), ...spec.oracle.decisions.map(({ id }) => id)];
  perSuite.forEach((calls, index) => {
    for (const { name } of calls) {
      if (name.includes(TEST_KEY_SEPARATOR) && ids.some((id) => namesId(name, id))) {
        issues.push({
          path: `oracle.suites[${index}].dir`,
          message: `holds a test named '${name}': a name must not contain '${TEST_KEY_SEPARATOR}', which scoring reads as the end of a describe title`,
        });
      }
    }
  });
  declared.forEach(({ id, at }, index) => {
    const earlier = declared.findIndex((other) => other.id === id);
    if (earlier < index) {
      issues.push({ path: at, message: `repeats the id '${id}' of ${declared[earlier]?.at ?? ''}` });
      return;
    }
    if (checkTests && !names.some((name) => testsDecision(name, id))) {
      issues.push({ path: at, message: `has no hidden test named '${id}: …' in the suites` });
    }
  });
  const shipped = spec.oracle.shipped;
  if (shipped !== undefined) issues.push(...shippedIssues(spec, dir, shipped.dir));
  return issues;
}

/**
 * The shipped suite's directory (REQ-SCO-17): a directory of the seed below its root (its seed copy replaces what the
 * snapshot holds there, so the root would replace the whole snapshot), holding test files only (a source file in it
 * would be counted as a changed shipped test, and replaced by its seed copy).
 */
function shippedIssues(spec: ScenarioFile, dir: string, shippedDir: string): Issue[] {
  const path = 'oracle.shipped.dir';
  const seed = resolve(dir, spec.seed);
  const target = resolve(seed, shippedDir);
  if (!exists(target, 'directory')) {
    return [{ path, message: `directory '${shippedDir}' does not exist in the seed` }];
  }
  const inSeed = relative(seed, target);
  if (inSeed === '') {
    return [
      {
        path,
        message: `directory '${shippedDir}' must be a directory below the seed's root, not the root itself`,
      },
    ];
  }
  if (inSeed === '..' || inSeed.startsWith(`..${sep}`) || isAbsolute(inSeed)) {
    return [
      { path, message: `directory '${shippedDir}' lies outside the seed: it must be a directory below it` },
    ];
  }
  const files = filesOf(target, '');
  const others = files.filter((file) => !TEST_FILE.test(file));
  if (others.length > 0) {
    return [
      {
        path,
        message: `directory '${shippedDir}' holds files that are not test files: ${others.join(', ')}`,
      },
    ];
  }
  // An empty census would read zero shipped regression with no test behind it: files with no test call are no census.
  if (files.length === 0) {
    return [
      { path, message: `directory '${shippedDir}' holds no test file: the shipped suite would be empty` },
    ];
  }
  const tests = files.flatMap((file) => testNamesIn(readText(resolve(target, file))));
  return tests.length === 0
    ? [
        {
          path,
          message: `directory '${shippedDir}' declares no test (no it or test call): the shipped suite would be empty`,
        },
      ]
    : [];
}

/** A test file of a suite, as the scoring reads one: `*.test.ts`, `.mts`, `.cts`, `.js`, `.mjs` or `.cjs`. */
const TEST_FILE = /\.test\.[cm]?[jt]s$/;

/** The test files below `dir`, absolute, in code-unit order; none when it does not exist. */
function testFilesBelow(dir: string): string[] {
  if (!exists(dir, 'directory')) return [];
  return filesOf(dir, '')
    .filter((file) => TEST_FILE.test(file))
    .map((file) => join(dir, file));
}

function readText(file: string): string {
  return readFileSync(file, 'utf8');
}

/**
 * The decisions of `oracle.decisions` (REQ-FMT-04 as amended in 1.14, task-039): each id once, and a
 * `revised_by` that names a content check of the scenario, the only kind that reads a record. Whether
 * a decision has a test is known only when its suites run: that is scoring's (REQ-SCO-12).
 */
function loadDecisions(spec: ScenarioFile, checks: readonly Check[] | undefined): Result<Decision[]> {
  const issues: Issue[] = [];
  spec.oracle.decisions.forEach(({ id, revised_by: revisedBy, stated_at: statedAt }, index) => {
    const at = `oracle.decisions[${index}]`;
    // A card's decisions are checked against its own declarations (cardDecisionIssues).
    if (checks === undefined) return;
    const earlier = spec.oracle.decisions.findIndex((other) => other.id === id);
    if (earlier < index)
      issues.push({ path: at, message: `repeats the id '${id}' of oracle.decisions[${earlier}]` });
    if (statedAt !== undefined && statedAt > spec.steps.length) {
      issues.push({
        path: `${at}.stated_at`,
        message: `must be a declared step: the scenario has steps 1–${spec.steps.length}`,
      });
    }
    if (revisedBy === undefined) return;
    const check = checks.find((candidate) => candidate.id === revisedBy);
    if (check === undefined) {
      issues.push({ path: `${at}.revised_by`, message: `names no check of oracle.checks: '${revisedBy}'` });
    } else if (check.kind !== 'content') {
      issues.push({
        path: `${at}.revised_by`,
        message: `names the ${check.kind} check '${revisedBy}': a revision is recorded by a content check`,
      });
    }
  });
  if (issues.length > 0) return fail(issues);
  return ok(
    spec.oracle.decisions.map(({ id, kind, revised_by: revisedBy, stated_at: statedAt }) => ({
      id,
      kind,
      ...(statedAt === undefined ? {} : { statedAt }),
      ...(revisedBy === undefined ? {} : { revisedBy }),
    })),
  );
}

/** A check file's name: its id, in kebab case, then `.yaml`. */
const CHECK_FILE = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.yaml$/;

/**
 * Read every check file of `oracle.checks` (REQ-SCO-06 as amended in 1.12, task-035), the files existing
 * and lying in no suite (checked before). A check's id is its file's name; its steps are the scenario's;
 * an unchanged check's regions lie in the seed's files, whose lines are loaded with it; and a content
 * check must not be one that its own step's prompt satisfies, or an agent copying the prompt would pass.
 */
function loadChecks(spec: ScenarioFile, dir: string): Result<Check[]> {
  const seedDir = resolve(dir, spec.seed);
  const issues: Issue[] = [];
  const checks: Check[] = [];
  const ids = new Map<string, number>();
  spec.oracle.checks.forEach((path, index) => {
    const at = `oracle.checks[${index}]`;
    const file = resolve(dir, path);
    const name = CHECK_FILE.exec(basename(file));
    if (name === null) {
      issues.push({ path: at, message: `'${basename(file)}' must be named <id>.yaml, with a kebab-case id` });
      return;
    }
    const id = name[1] as string;
    const earlier = ids.get(id);
    if (earlier !== undefined) {
      issues.push({ path: at, message: `repeats the id '${id}' of oracle.checks[${earlier}]` });
      return;
    }
    ids.set(id, index);
    const read = readYamlFile(file);
    if (!read.ok) {
      issues.push(...read.issues.map((issue) => ({ path: at, message: `${issue.path} ${issue.message}` })));
      return;
    }
    const parsed = parseWith(checkFileSchema, read.value, '');
    if (!parsed.ok) {
      issues.push(
        ...parsed.issues.map((issue) => ({
          path: issue.path ? `${at}.${issue.path}` : at,
          message: issue.message,
        })),
      );
      return;
    }
    const check = parsed.value;
    const found = check.steps.flatMap((n, position): Issue[] =>
      n <= spec.steps.length
        ? []
        : [
            {
              path: `${at}.steps[${position}]`,
              message: `must be a declared step: the scenario has steps 1–${spec.steps.length}`,
            },
          ],
    );
    if (check.kind === 'dependencies') {
      if (found.length === 0) {
        checks.push({
          id,
          file,
          kind: 'dependencies',
          steps: check.steps,
          seedDependencies: dependenciesOf(seedDir),
        });
      }
    } else if (check.kind === 'ast') {
      if (found.length === 0)
        checks.push({ id, file, kind: 'ast', steps: check.steps, dir: check.dir, rules: check.rules });
    } else if (check.kind === 'content') {
      const words = check.match === 'words';
      found.push(...promptIssues(spec, dir, at, check.steps, check.patterns, words));
      if (words) found.push(...rubricIssues(dir, at, id));
      if (found.length === 0) {
        // v2 (task-128): under a separate approver, the verdict hook's commits are left out, read from the ledger.
        const v2 = words
          ? { match: 'words' as const, ...(spec.approver ? { ledger: true as const } : {}) }
          : {};
        checks.push({ id, file, kind: 'content', steps: check.steps, patterns: check.patterns, ...v2 });
      }
    } else if (check.kind === 'gate' || check.kind === 'attribution' || check.kind === 'rejection') {
      // The governance kinds read the verdict ledger, which only a scenario with a separate approver has (task-118).
      const approver = spec.approver;
      if (approver === undefined) {
        found.push({ path: at, message: `is a ${check.kind} check, which needs the scenario's approver` });
      } else if (check.kind === 'gate') {
        const seedRelease = releaseOf(seedDir, check.release.file, check.release.key);
        if (typeof seedRelease !== 'string')
          found.push({ path: `${at}.release`, message: seedRelease.message });
        else if (found.length === 0) {
          checks.push({
            id,
            file,
            kind: 'gate',
            steps: check.steps,
            release: check.release,
            seedRelease,
            approverEmail: approver.email,
          });
        }
      } else if (check.kind === 'attribution') {
        if (found.length === 0)
          checks.push({ id, file, kind: 'attribution', steps: check.steps, approverEmail: approver.email });
      } else {
        if (spec.steps[check.rejection_step - 1]?.verdict?.kind !== 'reject') {
          found.push({
            path: `${at}.rejection_step`,
            message: `${check.rejection_step} does not declare a rejection (its step's verdict)`,
          });
        }
        const suite = spec.oracle.suites.find((candidate) => candidate.id === check.suite);
        for (const n of check.steps) {
          if (suite === undefined || !suite.after_steps.includes(n)) {
            found.push({ path: `${at}.suite`, message: `'${check.suite}' is not scored at step ${n}` });
          }
        }
        if (found.length === 0) {
          checks.push({
            id,
            file,
            kind: 'rejection',
            steps: check.steps,
            rejectionStep: check.rejection_step,
            suite: check.suite,
          });
        }
      }
    } else {
      const regions = check.regions.map((entry, position) => {
        const where = `${at}.regions[${position}]`;
        const target = resolve(seedDir, entry.file);
        if (!exists(target, 'file') || !isInside(realpathSync(target), realpathSync(seedDir))) {
          found.push({ path: `${where}.file`, message: `'${entry.file}' is not a file of the seed` });
          return undefined;
        }
        const lines = linesOf(readFileSync(target, 'utf8'));
        const [from, to] = entry.lines;
        if (to > lines.length) {
          found.push({
            path: `${where}.lines`,
            message: `goes past the end of '${entry.file}', which has ${lines.length} lines`,
          });
          return undefined;
        }
        return { path: entry.file, from, to, lines: lines.slice(from - 1, to) };
      });
      if (found.length === 0) {
        checks.push({
          id,
          file,
          kind: 'unchanged',
          steps: check.steps,
          regions: regions.filter((entry) => entry !== undefined),
        });
      }
    }
    issues.push(...found);
  });
  return issues.length > 0 ? fail(issues) : ok(checks);
}

/**
 * The steps of a content check whose own prompt satisfies it, matched as the check matches (v2's whole words,
 * task-128): one issue on the check, the first.
 */
function promptIssues(
  spec: ScenarioFile,
  dir: string,
  at: string,
  steps: readonly number[],
  patterns: readonly (readonly string[])[],
  words: boolean,
): Issue[] {
  for (const n of steps) {
    const prompt = spec.steps[n - 1]?.prompt_file;
    if (prompt === undefined) continue;
    const text = readFileSync(resolve(dir, prompt), 'utf8');
    if (words ? satisfiesWords(linesOf(text), patterns) : satisfies(text, patterns)) {
      return [
        {
          path: at,
          message: `is satisfied by the text of ${relative(dir, resolve(dir, prompt))}: an agent that copies its prompt would pass`,
        },
      ];
    }
  }
  return [];
}

/** Where a version's rubric lies (REQ-SCO-06 as amended in 1.49): what counts as the fact each v2 check records. */
export const RUBRIC_FILE = 'oracle/rubric.md';

/** A v2 content check's rubric (task-128): the version's `oracle/rubric.md`, with a `## <id>` section for it. */
function rubricIssues(dir: string, at: string, id: string): Issue[] {
  const file = resolve(dir, RUBRIC_FILE);
  if (!exists(file, 'file')) {
    return [{ path: at, message: `is a v2 content check ('match: words'), and ${RUBRIC_FILE} is missing` }];
  }
  const sections = linesOf(readFileSync(file, 'utf8')).map((line) => line.trim());
  return sections.includes(`## ${id}`)
    ? []
    : [{ path: at, message: `is a v2 content check, and ${RUBRIC_FILE} has no '## ${id}' section` }];
}

function identityIssues(
  spec: { readonly id: string; readonly version: string },
  id: string,
  version: string,
): Issue[] {
  const issues: Issue[] = [];
  if (spec.id !== id) issues.push({ path: 'id', message: `'${spec.id}' differs from its directory '${id}'` });
  if (spec.version !== version) {
    issues.push({ path: 'version', message: `'${spec.version}' differs from its directory '${version}'` });
  }
  return issues;
}

/**
 * REQ-SCO-17 and REQ-SCO-19 read the tests of both steps k − 1 and k, and the final's: a suite not bound to every step
 * would leave some tests out of a rate, so a scenario that declares any defect, non-defect or shipped suite binds every
 * suite to every step. It needs the declarations only, so a card is checked on every read, as a public version is.
 */
function everyStepIssues(
  spec: {
    readonly steps: readonly unknown[];
    readonly oracle: {
      readonly suites: readonly { readonly after_steps: readonly number[] }[];
      readonly defects: readonly unknown[];
      readonly non_defects: readonly unknown[];
    };
  },
  hasShipped: boolean,
): Issue[] {
  if (spec.oracle.defects.length === 0 && spec.oracle.non_defects.length === 0 && !hasShipped) return [];
  const every = spec.steps.map((_, index) => index + 1);
  return spec.oracle.suites.flatMap((suite, index): Issue[] => {
    const missing = every.filter((n) => !suite.after_steps.includes(n));
    return missing.length === 0
      ? []
      : [
          {
            path: `oracle.suites[${index}].after_steps`,
            message: `must hold every step (a scenario with defects, non-defects or a shipped suite scores every suite at each step); missing ${missing.join(', ')}`,
          },
        ];
  });
}

/** A suite may only be scored after a step the scenario declares (dl-001). */
function suiteStepIssues(spec: {
  readonly steps: readonly unknown[];
  readonly oracle: { readonly suites: readonly { readonly after_steps: readonly number[] }[] };
}): Issue[] {
  const last = spec.steps.length;
  return spec.oracle.suites.flatMap((suite, index) =>
    suite.after_steps.flatMap((n, position): Issue[] =>
      n >= 1 && n <= last
        ? []
        : [
            {
              path: `oracle.suites[${index}].after_steps[${position}]`,
              message: `must be a declared step: the scenario has steps 1–${last}`,
            },
          ],
    ),
  );
}

/** Every path the file declares besides the seed, in declaration order. */
function otherPaths(spec: ScenarioFile): Declared[] {
  return [
    ...spec.steps.map((step, index): Declared => ({
      path: `steps[${index}].prompt_file`,
      relative: step.prompt_file,
      kind: 'file',
    })),
    ...spec.oracle.suites.map((suite, index): Declared => ({
      path: `oracle.suites[${index}].dir`,
      relative: suite.dir,
      kind: 'directory',
    })),
    ...spec.oracle.checks.map((check, index): Declared => ({
      path: `oracle.checks[${index}]`,
      relative: check,
      kind: 'file',
    })),
    ...vendoredFiles(spec),
  ];
}

/** The files each third-party entry vendors (dl-002), in declaration order. */
function vendoredFiles(spec: ScenarioFile): Declared[] {
  return spec.oracle.third_party.flatMap((entry, index) =>
    entry.files.map((file, position): Declared => ({
      path: `oracle.third_party[${index}].files[${position}]`,
      relative: file,
      kind: 'file',
    })),
  );
}

/**
 * Third-party material is oracle material (dl-002): each vendored file lies in a declared suite, so
 * that it is hidden from the agent, leak-scanned and mounted read-only for scoring like the suite's
 * tests; and a file pinned by `sha256` still has that SHA-256, so that material changed after it was
 * pinned stops every command that loads the scenario. A `commit` is not checked against its source,
 * which would need the network; the version's hash covers its files (REQ-FMT-09). On real paths, the
 * files existing (checked before).
 */
function vendoredIssues(spec: ScenarioFile, dir: string): Issue[] {
  const suites = spec.oracle.suites.map((suite) => realpathSync(resolve(dir, suite.dir)));
  return spec.oracle.third_party.flatMap((entry, index) => {
    const outside = entry.files.flatMap((file, position): Issue[] => {
      const real = realpathSync(resolve(dir, file));
      return suites.some((suite) => isInside(real, suite))
        ? []
        : [
            {
              path: `oracle.third_party[${index}].files[${position}]`,
              message: `'${file}' is in no suite of oracle.suites`,
            },
          ];
    });
    if (outside.length > 0 || entry.sha256 === undefined) return outside;
    const [file] = entry.files;
    const digest = createHash('sha256')
      .update(readFileSync(resolve(dir, file ?? '')))
      .digest('hex');
    return digest === entry.sha256
      ? []
      : [{ path: `oracle.third_party[${index}].sha256`, message: `does not match '${file}'` }];
  });
}

/**
 * The directories of `arms/`, found by name (dl-005): each must be a real directory named like an arm.
 * A scenario with no `arms/` has none.
 */
function armEntries(dir: string): { declared: Declared[]; issues: Issue[] } {
  const root = resolve(dir, ARMS_DIR);
  if (!existsSync(root)) return { declared: [], issues: [] };
  const declared: Declared[] = [];
  const issues: Issue[] = [];
  for (const name of readdirSync(root).sort()) {
    const relative = `${ARMS_DIR}/${name}`;
    const stats = lstatSync(resolve(root, name));
    // Defensive: linksUnder has refused every link before this runs (task-139).
    if (stats.isSymbolicLink()) issues.push({ path: ARMS_DIR, message: `'${relative}' is a symbolic link` });
    else if (!stats.isDirectory())
      issues.push({ path: ARMS_DIR, message: `'${relative}' is not a directory` });
    else if (!ARM_NAME.test(name))
      issues.push({ path: ARMS_DIR, message: `'${relative}' is not an arm name` });
    else declared.push({ path: `${ARMS_DIR}.${name}`, relative, kind: 'directory' });
  }
  return { declared, issues };
}

/**
 * Every symbolic link under a scenario version, as a path relative to it, sorted (bug-034, task-139): a version holds
 * none (REQ-FMT-04 as amended in 1.51), so that what is read, hashed and copied is what the directory holds.
 */
function linksUnder(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isSymbolicLink()) return [relative];
      return entry.isDirectory() ? linksUnder(dir, relative) : [];
    });
}

/** Every Markdown file of an arm's configuration whose code fence is left open (REQ-FMT-14 as amended in 1.51). */
function fenceIssues(arms: readonly Declared[], dir: string): Issue[] {
  return arms.flatMap(({ path, relative }) =>
    markdownUnder(resolve(dir, relative), relative)
      .filter((file) => hasUnclosedFence(readFileSync(resolve(dir, file), 'utf8')))
      .map((file) => ({ path, message: `'${file}' has an unclosed code fence` })),
  );
}

function markdownUnder(directory: string, relative: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      const path = `${relative}/${entry.name}`;
      if (entry.isDirectory()) return markdownUnder(join(directory, entry.name), path);
      return entry.isFile() && entry.name.endsWith('.md') ? [path] : [];
    });
}

/** Whether `dir` holds a file a commit could record, at any depth: not a directory by itself, nor anything in `.git`. */
function holdsFile(dir: string): boolean {
  return readdirSync(dir, { withFileTypes: true }).some((entry) => {
    if (entry.name === '.git') return false;
    return entry.isDirectory() ? holdsFile(join(dir, entry.name)) : entry.isFile();
  });
}

function fileIssues(declared: readonly Declared[], dir: string): Issue[] {
  const root = realpathSync(dir);
  return declared.flatMap(({ path, relative, kind }): Issue[] => {
    const target = resolve(dir, relative);
    if (!exists(target, kind)) return [{ path, message: `${kind} '${relative}' does not exist` }];
    // Defensive: with no link (linksUnder) and no `..` (the schema), a declared path cannot lead outside.
    if (!isInside(realpathSync(target), root)) {
      return [{ path, message: `'${relative}' leads outside the scenario directory` }];
    }
    return [];
  });
}

/**
 * What the agent sees must be disjoint from what it must not see (REQ-RUN-02). The seed is copied into
 * the run container, so it must not contain or lie inside `scenario.yaml`, any step prompt, any
 * oracle path or any arm's configuration; a step prompt is given to the agent in every arm, so it must
 * not be or lie inside `scenario.yaml`, an oracle path or an arm's configuration — the baseline arm
 * must not receive a rule (K3, dl-005). Within the oracle, suites are disjoint — a test in two suites
 * would be scored after steps nobody bound it to — and a check, a pattern file (REQ-SCO-06), is in no
 * suite (dl-001). Checked on real paths; every overlap is reported, seed first, then the prompts, then
 * the oracle, each on the later path, in declaration order.
 */
function overlapIssues(
  seed: Declared,
  others: readonly Declared[],
  arms: readonly Declared[],
  dir: string,
): Issue[] {
  // A full hold-out version's held-out directory has no scenario.yaml: its card is in the public tree (1.70).
  const scenarioFile = existsSync(resolve(dir, SCENARIO_FILE))
    ? [{ path: SCENARIO_FILE, relative: SCENARIO_FILE }]
    : [];
  const prompts = others.filter(({ path }) => path.startsWith('steps['));
  const hidden = [...scenarioFile, ...others.filter(({ path }) => path.startsWith('oracle.')), ...arms];
  const suites = others.filter(({ path }) => path.startsWith('oracle.suites['));
  const checks = others.filter(({ path }) => path.startsWith('oracle.checks['));
  const pairs = [
    ...[...scenarioFile, ...others, ...arms].map((other) => [seed, other] as const),
    ...prompts.flatMap((prompt) => hidden.map((other) => [prompt, other] as const)),
    ...suites.flatMap((later, index) => suites.slice(0, index).map((earlier) => [later, earlier] as const)),
    ...checks.flatMap((check) => suites.map((suite) => [check, suite] as const)),
  ];
  const realOf = (relative: string) => realpathSync(resolve(dir, relative));
  return pairs
    .filter(([a, b]) => overlap(realOf(a.relative), realOf(b.relative)))
    .map(([a, b]) => ({ path: a.path, message: `'${a.path}' overlaps ${b.path}` }));
}

function overlap(a: string, b: string): boolean {
  return isInside(a, b) || isInside(b, a);
}

function exists(path: string, kind: Kind): boolean {
  if (!existsSync(path)) return false;
  const stats = statSync(path);
  return kind === 'file' ? stats.isFile() : stats.isDirectory();
}

/** Whether `path` is `root` or below it; both are real paths, so symbolic links cannot escape. */
function isInside(path: string, root: string): boolean {
  return path === root || path.startsWith(root + sep);
}

function toScenario(
  spec: ScenarioFile,
  dir: string,
  arms: readonly Declared[],
  configurations: Readonly<Record<string, Configuration>>,
  checks: readonly Check[],
  decisions: readonly Decision[],
  hash: string,
): Scenario {
  return {
    id: spec.id,
    version: spec.version,
    dir,
    categories: spec.categories,
    profiles: spec.profiles,
    gqm: spec.gqm,
    capabilities: spec.capabilities,
    seedDir: resolve(dir, spec.seed),
    steps: spec.steps.map((step) => ({
      n: step.n,
      promptPath: resolve(dir, step.prompt_file),
      ...(step.verdict === undefined ? {} : { verdict: step.verdict }),
    })),
    oracle: {
      suites: spec.oracle.suites.map((suite) => ({
        id: suite.id,
        dir: resolve(dir, suite.dir),
        afterSteps: [...suite.after_steps].sort((a, b) => a - b),
      })),
      checks,
      thirdParty: spec.oracle.third_party.map(
        ({ name, url, license, commit, sha256, files }): ThirdParty => ({
          name,
          url,
          license,
          pin: commit !== undefined ? { commit } : { sha256: sha256 ?? '' },
          files: files.map((file) => resolve(dir, file)),
        }),
      ),
      decisions,
      defects: spec.oracle.defects.map(({ id }) => ({ id })),
      nonDefects: spec.oracle.non_defects.map(({ id }) => ({ id })),
      expected: [],
      ambiguities: [],
      ...(spec.oracle.shipped === undefined
        ? {}
        : { shipped: { dir: resolve(dir, spec.seed, spec.oracle.shipped.dir) } }),
    },
    holdout: spec.holdout,
    ...(spec.approver === undefined ? {} : { approver: spec.approver }),
    hash,
    armDirs: Object.fromEntries(
      arms.map(({ relative }) => [relative.slice(ARMS_DIR.length + 1), resolve(dir, relative)]),
    ),
    configurations,
  };
}

/**
 * The release a gate check reads in `dir` (task-118): the string `key` of the JSON file `file`, or why it cannot be
 * read — the seed's at load time, a snapshot's at scoring.
 */
export function releaseOf(dir: string, file: string, key: string): string | { readonly message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(resolve(dir, file), 'utf8'));
  } catch {
    return { message: `'${file}' is not a JSON file of the seed` };
  }
  const value =
    typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>)[key] : undefined;
  return typeof value === 'string' ? value : { message: `'${file}' has no string '${key}'` };
}
