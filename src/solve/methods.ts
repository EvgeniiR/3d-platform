import { searchBoundary, type SearchBoundary, type SolveSearchDiagnostics } from './searchDiagnostics';
import { SearchSuspended } from './claim/searchAllowance';
import { tr } from '../i18n/messages';
/** One registry serves authoring, presentation, and the task book. */
import { KIND_METHODS } from './methodSupport';
import { solve, solveAmong } from './solvers';
import { canonicalFaces } from './solveInputFaces';
import { FIGURE_TARGET, usesBodyFormulas, type SolveInput } from './types';
import type { Solution, SolveOutcome, SolutionMethod, TaskKind } from './types';

export { getSolutionMethodSpec } from './solutionMethodSpecs';
import { getSolutionMethodSpec, SOLUTION_METHODS, type SolutionMethodSpec } from './solutionMethodSpecs';

export interface SolutionMethodOption extends SolutionMethodSpec {
  available: boolean;
  /** Actual completed argument; separate from the stable method category. */
  argument?: Solution['argument'];
  reason?: string;
  /** A solver exception is execution failure, not an ordinary unsupported configuration. */
  failure?: { reason: 'internal-error'; detail?: string };
  /** The command's clock stopped this method's search; the worker's resume decides it, so this list is not the last. */
  undecided?: boolean;
  /** Evidence behind a failed attempt; bounded search is not mathematical unavailability. */
  boundary?: SearchBoundary;
  /** Transient evidence from the actual method solve; availability never reruns it for diagnostics. */
  search?: SolveSearchDiagnostics;
}

/** A search the command's clock stopped has answered nothing yet: no outcome, and nothing of it is remembered. */
function decided(run: () => SolveOutcome): SolveOutcome | null {
  try {
    return run();
  } catch (error) {
    if (!(error instanceof SearchSuspended)) throw error;
    return null;
  }
}

export function getMethodOptions(
  kind: TaskKind,
  rawInput: SolveInput,
  selected?: { method: SolutionMethod; outcome: Extract<SolveOutcome, { ok: true }> },
): SolutionMethodOption[] {
  const input = canonicalFaces(rawInput);
  const bodyFormulas = usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET);
  const results = SOLUTION_METHODS.map(({ method }) => ({
    method,
    // A refusal's advice must not independently rediscover the selected method.
    result:
      selected?.method === method
        ? selected.outcome
        : decided(() =>
            selected
              ? solveAmong(kind, { ...input, method, scale: null }, [selected.method])
              : solve(kind, { ...input, method, scale: null }),
          ),
  }));
  // A refusal ends by sending the teacher to another method; it may only send them to one that
  // answers these data, since the list shows the others as unavailable. The unavailable ones are
  // worded again knowing which methods those are.
  const answering = results.filter(({ result }) => result?.ok).map(({ method }) => method);
  return results.map(({ method, result }) => {
    const spec = getSolutionMethodSpec(method, kind, bodyFormulas);
    if (!result) return { ...spec, available: false, undecided: true, reason: tr('Этот метод ещё проверяет задачу…') };
    if (result.ok)
      return { ...spec, available: true, argument: result.solution.argument, ...(result.search ? { search: result.search } : {}) };
    const named = KIND_METHODS[kind].some((other) => other !== method && !answering.includes(other));
    const refusal = named || selected ? (decided(() => solveAmong(kind, { ...input, method, scale: null }, answering)) ?? result) : result;
    return {
      ...spec,
      available: false,
      ...(result.search ? { boundary: searchBoundary(result.search) ?? undefined } : {}),
      reason: refusal.ok ? result.error : refusal.error,
      ...(result.reason === 'internal-error'
        ? { failure: { reason: result.reason, ...(result.detail ? { detail: result.detail } : {}) } }
        : {}),
      ...(result.search ? { search: result.search } : {}),
    };
  });
}
