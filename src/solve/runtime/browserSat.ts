import {
  resourceClosureDecisionView,
  type ResourceClosureDecision,
  type ResourceClosureDecisionBinding,
  type ResourceClosureCnfSnapshot,
  type ResourceClosureDecisionView,
  type ResourceClosureSatModel,
} from '../claim/resourceClosureEncoding';
import {
  runBrowserSatModule,
  type BrowserSatBounds,
  type BrowserSatLedger,
  type BrowserSatProofCheck,
  type BrowserSatStop,
} from './browserSatModule';

export { BROWSER_SAT_LIMITS } from './browserSatModule';
export type { BrowserSatBounds, BrowserSatLedger } from './browserSatModule';
declare const receiptBrand: unique symbol;
export interface BrowserSatUnsatReceipt {
  readonly [receiptBrand]: true;
}
export interface BrowserSatUnsatEvidence {
  readonly binding: ResourceClosureDecisionBinding;
  readonly check: BrowserSatProofCheck;
}
interface OwnedReceipt {
  readonly decision: ResourceClosureDecision;
  readonly cnf: ResourceClosureCnfSnapshot;
  readonly evidence: BrowserSatUnsatEvidence;
}
const receipts = new WeakMap<BrowserSatUnsatReceipt, OwnedReceipt>();
export type BrowserSatResult =
  | { readonly status: 'sat'; readonly model: ResourceClosureSatModel; readonly ledger: BrowserSatLedger }
  | { readonly status: 'checked-unsat'; readonly receipt: BrowserSatUnsatReceipt; readonly ledger: BrowserSatLedger }
  | { readonly status: 'inconclusive'; readonly reason: BrowserSatStop; readonly ledger: BrowserSatLedger };
export type BrowserSatProofResult = Exclude<BrowserSatResult, { readonly status: 'sat' }>;

function issueReceipt(
  decision: ResourceClosureDecision,
  view: ResourceClosureDecisionView,
  check: BrowserSatProofCheck,
  ledger: BrowserSatLedger,
): Extract<BrowserSatResult, { status: 'checked-unsat' }> {
  const receipt = Object.freeze({}) as BrowserSatUnsatReceipt;
  const evidence = Object.freeze({ binding: view.binding, check });
  receipts.set(receipt, { decision, cnf: view.cnf, evidence });
  return Object.freeze({ status: 'checked-unsat', receipt, ledger });
}

/** A CNF theorem only; source, finite catalogue and native publication remain with the orchestrator. */
export async function runBrowserSatDecision(decision: ResourceClosureDecision, bounds: BrowserSatBounds): Promise<BrowserSatResult> {
  let view;
  try {
    view = resourceClosureDecisionView(decision);
  } catch {
    const rejected = await runBrowserSatModule(undefined, bounds);
    if (rejected.status !== 'inconclusive') throw new Error('An unauthenticated CNF reached the browser backend');
    return rejected;
  }
  const result = await runBrowserSatModule(view.cnf, bounds);
  if (result.status === 'sat')
    return Object.freeze({ status: 'sat', model: Object.freeze({ binding: view.binding, values: result.values }), ledger: result.ledger });
  if (result.status !== 'checked-unsat') return result;
  // This path accepts no caller-supplied checker, digest or backend status. The
  // private record is created only after the pinned independent module checks
  // this exact CNF and the complete bounded proof, including an empty clause.
  return issueReceipt(decision, view, result.check, result.ledger);
}

/** Check an untrusted LRAT artifact with the same fixed checker, without rerunning SAT. */
export async function verifyBrowserSatProof(
  decision: ResourceClosureDecision,
  proof: Uint8Array,
  bounds: BrowserSatBounds,
): Promise<BrowserSatProofResult> {
  let view;
  try {
    view = resourceClosureDecisionView(decision);
  } catch {
    /* An invalid decision uses the common refusal/accounting path. */
  }
  const validProof = proof instanceof Uint8Array;
  const pending = runBrowserSatModule(view && validProof ? view.cnf : undefined, bounds, validProof ? proof : new Uint8Array());
  proof = new Uint8Array();
  const result = await pending;
  if (!view || !validProof || result.status === 'sat')
    return Object.freeze({ status: 'inconclusive', reason: 'invalid-query', ledger: result.ledger });
  return result.status === 'checked-unsat' ? issueReceipt(decision, view, result.check, result.ledger) : result;
}

/** Reauthenticate immediately before updating a bound; cloned receipts carry no authority. */
export function browserSatUnsatReceipt(receipt: unknown, decision: ResourceClosureDecision): BrowserSatUnsatEvidence | undefined {
  if (!receipt || typeof receipt !== 'object') return undefined;
  const owned = receipts.get(receipt as BrowserSatUnsatReceipt);
  if (!owned || owned.decision !== decision) return undefined;
  try {
    const current = resourceClosureDecisionView(decision);
    return current.binding === owned.evidence.binding && current.cnf === owned.cnf ? owned.evidence : undefined;
  } catch {
    return undefined;
  }
}
