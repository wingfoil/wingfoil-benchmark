import { relative } from 'node:path';

import { codexFileSecrets } from '../agents/index.js';
import { missingCapabilities } from '../arms/index.js';
import { listPresets } from '../campaign/index.js';
import { codexMcpIssues, codexScopeIssues } from './codex-scope.js';
import { effortRefusal, fail, gitCli, missingEffort, ok, reasonOf, systemProcess } from '../core/index.js';
import type { CampaignFile, Result } from '../core/index.js';
import { campaignSpendingEur } from '../results/index.js';
import {
  checkCampaign,
  checkMachine,
  checkResume,
  desktopNotice,
  estimateCampaign,
  formatEstimate,
  guardFigure,
  realProbes,
  runCampaign,
  runsLeftToResume,
  totalLine,
} from '../runner/index.js';
import type { CheckedCampaign, Estimate } from '../runner/index.js';

import { appendLedgerLines, campaignGate } from './campaign-gates.js';
import { compareCommand } from './compare.js';
import { configureCommand } from './configure.js';
import { dryRunCommand } from './dry-run.js';
import {
  campaignRequirements,
  FAKE_SCRIPT_VARIABLE,
  formatRequirement,
  HOLDOUT_VARIABLE,
  refusalOf,
  variableValue,
} from './preflight.js';
import { parseScenarioArguments, validateScenario } from './scenario.js';
import { judgeCommand } from './judge.js';
import type { JudgePlan } from './judge.js';
import type { SamplePlan } from './judge-sample.js';
import { realJudgeClients } from './judge-credentials.js';
import { judgeReaders } from './judge-readers.js';
import { judgeGateIssues } from './judge-gate.js';
import { scoreCommand } from './score.js';
import { findingCommand } from './finding.js';
import { imagesCommand } from './images.js';
import { runCommand } from './show.js';
import { siteCommand } from './site.js';
import { costComponentsCommand } from './cost-components.js';
import { transcriptsCommand } from './transcripts.js';
import {
  checkSpending,
  count,
  EXIT,
  portsFor,
  reviewerFor,
  report,
  SPENDING_FLAG,
  USAGE,
  withInterrupt,
} from './shared.js';
import type { Io, Ports } from './shared.js';

export { agentCredential, EXIT } from './shared.js';
export type { Io, Ports } from './shared.js';

const HELP_FLAGS = ['--help', '-h'];

/**
 * Run the `bench` command line `argv` (without the executable) and return its exit code. `root` is the
 * repository a command that names a scenario reads `scenarios/` from: the working directory.
 */
export async function main(
  argv: readonly string[],
  io: Io,
  ports?: Ports,
  root: string = process.cwd(),
): Promise<number> {
  if (argv.length === 1 && HELP_FLAGS.includes(argv[0] as string)) {
    io.stdout(USAGE);
    return EXIT.ok;
  }
  if (argv[0] === 'scenario' && argv[1] === 'dry-run') return dryRunCommand(argv.slice(2), io, ports, root);
  if (argv[0] === 'scenario' && argv[1] === 'configure')
    return configureCommand(argv.slice(2), io, ports, root);
  if (argv[0] === 'campaign' && argv[1] === 'compare') return compareCommand(argv.slice(2), io, root);
  if (argv[0] === 'campaign' && argv[1] === 'presets') return presetsCommand(argv.slice(2), io, root);
  if (argv[0] === 'scenario') return scenarioCommand(argv.slice(1), io, root);
  if (argv[0] === 'score') return scoreCommand(argv.slice(1), io, ports, root);
  if (argv[0] === 'judge') {
    // The default readers read the stored execution and the default clients call the vendors (task-217); a port given
    // replaces one (a test injects only the clients).
    const readers = judgeReaders(root, ports?.git ?? gitCli(systemProcess));
    const real = (plan: Pick<JudgePlan | SamplePlan, 'judge' | 'usdToEur'>) =>
      realJudgeClients(plan.judge, plan.usdToEur);
    return judgeCommand(
      argv.slice(1),
      io,
      { ...readers, clients: real, sampleClients: real, ...ports?.judge },
      root,
    );
  }
  if (argv[0] === 'run') return runCommand(argv.slice(1), io, root);
  if (argv[0] === 'finding') return findingCommand(argv.slice(1), io, root);
  if (argv[0] === 'site') return siteCommand(argv.slice(1), io, root, ports?.publish);
  if (argv[0] === 'transcripts') return transcriptsCommand(argv.slice(1), io, root);
  if (argv[0] === 'cost-components') return costComponentsCommand(argv.slice(1), io, root);
  if (argv[0] === 'images') return imagesCommand(argv.slice(1), io, ports?.images);
  const [noun, verb, file, ...extra] = argv;
  // The flags belong to `run`: accepting them on `validate` would say they mean something there.
  const flags = verb === 'run' ? runFlags(extra) : extra.length === 0 ? {} : undefined;
  if (noun !== 'campaign' || !isFileArgument(file) || flags === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  if (verb === 'validate') return validateCampaign(file, io);
  if (verb === 'estimate') return estimateCommand(file, io);
  if (verb === 'run')
    return runCampaignCommand(
      file,
      io,
      ports,
      flags.allowSpending === true,
      flags.resume,
      flags.dryRun === true,
    );
  io.stderr(USAGE);
  return EXIT.usage;
}

/** `bench scenario validate` (REQ-CLI-04); `dry-run` is dispatched before it reaches here. */
function scenarioCommand(argv: readonly string[], io: Io, root: string): number {
  const [verb, ...rest] = argv;
  const args = verb === 'validate' ? parseScenarioArguments(rest) : undefined;
  if (args === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  const result = validateScenario(args, root);
  if (!result.ok) return report(result.issues, io);
  io.stdout(`${result.line}\n`);
  return EXIT.ok;
}

/** An execution a resume names: `<campaign-id>/<n>`, as `score` names one (REQ-CLI-03 as amended). */
const EXECUTION_TARGET = /^[0-9a-f]{12}\/[1-9]\d*$/;

/**
 * `run`'s flags (REQ-CLI-03 as amended, task-080): {@link SPENDING_FLAG} and `--resume <campaign-id>/<n>`, each at
 * most once, in any order; undefined for anything else.
 */
function runFlags(
  argv: readonly string[],
): { allowSpending?: true; resume?: string; dryRun?: true } | undefined {
  let allowSpending: true | undefined;
  let dryRun: true | undefined;
  let resume: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === SPENDING_FLAG && allowSpending === undefined) allowSpending = true;
    else if (argument === '--dry-run' && dryRun === undefined) dryRun = true;
    else if (
      argument === '--resume' &&
      resume === undefined &&
      EXECUTION_TARGET.test(argv[index + 1] ?? '')
    ) {
      resume = argv[index + 1];
      index += 1;
    } else return undefined;
  }
  return {
    ...(allowSpending === undefined ? {} : { allowSpending }),
    ...(resume === undefined ? {} : { resume }),
    ...(dryRun === undefined ? {} : { dryRun }),
  };
}

/** A file argument: present, not empty, and not an option. */
function isFileArgument(file: string | undefined): file is string {
  return file !== undefined && file !== '' && !file.startsWith('-');
}

/** The arms read from history (REQ-FMT-01 as amended in 1.33), one line each, naming the commit. */
function armsFromHistory(arms: readonly { name: string; from?: { commit: string } }[]): string[] {
  return arms.flatMap((arm) =>
    arm.from === undefined
      ? []
      : [
          `arm ${arm.name}: read from commit ${arm.from.commit.slice(0, 12)}, which holds its pinned digest\n`,
        ],
  );
}

/** REQ-CLI-13: `bench campaign presets`, each preset of `campaigns/presets/` with what it measures (dl-022). */
function presetsCommand(argv: readonly string[], io: Io, root: string): number {
  if (argv.length > 0) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  const { presets, issues } = listPresets(root);
  for (const preset of presets) io.stdout(`${preset.name}: ${preset.description}\n`);
  return issues.length > 0 ? report(issues, io) : EXIT.ok;
}

/**
 * What a campaign command reads of a full hold-out version (REQ-CLI-10 as amended in 1.70), from
 * {@link HOLDOUT_VARIABLE}: `card` for `campaign validate` and `campaign estimate`, which open nothing under it;
 * `inputs` for `campaign run`. Without the variable such a version is refused, naming it.
 */
function holdoutFor(read: 'card' | 'inputs'): { holdout?: string; read: 'card' | 'inputs' } {
  const path = variableValue(HOLDOUT_VARIABLE);
  return path === undefined ? { read } : { holdout: path, read };
}

/** REQ-CLI-01: `bench campaign validate <file>`. */
function validateCampaign(file: string, io: Io): number {
  const result = checkCampaign(file, holdoutFor('card'));
  if (!result.ok) return report(result.issues, io);
  // The card alone loads without the hold-out path (the card-only commands), but a campaign that runs a full hold-out
  // version is refused without it, naming the version (REQ-CLI-10 as amended in 1.70).
  if (variableValue(HOLDOUT_VARIABLE) === undefined) {
    const full = result.value.scenarios.filter((scenario) => scenario.holdout === 'full');
    if (full.length > 0) {
      return report(
        full.map((scenario) => ({
          path: HOLDOUT_VARIABLE,
          message: `is not set: ${scenario.id}@${scenario.version} is held out in full and the campaign runs it`,
        })),
        io,
      );
    }
  }
  const { id, spec } = result.value.campaign;
  // The judge version must be calibrated, with the pinned models, for each scenario that has items to judge (REQ-SCO-22).
  const ungated = judgeGateIssues(spec.judge, result.value.scenarios, result.value.campaign.repoRoot);
  if (ungated.length > 0) return report(ungated, io);
  io.stdout(
    `campaign ${id} is valid (${count(spec.scenarios.length, 'scenario')}, ${count(spec.arms.length, 'arm')})\n`,
  );
  for (const line of armsFromHistory(result.value.arms)) io.stdout(line);
  // What will run, before anything is spent (REQ-CLI-01 as amended in 1.34): the campaign its preset resolves to.
  const { extended } = result.value.campaign;
  if (extended !== undefined) io.stdout(`resolved from ${extended.preset}:\n${extended.yaml}`);
  // Every run that will be an expected failure (F3.6), before anything is spent: it runs, and is marked.
  for (const scenario of result.value.scenarios) {
    for (const arm of result.value.arms) {
      const missing = missingCapabilities(scenario, arm);
      if (missing.length > 0) {
        io.stdout(
          `expected failure: ${scenario.id}@${scenario.version} in ${arm.name} (missing ${missing.join(', ')})\n`,
        );
      }
    }
  }
  // What the runs need from this machine (bug-014): listed, not refused — the file is valid whatever the
  // environment of the machine that validates it, and `run` refuses what is missing.
  for (const requirement of campaignRequirements(result.value, result.value.campaign.repoRoot))
    io.stdout(`${formatRequirement(requirement)}\n`);
  // The effort a real agent runs each model at (dl-015): listed beside the environment, refused by `run`.
  const pins = result.value.campaign.spec;
  if (pins.agent.name !== 'fake') {
    for (const model of campaignModels(pins)) {
      const level = pins.agent.effort?.[model];
      io.stdout(
        `requires agent.effort.${model} (the effort a real agent runs it at, for run): ${level ?? 'missing'}\n`,
      );
    }
  }
  return EXIT.ok;
}

/** How every refusal of the budget guard begins. */
const NOT_STARTED = 'not started: ';

/** An amount in EUR as the guard prints it. */
function eur(value: number): string {
  return `${value.toFixed(4)} EUR`;
}

/**
 * REQ-CLI-02: `bench campaign estimate <file>` (F1.2). The campaign's cost from its scenarios' dry
 * runs, one line per scenario version, arm and model, then the total; it reads files only, and
 * starts no container and no session.
 */
function estimateCommand(file: string, io: Io): number {
  const checked = checkCampaign(file, holdoutFor('card'));
  if (!checked.ok) return report(checked.issues, io);
  const estimate = estimateCampaign(checked.value);
  if (!estimate.ok) return report(estimate.issues, io);
  io.stdout(
    formatEstimate(estimate.value, checked.value.campaign.repoRoot)
      .map((line) => `${line}\n`)
      .join(''),
  );
  // The figure the budget guard would compare (REQ-CLI-02 as amended): every execution's spending, plus the estimate.
  const guard = budgetGuard(checked.value, estimate.value);
  if (!guard.ok) return report(guard.issues, io);
  io.stdout(guard.value.lines.map((line) => `${line}\n`).join(''));
  return EXIT.ok;
}

/**
 * The budget guard's figure for a campaign (REQ-CLI-02 and REQ-CLI-03 as amended, task-081): what every execution of
 * the campaign spent plus the high estimate of what is left, and the lines that say so.
 */
function budgetGuard(
  checked: CheckedCampaign,
  estimate: Estimate,
): Result<{ readonly eur: number; readonly text: string; readonly lines: readonly string[] }> {
  const { resultsRoot, id, spec } = checked.campaign;
  let spent: number;
  try {
    spent = campaignSpendingEur(resultsRoot, id, spec.currency.usd_to_eur);
  } catch (error) {
    return fail([{ path: 'campaign', message: reasonOf(error) }]);
  }
  const figure = guardFigure(spent, estimate);
  const { warn_eur, ceiling_eur } = spec.budget;
  return ok({
    ...figure,
    lines: [
      ...(spent > 0 ? [`spent by earlier executions: ${eur(spent)}`] : []),
      `budget guard: ${figure.text} (warn ${warn_eur} EUR, ceiling ${ceiling_eur} EUR)`,
    ],
  });
}

/**
 * REQ-CLI-03: `bench campaign run <file>` executes the campaign, one session per step (F2.2). Before
 * anything is built: first the preflight (bug-014, task-060), every variable the runs need, so that a missing
 * credential or clone is refused before the ceiling and the spending flag; then the budget guard (F1.3, task-023
 * Design): no estimate or an estimate above
 * `ceiling_eur` refuses, with no override; then a real agent only with {@link SPENDING_FLAG}; then above
 * `warn_eur` the maintainer confirms on a terminal. It prints its estimate before and its cost after
 * (REQ-NFR-06).
 */
async function runCampaignCommand(
  file: string,
  io: Io,
  ports?: Ports,
  allowSpending = false,
  resumeTarget?: string,
  dryRun = false,
): Promise<number> {
  const checked = checkCampaign(file, holdoutFor('inputs'));
  if (!checked.ok) return report(checked.issues, io);
  // The approver's gates first (task-166): the campaign's element, past its spending gate. A dry run checks the same.
  const gate = campaignGate(checked.value.campaign.repoRoot, checked.value.campaign.file);
  if (gate.element === undefined) return report(gate.issues, io);
  const { element } = gate;
  for (const line of armsFromHistory(checked.value.arms)) io.stdout(line);
  // A resume that could mix results is refused first, by its reason (REQ-RUN-19, task-080).
  const resume = resumeTarget === undefined ? undefined : checkResume(checked.value, resumeTarget);
  if (resume !== undefined && !resume.ok) return report(resume.issues, io);
  // The machine, as the campaign states what it needs (dl-037 F): a campaign never starts on one that cannot hold it,
  // and `--dry-run` prints the same checks.
  const machine = checkMachine(
    checked.value.campaign.spec.machine,
    ports?.machineProbes ?? realProbes,
    checked.value.campaign.resultsRoot,
  );
  const machineIssues = machine
    .filter((check) => !check.ok)
    .map((check) => ({ path: 'campaign', message: `${NOT_STARTED}${check.line}` }));
  if (dryRun) {
    io.stdout(
      `dry run: the gates pass (${element.id} is ${element.status}); nothing was started or written\n`,
    );
    for (const check of machine) io.stdout(`${check.line}\n`);
    return machineIssues.length > 0 ? report(machineIssues, io) : EXIT.ok;
  }
  if (machineIssues.length > 0) return report(machineIssues, io);

  // What the runs need from this machine, all at once and before the estimate (bug-014): a campaign never gets as far
  // as its estimate to stop on a variable nobody declared. A missing variable is always refused; a path that names
  // the wrong thing only with the real ports, since injected ones use no path of this machine (and need no script).
  const unmet = campaignRequirements(checked.value, checked.value.campaign.repoRoot).filter(
    (r) =>
      r.neededBy === 'run' &&
      (r.state === 'missing' || (r.state === 'invalid' && ports === undefined)) &&
      !(ports !== undefined && r.variable === FAKE_SCRIPT_VARIABLE),
  );
  if (unmet.length > 0) return report(unmet.map(refusalOf), io);

  const spec = checked.value.campaign.spec;
  // dl-024: a Codex session only within its credential's scope, refused before anything else is priced.
  const outOfScope = codexScopeIssues(
    {
      agent: spec.agent.name,
      campaign: relative(checked.value.campaign.repoRoot, checked.value.campaign.file).split('\\').join('/'),
      arms: spec.arms,
      models: campaignModels(spec),
      ...(checked.value.campaign.extended === undefined
        ? {}
        : { preset: checked.value.campaign.extended.preset }),
    },
    (io.now ?? Date.now)(),
  );
  if (outOfScope.length > 0) return report(outOfScope, io);
  // An arm's MCP server Codex could not be given is refused before the run, not by every run (task-105).
  const mcpIssues = codexMcpIssues(spec.agent.name, checked.value.arms, checked.value.campaign.repoRoot);
  if (mcpIssues.length > 0) return report(mcpIssues, io);
  // dl-015: a real agent runs every model at a pinned effort, refused here before the estimate.
  const unpinned = missingEffort(spec.agent, campaignModels(spec));
  if (unpinned.length > 0)
    return report(
      unpinned.map((m) => effortRefusal(m, spec.agent.name)),
      io,
    );
  const rate = spec.currency.usd_to_eur;
  // What it expects to spend, before anything is built (REQ-NFR-06), and the budget guard's first two
  // refusals (F1.3, task-023): a campaign whose cost is unknown, and one above its ceiling, never start.
  // A resume prices what it has left to run only (REQ-CLI-03 as amended, task-081), read from its records.
  let left: Map<string, number> | undefined;
  try {
    left = resume === undefined ? undefined : runsLeftToResume(checked.value, resume.value);
  } catch (error) {
    return report([{ path: 'campaign', message: NOT_STARTED + reasonOf(error) }], io);
  }
  const estimate = estimateCampaign(checked.value, left);
  if (!estimate.ok) {
    io.stdout(`estimate: not available, ${count(estimate.issues.length, 'dry run')} missing\n`);
    return report(
      [...estimate.issues, { path: 'campaign', message: NOT_STARTED + 'its cost cannot be estimated' }],
      io,
    );
  }
  const formatted = formatEstimate(estimate.value, checked.value.campaign.repoRoot);
  io.stdout(`${formatted[formatted.length - 1] ?? ''}\n`);
  // The budget guard's figure (REQ-CLI-03 as amended, task-081): every execution's spending plus the high estimate.
  const guard = budgetGuard(checked.value, estimate.value);
  if (!guard.ok)
    return report(
      guard.issues.map((issue) => ({ ...issue, message: NOT_STARTED + issue.message })),
      io,
    );
  io.stdout(guard.value.lines.map((line) => `${line}\n`).join(''));
  const { warn_eur, ceiling_eur } = spec.budget;
  if (guard.value.eur > ceiling_eur) {
    // No option is read here, and none exists: the ceiling is the campaign file's (acceptance decision 2).
    return report(
      [
        {
          path: 'campaign',
          message:
            `${NOT_STARTED}the budget guard, ${guard.value.text}, is above the ceiling, ${ceiling_eur} EUR. No ` +
            "option overrides it: lower the campaign's cost, or raise ceiling_eur, which makes a new campaign",
        },
      ],
      io,
    );
  }

  const spending = checkSpending(spec, {
    allowSpending,
    // A campaign with a WingFoil harness needs the clone it is built from, before anything is built.
    builds: Object.values(spec.harnesses).map((harness) => harness.tool),
    refusal: {
      path: 'campaign',
      message:
        `agent '${spec.agent.name}' spends real money, up to ${spec.budget.ceiling_eur} EUR; ` +
        `pass ${SPENDING_FLAG} to run it`,
    },
  });
  if (!spending.ok) return report(spending.issues, io);
  const { credential, credentialFile, secrets, harnessSources } = spending.value;

  const resolved = ports ? { ok: true as const, value: ports } : portsFor(spec, credential, credentialFile);
  if (!resolved.ok) return report(resolved.issues, io);
  // The review loop's reviewer, its credential its own (REQ-RUN-21, task-149).
  const reviewer = reviewerFor(spec.review_loop, spec, { allowSpending, ports });
  if (!reviewer.ok) return report(reviewer.issues, io);

  // The warning, last, so that nobody confirms what a missing credential would stop a second later.
  if (guard.value.eur > warn_eur) {
    io.stderr(
      `campaign: the budget guard, ${guard.value.text}, is above the warning threshold, ${warn_eur} EUR\n`,
    );
    if (io.ask === undefined) {
      return report(
        [
          {
            path: 'campaign',
            message: `${NOT_STARTED}a campaign above its warning threshold is confirmed on a terminal`,
          },
        ],
        io,
      );
    }
    const answer = (await io.ask('Start the campaign? [y/N] ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes')
      return report([{ path: 'campaign', message: `${NOT_STARTED}not confirmed` }], io);
  }

  let summary;
  try {
    // The maintainer's interrupt stops it cleanly (REQ-RUN-19, task-079).
    summary = await withInterrupt(io, (signal) =>
      runCampaign(
        checked.value,
        {
          ...resolved.value,
          ...(harnessSources === undefined ? {} : { harnessSources }),
          log: (line) => io.stdout(`${line}\n`),
          logError: (line) => io.stderr(`${line}\n`),
          notify:
            ports?.notify ?? ((text) => desktopNotice(text, undefined, (line) => io.stdout(`${line}\n`))),
          // The credential reaches the container here and nowhere else (REQ-RUN-15, REQ-NFR-01), and
          // the values to scrub are named rather than taken from the whole environment.
          ...(credential === undefined
            ? {}
            : { containerEnv: credential, secrets: Object.values(credential) }),
          // Codex's credential is a file the runner mounts (dl-019); its values are scrubbed all the same.
          ...(credentialFile === undefined
            ? {}
            : {
                credentialFile,
                secrets: secrets ?? [],
                refreshSecrets: () => codexFileSecrets(credentialFile),
              }),
          ...(reviewer.value === undefined ? {} : { reviewer: reviewer.value }),
          signal,
        },
        resume === undefined ? {} : { resume: resume.value },
      ),
    );
  } catch (error) {
    // The campaign could not start at all: no Docker daemon, no results directory, no image.
    return report([{ path: 'campaign', message: reasonOf(error) }], io);
  }
  // Every finished run's line, whatever the agent, in the release's ledger (task-166).
  const ledger = appendLedgerLines(
    checked.value.campaign.repoRoot,
    element,
    `${checked.value.campaign.id}/${summary.execution}`,
    ceiling_eur,
  );
  if (ledger.error !== undefined) io.stderr(`campaign: ${ledger.error}\n`);
  else io.stdout(`ledger: ${count(ledger.written, 'line')} written\n`);
  const ended = (outcome: string) => summary.runs.filter((run) => run.outcome === outcome).length;
  // The runs that stopped at a cap, at the quota or by an interrupt, after the usual two counts (task-024, task-079).
  const stopped = (['cap reached', 'quota exhausted', 'interrupted'] as const)
    .filter((outcome) => ended(outcome) > 0)
    .map((outcome) => `, ${ended(outcome)} ${outcome}`)
    .join('');
  io.stdout(`${count(ended('completed'), 'run')} completed, ${ended('failed')} failed${stopped}\n`);
  if (summary.outcome !== 'completed') io.stdout(`campaign ended: ${summary.outcome}\n`);
  // What it spent, once it ended (REQ-NFR-06): every step of every run, as the agent reported it.
  const spent = summary.runs
    .flatMap((run) => run.steps)
    .reduce((total, step) => total + step.usage.costUsd, 0);
  io.stdout(`${totalLine(spent, rate, 'cost')}\n`);
  // The review loops' cost, apart from the steps' (REQ-RUN-09 as amended in 1.58): in EUR, as each loop records it.
  const loops = summary.runs.flatMap((run) =>
    run.loop === undefined || run.loop.outcome === 'no loop' ? [] : [run.loop],
  );
  if (loops.length > 0) {
    const eur = loops.reduce((total, loop) => total + loop.costEur, 0);
    io.stdout(`review loops: ${count(loops.length, 'loop')}, ${eur.toFixed(4)} EUR\n`);
  }
  // A run without its ledger line is a failure too: nothing may leave a run unrecorded and still exit 0 (task-166).
  return summary.completed && ledger.error === undefined ? EXIT.ok : EXIT.failure;
}

/** The real ports for a checked campaign: {@link portsFor} its pins. */
export function realPorts(
  campaign: CheckedCampaign,
  credential?: Readonly<Record<string, string>>,
): Result<Ports> {
  return portsFor(campaign.campaign.spec, credential);
}

/** The campaign's models: the default, then each slice's, once each. */
function campaignModels(spec: CampaignFile): string[] {
  return [...new Set([spec.models.default, ...(spec.models.slices ?? []).map((slice) => slice.model)])];
}
