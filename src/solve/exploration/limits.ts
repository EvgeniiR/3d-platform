/** The exploration limits a request may lower but never raise. Kept apart from the owned-request machinery so the main thread can import it. */
import { EXPLORATION_LIMITS, type ExplorationLimits, type ExplorationRequest } from './types';
import { RETENTION_CEILINGS } from './schoolProofAccounting';

export const SCHOOL_PROOF_LIMITS: Readonly<ExplorationLimits> = Object.freeze({
  ...EXPLORATION_LIMITS,
  witnesses: RETENTION_CEILINGS.witnesses,
});
/** One witness for each area method a native section offers at the root (rectangle, fan, partition), and one for a continuation from a performed step. */
const NATIVE_WITNESSES = 4;
/**
 * Every ready query retains at most one witness, so the queries a session may start are those of its witnesses plus
 * as many again for queries that retain nothing (cancelled, refused, or answered by a witness already held): a
 * spent query is not given back when the teacher backtracks, because the work it paid for is.
 */
const NATIVE_JOBS = 2 * NATIVE_WITNESSES;
const NATIVE_LIMITS: Readonly<ExplorationLimits> = Object.freeze({
  ...EXPLORATION_LIMITS,
  jobs: NATIVE_JOBS,
  witnesses: NATIVE_WITNESSES,
  macros: 64,
  states: 1 + 2 * NATIVE_WITNESSES * 64,
});

function admittedLimits(
  request: ExplorationRequest,
  profile: Readonly<ExplorationLimits> = EXPLORATION_LIMITS,
): Readonly<ExplorationLimits> {
  const limits = { ...profile };
  for (const [key, value] of Object.entries(request.options?.limits ?? {})) {
    if (!Object.hasOwn(limits, key) || !Number.isSafeInteger(value) || value < 0 || value > limits[key as keyof ExplorationLimits])
      throw Error('Invalid exploration limit');
    if (key === 'states' && value < 1) throw Error('A session requires one root state');
    limits[key as keyof ExplorationLimits] = value;
  }
  return Object.freeze(limits);
}

/** The generic profile has its existing retained-proof ceiling; an explicitly supplied lower number stays exact. */
export const admittedSchoolProofLimits = (request: ExplorationRequest) => admittedLimits(request, SCHOOL_PROOF_LIMITS);

/** Two saved school histories share one source owner, retaining at most the aggregate of their prior independent budgets. */
export function admittedSchoolRecoveryLimits(request: ExplorationRequest): Readonly<ExplorationLimits> {
  const limits = admittedSchoolProofLimits(request);
  return Object.freeze({ ...limits, states: 2 * limits.states - 1, witnesses: 2 * limits.witnesses, operations: 2 * limits.operations });
}

/** The native profile has its own witness, macro and state capacities. */
export function admittedNativeExplorationLimits(request: ExplorationRequest): Readonly<ExplorationLimits> {
  const limits = admittedLimits(request, NATIVE_LIMITS);
  return Object.freeze({ ...limits, states: Math.min(limits.states, 1 + 2 * limits.witnesses * limits.macros) });
}
