import type { StoredArgumentIntent } from '../argumentSelection/types';
/** The public ephemeral Explorer entry. Live handles are never reconstructed from stored views. */
import {
  createSchoolProofProvider,
  registerSchoolProofSession,
  schoolProofProviderOf,
  type SchoolProofAdoption,
} from './schoolProofProvider';
import type { SchoolProofSearchJob, SchoolProofTransfer } from './schoolProofSearchTypes';
import { probeSchoolProofExploration } from './schoolProofSupport';
import { createGuidedSession, guidedContinuationControl } from './session';
import type { SchoolProofAction, SchoolProofExplorationLanguage, SchoolProofGoal } from './schoolProofLanguage';
import type {
  ExplorationAdmission,
  ExplorationLanguage,
  ExplorationRequest,
  ExplorationResult,
  ExplorationState,
  ExplorationView,
  SolutionExploration,
} from './types';

export { probeSchoolProofExploration } from './schoolProofSupport';

export * from './types';

export * from './schoolProofLanguage';

export type { SchoolProofAdoption } from './schoolProofProvider';
export type { SchoolProofSearchJob, SchoolProofTransfer } from './schoolProofSearchTypes';

/**
 * What a search for further ways needs to stay compatible with the active `state`: the conclusions performed on its
 * path and the method choices made and not yet performed. Plain data; it grants no authority.
 */
export function schoolProofSearchJob<L extends ExplorationLanguage>(
  session: SolutionExploration<L>,
  state: ExplorationState,
  replaceGoal?: SchoolProofGoal,
): ExplorationResult<SchoolProofSearchJob> {
  const provider = schoolProofProviderOf(session),
    control = guidedContinuationControl(session);
  if (!provider || !control) return { ok: false, reason: 'unsupported-operation' };
  const target = control.target(state);
  if (!target.ok) return target;
  const job = provider.searchJob({
    ...(target.value as Parameters<typeof provider.searchJob>[0]),
    ...(replaceGoal ? { replaceGoal } : {}),
  });
  return job ? { ok: true, value: job } : { ok: false, reason: 'no-continuation' };
}

/**
 * Whether a saved action names the choice a session offers: the same action, or one the session shows as the same way
 * (a theorem read from the other leg, a pair of lines in the other order).
 */
export function sameSchoolProofChoice<L extends ExplorationLanguage>(
  session: SolutionExploration<L>,
  first: L['action'],
  second: L['action'],
): boolean {
  return schoolProofProviderOf(session)?.sameChoice(first as SchoolProofAction, second as SchoolProofAction) ?? false;
}

/**
 * Installs what a search found for `state`, which must still be the active one. Every proof is replayed freshly by
 * the competition that would have retained it and finalized by its family before it joins the session; a proof that
 * fails either is refused and the rest still join. Handles already issued stay valid.
 */
export function adoptSchoolProofs<L extends ExplorationLanguage>(
  session: SolutionExploration<L>,
  state: ExplorationState,
  proofs: readonly SchoolProofTransfer[],
): ExplorationResult<{ readonly view: ExplorationView<L>; readonly adoption: SchoolProofAdoption }> {
  const provider = schoolProofProviderOf(session),
    control = guidedContinuationControl(session);
  if (!provider || !control) return { ok: false, reason: 'unsupported-operation' };
  let adoption: SchoolProofAdoption | undefined;
  const installed = control.install(state, () => {
    adoption = provider.adopt(proofs);
  });
  return installed.ok && adoption
    ? { ok: true, value: { view: installed.value, adoption } }
    : installed.ok
      ? { ok: false, reason: 'binding-changed' }
      : installed;
}

/** Freshly reconstruct a bounded selected argument before installing its offered worksheet moves. */
export function adoptSchoolArgument<L extends ExplorationLanguage>(
  session: SolutionExploration<L>,
  state: ExplorationState,
  argument: StoredArgumentIntent,
): ExplorationResult<{ readonly view: ExplorationView<L>; readonly adoption: SchoolProofAdoption }> {
  const provider = schoolProofProviderOf(session),
    control = guidedContinuationControl(session);
  if (!provider || !control) return { ok: false, reason: 'unsupported-operation' };
  let adoption: SchoolProofAdoption | undefined;
  const installed = control.install(state, () => {
    adoption = provider.adoptArgument(argument);
  });
  return installed.ok && adoption
    ? { ok: true, value: { view: installed.value, adoption } }
    : installed.ok
      ? { ok: false, reason: 'binding-changed' }
      : installed;
}

/**
 * Ordinary synthetic questions open on the generic school-proof provider; so does a native section question the native entry refuses.
 */
export function createSolutionExploration(request: ExplorationRequest): ExplorationAdmission<SchoolProofExplorationLanguage> {
  return createSchoolExploration(request, false);
}
/** Internal source-owned dual restoration; public request options still validate against the ordinary profile. */
export function createSolutionExplorationRecovery(
  request: ExplorationRequest,
  argument?: StoredArgumentIntent,
): ExplorationAdmission<SchoolProofExplorationLanguage> {
  return createSchoolExploration(request, true, argument);
}
function createSchoolExploration(
  request: ExplorationRequest,
  recovery: boolean,
  argument?: StoredArgumentIntent,
): ExplorationAdmission<SchoolProofExplorationLanguage> {
  const support = probeSchoolProofExploration(request);
  if (!support.supported) return { status: 'unsupported', reason: support.reason };
  try {
    const provider = createSchoolProofProvider(request, recovery, argument);
    // A complete witness admits actions; supported distance preparation may instead admit only its unanswered target.
    provider.advance();
    if (!provider.witnesses.length && !provider.pendingGoal) return { status: 'unsupported', reason: 'input' };
    const session = createGuidedSession(provider);
    registerSchoolProofSession(session, provider);
    return { status: 'ready', session };
  } catch {
    return { status: 'unsupported', reason: 'input' };
  }
}
