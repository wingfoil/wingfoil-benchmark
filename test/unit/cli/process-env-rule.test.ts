import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT, repoPath } from '../../support/paths.js';

/** The rules that fire on `code` as if it were the source file `file` of this repository. */
async function rulesFiring(code: string, file: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: REPO_ROOT });
  const [result] = await eslint.lintText(code, { filePath: repoPath(file) });
  return (result?.messages ?? []).flatMap((message) => (message.ruleId === null ? [] : [message.ruleId]));
}

describe("the environment is read through variableValue alone (task-197's review round 5, nit 3)", () => {
  it.each([
    ['a destructuring', 'const { BENCH_HOLDOUT_PATH } = process.env;\nexport default BENCH_HOLDOUT_PATH;\n'],
    ['an alias', 'const environment = process.env;\nexport default environment;\n'],
    ['an optional read', "export default process.env?.['BENCH_HOLDOUT_PATH'];\n"],
    ['a computed `env`', "export default process['env'].BENCH_HOLDOUT_PATH;\n"],
    ['a destructuring of process', 'const { env } = process;\nexport default env;\n'],
    ['an alias of process', 'const p = process;\nexport default p;\n'],
    [
      "a named import of env from 'node:process'",
      "import { env } from 'node:process';\nexport default env;\n",
    ],
    ["a namespace import of 'node:process'", "import * as p from 'process';\nexport default p;\n"],
    ['a read through globalThis', 'export default globalThis.process.env.BENCH_HOLDOUT_PATH;\n'],
  ])('refuses %s of process.env in a source file', async (_name, code) => {
    expect(await rulesFiring(code, 'src/runner/planted.ts')).toContain('no-restricted-syntax');
  });

  it('lets preflight.ts, the one reader, read it', async () => {
    expect(
      await rulesFiring('export default process.env.BENCH_HOLDOUT_PATH;\n', 'src/cli/preflight.ts'),
    ).not.toContain('no-restricted-syntax');
  });
});
