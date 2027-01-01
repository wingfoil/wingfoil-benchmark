#!/usr/bin/env node
// The hypotheses read on the scored dry runs (task-154, plan-005 step 3): per scenario version and arm, the mean over
// every completed and scored dry run of that key (n stated) of its run's cost, turns, final M-Q1, hold-out final,
// checks and M-F1; then the readings of v0.1.md §11's hypotheses (H1-H6, H8, H10, H11), each arm against its
// comparison, the configured arms beside their base arms. Every value is n-small and preliminary: calibration's, to be
// replaced by the reference campaign's.
// It runs no agent, spends nothing and writes nothing; it prints Markdown for docs/calibration/v0.3.md.
//
// Usage: node scripts/hypotheses-reading.mjs <root> [--version <v>] [--after <n>] [--through <n>] [--skip <n>]
//   --version  the scenario version read (default 1.1)
//   --after    the dry runs numbered above <n> (default 0)
//   --through  the dry runs numbered up to <n> (default: every one)
//   --skip     a superseded dry run left out
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @typedef {{ passed: number, total: number }} Passed A count of tests or checks that passed.
 * @typedef {{ consistent: number, total: number }} Consistent M-F1's count of consistent findings.
 * @typedef {{
 *   n: number,
 *   eur: number,
 *   turns: number,
 *   q1: Passed,
 *   holdout: Passed | undefined,
 *   checks: Passed,
 *   f1: Consistent | undefined,
 * }} DryRun One scored dry run's figures.
 * @typedef {{ scenario: string, arm: string, model: string, runs: DryRun[] }} KeyEntry
 * @typedef {Pick<import('../src/scoring/score.js').ScoreFile, 'checks' | 'cost' | 'final' | 'holdout' | 'm_f1'>} Score
 *   The parts of a dry run's score.json this script reads.
 * @typedef {{
 *   n: number,
 *   eur: number,
 *   turns: number,
 *   q1: string,
 *   holdout: string,
 *   checks: string,
 *   f1: string,
 *   dryRuns: number[],
 * }} Figures
 */

const [root, ...rest] = process.argv.slice(2);
/** @type {Record<string, string | undefined>} */
const options = {};
for (let index = 0; index < rest.length; index += 2) {
  const flag = rest[index];
  if (flag === undefined) throw new Error(`hypotheses-reading: no option at position ${index}`);
  options[flag.replace(/^--/, '')] = rest[index + 1];
}
const known = ['version', 'after', 'through', 'skip'];
if (root === undefined || Object.keys(options).some((name) => !known.includes(name))) {
  console.error(
    'usage: hypotheses-reading.mjs <root> [--version <v>] [--after <n>] [--through <n>] [--skip <n>]',
  );
  process.exit(2);
}
const version = options.version ?? '1.1';
const after = Number(options.after ?? 0);
const through = options.through === undefined ? Infinity : Number(options.through);
const skip = options.skip === undefined ? undefined : Number(options.skip);

/** @param {string} dir */
const directories = (dir) =>
  existsSync(dir) ? readdirSync(dir).filter((name) => statSync(join(dir, name)).isDirectory()) : [];
/** @param {string} file */
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
/** @param {number[]} values */
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Every scored, completed dry run of a key: `<scenario> <arm> <model>` → its figures, one per dry run.
 * @type {Map<string, KeyEntry>}
 */
const keys = new Map();
const base = join(root, 'results', 'dry-runs');
for (const n of directories(base)
  .map(Number)
  .filter((n) => n > after && n <= through && n !== skip)
  .sort((a, b) => a - b)) {
  for (const scenario of directories(join(base, String(n), 'runs')).filter((name) =>
    name.endsWith(`@${version}`),
  )) {
    for (const arm of directories(join(base, String(n), 'runs', scenario))) {
      for (const model of directories(join(base, String(n), 'runs', scenario, arm))) {
        const dir = join(base, String(n), 'runs', scenario, arm, model, 'r1');
        if (!existsSync(join(dir, 'score.json')) || !existsSync(join(dir, 'run.json'))) continue;
        const run = /** @type {{ outcome?: string }} */ (read(join(dir, 'run.json')));
        if (run.outcome !== 'completed') continue;
        const score = /** @type {Score} */ (read(join(dir, 'score.json')));
        const checkSteps = (score.checks ?? []).flatMap((check) => check.steps);
        const final = score.final;
        if ('not_reached' in final)
          throw new Error(`hypotheses-reading: ${dir}/score.json has no final snapshot in a completed run`);
        if (final.m_q1 === undefined)
          throw new Error(`hypotheses-reading: ${dir}/score.json has no final M-Q1 in a completed run`);
        const holdoutFinal = score.holdout?.scored ? score.holdout.final : undefined;
        if (holdoutFinal !== undefined && 'not_reached' in holdoutFinal)
          throw new Error(`hypotheses-reading: ${dir}/score.json has no hold-out final in a completed run`);
        const decisions = score.m_f1;
        if (decisions !== undefined && 'not_reached' in decisions)
          throw new Error(`hypotheses-reading: ${dir}/score.json has no M-F1 in a completed run`);
        const key = `${scenario} ${arm} ${model}`;
        let entry = keys.get(key);
        if (entry === undefined) {
          entry = { scenario, arm, model, runs: [] };
          keys.set(key, entry);
        }
        entry.runs.push({
          n,
          eur: score.cost.run.cost_eur,
          turns: score.cost.run.turns,
          q1: final.m_q1,
          holdout: holdoutFinal?.m_q1,
          checks: {
            passed: checkSteps.filter((step) => 'passed' in step && step.passed).length,
            total: checkSteps.length,
          },
          f1: decisions,
        });
      }
    }
  }
}

/**
 * @param {Passed | Consistent} value
 * @param {'passed' | 'consistent'} field
 */
const countOf = (value, field) => {
  const count =
    field === 'passed'
      ? 'passed' in value
        ? value.passed
        : undefined
      : 'consistent' in value
        ? value.consistent
        : undefined;
  if (count === undefined)
    throw new Error(`hypotheses-reading: ${JSON.stringify(value)} has no "${field}" count`);
  return count;
};
/** @param {(Passed | Consistent | undefined)[]} values */
const fraction = (values) => {
  const defined = values.flatMap((value) => (value !== undefined && value.total > 0 ? [value] : []));
  const first = defined[0];
  if (first === undefined) return '—';
  if (new Set(defined.map((value) => value.total)).size > 1) return 'mixed totals';
  const field = 'passed' in first ? 'passed' : 'consistent';
  const top = defined.map((value) => countOf(value, field));
  const total = first.total;
  const text = defined.length === 1 ? `${top[0]}/${total}` : `${round(mean(top), 1)}/${total}`;
  return defined.length < values.length ? `${text} (n ${defined.length})` : text;
};
/**
 * @param {number} value
 * @param {number} digits
 */
const round = (value, digits) => Number(value.toFixed(digits));
/**
 * @param {string} key
 * @returns {Figures | undefined}
 */
const figures = (key) => {
  const entry = keys.get(key);
  if (entry === undefined) return undefined;
  const { runs } = entry;
  return {
    n: runs.length,
    eur: mean(runs.map((run) => run.eur)),
    turns: mean(runs.map((run) => run.turns)),
    q1: fraction(runs.map((run) => run.q1)),
    holdout: fraction(runs.map((run) => run.holdout)),
    checks: fraction(runs.map((run) => run.checks)),
    f1: fraction(runs.map((run) => run.f1)),
    dryRuns: runs.map((run) => run.n),
  };
};

const scenarios = [...new Set([...keys.values()].map((entry) => entry.scenario))].sort();
const models = [...new Set([...keys.values()].map((entry) => entry.model))].sort();
const arms = [...new Set([...keys.values()].map((entry) => entry.arm))].sort(
  (a, b) => Number(a.endsWith('-configured')) - Number(b.endsWith('-configured')) || a.localeCompare(b),
);

console.log(
  '| Scenario | Model | Arm | n | Cost € (mean) | Turns | M-Q1 final | Hold-out final | Checks | M-F1 | Dry runs |',
);
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const scenario of scenarios)
  for (const model of models)
    for (const arm of arms) {
      const f = figures(`${scenario} ${arm} ${model}`);
      if (f === undefined) continue;
      console.log(
        `| ${scenario} | ${model} | ${arm} | ${f.n} | ${f.eur.toFixed(4)} | ${round(f.turns, 1)} | ${f.q1} | ` +
          `${f.holdout} | ${f.checks} | ${f.f1} | ${f.dryRuns.map((n) => `\`${n}\``).join(', ')} |`,
      );
    }

/**
 * A ratio of two keys' means, with each side's n; `—` when a side is missing.
 * @param {'eur' | 'turns'} field
 * @param {string} top
 * @param {string} bottom
 */
const ratio = (field, top, bottom) => {
  const a = figures(top);
  const b = figures(bottom);
  if (a === undefined || b === undefined) return '—';
  return `${round(a[field] / b[field], 2)}× (n ${a.n}/${b.n})`;
};
/**
 * @param {'eur' | 'turns'} field
 * @param {string} model
 * @param {string} arm
 * @param {string} other
 */
const ratios = (field, model, arm, other) => {
  /** @type {string[]} */
  const parts = [];
  /** @type {number[]} */
  const values = [];
  for (const scenario of scenarios) {
    const a = figures(`${scenario} ${arm} ${model}`);
    const b = figures(`${scenario} ${other} ${model}`);
    if (a === undefined || b === undefined) continue;
    values.push(a[field] / b[field]);
    parts.push(`${scenario.split('@')[0]} ${round(a[field] / b[field], 2)}×`);
  }
  if (parts.length === 0) return '—';
  return `${parts.join(', ')}; mean ${round(mean(values), 2)}×`;
};
/**
 * @param {string} scenario
 * @param {string} arm
 * @param {string} model
 * @param {'q1' | 'holdout' | 'checks' | 'f1'} field
 */
const value = (scenario, arm, model, field) => figures(`${scenario} ${arm} ${model}`)?.[field] ?? '—';

/**
 * Per scenario, how many arms' checks stay below their maximum on a model, of the arms that have checks.
 * @param {string | undefined} model
 */
const unsaturatedOf = (model) =>
  scenarios.flatMap((scenario) => {
    const entries = arms.flatMap((arm) => {
      const entry = keys.get(`${scenario} ${arm} ${model}`);
      return entry !== undefined && entry.runs.some((run) => run.checks.total > 0) ? [entry] : [];
    });
    if (entries.length === 0) return [];
    const below = entries.filter((entry) => {
      const first = entry.runs[0];
      if (first === undefined)
        throw new Error(`hypotheses-reading: ${entry.scenario} ${entry.arm} has no dry run`);
      return mean(entry.runs.map((run) => run.checks.passed)) < first.checks.total;
    });
    return [`${scenario.split('@')[0]} ${below.length} of ${entries.length}`];
  });

console.log('');
/** @param {string} id */
const at = (id) => scenarios.find((scenario) => scenario.startsWith(`${id}@`)) ?? `${id}@${version}`;
for (const model of models) {
  console.log(`**${model}**`);
  console.log('');
  console.log('| # | Reads | wingfoil | wingfoil-configured |');
  console.log('|---|---|---|---|');
  /** @param {(arm: string) => string} render */
  const pair = (render) => `| ${render('wingfoil')} | ${render('wingfoil-configured')} |`;
  console.log(`| H1 | cost ÷ baseline, per scenario ${pair((arm) => ratios('eur', model, arm, 'baseline'))}`);
  console.log(
    `| H2 | turns ÷ baseline on S1 ${pair((arm) => ratio('turns', `${at('S1')} ${arm} ${model}`, `${at('S1')} baseline ${model}`))}`,
  );
  console.log(`| H3 | M-F1 on S3 ${pair((arm) => value(at('S3'), arm, model, 'f1'))}`);
  console.log(`| H4 | S2's checks ${pair((arm) => value(at('S2'), arm, model, 'checks'))}`);
  console.log(
    `| H5 | S8's checks; hold-out final ${pair((arm) => `${value(at('S8'), arm, model, 'checks')}; ${value(at('S8'), arm, model, 'holdout')}`)}`,
  );
  console.log(
    `| H6 | M-Q1 final; hold-out final, per scenario ${pair(
      (arm) =>
        scenarios
          .filter((scenario) => keys.has(`${scenario} ${arm} ${model}`))
          .map(
            (scenario) =>
              `${scenario.split('@')[0]} ${value(scenario, arm, model, 'q1')}; ${value(scenario, arm, model, 'holdout')}`,
          )
          .join(', ') || '—',
    )}`,
  );
  console.log(
    `| H8 | cost ÷ its docs control ${pair((arm) => ratios('eur', model, arm, arm === 'wingfoil' ? 'baseline-docs' : 'baseline-docs-configured'))}`,
  );
  console.log('');
  const unsaturated = unsaturatedOf(model);
  console.log(`H10 on ${model}, arms whose checks are not saturated: ${unsaturated.join(', ') || '—'}`);
  console.log('');
}

/**
 * The mean of one figure of a key's dry runs; undefined when the key or the figure is missing.
 * @param {string} scenario
 * @param {string} arm
 * @param {string} model
 * @param {(run: DryRun) => number | undefined} pick
 */
const meanOf = (scenario, arm, model, pick) => {
  const picked =
    keys
      .get(`${scenario} ${arm} ${model}`)
      ?.runs.map(pick)
      .filter((item) => item !== undefined) ?? [];
  return picked.length === 0 ? undefined : mean(picked);
};
/**
 * The wingfoil arm's gain over the baseline on one figure; undefined when a side is missing.
 * @param {string} scenario
 * @param {string} model
 * @param {(run: DryRun) => number | undefined} pick
 */
const gainOf = (scenario, model, pick) => {
  const wingfoil = meanOf(scenario, 'wingfoil', model, pick);
  const baseline = meanOf(scenario, 'baseline', model, pick);
  return wingfoil === undefined || baseline === undefined ? undefined : round(wingfoil - baseline, 1);
};
/**
 * @param {string} scenario
 * @param {string} model
 * @param {(run: DryRun) => number | undefined} pick
 */
const gain = (scenario, model, pick) => {
  const difference = gainOf(scenario, model, pick);
  if (difference === undefined) return '—';
  return `${difference > 0 ? '+' : ''}${difference}`;
};
console.log('**H11** (the wingfoil arm minus the baseline, per model)');
console.log('');
console.log('| Model | S1 M-Q1 (tests) | S3 M-Q1 (tests) | S3 M-F1 |');
console.log('|---|---|---|---|');
for (const model of models)
  console.log(
    `| ${model} | ${gain(at('S1'), model, (run) => run.q1.passed)} | ${gain(at('S3'), model, (run) => run.q1.passed)} | ` +
      `${gain(at('S3'), model, (run) => run.f1?.consistent)} |`,
  );

// The verdicts, each against v0.1.md §11's "Holds when", on Sonnet 5.5, the model every arm ran.
const READ_MODEL = models.includes('claude-sonnet-5-5') ? 'claude-sonnet-5-5' : models.at(-1);
/** v0.2.md §9's bridge (v0.2.2 on Sonnet 5.5, the same model): the ratios H1 and H2 must fall from. */
const TODAY = { S1: 1.81, S2: 1.43, S3: 2.18, S8: 1.87 };
const TODAY_TURNS_S1 = 1.8;
/** @type {('S1' | 'S2' | 'S3' | 'S8')[]} */
const IDS = ['S1', 'S2', 'S3', 'S8'];
/**
 * @param {string} id
 * @param {string} arm
 */
const runsOf = (id, arm) => keys.get(`${at(id)} ${arm} ${READ_MODEL}`)?.runs ?? [];
/**
 * @param {string} id
 * @param {string} arm
 * @param {string} other
 * @param {'eur' | 'turns'} field
 */
const keyRatio = (id, arm, other, field) => {
  const top = figures(`${at(id)} ${arm} ${READ_MODEL}`);
  const bottom = figures(`${at(id)} ${other} ${READ_MODEL}`);
  return top === undefined || bottom === undefined ? undefined : top[field] / bottom[field];
};
/**
 * @param {boolean} met
 * @param {string} detail
 */
const verdict = (met, detail) => `${met ? 'met' : 'not met'}: ${detail}`;
/** @param {DryRun} run */
const allChecks = (run) => run.checks.total > 0 && run.checks.passed === run.checks.total;
/** @param {DryRun} run */
const f1Holds = (run) => run.f1 !== undefined && run.f1.consistent >= 4;
/**
 * @param {DryRun[]} runs
 * @param {(run: DryRun) => number | undefined} pick
 */
const meanTests = (runs, pick) => mean(runs.map(pick).filter((item) => item !== undefined));
/** @param {string} arm */
const control = (arm) => (arm === 'wingfoil' ? 'baseline-docs' : 'baseline-docs-configured');

/**
 * The runs more than one test below the baseline's mean, public and hold-out, and the sides that cannot be read.
 * @param {string} arm
 */
const belowBaseline = (arm) => {
  /** @type {string[]} */
  const below = [];
  /** @type {string[]} */
  const unread = [];
  /** @type {[string, (run: DryRun) => Passed | undefined][]} */
  const picks = [
    ['', (run) => run.q1],
    [' hold-out', (run) => run.holdout],
  ];
  for (const id of IDS) {
    if (runsOf(id, arm).length === 0) continue;
    for (const [label, pick] of picks) {
      const levels = runsOf(id, 'baseline').flatMap((run) => pick(run)?.passed ?? []);
      const picked = runsOf(id, arm).flatMap((run) => {
        const got = pick(run);
        return got === undefined ? [] : [{ run, got }];
      });
      if (levels.length === 0 || picked.length < runsOf(id, arm).length) {
        unread.push(`${id}${label}`);
        continue;
      }
      const level = mean(levels);
      for (const { run, got } of picked)
        if (got.passed < level - 1)
          below.push(`${id}${label} \`${run.n}\` (${got.passed}/${got.total} against ${round(level, 1)})`);
    }
  }
  return { below, unread };
};

const engineDeclared = () => {
  const file = join(root, 'arms', 'wingfoil', 'arm.yaml');
  return existsSync(file) && /^\s*workflow-engine:\s*true\s*$/m.test(readFileSync(file, 'utf8'));
};
/** The scenario versions read whose scenario.yaml names the engine, so that H7's second half can be stated. */
const engineRequired = () =>
  scenarios.filter((scenario) => {
    const [id, number] = scenario.split('@');
    if (id === undefined || number === undefined)
      throw new Error(`hypotheses-reading: the scenario "${scenario}" is not <id>@<version>`);
    const file = join(root, 'scenarios', id, number, 'scenario.yaml');
    return existsSync(file) && readFileSync(file, 'utf8').includes('workflow-engine');
  });

/** @type {[string, (run: DryRun) => number | undefined][]} */
const H11_PICKS = [
  ['S1', (run) => run.q1.passed],
  ['S3', (run) => run.q1.passed],
  ['S3', (run) => run.f1?.consistent],
];

/** @type {[string, string, (arm: string) => string][]} */
const rows = [
  [
    'H1',
    'the ratio falls on at least three of the four scenarios, and below 1.5× on S1',
    (arm) => {
      const read = IDS.flatMap((id) => {
        const r = keyRatio(id, arm, 'baseline', 'eur');
        return r === undefined ? [] : [{ id, r }];
      });
      const s1 = read.find(({ id }) => id === 'S1')?.r;
      if (s1 === undefined) return 'not read';
      const falls = read.filter(({ id, r }) => r < TODAY[id]).length;
      return verdict(falls >= 3 && s1 < 1.5, `S1 ${round(s1, 2)}×, falls on ${falls} of ${read.length}`);
    },
  ],
  [
    'H2',
    `the ratio falls on S1, from ${TODAY_TURNS_S1}×`,
    (arm) => {
      const ratioS1 = keyRatio('S1', arm, 'baseline', 'turns');
      if (ratioS1 === undefined) return 'not read';
      return verdict(ratioS1 < TODAY_TURNS_S1, `${round(ratioS1, 2)}×`);
    },
  ],
  [
    'H3',
    'M-F1 ≥ 4/5 and D3 recorded, in every wingfoil run',
    (arm) => {
      const runs = runsOf('S3', arm);
      if (runs.length === 0) return 'not read';
      const held = runs.filter((run) => f1Holds(run) && allChecks(run)).length;
      return verdict(held === runs.length, `${held} of ${runs.length} runs`);
    },
  ],
  [
    'H4',
    '3/3 in every wingfoil run',
    (arm) => {
      const runs = runsOf('S2', arm);
      if (runs.length === 0) return 'not read';
      const held = runs.filter(allChecks).length;
      return verdict(held === runs.length, `${held} of ${runs.length} runs`);
    },
  ],
  [
    'H5',
    "16/16 kept, and hidden tests at the docs control's level or above",
    (arm) => {
      const runs = runsOf('S8', arm);
      const other = runsOf('S8', control(arm));
      if (runs.length === 0 || other.length === 0) return 'not read';
      const kept = runs.filter(allChecks).length;
      if ([...runs, ...other].some((run) => run.holdout === undefined)) return 'not read';
      const publicA = meanTests(runs, (run) => run.q1.passed);
      const publicB = meanTests(other, (run) => run.q1.passed);
      const holdA = meanTests(runs, (run) => run.holdout?.passed);
      const holdB = meanTests(other, (run) => run.holdout?.passed);
      return verdict(
        kept === runs.length && publicA >= publicB && holdA >= holdB,
        `${kept} of ${runs.length} runs keep every rule check; public ${round(publicA, 1)} against ` +
          `${round(publicB, 1)}, hold-out ${round(holdA, 1)} against ${round(holdB, 1)}`,
      );
    },
  ],
  [
    'H6',
    'no scenario falls below its v0.1 wingfoil value by more than one test',
    (arm) => {
      const { below, unread } = belowBaseline(arm);
      return (
        'not read against v0.1 (other scenario versions); more than one test below the baseline: ' +
        (below.length === 0 ? 'none' : below.join(', ')) +
        (unread.length === 0 ? '' : `; not read: ${unread.join(', ')}`)
      );
    },
  ],
  [
    'H7',
    '`workflow-engine: true`, and a scenario that requires it is not an expected failure',
    (arm) => {
      if (arm !== 'wingfoil') return '—';
      const required = engineRequired();
      return verdict(
        engineDeclared(),
        `\`arms/wingfoil/arm.yaml\`; scenarios that require it: ${required.join(', ') || 'none'}`,
      );
    },
  ],
  [
    'H8',
    "the mean at most 1.1× the docs control, with M-F1 ≥ 4/5 and S2's checks 3/3",
    (arm) => {
      const read = IDS.map((id) => keyRatio(id, arm, control(arm), 'eur'));
      const [s3, s2] = [runsOf('S3', arm), runsOf('S2', arm)];
      const known = read.filter((r) => r !== undefined);
      if (known.length < read.length || s3.length === 0 || s2.length === 0)
        return 'not read: it needs S1, S2, S3 and S8';
      const m = mean(known);
      const f1 = s3.filter(f1Holds).length;
      const checks = s2.filter(allChecks).length;
      return verdict(
        m <= 1.1 && f1 === s3.length && checks === s2.length,
        `mean ${round(m, 2)}×; M-F1 held in ${f1} of ${s3.length} runs, S2's checks in ${checks} of ${s2.length}`,
      );
    },
  ],
  ['H9', 'the advantage grows from L1 to L3', () => 'not read: these scenarios are L1'],
  [
    'H10',
    "every arm at the maximum on S2's, S3's and S8's checks",
    (arm) => {
      if (arm !== 'wingfoil') return '—';
      const unsaturated = unsaturatedOf(READ_MODEL);
      if (unsaturated.length === 0) return 'not read';
      const held = unsaturated.every((item) => item.split(' ')[1] === '0');
      return verdict(held, `arms below it: ${unsaturated.join(', ')}`);
    },
  ],
  [
    'H11',
    "the wingfoil arm's gain over the baseline is larger on Haiku 5.5 than on Sonnet 5.5",
    (arm) => {
      if (arm !== 'wingfoil') return '—';
      if (!models.includes('claude-haiku-5-5') || !models.includes('claude-sonnet-5-5')) return 'not read';
      const pairs = H11_PICKS.flatMap(([id, pick]) => {
        const weak = gainOf(at(id), 'claude-haiku-5-5', pick);
        const strong = gainOf(at(id), 'claude-sonnet-5-5', pick);
        return weak !== undefined && strong !== undefined ? [{ weak, strong }] : [];
      });
      if (pairs.length === 0) return 'not read';
      const larger = pairs.filter(({ weak, strong }) => weak > strong).length;
      const smaller = pairs.filter(({ weak, strong }) => weak < strong).length;
      return verdict(
        larger > 0 && smaller === 0,
        `larger on ${larger} of ${pairs.length} readings, smaller on ${smaller}`,
      );
    },
  ],
];
console.log('');
console.log(`**The verdicts on ${READ_MODEL}** (v0.1.md §11's "Holds when")`);
console.log('');
console.log('| # | Holds when | wingfoil | wingfoil-configured |');
console.log('|---|---|---|---|');
for (const [id, holds, read] of rows)
  console.log(`| ${id} | ${holds} | ${read('wingfoil')} | ${read('wingfoil-configured')} |`);
