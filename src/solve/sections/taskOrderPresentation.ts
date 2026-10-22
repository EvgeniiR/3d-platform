import type { SectionExplanationProfile } from './nativeBoxSectionExplanation';
import { crossSection } from '../../geometry/section';
import { classifyPolygon } from '../../geometry/polygonKind';
import { plainName } from '../../math/format';
import { vEq } from '../../math/vec3';
import type { PointId, RenderedProof } from '../claim/types';
import type { PresentationRecord } from '../claim/presentationFinalize';
import { planeOfSlot } from '../givenPlane';
import { sectionLabels } from '../helpers';
import { sectionInNamedOrder } from '../planeNames';
import { sectionKindAnswer } from '../sectionKind';
import type { Solution, SolveInput } from '../types';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import type { PreparedSectionTask } from './prepare';
import type { SectionOutcome } from './solve';
import { renderSectionSolution } from './templates';

type ProvedSection = Pick<Extract<SectionOutcome, { readonly status: 'proved' }>, 'snapshot' | 'proof' | 'planId' | 'renderPlan'> &
  ({ readonly kind: 'section' } | { readonly kind: 'section-kind'; readonly sectionKind: import('../claim/types').SectionKindValue });

/**
 * A proved section written the way the coordinate method writes it: its auxiliary vertices carry
 * the names `sectionLabels` gives the polygon, so a teacher who switches methods on one task reads
 * the same letters, and a classification answers with the same sentence and defining relation.
 * Null when the task's own plane does not trace the proved boundary, so the caller keeps the plain proof.
 */
export function presentSectionInTaskOrder(
  input: SolveInput,
  prepared: PreparedSectionTask,
  outcome: ProvedSection,
  cycleIds: readonly PointId[],
  explanationProfile?: SectionExplanationProfile,
): {
  readonly solution: Solution;
  readonly rendered: RenderedProof;
  readonly gaps: readonly string[];
  readonly derivation: PresentationRecord;
} | null {
  const cycle = cycleIds.map((id) => outcome.proof.points[id]);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const exact = crossSection(input.faces ?? [], given.plane);
  if (!exact.ok || exact.section.kind !== 'polygon') return null;
  const polygon = sectionInNamedOrder(exact.section.polygon, input.planeNames);
  if (polygon.length !== cycle.length || !cycle.every((at) => polygon.some((point) => vEq(at, point)))) return null;
  const labels = sectionLabels(polygon, input.allPoints);
  const fixedNames = Object.fromEntries(
    cycleIds.flatMap((id, i) =>
      outcome.snapshot.points[id].origin === 'auxiliary'
        ? [[id, plainName(labels[polygon.findIndex((at) => vEq(at, cycle[i]))].display)]]
        : [],
    ),
  );
  const recipe = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!.recipe;
  const rendered = renderSectionSolution(
    outcome.snapshot,
    outcome.proof,
    SECTION_RULES,
    recipe,
    createSectionRenderPolicy(prepared.plans.map((plan) => plan.snapshot)),
    outcome.renderPlan,
    fixedNames,
    explanationProfile,
  );
  if (outcome.kind !== 'section-kind')
    return { solution: rendered.solution, rendered: rendered.rendered, gaps: rendered.gaps, derivation: rendered.derivation };
  // The classification names the kind only after the replayed goal certified the same exact kind.
  const classification = classifyPolygon(polygon);
  if (classification.code !== outcome.sectionKind) return null;
  return {
    solution: { ...rendered.solution, ...sectionKindAnswer(classification, labels) },
    rendered: rendered.rendered,
    gaps: rendered.gaps,
    derivation: rendered.derivation,
  };
}
