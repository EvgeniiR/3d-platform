import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

/**
 * Files that need a fresh module graph, with the reason. Everything else shares its modules
 * with the files that ran before it in the same worker.
 */
const ISOLATED = [
  // Sets the interface language to English before importing, to check what module-level `tr()`
  // constants evaluate to; a graph already loaded in Russian would answer for the wrong language.
  'src/i18n/builtins.test.ts',
  // Exercises disabled and enabled public-family boundaries without leaking test-only gate values.
  'src/tasks/publicMethodWorkflows.test.ts',
];
const ISOLATED_REGRESSION = [
  'src/i18n/builtins.regression.test.ts',
  // Opens the skew activation gate in a mocked module to test real public source proofs.
  // Its module graph must never enter the ordinary regression worker's shared cache.
  'src/solve/bench/sourceFamilies.heldOut.regression.test.ts',
  // Locally opens disabled perpendicularity and selected-part gates for actual source searches.
  'src/solve/bench/familyActivation.acceptance.regression.test.ts',
  // Opens the whole-solid gate only for actual final-dispatch and symbolic-scale acceptance.
  'src/solve/solids/publicDispatch.regression.test.ts',
  // Opens the section gate only for original retained symmetric-section source proofs.
  'src/solve/sections/retainedSymmetricSection.regression.test.ts',
];

const include = ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'];
const regression = ['src/**/*.regression.test.ts', 'src/**/*.regression.test.tsx'];
const integration = ['server/**/*.integration.test.ts'];

export default defineConfig({
  test: {
    environment: 'node',
    // Each worker retains the solver and corpus caches. More forks duplicate that work and
    // compete with PGlite for memory; --maxWorkers can override this for a dedicated runner.
    maxWorkers: Math.min(8, availableParallelism()),
    minWorkers: 1,
    // Two runs sharing a machine make a 5 s test fail for no fault of its own. A test whose
    // sweep needs more than a minute states its own budget.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    setupFiles: ['src/test/resetSharedState.ts', 'src/test/yieldBetweenTests.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include,
          exclude: [...ISOLATED, ...regression, ...integration],
          // Importing the solver graph costs about a second per file and there are over three
          // hundred files. Without isolation a worker imports it once and the next files reuse
          // the modules; what would leak between files (the interface language) is reset by the
          // first setup file.
          pool: 'forks',
          poolOptions: { forks: { isolate: false } },
        },
      },
      {
        extends: true,
        test: { name: 'unit-isolated', include: ISOLATED, pool: 'forks', poolOptions: { forks: { isolate: true } } },
      },
      {
        extends: true,
        test: {
          name: 'regression',
          include: regression,
          exclude: ISOLATED_REGRESSION,
          pool: 'forks',
          poolOptions: { forks: { isolate: false } },
        },
      },
      {
        extends: true,
        test: {
          name: 'regression-isolated',
          include: ISOLATED_REGRESSION,
          pool: 'forks',
          poolOptions: { forks: { isolate: true } },
        },
      },
      {
        extends: true,
        test: { name: 'integration', include: integration, pool: 'forks', poolOptions: { forks: { isolate: false } } },
      },
    ],
  },
});
