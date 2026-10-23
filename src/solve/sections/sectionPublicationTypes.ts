/** Artifact descriptions and the active explanation profile; neither grants proof authority. */
import type { PresentationRecord } from '../claim/presentationFinalize';
import type { EvidenceRef, ProofSnapshot, RenderedProof, ReplayedProof } from '../claim/types';
import type { NativeProgramQuantity } from './nativeProgramQuantity';
import type { NativeSectionRuleSourceContext } from './nativeSectionRuleSource';
import type { Pt, Solution } from '../types';
import type { NativeSectionPublicationMeter } from './nativeSectionPublicationBudget';
import type { NativeSectionRulePlan } from './nativeSectionRuleRender';
import { NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';

export type SectionExplanationProfile = typeof NATIVE_SECTION_RULE_PROFILE;
export const isSectionExplanationProfile = (value: unknown): value is SectionExplanationProfile => value === NATIVE_SECTION_RULE_PROFILE;

export interface SectionArtifactInput<Profile extends string = SectionExplanationProfile> {
  readonly profile?: Profile;
  readonly snapshot: ProofSnapshot;
  readonly proof: ReplayedProof;
  readonly solution: Pick<Solution, 'steps' | 'answerTex'>;
  readonly rendered: Pick<RenderedProof, 'names' | 'diagnostics'>;
  readonly locale: 'ru' | 'en';
  readonly meter?: NativeSectionPublicationMeter;
  readonly rulePlan?: NativeSectionRulePlan;
  readonly sourceContext?: NativeSectionRuleSourceContext;
  readonly quantityContext?: {
    readonly quantity: NativeProgramQuantity;
    readonly sourcePoints: readonly Pt[];
    readonly sourceBodyIds?: readonly string[];
  };
}
export type SectionArtifactAudit<Profile extends string = SectionExplanationProfile> =
  | {
      readonly ok: true;
      readonly profile: Profile;
      readonly publication: 'checked-artifact-only';
      readonly totality: 'not-claimed';
      readonly strictComplete: boolean;
      readonly coverage: {
        readonly required: number;
        readonly direct: number;
        readonly contracted: number;
        readonly missing: readonly EvidenceRef[];
        readonly orderedPremiseRoles: number;
        readonly scalarChains: number;
        readonly contourDefinitions: number;
        readonly relationClauses: number;
        readonly certifiedConsequences: number;
      };
      readonly extraExplanationRefs: readonly EvidenceRef[];
      readonly sourceDimensionRefs: readonly string[];
      readonly unsupported: readonly string[];
      readonly derivation: PresentationRecord;
    }
  | { readonly ok: false; readonly stage: 'profile' | 'artifact'; readonly reason: string };
