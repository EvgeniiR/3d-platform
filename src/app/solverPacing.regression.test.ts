/** A prepared lesson returns to the same proof and the same methods on any machine: the clock of a command decides when the page hears, never what it hears. */
import { afterEach, expect, it, vi } from 'vitest';
import { resetRetainedSolverState } from '../solve/claim/retainedState';
import { getMethodOptions, type SolutionMethodOption } from '../solve/methods';
import { solve } from '../solve/solvers';
import type { SolveOutcome } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solutionProofFingerprint } from './solutionProgress';
import { createSolverExecutor } from './solverExecution';
import type { SolverResponse } from './solverProtocol';
import { createSolverWorkerExecution } from './solverWorkerExecution';

afterEach(() => {
  vi.restoreAllMocks();
  resetRetainedSolverState();
});

const list = (methods: readonly SolutionMethodOption[]) =>
  methods.map(({ method, available, reason, undecided }) => ({ method, available, reason, undecided }));
const proof = (outcome: SolveOutcome | undefined) =>
  outcome?.ok ? solutionProofFingerprint(outcome.solution, outcome.diagnostics) : outcome?.ok;

/** The whole worker path on a clock that ends after `reads` looks at it, whatever a look costs on this machine. */
function paced(kind: (typeof LIBRARY)[number]['kind'], input: Parameters<typeof solve>[1], reads: number) {
  resetRetainedSolverState();
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 2500 / reads));
  let timer: (() => void) | undefined,
    outcome: SolveOutcome | undefined,
    methods: SolutionMethodOption[] = [],
    continued = false;
  const post = (response: SolverResponse) => {
    if (response.type === 'selected') outcome = response.outcome;
    if (response.type === 'continued') outcome = response.outcome;
    if (response.type === 'methods') {
      methods = response.methods;
      if (response.continuing) continued = true;
      if (response.outcome) outcome = response.outcome;
    }
    if (response.type === 'error') throw Error(response.error);
  };
  const worker = createSolverWorkerExecution({
    execute: createSolverExecutor(),
    post,
    schedule: (callback) => (timer = callback),
    cancel: () => {},
  });
  worker.handle({ id: 1, request: { key: 'paced', kind, input, locale: 'ru' } });
  timer?.();
  vi.restoreAllMocks();
  return { outcome, methods, continued };
}

it.each([
  // The owner proves after a long search, and rivals replace its proof.
  ['tetrahedron-dihedral', 'synthetic'],
  ['cube-diagonals-perpendicular', 'synthetic'],
  // The owner refuses for budget, and the proof is the focused search's.
  ['school-pyramid4-far-vertex-face-distance', 'synthetic'],
  ['cube-section-triangle', 'traces'],
  // The method of the list that the clock stops is the trace method, which answers.
  ['cube-section-hexagon', 'coordinate'],
  // A refusal names the trace method only once the clock's stop of it is decided.
  ['cube-section-hexagon', 'volume'],
] as const)(
  'publishes the proof and the methods of an unhurried solve of %s by %s, wherever the clock stops the search',
  (id, method) => {
    const task = LIBRARY.find((entry) => entry.id === id)!;
    const input = { ...libraryInput(task).input, method };
    resetRetainedSolverState();
    const unhurried = solve(task.kind, input);
    const options = getMethodOptions(task.kind, { ...input, route: undefined }, unhurried.ok ? { method, outcome: unhurried } : undefined);
    const stops = [1, 3, 10, 30, 100, 300].map((reads) => paced(task.kind, structuredClone(input), reads));
    expect(stops.some(({ continued }) => continued)).toBe(true);
    for (const { outcome, methods } of stops) {
      expect(proof(outcome)).toBe(proof(unhurried));
      expect(list(methods)).toEqual(list(options));
    }
  },
  240_000,
);
