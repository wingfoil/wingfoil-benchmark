import { defineConfig } from 'vitest/config';

/** The runs against the real Docker (`npm run test:docker`): outside `npm test` and its coverage. */
export default defineConfig({
  test: {
    include: ['test/docker/**/*.test.ts'],
    testTimeout: 600_000,
    hookTimeout: 600_000,
    // No desktop notice (bug-061): NOTIFY_VARIABLE in src/runner/machine.ts.
    env: { WINGFOIL_BENCHMARK_NOTIFY: 'off' },
  },
});
