// task-206 — the agents' shared permissions (dl-048, C). The tracked .claude/settings.json holds the common base for
// the software projects (the approver's coordination keeps it; 100 rules on 2026-12-21) and this repository's extras;
// .claude/settings.local.json holds only this machine's paths. The file is the sessions': since runner-1.2.31 a launch
// passes --setting-sources user and reads none of it (task-216, dl-049), so what it denies is denied again by the
// runner's own lists or, where they leave it open, by permissions.deny in config/runner.yaml (task-223, dl-050).
import { existsSync, readFileSync } from 'node:fs';

import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { repoPath } from '../../support/paths.js';

type Settings = {
  enabledMcpjsonServers?: string[];
  env?: Record<string, string>;
  permissions?: { allow?: string[]; ask?: string[]; deny?: string[] };
};

const file = repoPath('.claude', 'settings.json');
const settings = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}) as Settings;
const allow = settings.permissions?.allow ?? [];
const ask = settings.permissions?.ask ?? [];
const deny = settings.permissions?.deny ?? [];

/** The four forms the WingFoil CLI is called by in a session. */
const CLI = ['npm run -s wingfoil --', 'npm run wingfoil --', 'npx --no-install wingfoil', 'npx wingfoil'];

describe("the agents' shared permissions (task-206, dl-048)", () => {
  it('is a tracked file with the WingFoil MCP server', () => {
    expect(existsSync(file), '.claude/settings.json').toBe(true);
    expect(settings.enabledMcpjsonServers).toEqual(['wingfoil']);
  });

  it("denies the approver's verbs in every form of the CLI", () => {
    for (const form of CLI) {
      for (const verb of [
        'memory approve',
        'memory reject',
        'memory deprecate',
        'memory amend',
        'workflow rekey',
      ]) {
        expect(deny, `${form} ${verb}`).toContain(`Bash(${form} ${verb} *)`);
      }
      expect(ask, `${form} workflow end`).toContain(`Bash(${form} workflow end *)`);
    }
  });

  it("denies the push to every agent: the approver pushes with the runner's sync.mjs", () => {
    for (const rule of [
      'Bash(git push)',
      'Bash(git push *)',
      'Bash(git -C * push)',
      'Bash(git -C * push *)',
    ]) {
      expect(deny, rule).toContain(rule);
      expect(ask, `${rule} also in ask`).not.toContain(rule);
    }
  });

  it("denies the runner's scripts, its files and its local configuration", () => {
    for (const rule of [
      'Bash(node scripts/runner/run.mjs)',
      'Bash(node scripts/runner/run.mjs *)',
      'Bash(node scripts/runner/gate.mjs)',
      'Bash(node scripts/runner/gate.mjs *)',
      'Bash(node scripts/runner/sync.mjs)',
      'Bash(node scripts/runner/sync.mjs *)',
      'Bash(./scripts/runner/*)',
      'Edit(scripts/runner/**)',
      'Write(scripts/runner/**)',
      'Read(**/runner.local.yaml)',
      'Bash(git diff --no-index*)',
      'Bash(git grep --no-index*)',
    ]) {
      expect(deny, rule).toContain(rule);
    }
  });

  it("holds this repository's extras", () => {
    for (const rule of [
      'Bash(npx --no-install prettier *)',
      'Bash(npx --no-install tsc *)',
      'Bash(npm run -s pre-review*)',
      'Bash(npm run -s test:runner*)',
      'Bash(nice -n 19 npx --no-install vitest run *)',
      'Bash(bash scripts/pre-review.sh *)',
    ]) {
      expect(allow, rule).toContain(rule);
    }
    // test:docker starts containers: it asks in every form the allows would let through (npm run with or without -s,
    // vitest with the docker configuration), and a headless launch is refused it (task-206's review round 1).
    for (const rule of [
      'Bash(npm run -s test:docker*)',
      'Bash(npm run test:docker*)',
      'Bash(nice -n 19 npx --no-install vitest run *docker*)',
    ]) {
      expect(ask, rule).toContain(rule);
    }
  });

  it("opens nothing that is the approver's, and repeats no rule across the lists", () => {
    const approvers =
      /\b(push|memory (approve|reject|deprecate|amend)|workflow (rekey|end|finalize)|run\.mjs|gate\.mjs|sync\.mjs|publish|release (create|delete)|reset --hard|clean)\b/;
    expect(allow.filter((rule) => approvers.test(rule))).toEqual([]);
    const all = [...allow, ...ask, ...deny];
    expect(all.filter((rule, at) => all.indexOf(rule) !== at)).toEqual([]);
  });

  it('holds the 100 rules of the common base of 2026-12-21 and the extras, and no more (task-206)', () => {
    // A rule dropped from or added to the base shows here: the base moves only through the approver's coordination,
    // and a new base is copied as it is by its own task. The four push rules moved from the base's ask to deny.
    expect([allow.length, ask.length, deny.length], 'allow, ask, deny').toEqual([49, 12, 48]);
  });

  it('names no machine path and sets no identity', () => {
    // Paths of this machine (the hold-out, the home) go into the git-ignored .claude/settings.local.json.
    expect(readFileSync(file, 'utf8')).not.toMatch(/\/home\/|~\/|\/Users\//);
    expect(settings.env ?? {}, 'env').toEqual({});
  });
});

type LaunchArgs = (access: {
  command: string;
  role: string;
  cli: string[];
  scripts: Record<string, string[]>;
  extra: string[];
  deny: string[];
}) => string[];

/**
 * Whether a Bash rule of Claude Code matches a command: `<words>:*` a prefix, `*` a wildcard, else the exact text. A
 * final ` *` that is the rule's only wildcard matches the words alone too, as `:*` does.
 */
function matchesBash(rule: string, command: string): boolean {
  const text = /^Bash\((.*)\)$/s.exec(rule)?.[1];
  if (text === undefined) return false;
  if (text.endsWith(':*')) {
    const words = text.slice(0, -2);
    return command === words || command.startsWith(words.endsWith('/') ? words : `${words} `);
  }
  if (text.endsWith(' *') && text.indexOf('*') === text.length - 1 && command === text.slice(0, -2))
    return true;
  const pattern = text.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${pattern}$`, 's').test(command);
}

/** The words of a Bash rule, with a trailing `:*` written as ` *`, or `/*` after a folder. */
const wordsOf = (rule: string) =>
  (/^Bash\((.*)\)$/s.exec(rule)?.[1] ?? '').replace(/\/:\*$/, '/*').replace(/:\*$/, ' *');

/** Whether some command may match both rules: the text before the first wildcard of one starts the other's. */
function mayOverlap(rule: string, other: string): boolean {
  const [a, b] = [rule, other].map((r) => `${wordsOf(r)} `.replace(/\*.*$/s, '')) as [string, string];
  return a.startsWith(b) || b.startsWith(a);
}

/** Commands a Bash rule matches: its last wildcard as nothing, as more letters and as more words. */
function examples(rule: string): string[] {
  const text = wordsOf(rule);
  const body = text.replace(/\*$/, '');
  const ends = body === text ? [''] : ['', 'x', ' x'];
  return ends.map((end) => (body.replaceAll('*', 'x') + end).replace(/ +/g, ' ').trim());
}

/** Whether a denial of the settings may leave a launch something open; in doubt, it does. */
function leavesOpen(rule: string, allowed: string[], denied: string[]): boolean {
  if (!rule.startsWith('Bash(')) {
    // A file rule: the runner allows Edit, Write and Read everywhere, so it needs its own denial, by absolute path too
    // (a rule without a leading slash is read from the folder of the launch).
    const [, tool, path] = /^(\w+)\((?:\*\*\/)?(.*)\)$/.exec(rule) ?? [];
    return !denied.includes(`${tool}(//**/${path})`);
  }
  if (!allowed.some((other) => other.startsWith('Bash(') && mayOverlap(rule, other))) return false;
  return examples(rule).some((command) => !denied.some((other) => matchesBash(other, command)));
}

describe('what the settings deny a session is denied to a launched agent too (task-216, task-223)', async () => {
  const runner = parse(readFileSync(repoPath('config', 'runner.yaml'), 'utf8')) as {
    permissions?: { extra?: string[]; extra_by_role?: Record<string, string[]>; deny?: string[] };
  };
  const pkg = JSON.parse(readFileSync(repoPath('package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  const lib = (await import(pathToFileURL(repoPath('scripts', 'runner', 'lib.mjs')).href)) as {
    permissionArgs: LaunchArgs;
    cliScripts: (pkg: { scripts: Record<string, string> }) => Record<string, string[]>;
    FORBIDDEN_WF: readonly string[];
  };

  /** What a launch of the role allows and denies. */
  function launch(role: string): { allowed: string[]; denied: string[] } {
    const args = lib.permissionArgs({
      command: 'claude',
      role,
      cli: ['npx', '--no-install', 'wingfoil'],
      scripts: lib.cliScripts(pkg), // as run.mjs does: the scripts that run the CLI, by their words
      extra: [...(runner.permissions?.extra ?? []), ...(runner.permissions?.extra_by_role?.[role] ?? [])],
      deny: runner.permissions?.deny ?? [],
    });
    const at = args.indexOf('--disallowedTools');
    return { allowed: args.slice(1, at), denied: args.slice(at + 1) };
  }
  /** The commands that no denial of the role's launch matches. */
  const notDenied = (role: string, commands: string[]) => {
    const { denied } = launch(role);
    return commands.filter((command) => !denied.some((rule) => matchesBash(rule, command)));
  };

  it("reads from the runner every verb that is the approver's (task-223, dl-050)", () => {
    expect([...lib.FORBIDDEN_WF].sort()).toEqual([
      'memory amend',
      'memory approve',
      'memory deprecate',
      'memory reject',
      'workflow end',
      'workflow finalize',
      'workflow rekey',
      'workflow start',
    ]);
  });

  describe.each(['developer', 'reviewer'])('launched as %s', (role) => {
    it('is left nothing open', () => {
      const { allowed, denied } = launch(role);
      expect(deny.filter((rule) => leavesOpen(rule, allowed, denied))).toEqual([]);
    });

    it("is denied the approver's verbs through npm run, silent or not, with -- or without (dl-050)", () => {
      const commands = lib.FORBIDDEN_WF.flatMap((verb) =>
        ['', ' -s', ' --silent'].flatMap((silent) =>
          ['', ' --'].map((dashes) => `npm run${silent} wingfoil${dashes} ${verb} x`),
        ),
      );
      expect(notDenied(role, commands)).toEqual([]);
    });

    it('is denied an amended commit wherever the option stands, shortened too (dl-050)', () => {
      expect(
        notDenied(role, [
          'git commit --amend',
          'git commit --amend --no-edit',
          'git commit -q --amend',
          'git commit -m x --amend --no-edit',
          'git commit --am',
          'git commit -q --am',
        ]),
      ).toEqual([]);
    });

    it('is not denied the commands its steps use (dl-050)', () => {
      const commands = [
        ...['memory submit x', 'memory show x', 'workflow status'].flatMap((verb) => [
          `npm run -s wingfoil -- ${verb}`,
          `npm run wingfoil ${verb}`,
          `npx --no-install wingfoil ${verb}`,
        ]),
        'git commit -m x',
        'git stash pop',
      ];
      expect(notDenied(role, commands)).toEqual(commands);
    });
  });

  it('tells a rule that matches a command from one that does not', () => {
    expect(matchesBash('Bash(npm run:*)', 'npm run publish')).toBe(true);
    expect(matchesBash('Bash(npm run:*)', 'npm runner')).toBe(false);
    expect(matchesBash('Bash(git push *)', 'git push')).toBe(true);
    expect(matchesBash('Bash(git -C * push *)', 'git -C x push')).toBe(false);
    expect(matchesBash('Bash(git diff * --no-index*)', 'git diff --stat --no-index a b')).toBe(true);
    expect(matchesBash('Bash(git diff --no-index*)', 'git diff --stat')).toBe(false);
  });

  it.each([
    ['Bash(git commit:*)', true],
    ['Bash(git c*)', true],
    ['Bash(git commit --no-verify*)', true],
    ['Bash(git * --no-verify*)', true],
    ['Bash(*--no-verify*)', true],
    ['Bash(node scripts/checks/governance-valid.mjs*)', true],
    ['Bash(git push *)', false], // the runner denies it
    ['Bash(gh release create *)', false], // no allow reaches it
    ['WebFetch', true],
    ['Edit(docs/memory/**)', true],
  ])('judges %s: open %s', (rule, open) => {
    const allowed = [
      'Bash(git commit:*)',
      'Bash(npm run:*)',
      'Bash(node scripts/checks/:*)',
      'Edit',
      'WebFetch',
    ];
    expect(leavesOpen(rule, allowed, ['Bash(git push:*)'])).toBe(open);
  });
});
