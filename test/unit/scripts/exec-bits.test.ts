// trunk:task-167 — scripts/exec-bits.mjs: a tracked *.sh with a shebang is mode 100755; a sourced library is exempt.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { modeProblems, parseLsFiles } from '../../../scripts/exec-bits.mjs';

const root = resolve(__dirname, '../../..');

describe('exec-bits (task-167)', () => {
  it('names a shebang script committed as 100644', () => {
    expect(modeProblems([{ mode: '100644', path: 'scripts/a.sh', head: '#!/usr/bin/env bash' }])).toEqual([
      'scripts/a.sh: starts with a shebang but is mode 100644; run git update-index --chmod=+x scripts/a.sh',
    ]);
  });

  it('accepts a shebang script at 100755', () => {
    expect(modeProblems([{ mode: '100755', path: 'a.sh', head: '#!/bin/bash' }])).toEqual([]);
  });

  it('exempts a sourced library (no shebang) and a non-.sh file', () => {
    expect(
      modeProblems([
        { mode: '100644', path: 'lib.sh', head: '# Sourced, never run' },
        { mode: '100644', path: 'x.mjs', head: '#!/usr/bin/env node' },
      ]),
    ).toEqual([]);
  });

  it('parses git ls-files -s -z rows and skips a malformed one (bug-058, task-208)', () => {
    const out = '100755 abc 0\tscripts/a.sh\0no-tab-row\0\tscripts/nomode.sh\x00100644 def 0\tb.sh\0';
    expect(parseLsFiles(out)).toEqual([
      { mode: '100755', path: 'scripts/a.sh', head: '' },
      { mode: '100644', path: 'b.sh', head: '' },
    ]);
  });

  it('holds for every tracked script of this repository', () => {
    const run = spawnSync('node', ['scripts/exec-bits.mjs'], { cwd: root, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });
});
