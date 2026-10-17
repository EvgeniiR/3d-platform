/** Area of corresponding proved cycles, scaled only by actual division evidence. */
import { RAD_ONE, radSub } from '../../math/rad';
import { factKey, immutable } from '../claim/identity';
import type { Cycle, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand } from '../planning/metricDemands';
import { appendNativeTriangleArea } from '../measures/recipes';
import { SECTION_AUTHORITY, homotheticSectionCycle, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';

const convex = (cycle: Cycle): Extract<ClaimDemand, { kind: 'convex-polygon' }> => ({ kind: 'convex-polygon', cycle });

export function extendHomotheticSectionAreaRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base),
    figure = base.figure;
  if (
    cap?.family !== 'homothetic-section' ||
    figure?.kind !== 'regular-pyramid' ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.route ||
    corner.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    corner.question.plane !== base.section.plane ||
    corner.goalCorners.length !== cap.goalCorners
  )
    return [];
  const resolved = homotheticSectionCycle(cap, corner.goalCorners);
  if (!resolved || factKey(convex(resolved)) !== factKey(convex(corner.cycle))) return [];
  const first = resolved,
    second = cap.reference;
  const s = new MetricSpine(base);
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  const givenAt = cap.rays.findIndex((ray) => !!ray.given),
    given = cap.rays[givenAt].given!,
    seed = s.division(given);
  if (!seed) return [];
  const t = seed.a === cap.apex ? seed.t : radSub(RAD_ONE, seed.t);
  const correspondence: ClaimDemand[] = first.map((point, i) => ({ kind: 'division', point, a: cap.apex, b: second[i], t }));
  if (second.length === 3) {
    const triangle: Triple = [second[0], second[1], second[2]];
    if (!appendNativeTriangleArea(s, triangle, 'sides')) return [];
    const measured = s.demands.find(
      (d) =>
        (d.binding.kind === 'area.equilateral' || d.binding.kind === 'area.heron') &&
        factKey(convex(d.binding.triangle)) === factKey(convex(second)),
    );
    if (!measured || (measured.binding.kind !== 'area.equilateral' && measured.binding.kind !== 'area.heron')) return [];
    // The zero-cost lift retains the measured producer's exact triangle order;
    // convexity remains an independent premise of the homothety theorem.
    s.add({ kind: 'area.triangle-polygon', cycle: measured.binding.triangle }, [{ kind: 'triangle-area-sq', triangle }]);
  } else if (second.length === 4) {
    if (!s.ensureLength(second[0], second[1]) || !s.ensureLength(second[1], second[2])) return [];
    for (const [source, record] of Object.entries(base.sources))
      if (record.claim.kind === 'square' && factKey(convex(record.claim.cycle)) === factKey(convex(second)))
        s.add({ kind: 'source.admit', source });
    s.add({ kind: 'section.area-rectangle', cycle: [second[0], second[1], second[2], second[3]] }, [
      { kind: 'square', cycle: [second[0], second[1], second[2], second[3]] },
      lengthDemand(second[0], second[1]),
      lengthDemand(second[1], second[2]),
    ]);
  } else if (second.length === 6) {
    const centre = s.radius(second, second[0]);
    s.radius(second, second[1]);
    const triangle: Triple = [centre, second[0], second[1]];
    if (!appendNativeTriangleArea(s, triangle, 'sides')) return [];
    s.add({ kind: 'area.regular-fan', cycle: second, centre }, [
      { kind: 'regular-polygon', cycle: second },
      { kind: 'polygon-centre', point: centre, cycle: second },
      { kind: 'triangle-area-sq', triangle },
    ]);
  } else return [];
  s.add({ kind: 'section.area-homothety', apex: cap.apex, first, second }, [
    convex(first),
    convex(second),
    { kind: 'polygon-area-sq', cycle: second },
    ...correspondence,
  ]);
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle: corner.cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle: corner.cycle },
    { kind: 'polygon-area-sq', cycle: corner.cycle },
  ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  const goalIds = new Set(corner.goalCorners.map((p) => p.point));
  if (Object.keys(s.auxiliaries).filter((p) => !goalIds.has(p)).length > 3 || s.demands.length > 320) return [];
  return [
    immutable({
      ...corner,
      id: `${corner.id}.area`,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
}
