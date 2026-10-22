/** Focus policies use checked multiplicity and comparison claims, never numerical coincidences. */
import { convexHullFaces } from '../../geometry/hull';
import { factKey } from '../claim/identity';
import type { Application, Cycle, LineRef, ReplayedProof } from '../claim/types';
import type { NamedWitnesses } from './witnesses';
const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const contour = (cycle: Cycle, color: 'a' | 'b' | 'aux') =>
  cycle.map((point, i) => ({ line: [point, cycle[(i + 1) % cycle.length]] as LineRef, color }));
/** The area identity uses the complete right triangle and its altitude, independently. */
export function rightTriangleAltitudeWitnesses(applications: readonly Application[]): NamedWitnesses | null {
  const altitudes = applications.flatMap((app) => (app.binding.kind === 'metric.right-triangle-altitude' ? [app.binding] : []));
  if (!altitudes.length) return null;
  return {
    segments: altitudes.flatMap(({ at, a, b, foot }) => [
      { line: [at, a] as LineRef, color: 'a' as const },
      { line: [at, b] as LineRef, color: 'a' as const },
      { line: [a, b] as LineRef, color: 'a' as const },
      { line: [at, foot] as LineRef, color: 'result' as const },
    ]),
    angles: altitudes.flatMap(({ at, a, b, foot }) => [
      { at, first: a, second: b, color: 'a' as const },
      { at: foot, first: at, second: a, color: 'result' as const },
    ]),
  };
}
export function regularSurfaceWitnesses(applications: readonly Application[], proof: ReplayedProof): NamedWitnesses | null {
  const altitudes = applications.flatMap((app) =>
    app.binding.kind === 'area.base-altitude'
      ? [{ line: [app.binding.vertex, app.binding.foot] as LineRef, color: 'result' as const }]
      : [],
  );
  const fan = applications.find((a) => a.binding.kind === 'area.regular-fan');
  if (fan?.binding.kind === 'area.regular-fan') {
    const { cycle, centre } = fan.binding;
    return {
      segments: altitudes,
      polygons: [
        { cycle, color: 'aux' },
        { cycle: [centre, cycle[0], cycle[1]], color: 'a', filled: true },
      ],
    };
  }
  const sum = applications.find((a) => a.binding.kind === 'solid.surface-sum');
  if (sum?.binding.kind === 'solid.surface-sum') {
    const archive = new Map(proof.applications.map((a) => [a.id, a]));
    const owner = new Map<string, Cycle>();
    const seen = new Set<string>();
    const visit = (app: Application) => {
      if (seen.has(app.id)) return;
      seen.add(app.id);
      app.premises.forEach((r) => visit(archive.get(r.app)!));
      if (app.binding.kind === 'area.native-congruent-faces')
        for (const face of app.binding.faces) owner.set(cycleKey(face), app.binding.representative);
    };
    visit(sum);
    const representatives = new Map<string, Cycle>();
    for (const face of sum.binding.faces) {
      const rep = owner.get(cycleKey(face)) ?? face;
      representatives.set(cycleKey(rep), rep);
    }
    // A large unclassified face family needs the complete generic drawing.
    if (representatives.size > 3) return null;
    return {
      segments: altitudes,
      polygons: [...representatives.values()].map((cycle, i) => ({ cycle, color: i === 0 ? 'a' : 'b', filled: true })),
    };
  }
  const congruence = applications.find((a) => a.binding.kind === 'area.native-congruent-faces');
  if (congruence?.binding.kind === 'area.native-congruent-faces') {
    const d = congruence.binding,
      second = d.faces.find((c) => cycleKey(c) !== cycleKey(d.representative));
    return { segments: [...contour(d.representative, 'a'), ...(second ? contour(second, 'b') : []), ...altitudes] };
  }
  return null;
}
export function regularityWitnesses(applications: readonly Application[], proof: ReplayedProof): NamedWitnesses | null {
  const goal = applications.find((a) => a.binding.kind === 'section.kind-goal' && a.binding.value === 'regular-polygon');
  if (goal?.binding.kind !== 'section.kind-goal') return null;
  const cycle = goal.binding.cycle,
    [first, at, second] = cycle;
  const angle = proof.applications
    .flatMap((a) => a.outputs)
    .find(
      (c) =>
        c.kind === 'angle' &&
        c.target.kind === 'rays' &&
        c.target.at === at &&
        [c.target.first, c.target.second].every((id) => [first, second].includes(id)),
    );
  return {
    polygons: [{ cycle, color: 'result', filled: true }],
    segments: [{ line: [first, second], color: 'b' }],
    ...(angle ? { angles: [{ at, first, second, color: 'a' as const }] } : {}),
  };
}
export function volumeComparisonWitnesses(applications: readonly Application[], proof: ReplayedProof): NamedWitnesses | null {
  const ratio = applications
    .flatMap((a) => a.outputs)
    .filter((c) => c.kind === 'volume-ratio')
    .at(-1);
  if (!ratio) return null;
  const edges = (vertices: readonly string[], color: 'a' | 'b') => {
    const hull = convexHullFaces(vertices.map((id) => ({ id, position: proof.points[id] })));
    if (hull.warning || hull.coincident.length || hull.onFace.length) throw Error('Invalid checked volume comparison drawing');
    return hull.faces.flatMap((face) => contour(face, color));
  };
  return { segments: [...edges(ratio.numerator, 'a'), ...edges(ratio.denominator, 'b')] };
}

/** Parallel-face similarity uses two finite triangles and the reached contour. */
export function traceConstructionWitnesses(applications: readonly Application[]): NamedWitnesses | null {
  if (applications.some((app) => /^(metric|area|angle)\./.test(app.rule))) return null;
  const scale = applications.find((a) => a.binding.kind === 'section.triangle-scale');
  const boundary = applications.find((a) => a.binding.kind === 'section.boundary');
  if (scale?.binding.kind !== 'section.triangle-scale' || boundary?.binding.kind !== 'section.boundary') return null;
  const first = scale.binding.first,
    second = scale.binding.second;
  if (applications.flatMap((a) => a.introduces).some((id) => ![...first, ...second].includes(id))) return null;
  return { polygons: [{ cycle: boundary.binding.cycle, color: 'aux' }], segments: [...contour(first, 'a'), ...contour(second, 'b')] };
}

/** The common base and the two perpendicular heights explain the volume split. */
export function bipyramidWitnesses(applications: readonly Application[]): NamedWitnesses | null {
  const app = applications.find((app) => app.binding.kind === 'volume.bipyramid-partition' || app.binding.kind === 'volume.bipyramid-sum');
  const b = app?.binding;
  if (!b || (b.kind !== 'volume.bipyramid-partition' && b.kind !== 'volume.bipyramid-sum')) return null;
  return {
    points: [...b.equator, ...b.poles, b.centre],
    polygons: [{ cycle: b.equator, color: 'aux', filled: true }],
    segments: [
      ...b.poles.flatMap((pole, i) =>
        b.equator.map((vertex) => ({ line: [pole, vertex] as LineRef, color: i === 0 ? ('a' as const) : ('b' as const), label: false })),
      ),
      ...b.poles.map((pole) => ({ line: [pole, b.centre] as LineRef, color: 'result' as const })),
    ],
    angles: b.poles.map((pole) => ({ at: b.centre, first: pole, second: b.equator[0], color: 'result' as const })),
  };
}
