// task-176 (dl-034): the release watch. Every input is injected: a registry fixture, the clone's tags, the pins, a
// state file and a recording git double. No network, no agent, no spending.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { check as prettierCheck, resolveConfig } from 'prettier';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';

import { markdownProblems } from '../../scripts/markdown-gate.mjs';
import { loadCampaign } from '../../src/campaign/index.js';
import { checkCampaign } from '../../src/runner/campaign.js';
import { loadDryRunProfile } from '../../src/scenario/dry-run.js';

import {
  classify,
  latestStable,
  runWatch,
  type WatchDeps,
  type WatchState,
} from '../../src/release-watch/index.js';
import { harnessesOf, wrapProse } from '../../src/release-watch/plan.js';
import { repoPath } from '../support/paths.js';

/** The repository's real campaign files stand for main's: the watch reads nothing else (REQ-RUN-23). */
const MAIN_FILES = new Map<string, string>(
  [
    'campaigns/presets/reference.yaml',
    'campaigns/presets/baseline-across-agents.yaml',
    'campaigns/presets/repetitions.yaml',
    'campaigns/codex-baseline.yaml',
  ].map((path) => [path, readFileSync(repoPath(path), 'utf8')]),
);
const PACKAGE_JSON = JSON.stringify(
  { name: 'x', devDependencies: { wingfoil: 'npm:wingfoil@0.3.2', tsx: '4.23.15' } },
  null,
  2,
).concat('\n');

interface Rig {
  deps: WatchDeps;
  branches: string[];
  /** Branches an earlier run already cut. */
  existing: string[];
  written: Map<string, string>;
  commits: string[];
  states: WatchState[];
  printed: string[];
}

function rig(registry: Record<string, readonly string[]>, over: Partial<WatchDeps> = {}): Rig {
  const r: Rig = {
    branches: [],
    existing: [],
    written: new Map(),
    commits: [],
    states: [],
    printed: [],
    deps: undefined as never,
  };
  r.deps = {
    now: () => new Date('2026-12-01T06:00:00Z'),
    env: {},
    registry: (pkg) => [...(registry[pkg] ?? [])],
    changelog: (tool, from, to) => `log ${tool} ${from}..${to}`,
    readMain: (path) => {
      const text = path === 'package.json' ? PACKAGE_JSON : MAIN_FILES.get(path);
      if (text === undefined) throw new Error(`not a file of main: ${path}`);
      return text;
    },
    branchExists: (name) => r.existing.includes(name),
    readState: () => undefined,
    writeState: (s) => r.states.push(s),
    commitOnNewBranch: (name, files, message) => {
      r.branches.push(name);
      for (const [path, content] of files) r.written.set(path, content);
      r.commits.push(message);
    },
    print: (line) => r.printed.push(line),
    ...over,
  };
  return r;
}

describe('the harness entries a selection of arms reads (task-173 review F4)', () => {
  it("keeps the base arm's entry for a step-of or a configured arm selected without it", () => {
    const pins = { wingfoil: { tool: 'wingfoil', version: 'v0.3.2' } };
    expect(harnessesOf(pins, ['baseline', 'wingfoil-runner'])).toEqual(pins);
    expect(harnessesOf(pins, ['baseline', 'wingfoil-configured'])).toEqual(pins);
    expect(harnessesOf(pins, ['baseline', 'speckit'])).toEqual({});
  });
});

describe('classify (1)', () => {
  it.each([
    ['wingfoil', '0.3.2', '0.3.2', 'none'],
    ['wingfoil', '0.3.2', '0.3.3', 'patch'],
    ['wingfoil', '0.3.2', '0.4.0', 'major'],
    ['wingfoil', '0.3.2', '1.0.0', 'major'],
    ['wingfoil', '0.3.2', '0.3.1', 'none'],
    ['claude-code', '2.1.300', '2.1.301', 'minor'],
    ['claude-code', '2.1.300', '2.2.0', 'minor'],
    ['claude-code', '2.1.300', '3.0.0', 'major'],
    ['codex', '0.162.1', '0.163.0', 'minor'],
  ] as const)('%s %s -> %s is %s', (tool, pinned, latest, kind) => {
    expect(classify(tool, pinned, latest)).toBe(kind);
  });

  it('ignores pre-releases when choosing the latest', () => {
    expect(latestStable(['0.3.2', '0.4.0-beta.1', '0.3.3', 'v0.3.1'])).toBe('0.3.3');
    expect(latestStable(['0.4.0-rc.1'])).toBeUndefined();
  });
});

describe('a newer WingFoil patch (2)', () => {
  const registry = { wingfoil: ['0.3.2', '0.3.3'] };

  it('prepares one branch with the CLI move, a partial campaign on S1 and S2, and the bounds', async () => {
    const r = rig(registry);
    await runWatch(r.deps);
    expect(r.branches).toEqual(['release-watch/wingfoil-0.3.3']);
    expect(r.written.get('package.json')).toContain('npm:wingfoil@0.3.3');
    expect(r.written.get('package.json')).not.toContain('npm:wingfoil@0.3.2');
    const campaign = r.written.get('campaigns/release-watch-wingfoil-0.3.3.yaml') ?? '';
    expect(campaign).toContain('extends: presets/repetitions.yaml');
    expect(campaign).toContain('version: v0.3.3');
    for (const arm of [
      'wingfoil',
      'wingfoil-configured',
      'baseline-docs',
      'baseline-docs-configured',
      'baseline',
    ])
      expect(campaign).toMatch(new RegExp(`- ${arm}$`, 'm'));
    expect(campaign).toMatch(/id: S1/);
    expect(campaign).toMatch(/id: S2/);
    expect(campaign).not.toMatch(/id: S3|id: S8/);
    const dry = r.written.get('campaigns/release-watch-wingfoil-0.3.3.dry-run.yaml') ?? '';
    expect(dry).toContain('version: v0.3.3');
    const record = r.written.get('docs/release-watch/wingfoil-0.3.3.md') ?? '';
    expect(record).toMatch(/upper bound[^\n]*EUR/i);
    expect(r.commits).toHaveLength(1);
    expect(r.states.at(-1)?.seen.wingfoil).toBe('0.3.3');
  });

  it('prints the dry-run command for the approver and starts nothing', async () => {
    const r = rig(registry);
    await runWatch(r.deps);
    expect(r.printed.join('\n')).toMatch(/--dry-run/);
    expect(r.printed.join('\n')).toMatch(/approver/i);
    expect([...r.written.values()].join('\n')).not.toMatch(/--allow-spending/);
  });
});

describe('a WingFoil major (3)', () => {
  it('drafts the full campaign: every arm on S1, S2, S3 and S8, and the measured pins', async () => {
    const r = rig({ wingfoil: ['0.3.2', '0.4.0'] });
    await runWatch(r.deps);
    expect(r.branches).toEqual(['release-watch/wingfoil-0.4.0']);
    const campaign = r.written.get('campaigns/release-watch-wingfoil-0.4.0.yaml') ?? '';
    expect(campaign).toContain('extends: presets/reference.yaml');
    expect(campaign).toContain('version: v0.4.0');
    const profile = r.written.get('campaigns/release-watch-wingfoil-0.4.0.dry-run.yaml') ?? '';
    expect(profile).toContain('version: v0.4.0');
    const record = r.written.get('docs/release-watch/wingfoil-0.4.0.md') ?? '';
    expect(record).toMatch(/admission/i);
    expect(record).toMatch(/S1, S2, S3, S8/);
  });
});

describe('agent releases (4)', () => {
  it('an agent minor yields dry runs and bounds, no campaign', async () => {
    const r = rig({ '@anthropic-ai/claude-code': ['2.1.300', '2.1.301'] });
    await runWatch(r.deps);
    expect(r.branches).toEqual(['release-watch/claude-code-2.1.301']);
    const dry = r.written.get('campaigns/release-watch-claude-code-2.1.301.dry-run.yaml') ?? '';
    expect(dry).toContain('version: 2.1.301');
    expect(r.written.has('campaigns/release-watch-claude-code-2.1.301.yaml')).toBe(false);
    expect(r.written.get('docs/release-watch/claude-code-2.1.301.md')).toMatch(/upper bound/i);
    expect(r.written.has('package.json')).toBe(false);
  });

  it('an agent major drafts the full campaign', async () => {
    const r = rig({ '@openai/codex': ['0.162.1', '1.0.0'] });
    await runWatch(r.deps);
    expect(r.branches).toEqual(['release-watch/codex-1.0.0']);
    expect(r.written.get('campaigns/release-watch-codex-1.0.0.yaml')).toContain(
      'extends: presets/baseline-across-agents.yaml',
    );
  });
});

/** Every release the watch can draft for, as a registry fixture (the pins on main: 0.3.2, 2.1.300, 0.162.1). */
const CASES = [
  ['a WingFoil patch', { wingfoil: ['0.3.2', '0.3.3'] }, 'wingfoil-0.3.3'],
  ['a WingFoil major', { wingfoil: ['0.3.2', '0.4.0'] }, 'wingfoil-0.4.0'],
  ['a Claude Code minor', { '@anthropic-ai/claude-code': ['2.1.300', '2.1.301'] }, 'claude-code-2.1.301'],
  ['a Claude Code major', { '@anthropic-ai/claude-code': ['2.1.300', '3.0.0'] }, 'claude-code-3.0.0'],
  ['a Codex minor', { '@openai/codex': ['0.162.1', '0.163.0'] }, 'codex-0.163.0'],
  ['a Codex major', { '@openai/codex': ['0.162.1', '1.0.0'] }, 'codex-1.0.0'],
] as const;

/**
 * A clone of this repository (its committed scenarios, arms, prompts, presets and the git history the arms' pins are
 * read from), where the drafts are laid so that the campaign loader reads them exactly as `bench campaign validate`
 * would. Cloned once for the file.
 */
let clone: string | undefined;
function cloneRoot(): string {
  if (clone === undefined) {
    clone = mkdtempSync(join(tmpdir(), 'bench-release-watch-'));
    execFileSync('git', ['clone', '--quiet', '--no-checkout', repoPath(), clone]);
    execFileSync('git', ['checkout', '--quiet', 'HEAD'], { cwd: clone });
  }
  return clone;
}
afterAll(() => {
  if (clone !== undefined) rmSync(clone, { recursive: true, force: true });
});

/** The watch's drafts for one case, written into the clone. */
async function draftRepo(registry: Record<string, readonly string[]>) {
  const r = rig(registry);
  const out = await runWatch(r.deps);
  const root = cloneRoot();
  for (const [path, content] of r.written) {
    if (path.startsWith('campaigns/')) writeFileSync(join(root, path), content);
  }
  return { r, root, out };
}

/**
 * What a WingFoil release's drafts cannot satisfy until the next release's start (dl-034 point 5, and the record the
 * watch writes): the register's assessment of the new pin (REQ-FMT-11) and the configured arms' records, which pin
 * the old release and its digest (REQ-RUN-20). Nothing else may be refused.
 */
const DRAFTED_LATER = [/is not assessed in eligibility\/register\.yaml/, /configuration's record/];

describe('the drafts are checked by the campaign loader (criterion 2)', () => {
  it.each(CASES)(
    '%s: every draft loads and validates against the real presets',
    async (name, registry, id) => {
      const { r, root } = await draftRepo(registry);
      const profile = loadDryRunProfile(join(root, `campaigns/release-watch-${id}.dry-run.yaml`));
      expect(profile.ok ? [] : profile.issues).toEqual([]);
      const file = join(root, `campaigns/release-watch-${id}.yaml`);
      if (!r.written.has(`campaigns/release-watch-${id}.yaml`)) return;
      // The loader: the file's `extends:`, the merge, the schema and its consistency.
      const loaded = loadCampaign(file);
      expect(loaded.ok ? [] : loaded.issues, name).toEqual([]);
      // The checks `campaign validate` adds: the scenarios, the arms and their digests, the harnesses' admission.
      const checked = checkCampaign(file);
      const issues = checked.ok ? [] : checked.issues;
      const unexpected = issues.filter(
        (issue) =>
          !(id.startsWith('wingfoil') && DRAFTED_LATER.some((pattern) => pattern.test(issue.message))),
      );
      expect(unexpected, name).toEqual([]);
    },
  );
});

describe("an agent's drafts rest on that agent's base campaign (dl-022)", () => {
  it('a Codex draft names no Claude model, agent or review loop, in the campaign or the profile', async () => {
    for (const registry of [
      { '@openai/codex': ['0.162.1', '1.0.0'] },
      { '@openai/codex': ['0.162.1', '0.163.0'] },
    ]) {
      const { r, root } = await draftRepo(registry);
      for (const [path, content] of r.written)
        if (path.startsWith('campaigns/')) expect(content, path).not.toMatch(/claude|sonnet|haiku|opus/i);
      const written = [...r.written.keys()].find((p) => /release-watch-codex-[\d.]+\.yaml$/.test(p));
      if (written === undefined) continue;
      const loaded = loadCampaign(join(root, written));
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
      expect(loaded.value.spec.agent.name).toBe('codex');
      expect(loaded.value.spec.models.default).toMatch(/^gpt-/);
      expect(loaded.value.spec.review_loop).toBeUndefined();
      expect(loaded.value.spec.arms).toEqual(['baseline']);
      expect(JSON.stringify(loaded.value.spec.models)).not.toMatch(/claude/);
    }
  });

  it('a Claude draft keeps Claude models and the reference arms and review loop', async () => {
    const { root } = await draftRepo({ '@anthropic-ai/claude-code': ['2.1.300', '3.0.0'] });
    const loaded = loadCampaign(join(root, 'campaigns/release-watch-claude-code-3.0.0.yaml'));
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    expect(loaded.value.spec.models.default).toBe('claude-sonnet-5-5');
    expect(loaded.value.spec.review_loop?.agent.version).toBe('3.0.0');
    expect(loaded.value.spec.arms).toHaveLength(13);
  });
});

describe('one selection of arms and scenarios per draft (criterion 2)', () => {
  it.each(CASES)('%s: profile, campaign, bounds and commands agree', async (_name, registry, id) => {
    const r = rig(registry);
    const out = await runWatch(r.deps);
    const stem = `campaigns/release-watch-${id}`;
    const profile = parse(r.written.get(`${stem}.dry-run.yaml`) ?? '') as {
      arm_digests: Record<string, string>;
      caps: { run_cost_eur: number };
    };
    const plan = out.plans[0];
    if (plan === undefined) throw new Error('no plan');
    const { selection, bounds } = plan;
    // The profile carries the selection's arms, no more.
    expect(Object.keys(profile.arm_digests).sort()).toEqual([...selection.arms].sort());
    const campaignText = r.written.get(`${stem}.yaml`);
    const runs = selection.arms.length * selection.scenarios.length;
    if (campaignText === undefined) {
      // No campaign: the commands are the dry runs, one per arm and scenario of the selection.
      expect(plan.commands).toHaveLength(runs);
      expect(bounds.dry).toBe(runs * profile.caps.run_cost_eur);
    } else {
      // The campaign names the selection's arms and scenarios, once resolved by the loader.
      const { root } = await draftRepo(registry);
      const loaded = loadCampaign(join(root, `${stem}.yaml`));
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
      expect([...loaded.value.spec.arms].sort()).toEqual([...selection.arms].sort());
      expect(loaded.value.spec.scenarios).toEqual(selection.scenarios);
      const loop = loaded.value.spec.review_loop?.caps.session_cost_eur ?? 0;
      const perRun = loaded.value.spec.caps.run_cost_eur + loop;
      expect(bounds.dry).toBe(runs * perRun);
      expect(bounds.campaign).toBeGreaterThanOrEqual(bounds.dry);
    }
    // The record states the same bound the plan computed.
    expect(r.written.get(`docs/release-watch/${id}.md`)).toContain(`${bounds.dry.toFixed(2)} EUR`);
  });
});

describe("the inputs are main's, never the working tree's (REQ-RUN-23)", () => {
  it('reads the pins and the base from main and nothing else', async () => {
    const reads: string[] = [];
    const moved = MAIN_FILES.get('campaigns/presets/reference.yaml')?.replace(/2\.1\.300/g, '2.1.299') ?? '';
    const r = rig(
      { '@anthropic-ai/claude-code': ['2.1.299', '3.0.0'] },
      {
        readMain: (path) => {
          reads.push(path);
          if (path === 'campaigns/presets/reference.yaml') return moved;
          if (path === 'package.json') return PACKAGE_JSON;
          const text = MAIN_FILES.get(path);
          if (text === undefined) throw new Error(path);
          return text;
        },
      },
    );
    await runWatch(r.deps);
    // main's pin (2.1.299) is the one the release is measured against: 2.1.299 -> 3.0.0 is a major (full campaign)
    expect(r.branches).toEqual(['release-watch/claude-code-3.0.0']);
    expect(r.written.get('docs/release-watch/claude-code-3.0.0.md')).toContain('**Pinned:** 2.1.299');
    expect(reads.every((p) => p === 'package.json' || p.startsWith('campaigns/'))).toBe(true);
  });

  it('keeps the earlier tool seen when a branch cannot be cut, and writes nothing for it', async () => {
    const r = rig(
      { wingfoil: ['0.3.2', '0.3.3'], '@anthropic-ai/claude-code': ['2.1.299', '3.0.0'] },
      {
        commitOnNewBranch: (name) => {
          if (name.includes('claude-code')) throw new Error('worktree failed');
          r.branches.push(name);
        },
      },
    );
    await expect(runWatch(r.deps)).rejects.toThrow(/worktree failed/);
    expect(r.branches).toEqual(['release-watch/wingfoil-0.3.3']);
    expect(r.states.at(-1)?.seen).toEqual({ wingfoil: '0.3.3' });
  });
});

describe('idempotence: state saved per prepared branch, an existing branch is seen', () => {
  it('keeps the first tool seen when the second tool fails, and does not cut it again next run', async () => {
    const registry: Record<string, readonly string[]> = {
      wingfoil: ['0.3.2', '0.3.3'],
      '@anthropic-ai/claude-code': ['2.1.299'],
      '@openai/codex': ['0.162.1'],
    };
    const first = rig(registry, {
      registry: (pkg) => {
        if (pkg === '@anthropic-ai/claude-code') throw new Error('registry down');
        return [...(registry[pkg] ?? [])];
      },
    });
    await expect(runWatch(first.deps)).rejects.toThrow(/registry down/);
    expect(first.branches).toEqual(['release-watch/wingfoil-0.3.3']);
    expect(first.states.at(-1)?.seen.wingfoil).toBe('0.3.3');
    // the check's time is not advanced by a failed run: it is retried at the next run
    expect(first.states.at(-1)?.lastRun).toBe(new Date(0).toISOString());

    const second = rig(registry, { readState: () => first.states.at(-1) });
    const out = await runWatch(second.deps);
    expect(second.branches).toEqual([]);
    expect(out.ran).toBe(true);
    expect(second.states.at(-1)?.lastRun).toBe('2026-12-01T06:00:00.000Z');
  });

  it('treats a branch that already exists as prepared, with no state at all', async () => {
    const r = rig({ wingfoil: ['0.3.2', '0.3.3'] });
    r.existing.push('release-watch/wingfoil-0.3.3');
    const out = await runWatch(r.deps);
    expect(r.branches).toEqual([]);
    expect(r.written.size).toBe(0);
    expect(r.commits).toEqual([]);
    expect(out.branches).toEqual([]);
    expect(r.states.at(-1)?.seen.wingfoil).toBe('0.3.3');
    expect(r.printed.join('\n')).toContain('already prepared');
  });

  it('still prepares the next tool after one whose branch exists', async () => {
    const r = rig({ wingfoil: ['0.3.2', '0.3.3'], '@anthropic-ai/claude-code': ['2.1.299', '3.0.0'] });
    r.existing.push('release-watch/wingfoil-0.3.3');
    await runWatch(r.deps);
    expect(r.branches).toEqual(['release-watch/claude-code-3.0.0']);
  });
});

describe('no newer release (5)', () => {
  it('writes no branch and no file, only the check time', async () => {
    const r = rig({
      wingfoil: ['0.3.2'],
      '@anthropic-ai/claude-code': ['2.1.300'],
      '@openai/codex': ['0.162.1'],
    });
    await runWatch(r.deps);
    expect(r.branches).toEqual([]);
    expect(r.written.size).toBe(0);
    expect(r.commits).toEqual([]);
    expect(r.states).toHaveLength(1);
    expect(r.states[0]?.lastRun).toBe('2026-12-01T06:00:00.000Z');
  });
});

describe('never main, never spending (6)', () => {
  it('commits only through a worktree of a release-watch branch: its checkout never changes branch', async () => {
    const r = rig({ wingfoil: ['0.3.2', '0.3.3'] });
    await runWatch(r.deps);
    expect(r.branches.every((b) => b.startsWith('release-watch/'))).toBe(true);
    expect(Object.keys(r.deps).sort()).not.toContain('createBranch');
    expect(Object.keys(r.deps).sort()).not.toContain('currentBranch');
  });

  it('refuses to start with an agent credential in its environment', async () => {
    for (const name of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_API_KEY']) {
      const r = rig({ wingfoil: ['0.3.2', '0.3.3'] }, { env: { [name]: 'x' } });
      await expect(runWatch(r.deps)).rejects.toThrow(/credential/i);
      expect(r.branches).toEqual([]);
    }
  });

  it('no module of src/release-watch imports the runner, an agent or any other module of src', () => {
    const dir = repoPath('src/release-watch');
    for (const file of readdirSync(dir)) {
      const source = readFileSync(join(dir, file), 'utf8');
      for (const m of source.matchAll(/from\s+'([^']+)'/g)) {
        const spec = m[1] ?? '';
        expect(spec.startsWith('..') ? spec : '').toBe('');
        expect(spec).not.toMatch(/runner|agents|spawn|child_process/);
      }
      expect(source).not.toMatch(/allow-spending|allowSpending/);
    }
  });
});

describe('at most daily (7)', () => {
  it('does nothing when the last run was under a day ago', async () => {
    const r = rig(
      { wingfoil: ['0.3.2', '0.3.3'] },
      { readState: () => ({ lastRun: '2026-12-01T01:00:00.000Z', seen: {} }) },
    );
    const out = await runWatch(r.deps);
    expect(out.ran).toBe(false);
    expect(r.branches).toEqual([]);
    expect(r.states).toEqual([]);
  });

  it('runs a day later, and skips a version it already prepared', async () => {
    const r = rig(
      { wingfoil: ['0.3.2', '0.3.3'] },
      { readState: () => ({ lastRun: '2026-11-30T05:00:00.000Z', seen: { wingfoil: '0.3.3' } }) },
    );
    const out = await runWatch(r.deps);
    expect(out.ran).toBe(true);
    expect(r.branches).toEqual([]);
  });
});

describe('the record file (8)', () => {
  it('names the release, the changelog read and what was not moved', async () => {
    const r = rig({ wingfoil: ['0.3.2', '0.3.3'] });
    await runWatch(r.deps);
    const record = r.written.get('docs/release-watch/wingfoil-0.3.3.md') ?? '';
    expect(record).toContain('0.3.3');
    expect(record).toContain('log wingfoil v0.3.2..v0.3.3');
    expect(record).toMatch(/not moved/i);
    expect(record).toContain('package-lock.json');
    expect(record).toMatch(/arm digests/i);
  });
});

describe("the watch's output passes the gates pre-review applies to a changed file (round 4)", () => {
  it.each(CASES)(
    '%s: every file of the plan is within the Markdown and Prettier rules',
    async (name, registry) => {
      const r = rig(registry);
      await runWatch(r.deps);
      expect(r.written.size, name).toBeGreaterThan(0);
      const problems: string[] = [];
      for (const [path, content] of r.written) {
        // The Markdown rule: scripts/pre-review.sh's markdown stage calls this same function.
        if (path.endsWith('.md')) problems.push(...markdownProblems(path, content));
        // `prettier --check`, with the repository's own config (its .prettierignore leaves docs/ and Markdown out).
        if (/\.(ya?ml|json)$/.test(path)) {
          const options = await resolveConfig(repoPath(path));
          if (!(await prettierCheck(content, { ...options, filepath: repoPath(path) })))
            problems.push(`${path}: prettier --check would rewrite it`);
        }
      }
      expect(problems, name).toEqual([]);
    },
  );

  it('wraps prose, leaves a fence verbatim, and the gate refuses a long line outside one', () => {
    const long = `- ${'word '.repeat(40).trim()}`;
    const wrapped = wrapProse([long, '```', 'x'.repeat(130), '```']);
    expect(wrapped.slice(0, -3).every((l) => l.length <= 120)).toBe(true);
    expect(wrapped.at(-2)).toHaveLength(130);
    expect(wrapped[1]?.startsWith('  ')).toBe(true);
    expect(markdownProblems('a.md', `${long}\n`)).toHaveLength(1);
    expect(markdownProblems('a.md', `${wrapped.join('\n')}\n`)).toEqual([]);
    expect(markdownProblems('a.md', 'short')).toEqual(['a.md: no newline at the end']);
  });
});
