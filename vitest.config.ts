import { defineConfig } from 'vitest/config';

/**
 * Files that need a fresh module graph, with the reason. Everything else shares its modules
 * with the files that ran before it in the same worker.
 */
const ISOLATED = [
  // Sets the interface language to English before importing, to check what module-level `tr()`
  // constants evaluate to; a graph already loaded in Russian would answer for the wrong language.
  'src/i18n/builtins.test.ts',
];

const include = ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'];

export default defineConfig({
  test: {
    environment: 'node',
    // Two runs sharing a machine make a 5 s test fail for no fault of its own. A test whose
    // sweep needs more than a minute in the full tier states its own budget.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    setupFiles: ['src/test/resetSharedState.ts', 'src/test/yieldBetweenTests.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'shared',
          include,
          exclude: ISOLATED,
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
        test: { name: 'isolated', include: ISOLATED, pool: 'forks', poolOptions: { forks: { isolate: true } } },
      },
    ],
  },
});
