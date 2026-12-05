/**
 * The one boundary where a family's finished, printed solution meets the independent displayed-derivation contract
 * (`derivationEvidence.ts`). A family adapter calls `finalizePresentation` on the output of its own template inside
 * its competition `finalize` and passes `presentationGaps` as the competition's `gaps` hook; the contract then reads
 * only the checked proof and the final printed stages, so no emitter attests to its own output. The same contract
 * runs over a published solution (`auditPublishedSolution`), which keeps public and offline review on one output.
 */
import { auditDerivation, type DerivationCoverage, type DerivationExtension } from './derivationEvidence';
import { auditSemanticPublication } from './semanticPublication';
import type { ProofSnapshot, RenderedProof, ReplayedProof } from './types';
import type { Solution, SolveProofDiagnostics } from '../types';

const DISPLAYED_DERIVATION_CONTRACT = 'displayed-derivation-v1';

/** Supplementary string-reader observations confer no mathematical publication authority. */
export interface PresentationObservation {
  readonly contract: 'displayed-derivation-observations-v1';
  readonly gaps: readonly string[];
  readonly coverage: DerivationCoverage;
  readonly extensions: readonly string[];
}

/** What the contract examined and found: transient diagnostics, never saved lesson content. */
export interface PresentationRecord {
  readonly contract: typeof DISPLAYED_DERIVATION_CONTRACT;
  /** Content gaps of the formatted argument; empty for a complete one. */
  readonly gaps: readonly string[];
  readonly coverage: DerivationCoverage;
  /** Legacy string-reader observations remain diagnostic beside an authoritative typed display check. */
  readonly supplementaryGaps?: readonly string[];
  /** Family-specific obligations that ran besides the generic contract. */
  readonly extensions: readonly string[];
  /** Each accepted mathematical producer identifies its independently checked display contract. */
  readonly semantics:
    | { readonly contract: 'independently-checked-artifact-v1'; readonly profile: string }
    | {
        readonly contract: 'semantic-explanation-v1';
        readonly gaps: readonly import('./semanticExplanationTypes').SemanticExplanationGap[];
        readonly coverage: import('./semanticExplanationTypes').CheckedSemanticExplanation['coverage'];
      };
}

/** The printed solution as the reader gets it, carrying the stage-to-theorem map of the render it came from. */
type Printed = {
  readonly solution: Pick<Solution, 'steps'>;
  readonly rendered: Pick<RenderedProof, 'names' | 'diagnostics' | 'semanticExplanation' | 'semanticLocale' | 'sectionOrder'>;
};

/** A family's finalized output together with the verdict of the contract. */
export type Finalized<R> = R & { readonly derivation: PresentationRecord };

/** A specialized exact artifact checker may consume these observations alongside its own independent readback. */
export function inspectPrintedProof(
  proof: ReplayedProof,
  printed: Printed,
  snapshot: ProofSnapshot | undefined,
  extensions: readonly DerivationExtension[] = [],
): PresentationObservation {
  const { gaps, coverage } = auditDerivation({
    proof,
    rendered: { steps: printed.solution.steps, names: printed.rendered.names, diagnostics: printed.rendered.diagnostics },
    snapshot,
    extensions,
  });
  return { contract: 'displayed-derivation-observations-v1', gaps, coverage, extensions: extensions.map((extension) => extension.id) };
}

/** Structural violations throw; content gaps are returned. */
export function checkPrintedProof(
  proof: ReplayedProof,
  printed: Printed,
  snapshot: ProofSnapshot | undefined,
  extensions: readonly DerivationExtension[] = [],
): PresentationRecord {
  if (!printed.rendered.semanticExplanation) throw Error('Ordinary publication lacks its checked semantic explanation');
  if (!snapshot) throw Error('Semantic publication lacks its mathematical source');
  const { gaps, coverage } = inspectPrintedProof(proof, printed, snapshot, extensions);
  const semantic = auditSemanticPublication(snapshot, proof, printed.rendered, printed.solution.steps)!;
  return {
    contract: DISPLAYED_DERIVATION_CONTRACT,
    gaps: [
      ...gaps.filter(
        (gap) => !/^(Conclusion is not stated|Operand is not displayed|Displayed relation uses|Displayed equation is false)/.test(gap),
      ),
      ...semantic.gaps.map((gap) => `Semantic explanation: ${gap.detail}`),
    ],
    supplementaryGaps: gaps,
    coverage,
    extensions: extensions.map((extension) => extension.id),
    semantics: { contract: 'semantic-explanation-v1', gaps: semantic.gaps, coverage: semantic.checked.coverage },
  };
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
export { presentationGaps } from './publicationGaps';

/** The same contract over a published solution and its retained evidence (after names, views, scale and localization). */
export function auditPublishedSolution(
  solution: Pick<Solution, 'steps'>,
  diagnostics: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>,
  extensions: readonly DerivationExtension[] = [],
): PresentationRecord {
  if (!diagnostics.names) throw Error('Published evidence lacks the displayed names');
  return checkPrintedProof(
    diagnostics.proof,
    {
      solution,
      rendered: {
        names: diagnostics.names,
        diagnostics: diagnostics.blocks,
        semanticExplanation: diagnostics.semanticExplanation,
        semanticLocale: diagnostics.semanticLocale,
        sectionOrder: diagnostics.sectionOrder,
      },
    },
    diagnostics.snapshot,
    extensions,
  );
}

/** The retained evidence of a published argument: the checked proof, its stage map and the displayed names, sufficient to re-audit it. */
export function retainedEvidence(
  proof: ReplayedProof,
  rendered: Pick<RenderedProof, 'names' | 'diagnostics' | 'semanticExplanation' | 'semanticLocale' | 'sectionOrder'>,
  snapshot?: ProofSnapshot,
  derivation?: PresentationRecord,
): Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }> {
  return {
    kind: 'semantic-proof',
    proof,
    blocks: rendered.diagnostics,
    names: rendered.names,
    ...(rendered.semanticExplanation ? { semanticExplanation: rendered.semanticExplanation, semanticLocale: rendered.semanticLocale } : {}),
    ...(rendered.sectionOrder ? { sectionOrder: rendered.sectionOrder } : {}),
    ...(snapshot ? { snapshot } : {}),
    ...(derivation ? { derivation } : {}),
  };
}
