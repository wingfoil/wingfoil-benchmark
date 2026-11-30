// task-176 (dl-034): the release watch. Every input is injected: a registry fixture, the clone's tags, the pins, a
// state file and a recording git double. No network, no agent, no spending.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  classify,
  latestStable,
  runWatch,
  type WatchDeps,
  type WatchState,
} from '../../src/release-watch/index.js';
import { repoPath } from '../support/paths.js';

const REFERENCE = readFileSync(repoPath('campaigns/presets/reference.yaml'), 'utf8');
const PACKAGE_JSON = JSON.stringify(
  { name: 'x', devDependencies: { wingfoil: 'npm:wingfoil@0.3.2', tsx: '4.23.15' } },
  null,
  2,
);

interface Rig {
  deps: WatchDeps;
  branches: string[];
  written: Map<string, string>;
  commits: string[];
  states: WatchState[];
  printed: string[];
}

function rig(registry: Record<string, string[]>, over: Partial<WatchDeps> = {}): Rig {
  const r: Rig = {
    branches: [],
    written: new Map(),
    commits: [],
    states: [],
    printed: [],
    deps: undefined as never,
  };
  r.deps = {
    now: () => new Date('2026-12-01T06:00:00Z'),
    env: {},
    registry: (pkg) => registry[pkg] ?? [],
    changelog: (tool, from, to) => `log ${tool} ${from}..${to}`,
    pins: () => ({ wingfoil: '0.3.2', 'claude-code': '2.1.300', codex: '0.162.1' }),
    readFile: (path) => (path === 'package.json' ? PACKAGE_JSON : REFERENCE),
    readState: () => undefined,
    writeState: (s) => r.states.push(s),
    currentBranch: () => r.branches.at(-1) ?? 'main',
    createBranch: (name) => r.branches.push(name),
    writeFile: (path, content) => r.written.set(path, content),
    commit: (message) => r.commits.push(message),
    print: (line) => r.printed.push(line),
    ...over,
  };
  return r;
}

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
    const campaign = r.written.get('campaigns/drafts/wingfoil-0.3.3.yaml') ?? '';
    expect(campaign).toContain('extends: presets/harness-vs-docs.yaml');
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
    const dry = r.written.get('campaigns/drafts/wingfoil-0.3.3.dry-run.yaml') ?? '';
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
    const campaign = r.written.get('campaigns/drafts/wingfoil-0.4.0.yaml') ?? '';
    expect(campaign).toContain('extends: presets/reference.yaml');
    expect(campaign).toContain('version: v0.4.0');
    const profile = r.written.get('campaigns/drafts/wingfoil-0.4.0.dry-run.yaml') ?? '';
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
    const dry = r.written.get('campaigns/drafts/claude-code-2.1.301.dry-run.yaml') ?? '';
    expect(dry).toContain('version: 2.1.301');
    expect(r.written.has('campaigns/drafts/claude-code-2.1.301.yaml')).toBe(false);
    expect(r.written.get('docs/release-watch/claude-code-2.1.301.md')).toMatch(/upper bound/i);
    expect(r.written.has('package.json')).toBe(false);
  });

  it('an agent major drafts the full campaign', async () => {
    const r = rig({ '@openai/codex': ['0.162.1', '1.0.0'] });
    await runWatch(r.deps);
    expect(r.branches).toEqual(['release-watch/codex-1.0.0']);
    expect(r.written.get('campaigns/drafts/codex-1.0.0.yaml')).toContain('extends: presets/reference.yaml');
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
  it('refuses to write while on main without having cut its branch', async () => {
    const r = rig({ wingfoil: ['0.3.2', '0.3.3'] }, { createBranch: () => undefined });
    await expect(runWatch(r.deps)).rejects.toThrow(/main/);
    expect(r.written.size).toBe(0);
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
