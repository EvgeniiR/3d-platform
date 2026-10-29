/** The exploration limits a request may lower but never raise. Kept apart from the owned-request machinery so the main thread can import it. */
import { EXPLORATION_LIMITS, type ExplorationLimits, type ExplorationRequest } from './types';
import { RETENTION_CEILINGS } from './schoolProofAccounting';

export const SCHOOL_PROOF_LIMITS: Readonly<ExplorationLimits> = Object.freeze({
  ...EXPLORATION_LIMITS,
  witnesses: RETENTION_CEILINGS.witnesses,
});
const NATIVE_LIMITS: Readonly<ExplorationLimits> = Object.freeze({
  ...EXPLORATION_LIMITS,
  macros: 64,
  states: 1 + 2 * EXPLORATION_LIMITS.witnesses * 64,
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

/** The native profile keeps its existing three witnesses and its own macro/state capacities. */
export function admittedNativeExplorationLimits(request: ExplorationRequest): Readonly<ExplorationLimits> {
  const limits = admittedLimits(request, NATIVE_LIMITS);
  return Object.freeze({ ...limits, states: Math.min(limits.states, 1 + 2 * limits.witnesses * limits.macros) });
}
