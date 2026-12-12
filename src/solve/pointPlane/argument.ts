import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { planeTriple } from '../claim/planes';
import { RAD_ONE, radCmp, radSign } from '../../math/rad';
import { authoredDivisionWitnesses } from '../definitions/declarations';
import { figureStructure } from '../planning/structure/figureStructure';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { pointPlaneRules } from '../rules/pointPlaneRegistry';
import { triangularPyramidLateralFace } from '../rules/pyramidDimensions';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { pointPlaneGoal, type PointPlaneArgumentPlan, type PointPlaneSource } from './prepare';
import { pointPlaneSemanticRenderPolicy, publishPointPlaneSemanticArgument } from './publish';

export function pointPlaneArgument(
  { context, question, source }: PointPlaneSource,
  { rules: rulesOverride, argumentPlan }: { rules?: RuleRegistry; argumentPlan?: PointPlaneArgumentPlan } = {},
) {
  const divisions = authoredDivisionWitnesses(question.point, source.points[question.point]);
  const tetrahedron = context.method === 'synthetic' && source.figure?.kind === 'regular-tetrahedron' ? source.figure : undefined;
  const base = tetrahedron && planeTriple(source, question.plane);
  const tetrahedralShare = !!(
    tetrahedron &&
    base &&
    base.every((vertex) => tetrahedron.vertices.includes(vertex)) &&
    divisions.some(
      ({ a, b, t }) =>
        tetrahedron.vertices.includes(a) &&
        tetrahedron.vertices.includes(b) &&
        base.includes(a) !== base.includes(b) &&
        radSign(t) > 0 &&
        radCmp(t, RAD_ONE) < 0,
    )
  );
  const rules =
    rulesOverride ??
    pointPlaneRules(context.method, {
      tetrahedralShare,
      nativeTriangularFace: context.method === 'volume' && !!triangularPyramidLateralFace(source, question.point, question.plane),
      // The reflected intercept transfers an equal directed edge from a native parallel family.
      reflectedIntercept: divisions.some(({ a, b }) =>
        figureStructure(source.figure).parallelClasses.some((family) => family.some((edge) => edge.includes(a) && edge.includes(b))),
      ),
    });
  return {
    goal: pointPlaneGoal(question),
    rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot: ProofSnapshot) => pointPlaneMethodPolicy(snapshot, question, argumentPlan),
    renderPolicy: () => pointPlaneSemanticRenderPolicy,
    finalize: (snapshot: ProofSnapshot, proof: ReplayedProof, plan: RenderPlan) =>
      publishPointPlaneSemanticArgument(snapshot, proof, rules, question, plan),
  };
}
