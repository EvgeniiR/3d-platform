/** Complete area tails over proved F corners; the height is a real checked foot. */
import { RAD_ONE, radSub } from '../../math/rad';
import { auxiliaryId, factKey, immutable, stableKey } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, Square } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { parallelFaceSectionCycle, SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SectionPlanRecipe } from './types';
import { extendRightGeneralPrismAreaRecipe } from './generalSectionAreaMetrics';

type Division = Extract<ClaimDemand, { kind: 'division' }>;
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const equal = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'equal-directed-segments', first, second });
const convex = (cycle: readonly string[]): Extract<ClaimDemand, { kind: 'convex-polygon' }> => ({ kind: 'convex-polygon', cycle });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));

export function extendParallelFaceSectionAreaRecipes(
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
    corner.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    corner.question.plane !== base.section.plane
  )
    return [];
  const rightPrism = extendRightGeneralPrismAreaRecipe(base, context, corner);
  if (rightPrism) return [rightPrism];
  const resolved = parallelFaceSectionCycle(cap, corner.goalCorners);
  if (!resolved || factKey(convex(resolved)) !== factKey(convex(corner.cycle)) || corner.cycle.length !== 4) return [];
  const cycle: Square = [corner.cycle[0], corner.cycle[1], corner.cycle[2], corner.cycle[3]],
    s = new MetricSpine(base);
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  const boundary = corner.demands.find((d) => d.binding.kind === 'section.boundary');
  if (!boundary) return [];
  const divisions = new Map<string, Division>();
  for (const d of boundary.facts) if (d.kind === 'division') divisions.set(d.point, d);
  function ensure(a: string, b: string): boolean {
    const goal = corner.goalCorners.find((p) => p.point === a || p.point === b);
    if (!goal) return s.ensureLength(a, b);
    const d = divisions.get(goal.point),
      vertex = a === goal.point ? b : a;
    if (!d) return false;
    if (!s.ensureLength(d.a, d.b)) return false;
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
  function scaleLength(first: LineRef, second: LineRef, t: Division['t']) {
    if (!s.ensureLength(...second)) return false;
    s.add({ kind: 'section.scale-length', first, second }, [{ kind: 'directed-scale', first, second, scale: t }, length(...second)]);
    return true;
  }
  function parallelThrough(first: LineRef, via: LineRef, second: LineRef) {
    s.add({ kind: 'parallel.transitive', first, via, second }, [parallel(first, via), parallel(via, second)]);
  }
  function heightArea(bases: readonly [LineRef, LineRef], vertex: string): boolean {
    if (!ensure(vertex, bases[0][0]) || !ensure(vertex, bases[0][1])) return false;
    const carrier = line(...bases[0]),
      definition = { kind: 'foot-line' as const, point: vertex, line: carrier },
      foot = auxiliaryId(definition);
    if (base.points[foot]) return false;
    s.auxiliaries[foot] = { origin: 'auxiliary', definition, preferredName: 'F' };
    const evidence: ClaimDemand[] = [
      ...s.evidence([vertex, ...carrier]),
      ...corner.goalCorners
        .filter((g) => [vertex, ...carrier].includes(g.point))
        .map((g) => ({ kind: 'on-line' as const, point: g.point, line: line(...g.edge) })),
    ];
    s.add({ kind: 'construction.foot-line', point: vertex, line: carrier, foot }, evidence);
    s.add({ kind: 'metric.foot-line-lengths', point: vertex, a: carrier[0], b: carrier[1], foot }, [
      { kind: 'foot-line', point: vertex, line: carrier, foot },
      length(...carrier),
      length(vertex, carrier[0]),
      length(vertex, carrier[1]),
    ]);
    s.add({ kind: 'section.area-parallel-bases', cycle, bases: [carrier, bases[1]], vertex, foot }, [
      convex(cycle),
      parallel(...bases),
      { kind: 'on-line', point: foot, line: carrier },
      orthogonal([vertex, foot], carrier),
      length(...carrier),
      length(...bases[1]),
      length(vertex, foot),
    ]);
    return true;
  }
  if (cap.orbit === 'pyramid-edge-level') {
    const { A, B, C, D, S, K } = cap.roles,
      p = corner.goalCorners[0].point,
      d = divisions.get(K)!;
    const t = d.a === S ? d.t : radSub(RAD_ONE, d.t);
    if (!s.ensureLength(A, B) || !scaleLength([K, p], [C, D], t)) return [];
    parallelThrough([K, p], [C, D], [A, B]);
    if (
      !heightArea(
        [
          [A, B],
          [K, p],
        ],
        K,
      )
    )
      return [];
  } else if (cap.orbit === 'prism-edge-level') {
    const { A, B, C, B1, C1, K } = cap.roles,
      p = corner.goalCorners[0].point,
      d = divisions.get(K)!;
    const t = d.a === A ? d.t : radSub(RAD_ONE, d.t);
    if (!scaleLength([K, p], [B, C], t) || !s.ensureLength(B1, C1)) return [];
    parallelThrough([K, p], [B, C], [B1, C1]);
    if (
      !heightArea(
        [
          [K, p],
          [B1, C1],
        ],
        B1,
      )
    )
      return [];
  } else if (cap.orbit === 'prism-interior-anchor') {
    const { A, B, C, A1, C1, K, L } = cap.roles,
      d = divisions.get(K)!;
    const t = d.a === B ? d.t : radSub(RAD_ONE, d.t);
    if (!scaleLength([K, L], [A, C], t) || !s.ensureLength(A1, C1)) return [];
    parallelThrough([K, L], [A, C], [A1, C1]);
    if (
      !heightArea(
        [
          [K, L],
          [A1, C1],
        ],
        A1,
      )
    )
      return [];
  } else if (cap.orbit === 'box-opposite-face' && base.figure?.kind === 'general-prism') {
    const { A1, D1, K } = cap.roles,
      p = corner.goalCorners[0].point;
    if (!ensure(A1, D1)) return [];
    const { B, C, A, D } = cap.roles;
    const unit = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'directed-scale', first, second, scale: RAD_ONE });
    s.add({ kind: 'section.scale-compose', first: [C, B], via: [D, A], second: [D1, A1] }, [
      equal([C, B], [D, A]),
      equal([D, A], [D1, A1]),
    ]);
    s.add({ kind: 'section.scale-compose', first: [K, p], via: [C, B], second: [D1, A1] }, [equal([K, p], [C, B]), unit([C, B], [D1, A1])]);
    s.add({ kind: 'section.scale-length', first: [K, p], second: [D1, A1] }, [unit([K, p], [D1, A1]), length(D1, A1)]);
    s.add({ kind: 'parallel.transitive', first: line(K, p), via: line(B, C), second: line(A1, D1) }, [
      parallel([K, p], [B, C]),
      parallel([B, C], [A1, D1]),
    ]);
    if (
      !heightArea(
        [
          [A1, D1],
          [K, p],
        ],
        K,
      )
    )
      return [];
  } else if (cap.orbit === 'box-opposite-face') {
    const { B, C, A1, B1, C1, D1, K } = cap.roles,
      p = corner.goalCorners[0].point,
      dp = divisions.get(p)!,
      dk = divisions.get(K)!;
    if (base.figure?.kind !== 'box') return [];
    // Match the source proposer's directed native-axis spellings. This chooses
    // bindings only: the actual native equality and both shares remain premises.
    const nativeEdges: LineRef[] = [];
    for (const face of [base.figure.bottom, base.figure.top])
      nativeEdges.push([face[0], face[1]], [face[3], face[2]], [face[0], face[3]], [face[1], face[2]]);
    const figure = base.figure;
    figure.bottom.forEach((v, i) => nativeEdges.push([v, figure.top[i]]));
    const reference = nativeEdges.find((edge) => sameLine(edge, [A1, D1]));
    const bottom = nativeEdges.find((edge) => sameLine(edge, [B, C]));
    if (!reference || !bottom) return [];
    const forward = bottom[0] === B;
    const first: LineRef = forward ? [p, K] : [K, p];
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
      // The other reference would re-emit the meet's own parallel cooutput
      // through its descendant division certificate, violating exact ancestry.
      if (meet.kind === 'parallel-intersection' && sameLine([a, q], meet.direction)) continue;
      const facts = [equal([a, b], [q, r]), dp, dk];
      for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
        s.add({ kind, a, b, p: q, q: r, h: first[0], m: first[1] }, facts);
      const via: LineRef = [a, q];
      s.add({ kind: 'section.scale-compose', first, via, second: reference }, [equal(first, via), equal(via, reference)]);
    }
    const unit: ClaimDemand = { kind: 'directed-scale', first, second: reference, scale: RAD_ONE };
    const parallelogram: Square = [first[0], first[1], reference[1], reference[0]];
    s.add({ kind: 'section.parallelogram', cycle: parallelogram }, [unit]);
    const sidePlane = s.carrier([D1, C1, C]);
    const lateral = base.figure && sectionNativeFaces(base.figure).find((face) => [D1, C1, C, cap.roles.D].every((p) => face.includes(p)));
    if (!lateral) return [];
    s.add({ kind: 'section.native-face', cycle: lateral, plane: sidePlane });
    const d = divisions.get(K)!;
    s.add({ kind: 'incidence.affine', point: K, carrier: { kind: 'plane', plane: sidePlane } }, [
      d,
      { kind: 'in-plane', point: d.a, plane: sidePlane },
      { kind: 'in-plane', point: d.b, plane: sidePlane },
    ]);
    s.add({ kind: 'incidence.line-in-plane', line: line(D1, K), plane: sidePlane }, [
      { kind: 'in-plane', point: D1, plane: sidePlane },
      { kind: 'in-plane', point: K, plane: sidePlane },
    ]);
    s.add({ kind: 'perpendicular.plane-direction', normal: line(A1, D1), line: line(D1, K), plane: sidePlane }, [
      { kind: 'line-perp-plane', line: line(A1, D1), plane: sidePlane },
      { kind: 'line-in-plane', line: line(D1, K), plane: sidePlane },
    ]);
    const para: ClaimDemand = { kind: 'shape', cycle, property: 'parallelogram' };
    for (const candidate of [cycle, parallelogram]) {
      s.add({ kind: 'section.shape', cycle: candidate, property: 'rectangle' }, [convex(cycle), para, orthogonal([A1, D1], [D1, K])]);
      s.add({ kind: 'section.area-rectangle', cycle: candidate }, [
        { kind: 'shape', cycle, property: 'rectangle' },
        ...[0, 1, 2, 3].map((i) => length(cycle[i], cycle[(i + 1) % 4])),
      ]);
    }
    if (!s.ensureLength(A1, D1) || !s.ensureLength(D1, K)) return [];
    s.add({ kind: 'section.scale-length', first, second: reference }, [unit, length(A1, D1)]);
    s.add({ kind: 'metric.equal-segment', first: line(D1, K), second: line(A1, p) }, [equal([p, A1], [K, D1]), length(D1, K)]);
  } else return [];
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  const goals = new Set(corner.goalCorners.map((p) => p.point)),
    ordinary = Object.keys(s.auxiliaries).filter((p) => !goals.has(p));
  const budget = cap.orbit === 'pyramid-edge-level' ? 2 : cap.orbit === 'box-opposite-face' && base.figure?.kind === 'box' ? 0 : 1;
  if (ordinary.length > budget || s.demands.length > 320) return [];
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
