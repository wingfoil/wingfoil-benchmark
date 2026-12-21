// task-206 — the agents' shared permissions (dl-048, C). The tracked .claude/settings.json holds the common base for
// the software projects (the approver's coordination keeps it; 100 rules on 2026-12-21) and this repository's extras;
// .claude/settings.local.json holds only this machine's paths. The headless launches of the runner load the file too,
// where an `ask` is a refusal.
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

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
