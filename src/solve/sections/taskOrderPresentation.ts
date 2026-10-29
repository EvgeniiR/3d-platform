import type { NativeSectionPublicationMeter } from './nativeSectionPublicationBudget';
import { nativeSectionRuleTaskOrder, type NativeSectionRulePlan } from './nativeSectionRuleRender';
import { sectionRenderingFromProof } from './sectionRendering';
import type { SectionExplanationProfile } from './sectionPublicationTypes';
import { classifyPolygon } from '../../geometry/polygonKind';
import type { PointId, RenderedProof, RenderPlan } from '../claim/types';
import type { PresentationObservation, PresentationRecord } from '../claim/presentationFinalize';
import { sectionKindAnswer } from '../sectionKind';
import type { Solution, SolveInput } from '../types';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import type { PreparedSectionTask } from './prepare';
import type { SectionOutcome } from './solve';
import { renderSectionSolution } from './templates';
import { sectionTaskOrderFrame } from './taskOrderFrame';
import type { NativeSectionRuleSourceContext } from './nativeSectionRuleSource';
import { sectionArgumentFrame } from './argumentSource';

type ProvedSection = Pick<Extract<SectionOutcome, { readonly status: 'proved' }>, 'snapshot' | 'proof' | 'planId'> & {
  readonly renderPlan: import('../claim/schoolRenderPlanTypes').SchoolRenderPlan | NativeSectionRulePlan;
} & ({ readonly kind: 'section' } | { readonly kind: 'section-kind'; readonly sectionKind: import('../claim/types').SectionKindValue });

/**
 * A proved section written the way the coordinate method writes it: its auxiliary vertices carry
 * the names `sectionLabels` gives the polygon, so a teacher who switches methods on one task reads
 * the same letters, and a classification answers with the same sentence and defining relation.
 * Null when the task's own plane does not trace the proved boundary, so the caller keeps the plain proof.
 */
export function presentSectionInTaskOrder(
  input: SolveInput,
  _prepared: PreparedSectionTask,
  outcome: ProvedSection,
  cycleIds: readonly PointId[],
  explanationProfile?: SectionExplanationProfile,
  meter?: NativeSectionPublicationMeter,
  sourceContext?: NativeSectionRuleSourceContext,
): {
  readonly solution: Solution;
  readonly rendered: RenderedProof;
  readonly plan: RenderPlan | NativeSectionRulePlan;
  readonly gaps: readonly string[];
  readonly derivation: PresentationRecord | PresentationObservation;
} | null {
  const frame = sectionTaskOrderFrame(input, outcome.snapshot, outcome.proof.points, cycleIds);
  if (!frame) return null;
  const { polygon, labels, fixedNames } = frame;
  const recipe = sectionArgumentFrame(outcome.snapshot, outcome.proof);
  const raw = renderSectionSolution(
    outcome.snapshot,
    outcome.proof,
    SECTION_RULES,
    recipe,
    createSectionRenderPolicy([outcome.snapshot]),
    'kind' in outcome.renderPlan && outcome.renderPlan.kind === 'school-continuation' ? undefined : outcome.renderPlan,
    fixedNames,
    explanationProfile,
    meter,
    sourceContext,
  );
  const named =
    'kind' in raw.plan && raw.plan.kind === 'native-section-rule-plan'
      ? nativeSectionRuleTaskOrder({ plan: raw.plan, rendered: raw.rendered }, input)
      : undefined;
  const rendered = named ? sectionRenderingFromProof(outcome.snapshot, outcome.proof, recipe, named.plan, named.rendered) : raw;
  if (outcome.kind !== 'section-kind')
    return {
      solution: rendered.solution,
      rendered: rendered.rendered,
      plan: rendered.plan,
      gaps: rendered.gaps,
      derivation: rendered.derivation,
    };
  // The classification names the kind only after the replayed goal certified the same exact kind.
  const classification = classifyPolygon(polygon);
  if (classification.code !== outcome.sectionKind) return null;
  return {
    solution: { ...rendered.solution, ...sectionKindAnswer(classification, labels) },
    rendered: rendered.rendered,
    plan: rendered.plan,
    gaps: rendered.gaps,
    derivation: rendered.derivation,
  };
}
