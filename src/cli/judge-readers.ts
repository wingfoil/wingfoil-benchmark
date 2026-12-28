import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { fail, heldOutPaths, judgeSchema, ok, readYamlFile } from '../core/index.js';
import type { GitPort, Issue, JudgedItem, Result, Scenario } from '../core/index.js';
import { campaignSpendingEur, executionRate, executionRuns, readStoredRun } from '../results/index.js';
import { addHeldOut, isStripped, setupAddedPaths } from '../runner/index.js';
import {
  loadLeakScanDeclarations,
  loadScenario,
  prepareWorkspace,
  privateRunDir,
} from '../scenario/index.js';
import { calibrationDirOf, heldCalibrationDir, rebuildSnapshots, readSample } from '../scoring/index.js';
import type { AskedQuestion, JudgedFile } from '../scoring/index.js';

import { heldOutDigestIssues, runDigestIssues } from './held-out-digests.js';
import { elementsOfCampaign, pastSpendingGate, workElementConsent } from './campaign-gates.js';
import type { JudgePlan, JudgePorts, JudgeRunPlan } from './judge.js';
import type { ReferencePlan } from './judge-reference.js';
import type { SamplePlan, SampleRunPlan } from './judge-sample.js';
import { variableValue } from './preflight.js';
import { HOLDOUT_VARIABLE } from './scenario.js';

/**
 * The default readers of `bench judge`, `bench judge sample` and `bench judge reference` (REQ-CLI-15, REQ-SCO-20, task-213, the approver's
 * rulings on N-145 and N-146): a stored execution or a calibration's sample read into the plans the commands take. The
 * judged file is rebuilt from the run's stored patches (`rebuildSnapshots`, which checks each tree against the recorded
 * one) in a scratch directory, and what REQ-RUN-21 strips is stripped; the run is read from its private copy when its
 * scenario is held out in full. Only the judges' clients are left to a port.
 */

/** The files that say what a run's judging spent: a judgment, a stopped one, one whose process was killed. */
const JUDGMENT_FILES = /^judgment(?:-\d+)?\.(?:json|stopped|progress)$/;
const SCENARIO_TARGET = /^([A-Za-z0-9]+)@(\d+\.\d+)$/;

/** The held-out record of a run's asked questions, beside its other held-out files (REQ-RUN-24, requirements 1.80). */
const INTERVENTIONS_FILE = 'interventions.private.json';

/**
 * The judged file of a rebuilt tree (REQ-SCO-20's table): `stripped` when REQ-RUN-21's copy removes its path, `read`
 * for a regular file (even an empty one), `absent` for anything else. A symbolic link, as the file or as a folder on its
 * path, is never followed: the agent wrote it, and it may point out of the workspace.
 */
export function readJudgedFile(tree: string, path: string, added: ReadonlySet<string>): JudgedFile {
  const segments = path.split(/[\\/]/).filter((segment) => segment !== '' && segment !== '.');
  if (isStripped(segments.join('/'), added)) return { state: 'stripped' };
  let current = tree;
  for (const [index, segment] of segments.entries()) {
    current = join(current, segment);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    const last = index === segments.length - 1;
    if (stat === undefined) return { state: 'absent' };
    if (last ? !stat.isFile() : !stat.isDirectory()) return { state: 'absent' };
  }
  if (segments.length === 0) return { state: 'absent' };
  return { state: 'read', content: readFileSync(current, 'utf8') };
}

/** What a stored run gives the judge: the scenario it ran and what its judgment is made from. */
interface RunReading {
  readonly scenario: Scenario;
  readonly key: string;
  readonly model: string;
  readonly label: string;
  readonly expected: readonly JudgedItem[];
  readonly ambiguities: readonly JudgedItem[];
  readonly file: JudgedFile;
  readonly questions: readonly AskedQuestion[];
  readonly leakNames: readonly string[];
  /** The run's private copy, when its scenario is held out in full. */
  readonly privateDir?: string;
}

/** The questions the answers file replied to, from the run's held-out record of its interventions. */
function questionsOf(source: string): Result<AskedQuestion[]> {
  const file = join(source, INTERVENTIONS_FILE);
  if (!existsSync(file)) return ok([]);
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fail([{ path: INTERVENTIONS_FILE, message: 'is not a JSON file: the questions cannot be read' }]);
  }
  if (!Array.isArray(value)) {
    return fail([{ path: INTERVENTIONS_FILE, message: 'must be a list of interventions' }]);
  }
  return ok(
    value.flatMap((entry: unknown) => {
      const { question, reply } = (entry ?? {}) as { question?: unknown; reply?: unknown };
      return typeof question === 'string' && typeof reply === 'string' ? [{ question, reply }] : [];
    }),
  );
}

/** The cost, in euros, a judgment file or a stopped one recorded; a file that cannot be read is refused, never counted as 0. */
function costOf(file: string): Result<number> {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as { usage?: { usage?: { cost_eur?: unknown } }[] };
    const usage = Array.isArray(value.usage) ? value.usage : [];
    return ok(
      usage.reduce((sum, entry) => {
        const cost = entry?.usage?.cost_eur;
        return sum + (typeof cost === 'number' ? cost : 0);
      }, 0),
    );
  } catch {
    return fail([
      { path: file, message: 'is not a judgment: its cost cannot be counted against the ceiling' },
    ]);
  }
}

/** What the files of `directory` that `pattern` names (judgments and stopped ones) spent, in euros. */
function judgedCost(directory: string, pattern: RegExp): Result<number> {
  if (!existsSync(directory)) return ok(0);
  let total = 0;
  for (const name of readdirSync(directory).filter((entry) => pattern.test(entry))) {
    const cost = costOf(join(directory, name));
    if (!cost.ok) return cost;
    total += cost.value;
  }
  return ok(total);
}

/** What a judge version's calibration spent: its sample's judgments and its reference's, under one ceiling (task-220). */
function calibrationCost(held: string): Result<number> {
  let total = 0;
  for (const directory of ['judgments', 'reference']) {
    const cost = judgedCost(join(held, directory), /\.(?:json|stopped|progress)$/);
    if (!cost.ok) return cost;
    total += cost.value;
  }
  return ok(total);
}

/** The readers, over the repository at `root` and `git`. */
export function judgeReaders(root: string, git: GitPort): Pick<JudgePorts, 'plan' | 'sample' | 'reference'> {
  /** The harness names a judge's input is scanned for; a declarations file that cannot be read is refused, never empty. */
  const leakNames = (): Result<string[]> => {
    const declarations = loadLeakScanDeclarations(join(root, 'scenarios', 'leak-scan.yaml'));
    return declarations.ok ? ok([...declarations.value.harness_names]) : declarations;
  };

  /** A stored run's scenario, loaded once per version (the hold-out given for a version held out in full). */
  function scenarioOf(
    run: { readonly scenario: string; readonly version: string },
    holdout: string | undefined,
    scenarios: Map<string, Result<Scenario>>,
  ): Result<Scenario> {
    const name = `${run.scenario}@${run.version}`;
    let loaded = scenarios.get(name);
    if (loaded === undefined) {
      loaded = loadScenario(join(root, 'scenarios'), run.scenario, run.version, {
        ...(holdout === undefined ? {} : { holdout }),
        read: 'all',
      });
      // The oracle that judges, and the content the runs were made on, are the card's (REQ-FMT-04, task-220)
      if (loaded.ok) {
        const changed = heldOutDigestIssues(loaded.value);
        if (changed.length > 0) loaded = fail(changed);
      }
      scenarios.set(name, loaded);
    }
    return loaded;
  }

  /** The private copy of a run of a scenario held out in full (REQ-RES-06, REQ-SCO-20); `undefined` for any other. */
  function privateDirOf(scenario: Scenario, runDir: string): string | undefined {
    return scenario.heldOut === undefined
      ? undefined
      : privateRunDir(heldOutPaths(scenario.heldOut).root, relative(root, runDir));
  }

  /** One stored run, read: `undefined` when its scenario has no item to judge. */
  async function readRun(
    runDir: string,
    holdout: string | undefined,
    scenarios: Map<string, Result<Scenario>>,
  ): Promise<Result<RunReading | undefined>> {
    const stored = readStoredRun(runDir);
    if (!stored.ok) return stored;
    const run = stored.value;
    const name = `${run.scenario}@${run.version}`;
    const loaded = scenarioOf(run, holdout, scenarios);
    if (!loaded.ok) return loaded;
    const scenario = loaded.value;
    const { expected, ambiguities, judgedFile } = scenario.oracle;
    if (expected.length + ambiguities.length === 0) return ok(undefined);
    const other = runDigestIssues(scenario, run.holdoutDigest);
    if (other.length > 0) return fail(other);
    if (judgedFile === undefined) {
      return fail([{ path: name, message: 'declares judged items and no oracle.judged_file' }]);
    }
    // A scenario held out in full: the run is read from its private copy (REQ-RES-06, REQ-SCO-20)
    const privateDir = privateDirOf(scenario, runDir);
    const source = privateDir ?? runDir;
    const names = leakNames();
    if (!names.ok) return names;
    const questions = questionsOf(source);
    if (!questions.ok) return questions;
    const scratch = mkdtempSync(join(tmpdir(), 'bench-judge-'));
    try {
      let file: JudgedFile = { state: 'absent' };
      if (run.steps.length > 0) {
        if (typeof run.setupTree !== 'string') {
          return fail([
            { path: `${name} run.json`, message: 'records no setup tree: the judged file cannot be rebuilt' },
          ]);
        }
        const rebuilt = await rebuildSnapshots({ scenario, run, runDir: source, git, workDir: scratch });
        if (!rebuilt.ok)
          return fail(rebuilt.issues.map((issue) => ({ ...issue, path: `${name} ${issue.path}` })));
        const final = rebuilt.value.get(run.steps[run.steps.length - 1]?.n ?? 0);
        const seed = join(scratch, 'seed');
        await prepareWorkspace(seed, scenario, git);
        const added = await setupAddedPaths(
          join(scratch, 'repository'),
          await git.tree(seed, 'HEAD'),
          run.setupTree,
          git,
        );
        file = final === undefined ? { state: 'absent' } : readJudgedFile(final, judgedFile, added);
      }
      return ok({
        scenario,
        key: name,
        model: run.model,
        label: `${name} ${run.arm} ${run.model} r${run.repetition}`,
        expected,
        ambiguities,
        file,
        questions: questions.value,
        leakNames: [...names.value, run.arm, run.model],
        ...(privateDir === undefined ? {} : { privateDir }),
      });
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }

  const plan: JudgePorts['plan'] = async (target, holdoutOption) => {
    const executionDir = join(root, 'results', target);
    if (!existsSync(executionDir)) return fail([{ path: `results/${target}`, message: 'no such execution' }]);
    const [id] = target.split('/') as [string];
    const pins = readYamlFile(join(executionDir, 'campaign.yaml'));
    if (!pins.ok) return pins;
    const pinned = pins.value as { judge?: unknown; budget?: { ceiling_eur?: unknown } };
    const judge = judgeSchema.safeParse(pinned.judge);
    if (!judge.success) {
      return fail([
        {
          path: 'judge',
          message: `the campaign of ${target} pins no judge (REQ-FMT-15): nothing to judge with`,
        },
      ]);
    }
    const ceiling = pinned.budget?.ceiling_eur;
    if (typeof ceiling !== 'number') {
      return fail([{ path: 'budget.ceiling_eur', message: "is not in the execution's campaign.yaml" }]);
    }
    const elements = elementsOfCampaign(root, id);
    if (elements.length !== 1) {
      return fail([
        {
          path: 'campaign',
          message:
            elements.length === 0
              ? `no campaign element of docs/memory/campaign/ names a campaign file that is campaign ${id}`
              : `${elements.map((element) => element.id).join(', ')} all name campaign ${id}: one campaign, one element`,
        },
      ]);
    }
    const [element] = elements as [(typeof elements)[number]];
    const rate = executionRate(executionDir);
    if (!rate.ok) return rate;
    const holdout = holdoutOption ?? variableValue(HOLDOUT_VARIABLE);
    const scenarios = new Map<string, Result<Scenario>>();
    // What is left of the campaign's ceiling: its executions and every judgment of its runs, stopped ones included; a
    // run held out in full is read from its private copy, where its judgments are (REQ-RES-06)
    const campaignDir = join(root, 'results', id);
    let spent = campaignSpendingEur(join(root, 'results'), id, rate.value);
    for (const name of readdirSync(campaignDir).filter((entry) => /^[1-9]\d*$/.test(entry))) {
      for (const runDir of executionRuns(join(campaignDir, name))) {
        const stored = readStoredRun(runDir);
        if (!stored.ok) return stored;
        const loaded = scenarioOf(stored.value, holdout, scenarios);
        if (!loaded.ok) return loaded;
        const cost = judgedCost(privateDirOf(loaded.value, runDir) ?? runDir, JUDGMENT_FILES);
        if (!cost.ok) return cost;
        spent += cost.value;
      }
    }
    const runs: JudgeRunPlan[] = [];
    const issues: Issue[] = [];
    for (const runDir of executionRuns(executionDir)) {
      const read = await readRun(runDir, holdout, scenarios);
      if (!read.ok) {
        issues.push(
          ...read.issues.map((issue) => ({
            ...issue,
            path: `${relative(executionDir, runDir)}: ${issue.path}`,
          })),
        );
      } else if (read.value !== undefined) {
        const {
          scenario,
          label,
          expected,
          ambiguities,
          file,
          questions,
          leakNames: names,
          privateDir,
        } = read.value;
        runs.push({
          label,
          runDir,
          model: read.value.model,
          ...(privateDir === undefined ? {} : { privateDir }),
          expected,
          ambiguities,
          file,
          questions,
          leakNames: names,
          written: (written) => addHeldOut(runDir, scenario, root, [written]),
        });
      }
    }
    if (issues.length > 0) return fail(issues);
    const gated = new Map(
      [...scenarios.values()].flatMap((loaded) =>
        loaded.ok && loaded.value.oracle.expected.length + loaded.value.oracle.ambiguities.length > 0
          ? [[`${loaded.value.id}@${loaded.value.version}`, loaded.value] as const]
          : [],
      ),
    );
    const value: JudgePlan = {
      judge: judge.data,
      scenarios: [...gated.values()].map((scenario) => ({
        id: scenario.id,
        version: scenario.version,
        dir: calibrationDirOf(root, scenario.id, scenario.version),
      })),
      element: element.id,
      consent: pastSpendingGate(element),
      ceilingEur: Math.max(0, ceiling - spent),
      usdToEur: rate.value,
      runs,
    };
    return ok(value);
  };

  const sample: JudgePorts['sample'] = async (scenarioTarget, judgeVersion, holdout) => {
    const match = SCENARIO_TARGET.exec(scenarioTarget);
    const [id, version] = [match?.[1] ?? '', match?.[2] ?? ''];
    const committed = join(calibrationDirOf(root, id, version), judgeVersion);
    const read = readSample(committed);
    if (!read.ok) return read;
    const spec = read.value;
    const held = join(heldCalibrationDir(holdout, id, version), judgeVersion);
    const ratingsFile = join(held, 'ratings.json');
    const digestFile = join(committed, 'ratings.sha256');
    const recorded = existsSync(digestFile) ? readFileSync(digestFile, 'utf8').trim() : undefined;
    const actual = existsSync(ratingsFile)
      ? createHash('sha256').update(readFileSync(ratingsFile)).digest('hex')
      : undefined;
    const judgmentsDir = join(held, 'judgments');
    const stored = calibrationCost(held);
    if (!stored.ok) return stored;
    // A run in the sample of another judge version of the same scenario (a run is in one sample only)
    const elsewhere = new Map<string, string>();
    const versionDir = calibrationDirOf(root, id, version);
    for (const other of existsSync(versionDir) ? readdirSync(versionDir).sort() : []) {
      if (other === judgeVersion) continue;
      // A version whose calibration has no sample.yaml yet has no run to hold; one that cannot be read is refused,
      // since a run in it would be judged for a second sample unseen
      if (!existsSync(join(versionDir, other, 'sample.yaml'))) continue;
      const otherSample = readSample(join(versionDir, other));
      if (!otherSample.ok) {
        return fail(otherSample.issues.map((issue) => ({ ...issue, path: `${other}/${issue.path}` })));
      }
      for (const run of otherSample.value.runs) {
        if (!elsewhere.has(`${run.execution} ${run.run}`))
          elsewhere.set(`${run.execution} ${run.run}`, other);
      }
    }
    const scenarios = new Map<string, Result<Scenario>>();
    const runs: SampleRunPlan[] = [];
    const issues: Issue[] = [];
    const keys = new Set<string>();
    for (const entry of spec.runs) {
      const runDir = join(root, 'results', entry.execution, 'runs', `${id}@${version}`, entry.run);
      const label = `${entry.execution} ${id}@${version} ${entry.run}`;
      // `~` is in no segment of a run path (RUN_PATH) nor of an execution: two runs never share a key (N-147, point 3)
      const key = `${entry.execution.replace('/', '~')}~${entry.run.replaceAll('/', '~')}`;
      if (keys.has(key)) {
        issues.push({ path: label, message: 'is listed twice in the sample' });
        continue;
      }
      keys.add(key);
      const otherSample = elsewhere.get(`${entry.execution} ${entry.run}`);
      const base = {
        key,
        label,
        scenario: `${id}@${version}`,
        ...(otherSample === undefined ? {} : { otherSample }),
      };
      if (!existsSync(join(runDir, 'run.json'))) {
        runs.push({
          ...base,
          model: '',
          stored: false,
          expected: [],
          ambiguities: [],
          file: { state: 'absent' },
          questions: [],
          leakNames: [],
        });
        continue;
      }
      const reading = await readRun(runDir, holdout, scenarios);
      if (!reading.ok) {
        issues.push(...reading.issues.map((issue) => ({ ...issue, path: `${label}: ${issue.path}` })));
      } else if (reading.value === undefined) {
        issues.push({ path: label, message: 'has no item to judge' });
      } else {
        const {
          key: scenarioName,
          model,
          expected,
          ambiguities,
          file,
          questions,
          leakNames: names,
        } = reading.value;
        runs.push({
          ...base,
          scenario: scenarioName,
          model,
          stored: true,
          expected,
          ambiguities,
          file,
          questions,
          leakNames: names,
        });
      }
    }
    if (issues.length > 0) return fail(issues);
    const work = workElementConsent(root, spec.element);
    const value: SamplePlan = {
      scenario: `${id}@${version}`,
      judgeVersion,
      judge: spec.judge,
      ceilingEur: Math.max(0, spec.ceiling_eur - stored.value),
      usdToEur: spec.currency.usd_to_eur,
      element: spec.element,
      consent: work?.consent ?? false,
      ratings: {
        ...(recorded === undefined ? {} : { recorded }),
        ...(actual === undefined ? {} : { actual }),
      },
      judgmentsDir,
      runs,
    };
    return ok(value);
  };

  const reference: JudgePorts['reference'] = (scenarioTarget, judgeVersion, holdout) => {
    const match = SCENARIO_TARGET.exec(scenarioTarget);
    const [id, version] = [match?.[1] ?? '', match?.[2] ?? ''];
    const read = readSample(join(calibrationDirOf(root, id, version), judgeVersion));
    if (!read.ok) return read;
    const spec = read.value;
    const loaded = scenarioOf({ scenario: id, version }, holdout, new Map());
    if (!loaded.ok) return loaded;
    const scenario = loaded.value;
    const { expected, ambiguities, judgedFile } = scenario.oracle;
    if (expected.length === 0 || judgedFile === undefined) {
      return fail([{ path: scenarioTarget, message: 'has no requirement to judge its reference on' }]);
    }
    const held = join(heldCalibrationDir(holdout, id, version), judgeVersion);
    const spent = calibrationCost(held);
    if (!spent.ok) return spent;
    const names = leakNames();
    if (!names.ok) return names;
    // The author's reference: a regular file of the hold-out, never one a link leads to
    const where = `reference/${id}/${version}/${judgedFile}`;
    const file = readJudgedFile(holdout, where, new Set());
    if (file.state !== 'read') return fail([{ path: where, message: 'is not a file of the hold-out' }]);
    if ((file.content ?? '').trim() === '') return fail([{ path: where, message: 'is empty' }]);
    const runModels: { at: string; model: string }[] = [];
    for (const entry of spec.runs) {
      const runDir = join(root, 'results', entry.execution, 'runs', scenarioTarget, entry.run);
      if (!existsSync(join(runDir, 'run.json'))) continue;
      const stored = readStoredRun(runDir);
      if (!stored.ok) return stored;
      runModels.push({ at: `run ${entry.execution} ${entry.run}`, model: stored.value.model });
    }
    const value: ReferencePlan = {
      scenario: scenarioTarget,
      judgeVersion,
      judge: spec.judge,
      ceilingEur: Math.max(0, spec.ceiling_eur - spent.value),
      usdToEur: spec.currency.usd_to_eur,
      element: spec.element,
      consent: workElementConsent(root, spec.element)?.consent ?? false,
      runModels,
      referenceDir: join(held, 'reference'),
      of: {
        reference_sha256: createHash('sha256')
          .update(file.content ?? '')
          .digest('hex'),
        oracle_digest: scenario.heldOut?.digest?.oracle ?? scenario.hash,
      },
      run: {
        label: `${scenarioTarget} reference`,
        expected,
        ambiguities,
        file,
        questions: [],
        leakNames: names.value,
      },
    };
    return ok(value);
  };

  return { plan, sample, reference };
}
