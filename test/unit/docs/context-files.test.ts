// task-189 (dl-044) — the context files at the repository's root: AGENTS.md for any agent CLI, CLAUDE.md importing it,
// and .mcp.json with the pinned WingFoil MCP server. The runner's journal showed `context.files` empty in every step,
// so the project's rules reached an agent only through the prompt. They are public: no machine path, no home folder.
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';

const read = (name: string): string => readFileSync(repoPath(name), 'utf8');

describe('the context files at the root (task-189, dl-044)', () => {
  it('has AGENTS.md, CLAUDE.md and .mcp.json', () => {
    for (const name of ['AGENTS.md', 'CLAUDE.md', '.mcp.json'])
      expect(existsSync(repoPath(name)), name).toBe(true);
  });

  it('makes CLAUDE.md import AGENTS.md, so that the rules are written once', () => {
    expect(read('CLAUDE.md')).toMatch(/^@AGENTS\.md$/m);
  });

  it('points AGENTS.md to the rules, the pinned CLI and what an agent never does', () => {
    const text = read('AGENTS.md');
    for (const ref of [
      '.wingfoil/dna.yaml',
      '.wingfoil/directives/',
      'docs/memory/',
      'npx --no-install wingfoil',
    ]) {
      expect(text, ref).toContain(ref);
    }
    expect(text, 'what an agent never does').toMatch(/never/i);
  });

  it('launches only the pinned WingFoil MCP server from .mcp.json', () => {
    const mcp = JSON.parse(read('.mcp.json')) as {
      mcpServers?: Record<string, { command?: string; args?: string[] }>;
    };
    expect(mcp.mcpServers).toEqual({
      wingfoil: { command: 'node', args: ['node_modules/wingfoil/dist/cli.js', 'mcp'] },
    });
  });

  it('names no machine path', () => {
    for (const name of ['AGENTS.md', 'CLAUDE.md', '.mcp.json']) {
      if (!existsSync(repoPath(name))) continue;
      expect(read(name), name).not.toMatch(/\/home\/|\/Users\/|~\/[A-Za-z]/);
    }
  });
});
