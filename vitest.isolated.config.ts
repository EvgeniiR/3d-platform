import { defineConfig } from 'vitest/config';
import { ISOLATED, ISOLATED_REGRESSION, testTimeout, workerCount } from './vitest.shared';

/** The files that need a fresh module graph, each in its own process (see `vitest.shared.ts`). */
export default defineConfig({
  test: {
    environment: 'node',
    runner: './src/test/acknowledgedRunner.ts',
    maxWorkers: workerCount(),
    minWorkers: workerCount(),
    testTimeout,
    hookTimeout: 60_000,
    pool: 'forks',
    // See `vitest.config.ts`: a bounded heap keeps several workers from swapping.
    poolOptions: { forks: { execArgv: ['--max-old-space-size=2048'] } },
    setupFiles: ['src/test/resetSharedState.ts', 'src/test/yieldBetweenTests.ts'],
    projects: [
      { extends: true, test: { name: 'unit-isolated', include: ISOLATED } },
      { extends: true, test: { name: 'regression-isolated', include: ISOLATED_REGRESSION } },
    ],
  },
});
