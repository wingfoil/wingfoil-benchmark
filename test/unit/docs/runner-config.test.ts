// task-177 — the external workflow runner runs this repository's governance (dl-037, the approver's rulings of
// 2026-11-22 and 2026-11-23). Its configuration may launch only work that spends nothing and that the release does
// not own: never campaign-cycle, never the release slot (and no step that includes it), and never `*`. The real-agent
// check is retired (dl-044): declared, so that plan-006's records stay evidence, and never launched. The runner signs
// as its own identity, which can never approve.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { repoPath } from '../../support/paths.js';

type Phase = {
  name: string;
  include?: string;
  role?: string;
  optional?: boolean;
  approval?: unknown;
  description?: string;
};
type Workflow = { name: string; phases: Phase[] };
type Line = {
  branch?: string;
  agent?: string;
  reviewer_agent?: string;
  release_line?: string;
  tiers?: Record<string, string>;
  reviewer_tiers?: Record<string, string>;
  weekly_token_budget?: number;
};
type RunnerConfig = {
  push?: boolean;
  weekly_mains?: string[];
  live_checks?: { name?: string; steps?: string[]; run?: string[]; ci?: unknown; env?: unknown }[];
  ci_push?: { allowed?: boolean; ref?: string };
  limits?: {
    step_timeout_minutes?: number;
    step_timeout_phases?: Record<string, number>;
    lock_stale_minutes?: number;
    environment_retries?: number;
    environment_retry_minutes?: number;
    check_timeout_minutes?: number;
  };
  life_cycle_start?: unknown;
  integration?: {
    setup_command?: unknown;
    install_scripts?: boolean;
    test_command?: unknown;
    ci?: unknown;
  };
  roles?: Record<string, string>;
  launch?: { allow?: string[]; manual?: string[]; optional?: string[]; stop_before?: unknown };
  permissions?: {
    extra?: string[];
    extra_by_role?: Record<string, string[]>;
    deny?: string[];
    deny_by_role?: unknown;
    sources_read_only?: unknown;
    read_deny?: unknown;
  };
  loop?: {
    stop_on?: string;
    on_halt?: string;
    on_failure?: string;
    on_approver?: string;
    on_line_notice?: string;
    ignore_notices?: string[];
    max_parallel?: unknown;
    max_hours?: unknown;
  };
  co_author?: { mode?: string; emails?: unknown; runner_commits?: boolean };
  requests?: unknown;
  agents?: unknown;
  gate_windows?: unknown;
  needs?: { open_states?: unknown };
  phases?: { integrate?: string[] };
  lines?: Record<string, Line>;
};
type Dna = {
  team: {
    members: { name: string; email?: string }[];
    agents: { name: string; email?: string; approval_authority?: boolean }[];
    roles: { name: string; human_only?: boolean }[];
  };
  paths: { runs?: string[] };
};

const configFile = repoPath('config', 'runner.yaml');
const localFile = repoPath('config', 'runner.local.yaml');
const load = (file: string): unknown => parse(readFileSync(file, 'utf8'));
const config = (existsSync(configFile) ? load(configFile) : {}) as RunnerConfig;
const dna = load(repoPath('.wingfoil', 'dna.yaml')) as Dna;
const included = (load(repoPath('.wingfoil', 'workflows.yaml')) as { include: string[] }).include;
const workflows = new Map(
  included
    .map((path) => load(repoPath('.wingfoil', path)) as Workflow)
    .map((workflow) => [workflow.name, workflow] as const),
);

/** The workflows the runner must never launch: those that spend (campaign-cycle) or that the release owns. */
const OWNED = new Set(['campaign-cycle', 'release']);
/** runner-1.2.32's manifest digest, as dl-050 approved it and its tag publishes it. */
const RUNNER_DIGEST = 'sha256:e596a3cd3275bc4620714d5862f2ec5718aff62d680ea6705b41a729118f3c5b';
/** The CI the review and the integration wait for (task-205, dl-047 C): the workflow of .github/workflows/ci.yml. */
const CI_WAIT = { workflows: ['ci'], timeout_minutes: 40 };

/** Whether a workflow is owned or includes, at any depth, one that is. */
function reachesOwned(name: string, seen = new Set<string>()): boolean {
  if (OWNED.has(name)) return true;
  if (seen.has(name)) return false;
  seen.add(name);
  const workflow = workflows.get(name);
  return (workflow?.phases ?? []).some(
    (phase) => phase.include !== undefined && reachesOwned(phase.include, seen),
  );
}

/** Every step as the runner names it, `workflow.phase`, with whether launching it reaches an owned workflow. */
const steps = [...workflows.values()].flatMap((workflow) =>
  workflow.phases.map((phase) => ({
    workflow: workflow.name,
    step: `${workflow.name}.${phase.name}`,
    owned: OWNED.has(workflow.name) || (phase.include !== undefined && reachesOwned(phase.include)),
  })),
);

/** The runner's matcher (lib.mjs stepMatches): a pattern names `workflow` or `workflow.phase`, `*` a wildcard. */
function matches(pattern: string, step: { workflow: string; step: string }): boolean {
  const regex = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  return regex.test(step.workflow) || regex.test(step.step);
}

/** Whether a workflow includes, at any depth, the workflow `target`. */
function includes(name: string, target: string, seen = new Set<string>()): boolean {
  if (seen.has(name)) return false;
  seen.add(name);
  return (workflows.get(name)?.phases ?? []).some(
    (phase) =>
      phase.include !== undefined && (phase.include === target || includes(phase.include, target, seen)),
  );
}

describe('the runner launches only what spends nothing and the release does not own (task-177)', () => {
  it('guards workflows that exist', () => {
    for (const name of OWNED) expect([...workflows.keys()], name).toContain(name);
  });

  it('has a configuration that names a trunk line on main', () => {
    expect(existsSync(configFile), 'config/runner.yaml').toBe(true);
    expect(config.lines?.['trunk']?.branch).toBe('main');
    expect(config.push).toBe(false);
  });

  it('launches work-item and governance-evolution, as the execution model asks (task-206, dl-048)', () => {
    // The approver's model of 2026-12-18: the runner launches the agents, governance runs included; the approve phase
    // stays the approver's gate. A task that touches the hold-out or a credential stays pending (dl-048's exception).
    expect(config.launch?.allow, 'launch.allow').toEqual(['work-item', 'governance-evolution']);
  });

  it('launches work-item, and never an owned workflow, a step that reaches one, or a wildcard', () => {
    const launched = [...(config.launch?.allow ?? []), ...(config.launch?.optional ?? [])];
    expect(launched).toContain('work-item');
    for (const pattern of [...launched, ...(config.phases?.integrate ?? [])]) {
      expect(pattern.includes('*'), `${pattern}: a wildcard`).toBe(false);
      const owned = steps.filter((step) => step.owned && matches(pattern, step)).map((step) => step.step);
      expect(owned, `${pattern} launches what the release or a campaign owns`).toEqual([]);
      expect(
        steps.some((step) => matches(pattern, step)),
        `${pattern} names no step`,
      ).toBe(true);
    }
  });

  it('launches an allowed workflow only where no owned workflow includes it', () => {
    // The runner matches a frontier step by its innermost workflow: a work-item included by the release would run.
    for (const pattern of config.launch?.allow ?? []) {
      for (const owned of OWNED) expect(includes(owned, pattern), `${owned} includes ${pattern}`).toBe(false);
    }
  });

  it('starts no workflow by itself and runs no command outside the sandbox but its live check', () => {
    expect(config.weekly_mains ?? []).toEqual([]);
    expect(config.life_cycle_start, 'life_cycle_start').toBeUndefined();
    // runner-1.2.4 installs the dependencies outside the sandbox in the done step too (task-178): npm ci only.
    expect(config.integration?.setup_command, 'integration.setup_command').toBeUndefined();
    expect(config.integration?.install_scripts ?? false, 'integration.install_scripts').toBe(false);
  });

  it("keeps the runner's own allowlist and its defaults for read-only roles and open states (task-180)", () => {
    // runner-1.2.5 and 1.2.6 read these keys: an empty sources_read_only would let reviewer and qa edit the sources,
    // a narrower open_states would release a held element sooner, and read_deny is chosen per role, not here.
    expect(config.permissions?.sources_read_only, 'permissions.sources_read_only').toBeUndefined();
    expect(config.permissions?.read_deny, 'permissions.read_deny').toBeUndefined();
    expect(config.needs?.open_states, 'needs.open_states').toBeUndefined();
  });

  it('grants the tools of every role and of one role only as the approver chose them (task-183, dl-041)', () => {
    // runner-1.2.11 adds permissions.extra_by_role after permissions.extra, before the runner's denials: N-066 (a
    // developer step refused chmod +x) and N-069 (no WebFetch to re-read a source). A wider list is a new decision.
    expect(config.permissions?.extra, 'permissions.extra').toEqual([
      'Bash(npm ci:*)',
      'Bash(npx tsc:*)',
      'Bash(node --test:*)',
      'Bash(node scripts/checks/:*)',
      'Bash(bash scripts/pre-review.sh:*)', // bug-071, task-208
      // What a launched agent took from .claude/settings.json until 1.2.31 (task-216, dl-049).
      'Bash(npx --no-install prettier:*)',
      'Bash(npx --no-install tsc:*)',
      'Bash(nice -n 19 npx --no-install vitest run:*)',
      'Bash(gh run view:*)',
      'Bash(gh run list:*)',
    ]);
    expect(config.permissions?.extra_by_role, 'permissions.extra_by_role').toEqual({
      developer: ['Bash(chmod +x:*)', 'WebFetch'],
      reviewer: ['WebFetch'],
    });
  });

  it("denies a launched agent what the project's settings no longer deny it (task-216, task-223)", () => {
    // Since runner-1.2.31 a launch runs Claude Code with --setting-sources user: .claude/settings.json no longer reaches the
    // agent. agent-permissions.test.ts checks that each of its denials is covered; this pins the list itself. The
    // runner adds some of dl-049's rules by itself since 1.2.32: dl-050 keeps them here. Its last eight rules deny the
    // approver's verbs through npm run without the `--`, and git takes --am, --ame and --amen for --amend.
    expect(config.permissions?.deny, 'permissions.deny').toEqual([
      'Edit(/scripts/runner/**)',
      'Write(/scripts/runner/**)',
      'Edit(//**/scripts/runner/**)',
      'Write(//**/scripts/runner/**)',
      'Read(**/runner.local.yaml)',
      'Read(//**/runner.local.yaml)',
      'Bash(npm run -s publish*)',
      'Bash(npm run publish*)',
      'Bash(git diff --no-index*)',
      'Bash(git diff * --no-index*)',
      'Bash(git grep --no-index*)',
      'Bash(git grep * --no-index*)',
      'Bash(git commit *--am*)',
      'Bash(git rebase*)',
      'Bash(npm run -s test:docker*)',
      'Bash(npm run test:docker*)',
      'Bash(nice -n 19 npx --no-install vitest run *docker*)',
      'Bash(npm *run* wingfoil *memory approve*)',
      'Bash(npm *run* wingfoil *memory reject*)',
      'Bash(npm *run* wingfoil *memory amend*)',
      'Bash(npm *run* wingfoil *memory deprecate*)',
      'Bash(npm *run* wingfoil *workflow finalize*)',
      'Bash(npm *run* wingfoil *workflow start*)',
      'Bash(npm *run* wingfoil *workflow end*)',
      'Bash(npm *run* wingfoil *workflow rekey*)',
    ]);
    // The resume after an interrupted run asks the agent for git stash show -p and git stash pop.
    expect(config.permissions?.deny?.filter((rule) => rule.includes('stash'))).toEqual([]);
    expect(config.permissions?.deny_by_role, 'permissions.deny_by_role').toBeUndefined();
  });

  it("runs the runner's own loop past the gates, and launches nothing that 1.2.9-1.2.11 add (task-183)", () => {
    // --watch (1.2.10) never stops on a gate. With stop_on: line and on_halt: wait (1.2.30, dl-048, task-206) a halt
    // pauses the line and --watch stays on: the line goes again after --resume from another shell. on_failure: wait
    // makes a runner failure sleep one round instead of ending the loop. A failure- notice holds no line, so no
    // ignore_notices is needed. on_line_notice: wait and on_approver: wait (1.2.31, dl-049, task-216) make it sleep too
    // on a notice that holds the whole line (budget, uncommitted, lock, origin…) and on a round that leaves only the
    // approver's steps. max_hours 8, as the other projects on 1.2.30 (the approver, 2026-12-21): the approver starts it again.
    expect(config.loop?.stop_on, 'loop.stop_on').toBe('line');
    expect(config.loop?.on_halt, 'loop.on_halt').toBe('wait');
    expect(config.loop?.on_failure, 'loop.on_failure').toBe('wait');
    expect(config.loop?.on_approver, 'loop.on_approver').toBe('wait');
    expect(config.loop?.on_line_notice, 'loop.on_line_notice').toBe('wait');
    expect(config.loop?.ignore_notices, 'loop.ignore_notices').toBeUndefined();
    expect(config.loop?.max_parallel, 'loop.max_parallel: one line').toBeUndefined();
    expect(config.loop?.max_hours, 'loop.max_hours').toBe(8);
    // An optional work-item step could be skipped or held per element (1.2.6); dl-041 keeps it unset.
    expect(config.launch?.optional, 'launch.optional').toBeUndefined();
    // requests launches one workflow per request (1.2.9): task-173's arm sets it, not this configuration.
    expect(config.requests, 'requests').toBeUndefined();
    // agents: team picks the agent and adapter from team.agents instead of the tiers this file pins.
    expect(config.agents, 'agents').toBeUndefined();
    expect(config.launch?.stop_before, 'launch.stop_before').toBeUndefined();
    expect(config.gate_windows, 'gate_windows').toBeUndefined();
  });

  it("waits for the CI of the review step's head instead of running the full suites on this machine (task-205)", () => {
    // Code-review rule 5 wants the full suites green at the commit the review reads. Until task-205 the runner ran
    // scripts/full-suites.sh in the worktree (task-189, dl-044); dl-047 moves every check over five minutes a round to
    // the CI. The runner pushes the head to its own ref and reads the runs of workflow ci (runner-1.2.27, a live check
    // since 1.2.28); no run, a CI past its time or no token is an environment fault, a red CI fails the check.
    expect(config.live_checks, 'live_checks').toEqual([
      { name: 'full-suites', steps: ['work-item.review'], ci: CI_WAIT },
    ]);
    expect(
      steps.some((step) => matches('work-item.review', step)),
      'work-item.review names a step',
    ).toBe(true);
    // The wait never passes the step's own limit (lib.ciSettings): 40 minutes fit under it.
    expect(config.limits?.step_timeout_minutes, 'limits.step_timeout_minutes').toBeGreaterThan(40);
  });

  it('integrates after the CI of the merged head, and lets the runner push only its own CI ref (task-205)', () => {
    expect(config.integration?.ci, 'integration.ci').toEqual(CI_WAIT);
    expect(config.integration?.test_command, 'integration.test_command').toBeUndefined();
    // The default ref, runner/ci/<line>/<element>, which the runner deletes once the element is integrated; the
    // task branches stay on this machine (the approver's choice, 2026-12-21).
    expect(config.ci_push, 'ci_push').toEqual({ allowed: true });
    expect(config.push, 'push: the runner pushes nothing else').toBe(false);
  });

  it('gives the build and the fixer 90 minutes and every other phase 45, under the stale-lock age (task-204, dl-047)', () => {
    // N-108, N-111 and N-121 were build or fixer steps stopped at 45 minutes with their work uncommitted (1.2.22).
    expect(config.limits?.step_timeout_minutes, 'limits.step_timeout_minutes').toBe(45);
    expect(config.limits?.step_timeout_phases, 'limits.step_timeout_phases').toEqual({
      'work-item.build': 90,
      'work-item.start': 90,
    });
    for (const [phase, minutes] of Object.entries(config.limits?.step_timeout_phases ?? {})) {
      expect(
        steps.some((step) => step.step === phase),
        `${phase} names a step`,
      ).toBe(true);
      expect(minutes, `${phase} under limits.lock_stale_minutes`).toBeLessThan(
        config.limits?.lock_stale_minutes ?? 0,
      );
    }
  });

  it('retries a live check that blames the machine three times, ten minutes apart (task-206, dl-048)', () => {
    // 1.2.29: a live check stopped by a time limit or a signal, or exiting 75, is an environment fault; it is retried
    // before halt-trunk-environment. Thirty minutes cover a run of the full suites that holds their lock (about 25).
    expect(config.limits?.environment_retries, 'limits.environment_retries').toBe(3);
    expect(config.limits?.environment_retry_minutes, 'limits.environment_retry_minutes').toBe(10);
    // A `ci:` live check is not retried: its fault halts the line at once (task-205's review round 1).
    expect(config.limits?.check_timeout_minutes, 'limits.check_timeout_minutes').toBeUndefined();
  });

  it("bounds the line's weekly spend at the approver's budget (task-188, dl-043)", () => {
    // The runner launches nothing on a line once its weighted tokens of the ISO week reach this (N-086, 2026-W49).
    // 20000000 was task-177's provisional value; a change of the budget is a reviewed change, through dl-043's route.
    expect(config.lines?.trunk?.weekly_token_budget, 'lines.trunk.weekly_token_budget').toBe(30000000);
  });

  it("runs runner-1.2.32, whose common files match dl-050's digest (task-223)", () => {
    // The runner's tag and patch are checked once, at the update; this pins what was checked, so that a file changed
    // under scripts/runner/ without a new update is a red test. A later version goes through governance-evolution.
    expect(
      readFileSync(repoPath('scripts', 'runner', 'VERSION'), 'utf8').trim(),
      'scripts/runner/VERSION',
    ).toBe('1.2.32');
    const check = execFileSync(
      process.execPath,
      [repoPath('scripts', 'runner', 'manifest.mjs'), '--check', '--digest', RUNNER_DIGEST],
      { cwd: repoPath(''), encoding: 'utf8' },
    );
    expect(check).toContain(`ok: manifest sha256 ${RUNNER_DIGEST.slice('sha256:'.length)}`);
  });

  it('keeps only machine paths in the local file and its committed example, which the drift check does not read', () => {
    // The local file exists only on a machine that runs the runner (its home); the example is checked everywhere.
    const files = [repoPath('config', 'runner.local.example.yaml'), localFile].filter((file) =>
      existsSync(file),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const local = load(file) as {
        lines?: Record<string, Record<string, unknown>>;
        paths?: Record<string, unknown>;
        credentials?: Record<string, unknown>;
      };
      expect(
        Object.keys(local).filter((key) => !['lines', 'paths', 'credentials'].includes(key)),
        file,
      ).toEqual([]);
      // credentials.claude_token_file (1.2.26, dl-047) and github_token_file (1.2.27, task-205: the CI's runs read with
      // a token, Actions read): paths to files outside every repository, never a token.
      expect(
        Object.keys(local.credentials ?? {}).filter(
          (key) => key !== 'claude_token_file' && key !== 'github_token_file',
        ),
        `${file}: credentials`,
      ).toEqual([]);
      for (const [name, line] of Object.entries(local.lines ?? {})) {
        expect(
          Object.keys(line).filter((key) => key !== 'checkout' && key !== 'worktrees'),
          `${file}: lines.${name}`,
        ).toEqual([]);
      }
      // paths.trusted_ref only while a change to the runner's files is unmerged (task-177's notes).
      const allowed = ['runner', 'setup', 'trusted_ref'];
      expect(
        Object.keys(local.paths ?? {}).filter((key) => !allowed.includes(key)),
        `${file}: paths`,
      ).toEqual([]);
    }
  });

  it('maps every role but the approver to a tier, and every tier to an adapter that names its model', () => {
    // runner.test.mjs checks the same, but its test also names the agents claude and codex: npm run test:runner skips it.
    for (const role of dna.team.roles) {
      if (role.name === 'approver' || role.human_only === true) continue;
      expect(config.roles?.[role.name], `role ${role.name}`).toBeDefined();
    }
    for (const [name, line] of Object.entries(config.lines ?? {})) {
      for (const tier of new Set(Object.values(config.roles ?? {}))) {
        const adapter = line.tiers?.[tier];
        expect(adapter, `line ${name}: tier ${tier}`).toBeDefined();
        const file = repoPath('.wingfoil', 'agents', 'custom', `${adapter ?? ''}.yaml`);
        expect(existsSync(file), `${adapter} adapter`).toBe(true);
        const manifest = load(file) as {
          name?: string;
          launch?: { headless?: { args?: string[]; permissions?: unknown } };
        };
        expect(manifest.name).toBe(adapter);
        // A permissions fragment would replace the runner's allowlist (runner-1.2.5, task-180).
        expect(
          manifest.launch?.headless?.permissions,
          `${adapter} declares no permissions fragment`,
        ).toBeUndefined();
        const args = manifest.launch?.headless?.args ?? [];
        expect(args[args.indexOf('--model') + 1] ?? '', `${adapter} names its model`).toMatch(/^claude-/);
      }
    }
  });

  it('launches every Claude adapter headless on stream-json, whose events the journal counts (task-189, dl-044)', () => {
    // --output-format json carries only the final result, so the run journal had no tools, MCP calls or commands for
    // a Claude step. stream-json ends with the same result event, which the runner reads for RESULT and the tokens;
    // WingFoil 0.3.2 cannot read a stream, so the adapter says output: none and usage.from: none.
    const checked: string[] = [];
    for (const adapter of new Set(
      Object.values(config.lines ?? {}).flatMap((line) => Object.values(line.tiers ?? {})),
    )) {
      const manifest = load(repoPath('.wingfoil', 'agents', 'custom', `${adapter}.yaml`)) as {
        command?: string;
        launch?: { headless?: { args?: string[]; output?: string } };
        usage?: { from?: string };
      };
      if (manifest.command !== 'claude') continue;
      checked.push(adapter);
      const args = manifest.launch?.headless?.args ?? [];
      expect(args[args.indexOf('--output-format') + 1], `${adapter}: --output-format`).toBe('stream-json');
      expect(args, `${adapter}: --verbose, which stream-json needs with -p`).toContain('--verbose');
      expect(manifest.launch?.headless?.output, `${adapter}: launch.headless.output`).toBe('none');
      expect(manifest.usage?.from, `${adapter}: usage.from`).toBe('none');
    }
    expect(checked.sort(), 'the Claude adapters the line maps').toEqual(['claude-opus', 'claude-sonnet']);
  });

  it('keeps the retired real-agent check declared, optional, without a gate and never launched (dl-044)', () => {
    // Deleting the phase would leave plan-006's records for it naming no step (W_PROVENANCE_ORPHAN), which
    // governance-valid refuses. Without an approval it waits for nobody, and an optional step that launch.optional
    // does not name is passed over: the runner neither launches it nor opens a gate for it.
    const phase = workflows.get('work-item')?.phases.find((p) => p.name === 'real-agent-check');
    expect(phase, 'work-item.real-agent-check').toBeDefined();
    expect(phase?.role, 'role').toBe('developer');
    expect(phase?.optional, 'optional').toBe(true);
    expect(phase?.approval, 'approval').toBeUndefined();
    expect(phase?.description ?? '', 'description').toMatch(/retired by dl-044/);
    expect(config.launch?.manual, 'launch.manual').toBeUndefined();
    expect(config.launch?.optional, 'launch.optional').toBeUndefined();
  });

  it('signs as Claude Code on the machine account, with the model in AI-Model (task-206, dl-048)', () => {
    // One commit signature for every WingFoil project (the approver, 2026-12-18): the runner's steps are authored by
    // the tool's entry, the launched model goes in AI-Model, and the runner's own commits after a launch carry the pair.
    expect(config.lines?.['trunk']?.agent, 'lines.trunk.agent').toBe('Claude Code');
    expect(config.co_author, 'co_author').toEqual({ mode: 'agent', runner_commits: true });
    expect(
      dna.team.agents.map((agent) => agent.name),
      'team.agents: the tools only, never a model or a runner identity',
    ).toEqual(['Claude Code']);
  });

  it("signs as a team.agents entry that cannot approve and is no member's", () => {
    for (const [name, line] of Object.entries(config.lines ?? {})) {
      for (const agent of [line.agent, line.reviewer_agent].filter((a): a is string => a !== undefined)) {
        const entry = dna.team.agents.find((candidate) => candidate.name === agent);
        expect(entry, `line ${name}: ${agent} is not in team.agents`).toBeDefined();
        expect(entry?.email, `line ${name}: ${agent} has no email`).toMatch(/@/);
        // WingFoil 0.3.2 refuses an agent email on a reserved top-level domain (its bug-261): `workflow list` fails.
        expect(entry?.email, `line ${name}: ${agent}'s email is on a reserved domain`).not.toMatch(
          /\.(test|example|invalid|localhost)$/i,
        );
        // Nor a GitHub noreply address without an account's numeric id (`<id>+<login>@…`).
        expect(entry?.email, `line ${name}: ${agent}'s GitHub noreply email names no account`).not.toMatch(
          /^(?![0-9]+\+)[^@]*@users\.noreply\.github\.com$/i,
        );
        expect(entry?.approval_authority, `line ${name}: ${agent} can approve`).toBe(false);
        expect(
          dna.team.members.map((member) => member.name),
          `line ${name}: ${agent} is a member`,
        ).not.toContain(agent);
        expect(
          dna.team.members.map((member) => member.email),
          `line ${name}: ${agent} has a member's email`,
        ).not.toContain(entry?.email);
      }
    }
    expect(Object.keys(config.lines ?? {}).length).toBeGreaterThan(0);
  });

  it('keeps a run log', () => {
    expect(dna.paths.runs ?? []).toContain('docs/runs/');
  });
});
