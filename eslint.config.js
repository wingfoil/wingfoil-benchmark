import { join } from 'node:path';

import js from '@eslint/js';
import tseslint from 'typescript-eslint';

import { moduleBoundaries } from './eslint/module-boundaries.js';

export default tseslint.config(
  // `spikes/` holds throwaway probes and whatever an agent wrote while being probed: it is evidence,
  // not project code, and it is never built or published.
  {
    ignores: [
      'dist/',
      'coverage/',
      'docs/',
      'runs/',
      'results/',
      'spikes/',
      // The external workflow runner's common files, copied unchanged at their tag (task-177).
      'scripts/runner/',
      'scripts/checks/',
      'scripts/lib/',
      'scripts/setup/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Node build scripts, and the scoring image's reporter: plain ESM with the Node globals ESLint's
    // browser-less base config omits.
    files: ['scripts/**/*.mjs', 'docker/**/*.mjs'],
    languageOptions: { globals: { URL: 'readonly', console: 'readonly', process: 'readonly' } },
  },
  {
    // A scenario version is hashed over its bytes (REQ-FMT-09): an oracle file is not edited after its version has
    // been dry-run, so two strict style rules give way for S1's create-patch applier (task-050), which indexes paths it
    // has checked and deletes the member a patch names, the same bytes in every version of S1 (task-131).
    files: ['scenarios/S1/*/oracle/create-patch/applier.mts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-dynamic-delete': 'off',
    },
  },
  {
    // A row of REQUIREMENT_ROWS' variable is read through `variableValue` alone (task-197's review round 4, N11), which
    // the textual scan in test/unit/cli/requirement-rows.test.ts only partly sees (a destructuring, an alias): no source
    // reads `process.env` at all, but preflight.ts and the four that read a variable no row names (the child
    // processes' environment, the git configuration the publication port refuses, the notification and the
    // sleep-inhibit switches of the machine). A new reader of the environment is one more name below, said and reviewed.
    files: ['src/**/*.{ts,mts,cts,tsx}'],
    ignores: [
      'src/cli/preflight.ts',
      'src/core/ports/process.ts',
      'src/core/ports/publish.ts',
      'src/arms/history.ts',
      'src/runner/machine.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='env'][object.name='process']",
          message: "Read a row's variable through variableValue (src/cli/preflight.ts), not process.env.",
        },
        {
          selector: "MemberExpression[computed=true][property.value='env'][object.name='process']",
          message: "Read a row's variable through variableValue (src/cli/preflight.ts), not process['env'].",
        },
        {
          selector: "MemberExpression[property.name='env'][object.property.name='process']",
          message:
            "Read a row's variable through variableValue (src/cli/preflight.ts), not globalThis.process.env.",
        },
        {
          // `const { env } = process`, `const p = process`, `p = process`: the object, taken whole, reaches `env`.
          selector: "VariableDeclarator[init.name='process'], AssignmentExpression[right.name='process']",
          message:
            "Read a row's variable through variableValue (src/cli/preflight.ts); process is not aliased or destructured.",
        },
        {
          // `import { env } from 'node:process'`, `import * as p from 'node:process'`.
          selector: 'ImportDeclaration[source.value=/^(node:)?process$/]',
          message: "Read a row's variable through variableValue (src/cli/preflight.ts), not node:process.",
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,mts,cts,tsx}'],
    plugins: { bench: { rules: { 'module-boundaries': moduleBoundaries } } },
    rules: { 'bench/module-boundaries': ['error', { srcRoot: join(import.meta.dirname, 'src') }] },
  },
);
