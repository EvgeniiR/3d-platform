/** Scalar measures open their length prerequisites in the common immutable metric workspace. */
import type { ProofContext, ProofSnapshot, RuleRegistry } from '../claim/types';
import { compileMetricGoalGraph } from '../planning/metricGoalGraph';
import { metricSourceCapabilities } from '../planning/structure/metricSourceCapabilities';
import type { MeasureQuestion, MeasureRecipe } from './types';

type ScalarQuestion = Extract<MeasureQuestion, { kind: 'segment-length' | 'segment-ratio' }>;

export function scalarMeasureGoalRecipe(
  base: ProofSnapshot,
  question: ScalarQuestion,
  capability = metricSourceCapabilities(base).capability,
): MeasureRecipe | null {
  if (!capability) return null;
  return {
    id: `graph.${question.kind}`,
    argument: 'goal-graph',
    auxiliaries: Object.fromEntries(
      Object.entries(base.points).filter(([, record]) => record.origin === 'auxiliary'),
    ) as MeasureRecipe['auxiliaries'],
    planes: base.planes,
    witnesses: [],
    demands: [],
    ruleIds: [],
    finiteOnly: true,
  };
}

export function compileScalarMeasureGoalGraph(
  snapshot: ProofSnapshot,
  context: ProofContext,
  question: ScalarQuestion,
  registry: RuleRegistry,
) {
  return compileMetricGoalGraph(
    snapshot,
    context,
    {
      roots: [
        question.kind === 'segment-length'
          ? { kind: 'length-sq', segment: question.segment }
          : { kind: 'length-ratio-sq', numerator: question.numerator, denominator: question.denominator },
      ],
      publisher: { id: `ordinary-${question.kind}`, goalPolicy: 'measure-root', presentation: 'measure', requiredChapters: [] },
      domain: { id: 'scalar-measure', expansionDepth: 3 },
      ruleIds: question.kind === 'segment-ratio' ? ['measure.ratio-lengths'] : [],
      *expand(view) {
        if (question.kind === 'segment-ratio' && view.goal.kind === 'length-ratio-sq' && view.spend())
          yield {
            binding: { kind: 'measure.ratio-lengths', numerator: question.numerator, denominator: question.denominator },
            premises: [
              { kind: 'length-sq', segment: question.numerator },
              { kind: 'length-sq', segment: question.denominator },
            ],
            conditions: [],
          };
      },
    },
    registry,
  );
}
