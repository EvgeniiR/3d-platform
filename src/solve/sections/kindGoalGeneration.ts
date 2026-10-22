import { qualitativeTrapezoid } from './qualitativeTrapezoid';
import { observePhase } from '../observation';
/** Exact classification chooses the goal; school properties and exclusions remain theorem obligations. */
import { classifyPolygon, type PolygonKindCode } from '../../geometry/polygonKind';
import { radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { immutable } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { Cycle, LineRef, ProofSnapshot, SectionKindValue } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length } from '../planning/metricDemands';
import { appendPolygonShapeDemands } from '../planning/polygonShapeDemands';
import { sectionConstructionSpine, type SectionGeneration } from './goalGeneration';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanRecipe } from './types';

const unsupported = new Set<PolygonKindCode>(['right-triangle', 'scalene-triangle', 'quadrilateral']);
const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const sides = (cycle: Cycle): LineRef[] => cycle.map((p, i) => [p, cycle[(i + 1) % cycle.length]]);

function finish(
  s: MetricSpine,
  boundary: SectionPlanRecipe,
  value: SectionKindValue,
  facts: readonly ClaimDemand[],
  suffix: string,
  auxiliaryOmitted?: () => void,
): SectionPlanRecipe | null {
  const corners = new Set(boundary.goalCorners.map((corner) => corner.point));
  if (Object.keys(s.auxiliaries).filter((point) => !corners.has(point)).length > DEFAULT_SECTION_AUXILIARIES) {
    auxiliaryOmitted?.();
    return null;
  }
  s.add({ kind: 'section.kind-goal', plane: boundary.question.plane, cycle: boundary.cycle, value }, [
    { kind: 'section-boundary', plane: boundary.question.plane, cycle: boundary.cycle },
    convex(boundary.cycle),
    ...facts,
  ]);
  return immutable({
    ...boundary,
    id: `${boundary.id}.generated.kind.${value}.${suffix}`,
    auxiliaries: s.auxiliaries,
    planes: s.planes,
    demands: s.demands,
    ruleIds: [...new Set(s.demands.map((demand) => demand.binding.kind))],
  });
}

export interface SectionKindGeneration extends SectionGeneration {
  /** Missing classification theorem support is reported without weakening the mathematical label. */
  readonly unsupportedKind?: PolygonKindCode;
}

/** No family/orbit gate: every certified boundary can propose its strongest supported school label. */
export function generateSectionKindProposals(
  base: ProofSnapshot,
  boundary: SectionPlanRecipe,
  options: { readonly plans?: number; readonly constructionsPerFamily?: number } = {},
): SectionKindGeneration {
  return observePhase('construction-generation', () => {
    const planBudget = options.plans ?? 24,
      constructionBudgetPerFamily = options.constructionsPerFamily ?? 256;
    if (
      !Number.isInteger(planBudget) ||
      planBudget < 1 ||
      !Number.isInteger(constructionBudgetPerFamily) ||
      constructionBudgetPerFamily < 1
    )
      throw Error('Section generation budgets must be positive integers');
    const plans: SectionPlanRecipe[] = [];
    let examined = 0,
      capHit = false,
      auxiliaryCapHit = false;
    const result = (unsupportedKind?: PolygonKindCode): SectionKindGeneration =>
      immutable({
        plans,
        generation: {
          generated: plans.length,
          examined,
          planBudget,
          constructionBudgetPerFamily,
          capHit: capHit || auxiliaryCapHit,
          auxiliaryBudget: DEFAULT_SECTION_AUXILIARIES,
          auxiliaryCapHit,
        },
        ...(unsupportedKind ? { unsupportedKind } : {}),
      });
    if (boundary.question.kind !== 'section-kind') return result();
    const seed = sectionConstructionSpine(base, boundary),
      polygon = boundary.cycle.map((point) => resolvePoint(seed.snapshot, point));
    if (polygon.some((point) => !point)) return result();
    const classification = classifyPolygon(polygon.map((point) => point!));
    if (unsupported.has(classification.code)) return result(classification.code);
    const value = classification.code as SectionKindValue;
    if (value === 'polygon') {
      const edge = sides(boundary.cycle),
        lengths = edge.map((_, i) => vLenSq(vSub(polygon[(i + 1) % polygon.length]!, polygon[i]!)));
      // Every unequal-side witness is an independent proposal; a failed length route
      // does not make the whole polygon unavailable or borrow another route's auxiliaries.
      for (let i = 0; i < edge.length; i++)
        for (let j = i + 1; j < edge.length; j++) {
          if (examined >= constructionBudgetPerFamily || plans.length >= planBudget) {
            capHit = true;
            return result();
          }
          examined++;
          if (radEq(lengths[i], lengths[j])) continue;
          const s = seed.fork();
          if (!s.ensureLength(...edge[i]) || !s.ensureLength(...edge[j])) continue;
          const complete = finish(s, boundary, value, [length(...edge[i]), length(...edge[j])], `${i}.${j}`, () => {
            auxiliaryCapHit = true;
          });
          if (complete) plans.push(complete);
        }
      // An equilateral, nonregular polygon needs an unequal-angle exclusion theorem.
      return result(plans.length ? undefined : value);
    }
    if (value === 'trapezoid') {
      examined++;
      const qualitative = qualitativeTrapezoid(base, boundary);
      if (qualitative) {
        const facts = [...[...qualitative.demands].reverse().find((d) => d.binding.kind === 'section.shape')!.facts];
        facts.push({ kind: 'shape', cycle: boundary.cycle, property: 'trapezoid' });
        const proposed = finish(qualitative, boundary, value, facts, 'qualitative', () => {
          auxiliaryCapHit = true;
        });
        if (proposed) plans.push(proposed);
      }
    }
    examined++;
    const facts = appendPolygonShapeDemands(seed, boundary.cycle, value);
    const complete = finish(seed, boundary, value, facts, 'properties', () => {
      auxiliaryCapHit = true;
    });
    if (complete) plans.push(complete);
    return result();
  });
}
