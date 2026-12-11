import { join, relative } from 'node:path';
import { armDigest } from '../arms/index.js';

import { effortRefusal, missingEffort, reasonOf } from '../core/index.js';
import { findDryRun, harnessKey } from '../results/index.js';
import { checkDryRun, runDryRun } from '../runner/index.js';
import type { DryRunRequest } from '../runner/index.js';

import { configuredHoldout, HOLDOUT_OPTION, parseScenarioRef } from './scenario.js';
import { codexMcpIssues, codexScopeIssues } from './codex-scope.js';
import {
  checkSpending,
  EXIT,
  portsFor,
  reviewerFor,
  report,
  SPENDING_FLAG,
  spendingOptions,
  USAGE,
  withInterrupt,
} from './shared.js';
import type { Io, Ports } from './shared.js';

/** `bench scenario dry-run`'s arguments (REQ-CLI-05). */
export interface DryRunArguments extends DryRunRequest {
  readonly allowSpending: boolean;
}

/** The options that take a value, and the flag. */
const ARM_OPTION = '--arm';
const MODEL_OPTION = '--model';
/** Another profile than `scenarios/dry-run.yaml` (REQ-CLI-05 as amended in 1.32): a spike's own pins. */
const PROFILE_OPTION = '--profile';

/**
 * `<id>@<version> --arm <arm> [--model <id>] [--profile <file>] [--holdout <path>] [--allow-spending]`, the options in
 * any order, each at
 * most once; `undefined` for anything else. `--arm` is required.
 */
export function parseDryRunArguments(args: readonly string[]): DryRunArguments | undefined {
  const [ref, ...rest] = args;
  const reference = parseScenarioRef(ref);
  if (reference === undefined) return undefined;
  const values = new Map<string, string>();
  let allowSpending = false;
  for (let index = 0; index < rest.length; index += 1) {
    const option = rest[index] as string;
    if (option === SPENDING_FLAG && !allowSpending) {
      allowSpending = true;
      continue;
    }
    const value = rest[index + 1];
    if (![ARM_OPTION, MODEL_OPTION, PROFILE_OPTION, HOLDOUT_OPTION].includes(option) || values.has(option))
      return undefined;
    if (value === undefined || value === '' || value.startsWith('-')) return undefined;
    values.set(option, value);
    index += 1;
  }
  const arm = values.get(ARM_OPTION);
  if (arm === undefined) return undefined;
  const model = values.get(MODEL_OPTION);
  const profile = values.get(PROFILE_OPTION);
  const holdout = values.get(HOLDOUT_OPTION);
  return {
    ...reference,
    arm,
    ...(model === undefined ? {} : { model }),
    ...(profile === undefined ? {} : { profile }),
    ...(holdout === undefined ? {} : { holdout }),
    allowSpending,
  };
}

/**
 * REQ-CLI-05: `bench scenario dry-run`, as {@link USAGE} writes it (F3.3); `--holdout` for a version held out in full
 * (REQ-CLI-05 as amended in 1.70). Checks the dry run and whatever spending it needs before anything is built, prints what it
 * expects to spend, runs it, and prints what it spent (REQ-NFR-06). Exit 0 when the run completed.
 */
export async function dryRunCommand(
  argv: readonly string[],
  io: Io,
  ports: Ports | undefined,
  root: string,
): Promise<number> {
  const args = parseDryRunArguments(argv);
  if (args === undefined) {
    io.stderr(USAGE);
    return EXIT.usage;
  }
  // The hold-out (REQ-CLI-05 as amended in 1.70): the option, or else the variable, as `scenario validate` reads it.
  const holdout = configuredHoldout(args);
  const checked = checkDryRun({ ...args, ...(holdout === undefined ? {} : { holdout: holdout.path }) }, root);
  if (!checked.ok) return report(checked.issues, io);
  const { profile, scenario, arm, arms, model } = checked.value;

  // dl-024: a Codex session only within its credential's scope, refused first.
  const outOfScope = codexScopeIssues(
    {
      agent: profile.agent.name,
      dryRunArm: arm.name,
      profile: relative(root, checked.value.profileFile),
      model,
    },
    (io.now ?? Date.now)(),
  );
  if (outOfScope.length > 0) return report(outOfScope, io);
  // An arm's MCP server Codex could not be given is refused before the dry run (task-105).
  const mcpIssues = codexMcpIssues(profile.agent.name, [arm], root);
  if (mcpIssues.length > 0) return report(mcpIssues, io);

  // dl-015: a real agent's dry run runs its model at the profile's pinned effort; refused first, as `campaign run` does.
  const unpinned = missingEffort(profile.agent, [model]);
  if (unpinned.length > 0)
    return report(
      unpinned.map((m) => effortRefusal(m, profile.agent.name)),
      io,
    );

  // The review loop's sessions are capped apart from the run's cost (REQ-RUN-08 as amended in 1.58): its worst case,
  // every round's reviewer and every fixer but the last round's (no fix follows it) at their cost cap, is said beside
  // the run's (task-151's review), rounded to the cent.
  const loopBound =
    profile.review_loop === undefined
      ? undefined
      : Number(
          ((2 * profile.review_loop.max_rounds - 1) * profile.review_loop.caps.session_cost_eur).toFixed(2),
        );
  const loopBoundText =
    loopBound === undefined
      ? ''
      : `, and its review loop's up to ${loopBound} EUR (${profile.review_loop?.max_rounds} rounds)`;
  const spending = checkSpending(profile, {
    allowSpending: args.allowSpending,
    builds: checked.value.arms.flatMap((loaded) => (loaded.requires === undefined ? [] : [loaded.requires])),
    refusal: {
      path: 'dry run',
      message:
        `agent '${profile.agent.name}' spends real money, up to the run's cap of ` +
        `${profile.caps.run_cost_eur} EUR${loopBoundText}; pass ${SPENDING_FLAG} to run it`,
    },
  });
  if (!spending.ok) return report(spending.issues, io);
  const { credential, credentialFile } = spending.value;
  const resolved = ports
    ? { ok: true as const, value: ports }
    : portsFor(profile, credential, credentialFile);
  if (!resolved.ok) return report(resolved.issues, io);
  // The review loop's reviewer, its credential its own (REQ-CLI-05 as amended in 1.58, task-149).
  const reviewer = reviewerFor(profile.review_loop, profile, { allowSpending: args.allowSpending, ports });
  if (!reviewer.ok) return report(reviewer.issues, io);

  // What it expects to spend, before anything is built (REQ-NFR-06).
  const rate = profile.currency.usd_to_eur;
  const what = `${scenario.id}@${scenario.version} in ${arm.name} on ${model}`;
  const {
    record: latest,
    skipped,
    newerSkipped,
  } = findDryRun(join(root, 'results'), {
    id: scenario.id,
    version: scenario.version,
    hash: scenario.hash,
    arm: arm.name,
    model,
    ...(profile.agent.effort?.[model] === undefined ? {} : { effort: profile.agent.effort[model] }),
    // The estimate's key (bug-024): a dry run of another version of the arm, or of another harness pin, is another
    // measure. The digest is that of the arm that runs, read from history when the profile pins it (task-095); unlike
    // a campaign without `arm_digests`, the dry run always knows it, and quotes only a dry run of that arm.
    armDigest: armDigest(arm.from?.root ?? root, arm.name),
    ...harnessKey(profile.harnesses, arms, arm.name),
    agent: { name: profile.agent.name, version: profile.agent.version },
    pinnedBy: 'the profile',
  });
  // Why the latest dry run did not count, when one did not (bug-033): the estimate says it, and so does the dry run.
  const none = skipped === undefined ? 'no dry run yet' : `no dry run counts (${skipped})`;
  const counted = newerSkipped === undefined ? 'the latest dry run' : 'the latest dry run that counts';
  const newer = newerSkipped === undefined ? '' : `, a newer one does not (${newerSkipped})`;
  io.stdout(
    latest === undefined
      ? `dry run ${what}: ${none}; this one may spend up to its cap, ${profile.caps.run_cost_eur} EUR` +
          `${loopBoundText}\n`
      : `dry run ${what}: ${counted} cost ${money(latest.costUsd, rate)} (${relative(root, latest.dir)})` +
          `${loopBound === undefined ? '' : `, its steps only${loopBoundText}`}${newer}\n`,
  );
  for (const note of checked.value.notes) io.stdout(`dry run ${what}: note: ${note}\n`);

  let summary;
  try {
    // The maintainer's interrupt stops it cleanly, as a campaign's (REQ-RUN-19, task-079).
    summary = await withInterrupt(io, (signal) =>
      runDryRun(checked.value, {
        ...resolved.value,
        ...spendingOptions(spending.value, io),
        ...(reviewer.value === undefined ? {} : { reviewer: reviewer.value }),
        signal,
      }),
    );
  } catch (error) {
    // The dry run could not start at all: no Docker daemon, no results directory, no image.
    return report([{ path: 'dry run', message: reasonOf(error) }], io);
  }

  // What it spent, once it ended (REQ-NFR-06): what the agent reports, in USD, and at the profile's rate.
  const [run] = summary.runs;
  if (run === undefined) return report([{ path: 'dry run', message: 'no run was executed' }], io);
  // A step that reported no cost counts at its bound (REQ-RUN-09 as amended in 1.49, task-130), as the ledger counts it:
  // the larger of the two.
  const costOf = (step: (typeof run.steps)[number]) => Math.max(step.usage.costUsd, step.costBoundUsd ?? 0);
  const atBound = (step: (typeof run.steps)[number]) =>
    step.costBoundUsd !== undefined && step.costBoundUsd > step.usage.costUsd;
  const total = run.steps.reduce((sum, step) => sum + costOf(step), 0);
  const perStep = run.steps
    .map(
      (step) =>
        `step ${String(step.n).padStart(2, '0')} ${costOf(step).toFixed(4)} USD` +
        (atBound(step) ? ' (at its bound)' : ''),
    )
    .join(', ');
  io.stdout(
    `dry run ${scenario.id}@${scenario.version} in ${arm.name}: ${run.outcome}, ${money(total, rate)}` +
      `${perStep === '' ? '' : ` — ${perStep}`} — ${relative(root, summary.resultsDir)}\n`,
  );
  return run.outcome === 'completed' ? EXIT.ok : EXIT.failure;
}

/** A cost as the agent reports it, in USD, and at `rate` in EUR. */
function money(usd: number, rate: number): string {
  return `${usd.toFixed(4)} USD (${(usd * rate).toFixed(4)} EUR)`;
}
