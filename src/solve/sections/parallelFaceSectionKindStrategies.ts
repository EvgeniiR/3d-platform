/** Classification requests over the complete, independently certified face-trace boundary. */
import { RAD_ONE, radSub } from '../../math/rad';
import { immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, ProofContext, ProofSnapshot, SectionKindValue, SectionShapeProperty, Square } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';

type Division = Extract<ClaimDemand, { kind: 'division' }>;
const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const equal = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'equal-directed-segments', first, second });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));

export function extendParallelFaceSectionKindRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'parallel-face-section' ||
    !SECTION_AUTHORITY.validate(base) ||
    corner.route ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.question.kind !== 'section-kind' ||
    base.section?.kind !== 'section-kind' ||
    corner.question.plane !== base.section.plane ||
    corner.cycle.length !== 4
  )
    return [];
  const s = new MetricSpine(base),
    cycle = corner.cycle as Square;
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  const boundary = corner.demands.find((d) => d.binding.kind === 'section.boundary');
  if (!boundary) return [];
  const divisions = new Map<string, Division>();
  for (const d of boundary.facts)
    if (d.kind === 'division') {
      divisions.set(d.point, d);
      s.registerDivision(d.point, d.a, d.b, d.t);
    }
  function ensure(a: string, b: string): boolean {
    const goal = corner.goalCorners.find((p) => p.point === a || p.point === b);
    if (!goal) return s.ensureLength(a, b);
    const d = divisions.get(goal.point),
      vertex = a === goal.point ? b : a;
    if (!d || !s.ensureLength(d.a, d.b)) return false;
    if (vertex === d.a || vertex === d.b) {
      s.add({ kind: 'metric.division-length', point: d.point, a: d.a, b: d.b }, [d, length(d.a, d.b)]);
      return true;
    }
    if (!s.ensureLength(vertex, d.a) || !s.ensureLength(vertex, d.b)) return false;
    s.add({ kind: 'metric.affine-length', point: d.point, a: d.a, b: d.b, vertex }, [
      d,
      length(vertex, d.a),
      length(vertex, d.b),
      length(d.a, d.b),
    ]);
    return true;
  }
  let values: readonly SectionKindValue[];
  if (cap.orbit === 'pyramid-edge-level') {
    const { A, B, C, D, S, K } = cap.roles,
      p = corner.goalCorners[0].point,
      d = divisions.get(K);
    if (!d || !ensure(A, B)) return [];
    if (base.figure?.kind === 'regular-pyramid') {
      const centre = s.centre(base.figure.base),
        basePlane = base.figure.basePlane;
      s.add({ kind: 'pyramid.height-direction', apex: S, centre, base: base.figure.basePlane }, [
        { kind: 'polygon-centre', point: centre, cycle: base.figure.base },
      ]);
      s.add({ kind: 'section.native-face', cycle: base.figure.base, plane: base.figure.basePlane });
      s.add({ kind: 'position.native-outside', point: S, plane: base.figure.basePlane, face: base.figure.base });
      s.add({ kind: 'section.pyramid-lateral-congruence', cycle: [A, B, C, D], apex: S, centre }, [
        ...[A, B, C, D].map((point) => ({
          kind: 'in-plane' as const,
          point,
          plane: basePlane,
        })),
        { kind: 'not-in-plane', point: S, plane: base.figure.basePlane },
        { kind: 'regular-polygon', cycle: [A, B, C, D] },
        { kind: 'polygon-centre', point: centre, cycle: [A, B, C, D] },
        { kind: 'line-perp-plane', line: [S, centre], plane: base.figure.basePlane },
      ]);
      s.add({ kind: 'section.congruent-cevians', firstTriangle: [S, D, A], secondTriangle: [S, C, B], first: p, second: K }, [
        { kind: 'equal-length', first: [S, D], second: [S, C] },
        { kind: 'equal-length', first: [S, A], second: [S, B] },
        { kind: 'equal-length', first: [D, A], second: [C, B] },
        divisions.get(p)!,
        d,
      ]);
    } else if (!ensure(A, p) || !ensure(B, K)) return [];
    const t = d.a === S ? d.t : radSub(RAD_ONE, d.t);
    if (!ensure(C, D)) return [];
    s.add({ kind: 'section.scale-length', first: [K, p], second: [C, D] }, [
      { kind: 'directed-scale', first: [K, p], second: [C, D], scale: t },
      length(C, D),
    ]);
    s.add({ kind: 'parallel.transitive', first: [K, p], via: [C, D], second: [A, B] }, [
      parallel([K, p], [C, D]),
      parallel([C, D], [A, B]),
    ]);
    // The short diagonals certify either right-angle exclusion without relying on a classifier.
    if (base.figure?.kind === 'regular-pyramid') values = ['isosceles-trapezoid'];
    else {
      if (!ensure(A, K) || !ensure(B, p)) return [];
      values = ['isosceles-trapezoid', 'right-trapezoid', 'trapezoid'];
    }
  } else if (cap.orbit === 'box-opposite-face' && (base.figure?.kind === 'box' || base.figure?.kind === 'general-prism')) {
    const { A1, D1, B, C, B1, C1, K } = cap.roles,
      p = corner.goalCorners[0].point,
      dp = divisions.get(p),
      dk = divisions.get(K);
    if (!dp || !dk) return [];
    const nativeEdges: LineRef[] = [];
    for (const face of [base.figure.kind === 'box' ? base.figure.bottom : base.figure.base.cycle, base.figure.top])
      nativeEdges.push([face[0], face[1]], [face[3]!, face[2]], [face[0], face[3]!], [face[1], face[2]]);
    const reference = nativeEdges.find((e) => sameLine(e, [A1, D1])),
      bottom = nativeEdges.find((e) => sameLine(e, [B, C]));
    if (!reference || !bottom) return [];
    const forward = bottom[0] === B,
      first: LineRef = forward ? [p, K] : [K, p];
    for (const [a, b, q, r] of forward
      ? [
          [B, B1, C, C1],
          [B1, B, C1, C],
        ]
      : [
          [C, C1, B, B1],
          [C1, C, B1, B],
        ]) {
      const meet = corner.auxiliaries[p].definition;
      if (meet.kind === 'parallel-intersection' && sameLine([a, q], meet.direction)) continue;
      for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
        s.add({ kind, a, b, p: q, q: r, h: first[0], m: first[1] }, [equal([a, b], [q, r]), dp, dk]);
      const via: LineRef = [a, q];
      if (base.figure.kind === 'general-prism') {
        const middle: LineRef = [
          base.figure.base.cycle[base.figure.top.indexOf(reference[0])],
          base.figure.base.cycle[base.figure.top.indexOf(reference[1])],
        ];
        s.add({ kind: 'section.scale-compose', first, via, second: middle }, [equal(first, via), equal(via, middle)]);
        s.add({ kind: 'section.scale-compose', first, via: middle, second: reference }, [
          { kind: 'directed-scale', first, second: middle, scale: RAD_ONE },
          equal(middle, reference),
        ]);
      } else s.add({ kind: 'section.scale-compose', first, via, second: reference }, [equal(first, via), equal(via, reference)]);
    }
    const unit: ClaimDemand = { kind: 'directed-scale', first, second: reference, scale: RAD_ONE };
    s.add({ kind: 'section.parallelogram', cycle: [first[0], first[1], reference[1], reference[0]] }, [unit]);
    if (!ensure(A1, D1) || !ensure(D1, K)) return [];
    if (base.figure.kind === 'box' && !s.orthogonal(line(A1, D1), line(D1, K))) return [];
    if (base.figure.kind === 'box')
      s.add({ kind: 'section.shape', cycle, property: 'rectangle' }, [
        convex(cycle),
        { kind: 'shape', cycle, property: 'parallelogram' },
        orthogonal([A1, D1], [D1, K]),
      ]);
    values = base.figure.kind === 'box' ? ['square', 'rectangle'] : ['square', 'rectangle', 'rhombus', 'parallelogram'];
    if (base.figure.kind === 'general-prism' && (!ensure(A1, p) || !ensure(D1, p))) return [];
  } else if (cap.orbit === 'prism-base-level') {
    const { A, B, C, D, A1, B1, C1, D1, K, L, M } = cap.roles,
      p = corner.goalCorners[0].point;
    s.add({ kind: 'definition.general-base', source: 'figure' });
    s.add({ kind: 'definition.general-extrusion', source: 'figure' });
    const map = new Map([
      [K, [A, A1]],
      [L, [B, B1]],
      [M, [C, C1]],
      [p, [D, D1]],
    ]);
    function level(u: string, v: string, measure: boolean) {
      const first = map.get(u)!,
        second = map.get(v)!,
        du = divisions.get(u)!,
        dv = divisions.get(v)!;
      for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
        s.add({ kind, a: first[0], b: first[1], p: second[0], q: second[1], h: u, m: v }, [
          equal([first[0], first[1]], [second[0], second[1]]),
          du,
          dv,
        ]);
      if (measure) {
        if (!s.ensureLength(first[0], second[0])) return false;
        s.add({ kind: 'section.scale-length', first: [u, v], second: [first[0], second[0]] }, [
          equal([u, v], [first[0], second[0]]),
          length(first[0], second[0]),
        ]);
      }
      return true;
    }
    if (!level(K, L, true) || !level(L, M, true) || !level(K, M, true) || !level(p, M, false)) return [];
    s.add({ kind: 'section.scale-compose', first: [K, L], via: [A, B], second: [D, C] }, [equal([K, L], [A, B]), equal([A, B], [D, C])]);
    s.add({ kind: 'section.scale-compose', first: [K, L], via: [D, C], second: [p, M] }, [
      { kind: 'directed-scale', first: [K, L], second: [D, C], scale: RAD_ONE },
      equal([p, M], [D, C]),
    ]);
    s.add({ kind: 'section.parallelogram', cycle: [K, L, M, p] }, [
      { kind: 'directed-scale', first: [K, L], second: [p, M], scale: RAD_ONE },
    ]);
    values = ['square', 'rectangle', 'rhombus', 'parallelogram'];
  } else return [];
  const metrics = cycle.flatMap((p, i) => [length(p, cycle[(i + 1) % 4]), length(p, cycle[(i + 2) % 4])]);
  const bases =
    cap.orbit === 'pyramid-edge-level'
      ? parallel([cap.roles.A, cap.roles.B], [cap.roles.K, corner.goalCorners[0].point])
      : parallel([cycle[0], cycle[1]], [cycle[2], cycle[3]]);
  const shapeFacts: ClaimDemand[] = [
    convex(cycle),
    ...metrics,
    ...(cap.orbit === 'pyramid-edge-level'
      ? [
          {
            kind: 'equal-length' as const,
            first: [cap.roles.A, corner.goalCorners[0].point] as LineRef,
            second: [cap.roles.B, cap.roles.K] as LineRef,
          },
        ]
      : []),
    bases,
    parallel([cycle[1], cycle[2]], [cycle[3], cycle[0]]),
    { kind: 'shape', cycle, property: 'parallelogram' },
    { kind: 'shape', cycle, property: 'trapezoid' },
  ];
  const properties: readonly SectionShapeProperty[] =
    cap.orbit === 'pyramid-edge-level'
      ? (['trapezoid', 'isosceles-trapezoid', ...(base.figure?.kind === 'regular-pyramid' ? [] : (['right-trapezoid'] as const))] as const)
      : (['rectangle', 'rhombus'] as const);
  for (const property of properties) s.add({ kind: 'section.shape', cycle, property }, shapeFacts);
  for (const value of values)
    s.add({ kind: 'section.kind-goal', plane: corner.question.plane, cycle, value }, [
      { kind: 'section-boundary', plane: corner.question.plane, cycle },
      convex(cycle),
      ...metrics,
      bases,
      { kind: 'shape', cycle, property: 'parallelogram' },
      ...properties.map((property) => ({ kind: 'shape' as const, cycle, property })),
    ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  return [
    immutable({
      ...corner,
      id: `${corner.id}.kind`,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
}
