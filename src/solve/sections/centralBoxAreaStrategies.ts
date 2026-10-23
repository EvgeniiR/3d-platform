/** One native metric triangle carries the six checked half-size centre sectors of a box cut. */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { auxiliaryId, factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, ProofContext, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { lengthDemand, MetricSpine } from '../planning/metricDemands';
import { midpointSectionCycle, SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { midpointSectionCorners } from './midpointSectionStrategies';
import type { SectionPlanner, SectionPlanRecipe } from './types';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const area = (triangle: Triple): ClaimDemand => ({ kind: 'triangle-area-sq', triangle });
const half = (point: string, a: string, b: string): Extract<ClaimDemand, { kind: 'division' }> => ({
  kind: 'division',
  point,
  a,
  b,
  t: HALF,
});
const shape = (cycle: Square): ClaimDemand => ({ kind: 'shape', cycle, property: 'parallelogram' });
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });

function extendCentralBoxAreaRecipes(base: ProofSnapshot, context: ProofContext, corner: SectionPlanRecipe): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'midpoint-section' ||
    (cap.orbit !== 'cube-midpoint-hexagon' && cap.orbit !== 'box-midpoint-hexagon') ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.route ||
    corner.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    corner.question.plane !== base.section.plane ||
    !sameCycle(midpointSectionCycle(cap, corner.goalCorners) ?? [], corner.cycle)
  )
    return [];
  const { A, B, C, A1, C1, D1, M, N, K } = cap.roles;
  const goal = (a: string, b: string) =>
    corner.goalCorners.find(
      ({ edge }) => factKey({ kind: 'on-line', point: '', line: edge }) === factKey({ kind: 'on-line', point: '', line: [a, b] }),
    )?.point;
  const P = goal(C1, D1),
    Q = goal(D1, A1),
    R = goal(A, A1),
    O = auxiliaryId({ kind: 'midpoint', a: A, b: C1 });
  if (!P || !Q || !R || corner.auxiliaries[O]?.definition.kind !== 'midpoint' || Object.keys(corner.auxiliaries).length !== 4) return [];
  for (const [id, record] of Object.entries(base.planes))
    if (corner.planes[id] && stableKey(corner.planes[id]) !== stableKey(record)) return [];
  const s = new MetricSpine(base);
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  for (const demand of corner.demands) s.add(demand.binding, demand.facts);

  // O already owns AC1 and BD1. BCD1A1 supplies its third owner through diagonal bisection.
  const opposite: Square = [B, C, D1, A1];
  s.add({ kind: 'section.diagonal-midpoints', cycle: opposite, point: O }, [shape(opposite), half(O, B, D1)]);
  const centreOwners = [half(O, A, C1), half(O, C, A1), half(O, B, D1)];
  const carrier: Triple = [A, C, D1],
    reflected: Triple = [C1, A1, B];
  for (let at = 0; at < 3; at++) {
    const d = centreOwners[at];
    s.add(
      { kind: 'section.division-solve', equations: [{ point: O, a: d.a, b: d.b }], target: { point: reflected[at], a: O, b: carrier[at] } },
      [d],
    );
  }
  // Only the carrier's three face diagonals are metrically measured.
  for (let at = 0; at < 3; at++) if (!s.ensureLength(carrier[at], carrier[(at + 1) % 3])) return [];
  s.add(
    { kind: 'area.heron', triangle: carrier },
    carrier.map((point, at) => lengthDemand(point, carrier[(at + 1) % 3])),
  );
  s.add({ kind: 'area.triangle-homothety', apex: O, first: reflected, second: carrier }, [
    area(carrier),
    ...reflected.map((point, at): ClaimDemand => ({ kind: 'division', point, a: O, b: carrier[at], t: radFromInt(-1) })),
  ]);

  const sectors: readonly { readonly image: Triple; readonly apex: string; readonly reference: Triple }[] = [
    { image: [M, N, O], apex: B, reference: [A, C, D1] },
    { image: [N, K, O], apex: C, reference: [B, C1, A1] },
    { image: [K, P, O], apex: C1, reference: [C, D1, A] },
    { image: [P, Q, O], apex: D1, reference: [C1, A1, B] },
    { image: [Q, R, O], apex: A1, reference: [D1, A, C] },
    { image: [R, M, O], apex: A, reference: [A1, B, C1] },
  ];
  for (const { image, apex, reference } of sectors)
    s.add({ kind: 'area.triangle-homothety', apex, first: image, second: reference }, [
      area(reference),
      ...image.map((point, at) => half(point, apex, reference[at])),
    ]);

  // The same O lies strictly on the nonadjacent section diagonal RK.
  const diagonal: Square = [A, A1, C1, C];
  s.add({ kind: 'section.parallelogram', cycle: diagonal }, [{ kind: 'equal-directed-segments', first: [A, A1], second: [C, C1] }]);
  s.add({ kind: 'section.parallelogram-bimedian', cycle: diagonal, centre: O, first: R, second: K }, [
    shape(diagonal),
    half(O, A, C1),
    half(R, A, A1),
    half(K, C1, C),
  ]);
  const cycle = corner.cycle;
  s.add({ kind: 'section.area-interior-fan', cycle, centre: O, diagonal: [R, K] }, [
    { kind: 'convex-polygon', cycle },
    half(O, R, K),
    ...cycle.map((point, at) => area([O, point, cycle[(at + 1) % cycle.length]])),
  ]);
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  if (Object.keys(s.auxiliaries).length !== 4 || s.demands.length > 512) return [];
  return [
    immutable({
      ...corner,
      id: `${corner.id}.area-carrier`,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((demand) => demand.binding.kind))],
    }),
  ];
}

export const centralBoxSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? midpointSectionCorners(input).flatMap((corner) => extendCentralBoxAreaRecipes(input.base, input.context, corner))
    : [];
