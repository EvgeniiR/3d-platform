/**
 * The one boundary where a family's finished, printed solution meets the independent displayed-derivation contract
 * (`derivationEvidence.ts`). A family adapter calls `finalizePresentation` on the output of its own template inside
 * its competition `finalize` and passes `presentationGaps` as the competition's `gaps` hook; the contract then reads
 * only the checked proof and the final printed stages, so no emitter attests to its own output. The same contract
 * runs over a published solution (`auditPublishedSolution`), which keeps public and offline review on one output.
 */
import { auditDerivation, type DerivationCoverage, type DerivationExtension } from './derivationEvidence';
import type { ProofSnapshot, RenderedProof, ReplayedProof } from './types';
import type { Solution, SolveProofDiagnostics } from '../types';

export const DISPLAYED_DERIVATION_CONTRACT = 'displayed-derivation-v1';

/** What the contract examined and found: transient diagnostics, never saved lesson content. */
export interface PresentationRecord {
  readonly contract: typeof DISPLAYED_DERIVATION_CONTRACT;
  /** Content gaps of the formatted argument; empty for a complete one. */
  readonly gaps: readonly string[];
  readonly coverage: DerivationCoverage;
  /** Family-specific obligations that ran besides the generic contract. */
  readonly extensions: readonly string[];
}

/** The printed solution as the reader gets it, carrying the stage-to-theorem map of the render it came from. */
type Printed = { readonly solution: Pick<Solution, 'steps'>; readonly rendered: Pick<RenderedProof, 'names' | 'diagnostics'> };

/** A family's finalized output together with the verdict of the contract. */
export type Finalized<R> = R & { readonly derivation: PresentationRecord };

/** Structural violations throw; content gaps are returned. */
export function checkPrintedProof(
  proof: ReplayedProof,
  printed: Printed,
  snapshot: ProofSnapshot | undefined,
  extensions: readonly DerivationExtension[] = [],
): PresentationRecord {
  const { gaps, coverage } = auditDerivation({
    proof,
    rendered: { steps: printed.solution.steps, names: printed.rendered.names, diagnostics: printed.rendered.diagnostics },
    snapshot,
    extensions,
  });
  return { contract: DISPLAYED_DERIVATION_CONTRACT, gaps, coverage, extensions: extensions.map((extension) => extension.id) };
}

/** Attach the verdict on a family's finalized output; throws on a structural violation. */
export function finalizePresentation<R extends Printed>(
  finalized: R,
  proof: ReplayedProof,
  snapshot: ProofSnapshot,
  extensions: readonly DerivationExtension[] = [],
): Finalized<R> {
  return { ...finalized, derivation: checkPrintedProof(proof, finalized, snapshot, extensions) };
}

/** The competition's `gaps` hook for any family that finalizes through `finalizePresentation`. */
export function presentationGaps(finalized: unknown): readonly string[] {
  return (finalized as { readonly derivation?: PresentationRecord }).derivation?.gaps ?? [];
}

/** The same contract over a published solution and its retained evidence (after names, views, scale and localization). */
export function auditPublishedSolution(
  solution: Pick<Solution, 'steps'>,
  diagnostics: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>,
  extensions: readonly DerivationExtension[] = [],
): PresentationRecord {
  if (!diagnostics.names) throw Error('Published evidence lacks the displayed names');
  return checkPrintedProof(
    diagnostics.proof,
    { solution, rendered: { names: diagnostics.names, diagnostics: diagnostics.blocks } },
    diagnostics.snapshot,
    extensions,
  );
}

/** The retained evidence of a published argument: the checked proof, its stage map and the displayed names, sufficient to re-audit it. */
export function retainedEvidence(
  proof: ReplayedProof,
  rendered: Pick<RenderedProof, 'names' | 'diagnostics'>,
  snapshot?: ProofSnapshot,
  derivation?: PresentationRecord,
): Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }> {
  return {
    kind: 'semantic-proof',
    proof,
    blocks: rendered.diagnostics,
    names: rendered.names,
    ...(snapshot ? { snapshot } : {}),
    ...(derivation ? { derivation } : {}),
  };
}
