import { defineConfig } from 'vitest/config';
import { ISOLATED, ISOLATED_REGRESSION, include, integration, regression, workerCount } from './vitest.shared';

/**
 * The shared-module projects. Vitest reads the pool's isolation from the ROOT configuration only,
 * so `isolate: false` below is what lets a worker keep its modules and caches from one file to the
 * next; the projects that need a fresh module graph live in `vitest.isolated.config.ts`.
 * `scripts/vitest.mjs` (the npm scripts) runs both configurations.
 */
export default defineConfig({
  test: {
    environment: 'node',
    runner: './src/test/acknowledgedRunner.ts',
    // Each worker retains the solver and corpus caches. More forks duplicate that work and
    // compete with PGlite for memory; --maxWorkers can override this for a dedicated runner.
    maxWorkers: workerCount(),
    // The minimum equals the maximum on purpose; see `workerCount`.
    minWorkers: workerCount(),
    // Two runs sharing a machine make a 5 s test fail for no fault of its own. A test whose
    // sweep needs more than a minute states its own budget.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Importing the solver graph costs about a second per file and there are hundreds of files.
    // What would leak between files (the interface language) is reset by the first setup file.
    pool: 'forks',
    // A worker's live heap stays under about 1 GB, but V8 lets the heap of an unbounded process fill the machine's
    // memory before a major collection, and a run of several workers then swaps and stalls the runner's messages.
    poolOptions: { forks: { isolate: false, execArgv: ['--max-old-space-size=2048'] } },
    setupFiles: ['src/test/resetSharedState.ts', 'src/test/yieldBetweenTests.ts'],
    projects: [
      {
        extends: true,
        test: { name: 'unit', include, exclude: [...ISOLATED, ...regression, ...integration] },
      },
      {
        extends: true,
        test: { name: 'regression', include: regression, exclude: ISOLATED_REGRESSION },
      },
      { extends: true, test: { name: 'integration', include: integration } },
    ],
  },
});
