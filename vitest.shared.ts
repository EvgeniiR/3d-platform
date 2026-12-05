import { availableParallelism } from 'node:os';

/**
 * Files that need a fresh module graph, with the reason. Everything else shares its modules
 * with the files that ran before it in the same worker. Vitest takes the pool's isolation from the
 * root configuration only, so these run through `vitest.isolated.config.ts` (every file in a
 * fresh process) and the rest through `vitest.config.ts` (root `isolate: false`).
 */
export const ISOLATED = [
  // Reimports sweep support after resetModules while preserving the runner's live reporting bridge.
  'src/test/taskAcknowledgements.test.ts',
  // Reimport auth with a stubbed build flag that would otherwise stay cached in the shared worker.
  'src/auth/authRequest.test.ts',
  'src/auth/authService.test.ts',
  'src/auth/providerNavigation.test.ts',
  // Proxies real WASM factories for initialization, proof-corruption and trap controls.
  'src/solve/runtime/browserSatModule.test.ts',
  // Sets the interface language to English before importing, to check what module-level `tr()`
  // constants evaluate to; a graph already loaded in Russian would answer for the wrong language.
  'src/i18n/builtins.test.ts',
  // Exercises disabled and enabled public-family boundaries without leaking test-only gate values.
  'src/tasks/publicMethodWorkflows.test.ts',
  // Each of these replaces a registry or public adapter module with a gate-controlled wrapper;
  // a worker that already imported the real module would keep serving it.
  'src/solve/coordinates/publicAdapter.test.ts',
  'src/solve/solvers.measureSkewActivation.test.ts',
  'src/solve/solvers.activationGate.test.ts',
  'src/solve/solvers.activation.test.ts',
  'src/solve/sections/publicAdapter.test.ts',
  'src/solve/sections/finiteProgramCompetition.test.ts',
  'src/solve/solvers.angleDistanceActivation.test.ts',
  'src/solve/partsPublic.test.ts',
  'src/solve/perpendicularPublic.test.ts',
  'src/solve/claim/competition.test.ts',
  // Restricts only the initial execution allowance while later distance search uses real adapters.
  'src/solve/exploration/schoolProofPendingDistance.test.ts',
  'src/solve/planning/goalFallbacks.test.ts',
  'src/app/taskComputation.test.tsx',
];
export const ISOLATED_REGRESSION = [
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
  // Module mocks of a registry, adapter, scene template or the solver entry point: the mocked
  // module must be the one this file imports, not one a previous file cached in the worker.
  'src/solve/sections/retainedSectionKind.regression.test.ts',
  'src/solve/measures/generalSource.regression.test.ts',
  'src/solve/measures/triangleSubdivision.regression.test.ts',
  'src/solve/measures/sourceAcceptance.regression.test.ts',
  'src/tasks/classVariants.behaviour.regression.test.ts',
  'src/tasks/classVariants.teacher.regression.test.ts',
  'src/ui/ClassVariantsModal.regression.test.tsx',
];

export const include = ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'];
export const regression = ['src/**/*.regression.test.ts', 'src/**/*.regression.test.tsx'];
export const integration = ['server/**/*.integration.test.ts'];

// Shared runners can take twice as long on the same solver work.
export const testTimeout = process.env.CI ? 120_000 : 60_000;

/**
 * Worker count: eight at most, or the `--maxWorkers` of the command line. The minimum equals the
 * maximum because, without isolation, Tinypool ends an idle worker above the minimum and the file
 * it was about to run is lost to an unhandled "Terminating worker thread" that aborts the run;
 * the command-line value must therefore be read here, since a minimum above it is invalid.
 */
export function workerCount(): number {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i].startsWith('--maxWorkers=')
      ? argv[i].slice('--maxWorkers='.length)
      : argv[i] === '--maxWorkers'
        ? argv[i + 1]
        : undefined;
    const n = Number(value);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return Math.min(8, availableParallelism());
}
