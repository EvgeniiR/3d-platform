import { createInitialState, reducer } from '../src/app/store';
import type { SolverRequest } from '../src/app/solverProtocol';
import { INVERSE_DIMENSION_REFERENCES } from '../src/solve/bench/references.inverse-dimensions';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../src/tasks/library';
import { taskSolveInput } from '../src/tasks/taskSolveInput';
import type { SolutionMethod } from '../src/solve/types';

/** Frozen before runtime measurement; membership never depends on measured speed or proof length. */
const INITIAL_BROWSER_RUNTIME_CASES = [
  { task: 'cube-face-diagonals', method: 'synthetic', membership: 'representative' },
  { task: 'cube-distance-point-line', method: 'synthetic', membership: 'representative' },
  { task: 'school-pyramid4-far-vertex-face-distance', method: 'synthetic', membership: 'representative' },
  { task: 'school-pyramid4-far-vertex-face-distance', method: 'volume', membership: 'representative' },
  { task: 'inverse-held-cube-space-oblique', method: 'synthetic', membership: 'held-out' },
  { task: 'inverse-held-box-faces-oblique', method: 'synthetic', membership: 'held-out' },
] as const satisfies readonly { task: string; method: SolutionMethod; membership: 'representative' | 'held-out' }[];

/** Added as representatives before the trace integration build; the original held-out set stays fixed. */
export const BROWSER_RUNTIME_CASES = [
  ...INITIAL_BROWSER_RUNTIME_CASES,
  {
    task: 'supplement1-hexprism-a1b1d',
    method: 'synthetic',
    membership: 'representative',
    cohort: 'preparation-extension',
    // This task's legacy coordinate alternative has no typed execution ledger.
    unavailableDiscovery: [
      {
        method: 'coordinate',
        search: { status: 'unavailable', family: 'coordinate', outcome: 'legacy-computation', reason: 'typed-preflight-not-retained' },
      },
    ],
  },
  { task: 'supplement1-cube-parallel-a1bc1', method: 'traces', membership: 'representative', cohort: 'trace-extension' },
  { task: 'supplement1-pyramid-mc-parallel-bd', method: 'traces', membership: 'representative', cohort: 'trace-extension' },
  {
    task: 'school-prism6-ratio-diagonal',
    method: 'volume',
    membership: 'representative',
    cohort: 'refusal-extension',
    expectation: 'refused',
  },
] as const;

export function browserRuntimeFixture(entry: (typeof BROWSER_RUNTIME_CASES)[number]) {
  const reference = INVERSE_DIMENSION_REFERENCES.find(({ task }) => task === entry.task);
  const source: LibraryTask | undefined = reference?.source ?? LIBRARY.find(({ id }) => id === entry.task);
  if (!source) throw new Error(`Unknown frozen browser runtime source: ${entry.task}`);
  if (entry.membership === 'held-out' && reference?.acceptance.membership !== 'held-out')
    throw new Error(`Browser runtime source lost its independent held-out assignment: ${entry.task}`);
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  if (entry.membership === 'held-out') {
    // The existing held-out source contract also varies labels, object order and plane order.
    scene.points.forEach((point, at) => (point.name = ['K', 'L', 'M', 'N', 'K1', 'L1', 'M1', 'N1'][at]));
    scene.points.reverse();
    slots.plane = [...(slots.plane as string[])].reverse();
  }
  const statementState = {
    mode: 'scene' as const,
    // Independent source references have authored statements, not installed task-book generators.
    edited: reference !== undefined,
    nodes: statement,
    ...(reference ? {} : { generator: { kind: 'library' as const, taskId: source.id } }),
  };
  const built = taskSolveInput({ scene, slots, taskKind: source.kind, scale: { kind: 'plain' }, statement: statementState });
  if (!built) throw new Error(`Incomplete browser runtime source: ${entry.task}`);
  const state = {
    ...reducer(reducer(createInitialState(), { type: 'load-library-task', task: source }), {
      type: 'set-solution-method',
      method: entry.method,
    }),
    scene,
    slots,
    statement: statementState,
  };
  const request: SolverRequest = {
    key: `${entry.task}/${entry.method}`,
    kind: source.kind,
    locale: 'ru',
    input: { ...built, method: entry.method, route: state.solutionRoute },
  };
  return { request, state, reference };
}
