/** Explicit, finite geometric witnesses supplied by a checked theorem or teaching motif. */
import { pyramidFaces } from '../../geometry/pyramidFaces';
import { squareBipyramidFaces } from '../../geometry/squareBipyramid';
import { crossLines } from '../../geometry/cross';
import { footOnPlane } from '../../geometry/section';
import { displayName } from '../../math/format';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vSub, type V3 } from '../../math/vec3';
import { RAD_ONE, radCmp, radEq, radSign } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import { cubeCentreEdgeTriangle } from '../claim/cubeCentreClassificationReading';
import { semanticPlaneCue } from '../claim/planeCue';
import { distanceShareTriangles } from '../claim/rightTriangleReading';
import { planeReference } from '../claim/planes';
import { hexagonSideExtensions } from '../rules/regularTransversal';
import type { Application, Cycle, LineRef, NamingContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { Cue, CueColor } from '../types';
export interface NamedWitnesses {
  readonly points?: readonly string[];
  readonly segments?: readonly { readonly line: LineRef; readonly color: CueColor; readonly label?: boolean }[];
  readonly polygons?: readonly { readonly cycle: Cycle; readonly color: CueColor; readonly filled?: boolean }[];
  readonly planes?: readonly { readonly plane: string; readonly color: CueColor }[];
  readonly angles?: readonly { readonly at: string; readonly first: string; readonly second: string; readonly color: CueColor }[];
}
/** An angle mark may shorten its arms, but it cannot reverse or replace either checked ray. */
export function sameWitnessRays(
  first: { readonly at: V3; readonly first: V3; readonly second: V3 },
  second: { readonly at: V3; readonly first: V3; readonly second: V3 },
): boolean {
  if (!vEq(first.at, second.at)) return false;
  const sameRay = (a: V3, b: V3) => !vIsZero(a) && !vIsZero(b) && vIsZero(vCross(a, b)) && radSign(vDot(a, b)) > 0;
  const a = vSub(first.first, first.at),
    b = vSub(first.second, first.at);
  const c = vSub(second.first, second.at),
    d = vSub(second.second, second.at);
  return (sameRay(a, c) && sameRay(b, d)) || (sameRay(a, d) && sameRay(b, c));
}

/** A result arc follows the checked ray correspondence, including a reversed-ray transfer. */
export function rootAngleWitness(
  proof: import('../claim/types').ReplayedProof,
): (NonNullable<NamedWitnesses['angles']>[number] & { readonly kind: 'rays' }) | { readonly kind: 'supplement' } | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  let evidence = proof.root;
  const seen = new Set<string>();
  while (!seen.has(evidence.app)) {
    seen.add(evidence.app);
    const app = archive.get(evidence.app)!;
    const claim = app.outputs[evidence.output];
    if (claim.kind !== 'angle') return null;
    if (claim.target.kind === 'rays') return { ...claim.target, color: 'result' };
    const b = app.binding;
    if (b.kind === 'angle.linear-dihedral') return { kind: 'rays', at: b.firstFoot, first: b.first, second: b.translated, color: 'result' };
    if (b.kind === 'angle.dihedral-realization') return { kind: 'rays', at: b.at, first: b.firstRay, second: b.secondRay, color: 'result' };
    if (b.kind === 'angle.line-plane-section') return { kind: 'rays', at: b.at, first: b.far, second: b.along, color: 'result' };
    if (b.kind === 'angle.line-plane-distance') {
      const parent = app.premises
        .map((ref) => ({ app: archive.get(ref.app)!, output: ref.output }))
        .find(({ app: producer, output }) => {
          const distance = producer.outputs[output];
          return distance.kind === 'distance-sq' && distance.point === b.far && distance.plane === b.plane;
        });
      const witness = parent?.app.binding;
      if (witness?.kind === 'distance.perpendicular' && witness.point === b.far && witness.plane === b.plane && witness.foot !== b.at)
        return { kind: 'rays', at: b.at, first: b.far, second: witness.foot, color: 'result' };
    }
    if (b.kind === 'angle.line-plane-projection' && b.at !== b.foot) {
      const measured = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]).find((claim) => claim.kind === 'angle');
      if (measured?.kind === 'angle' && measured.value.cosSign < 0) return { kind: 'supplement' };
      return { kind: 'rays', at: b.at, first: b.far, second: b.foot, color: 'result' };
    }
    if (
      b.kind !== 'angle.dihedral-half-plane' &&
      b.kind !== 'angle.planes' &&
      b.kind !== 'angle.lines' &&
      b.kind !== 'angle.line-plane-parallel-plane'
    )
      return null;
    const parent = app.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output].kind === 'angle');
    if (!parent) return null;
    const angle = archive.get(parent.app)!.outputs[parent.output];
    // The plane-angle theorem and the angle between lines fold an obtuse angle to its supplement; they do not identify its old rays with the answer.
    if ((b.kind === 'angle.planes' || b.kind === 'angle.lines') && angle.kind === 'angle' && angle.value.cosSign < 0)
      return { kind: 'supplement' };
    evidence = parent;
  }
  return null;
}

/**
 * Project the second carrier to illustrate the checked distance transfer. A volume proof
 * has no named foot, so its drawing uses the exact projection without adding a proof premise.
 */
export function rootSkewProjectionWitness(
  proof: import('../claim/types').ReplayedProof,
  label: (line: LineRef) => string,
): { readonly height?: LineRef; readonly cues: readonly Cue[] } | undefined {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app)!;
  const binding = root.binding;
  if (binding.kind !== 'distance.lines-plane') return;
  const height = root.premises
    .map((ref) => ({ app: archive.get(ref.app)!, output: ref.output }))
    .find(({ app, output }) => {
      const claim = app.outputs[output];
      return claim.kind === 'distance-sq' && claim.point === binding.point && claim.plane === binding.plane;
    });
  if (!height) return;
  const measured = height.app.outputs[height.output];
  if (measured.kind !== 'distance-sq') return;
  const perpendicular = height.app.binding;
  const named: LineRef | undefined =
    perpendicular.kind === 'distance.perpendicular' || perpendicular.kind === 'distance.from-foot'
      ? [perpendicular.point, perpendicular.foot]
      : undefined;
  const [firstStart, firstEnd] = binding.first.map((id) => proof.points[id]);
  const [secondStart, secondEnd] = binding.second.map((id) => proof.points[id]);
  const firstDirection = vSub(firstEnd, firstStart);
  const direction = vSub(secondEnd, secondStart);
  const onCarrier = proof.points[binding.point];
  const foot = named ? proof.points[named[1]] : footOnPlane(onCarrier, { point: firstStart, normal: vCross(firstDirection, direction) });
  if (!foot) return;
  const offset = vSub(onCarrier, foot);
  if (!radEq(vLenSq(offset), measured.value)) return;
  const crossing = crossLines(firstStart, firstDirection, foot, direction);
  const cues: Cue[] = [{ kind: 'line', through: foot, direction, color: 'aux', label: label(binding.second) }];
  if (crossing.ok && !vIsZero(offset) && (!named || !vEq(crossing.at, foot))) {
    const onSecond = vAdd(crossing.at, offset);
    cues.push(
      { kind: 'segment', from: onSecond, to: crossing.at, color: 'result', label: 'd' },
      { kind: 'point', at: crossing.at, color: 'result', keepMarkerClear: true },
      { kind: 'point', at: onSecond, color: 'result', keepMarkerClear: true },
    );
  }
  return { height: named, cues };
}

/** The scale theorem's unnamed perpendicular is the checked reference perpendicular carried by the same homothety. */
export function rootDistanceShareWitness(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app)!;
  const binding = root.binding;
  if (binding.kind !== 'distance.share-scale') return undefined;
  const sources = root.premises.map((ref) => ({ producer: archive.get(ref.app)!, output: ref.output }));
  const division = sources.map(({ producer, output }) => producer.outputs[output]).find((claim) => claim.kind === 'division');
  const reference = sources.find(({ producer, output }) => producer.outputs[output].kind === 'distance-sq');
  const triangles = distanceShareTriangles(binding, division, reference?.producer.binding, (id) => proof.points[id]);
  if (!triangles) return undefined;
  const { at, far, farFoot, point, foot, share } = triangles;
  const extendsReference = radCmp(share, RAD_ONE) > 0;
  const cues: readonly Cue[] = [
    { kind: 'segment', from: at, to: extendsReference ? point : far, color: 'aux' },
    { kind: 'segment', from: at, to: extendsReference ? foot : farFoot, color: 'aux' },
    { kind: 'segment', from: far, to: farFoot, color: 'aux' },
    { kind: 'angle', at: farFoot, toward1: far, toward2: at, color: 'aux' },
    { kind: 'point', at: foot, color: 'result' },
    { kind: 'segment', from: point, to: foot, color: 'result', label: 'd', dashed: true },
    { kind: 'angle', at: foot, toward1: point, toward2: at, color: 'aux' },
  ];
  return { cues, farFootId: triangles.farFootId };
}

/** Collect required identities before a drawing reads names or changes the render access ledger. */
export function witnessPointIds(snapshot: ProofSnapshot, witnesses: NamedWitnesses): readonly string[] {
  return [
    ...new Set([
      ...(witnesses.points ?? []),
      ...(witnesses.segments ?? []).flatMap((entry) => entry.line),
      ...(witnesses.polygons ?? []).flatMap((entry) => entry.cycle),
      ...(witnesses.angles ?? []).flatMap((entry) => [entry.at, entry.first, entry.second]),
      ...(witnesses.planes ?? []).flatMap((entry) => {
        const plane = snapshot.planes[entry.plane];
        if (!plane) throw Error('A teaching witness has no plane definition');
        return planeReference(plane).refs;
      }),
    ]),
  ];
}
export function witnessCues(snapshot: ProofSnapshot, naming: NamingContext, witnesses: NamedWitnesses): Cue[] {
  const cues: Cue[] = [],
    points = new Set<string>();
  const point = (id: string) => {
    points.add(id);
    return naming.point(id);
  };
  witnesses.points?.forEach(point);
  const segments = new Set<string>();
  for (const { line, color, label = true } of witnesses.segments ?? []) {
    // Coincident objects in different comparison roles remain separate witnesses.
    const key = `${color}:${stableKey(canonicalLine(line))}`;
    if (segments.has(key)) continue;
    segments.add(key);
    const a = point(line[0]),
      b = point(line[1]);
    if (!vEq(a.position, b.position))
      cues.push({
        kind: 'segment',
        from: a.position,
        to: b.position,
        ...(label ? { label: displayName(a.name) + displayName(b.name) } : {}),
        color,
      });
  }
  for (const { cycle, color, filled } of witnesses.polygons ?? [])
    cues.push({ kind: 'polygon', points: cycle.map((id) => point(id).position), color, filled });
  for (const { plane, color } of witnesses.planes ?? []) {
    naming.planeRef(plane).refs.forEach(point);
    cues.push({ ...semanticPlaneCue(snapshot, naming, plane), color });
  }
  for (const ray of witnesses.angles ?? []) {
    const at = point(ray.at).position;
    const toward1 = point(ray.first).position;
    const toward2 = point(ray.second).position;
    if (vEq(at, toward1) || vEq(at, toward2)) continue;
    cues.push({
      kind: 'angle',
      at,
      toward1,
      toward2,
      color: ray.color,
      ...(ray.color === 'result'
        ? { label: `∠${[ray.first, ray.at, ray.second].map((id) => displayName(naming.point(id).name)).join('')}` }
        : {}),
    });
  }
  for (const id of points) {
    const p = naming.point(id);
    cues.push({ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' });
  }
  if (!cues.length) throw Error('A focused drawing needs its own witnesses');
  return cues;
}

/** A focused motif retains the complete finite objects its displayed theorems use.
 * Explicit stage colours remain primary; these obligations only complete an omitted side,
 * foot or comparison body. No coordinates supply a missing mathematical relation.
 */
export function completeTeachingWitnesses(applications: readonly Application[], declared: NamedWitnesses = {}): NamedWitnesses {
  const segments: NonNullable<NamedWitnesses['segments']>[number][] = [],
    polygons = [...(declared.polygons ?? [])],
    planes = [...(declared.planes ?? [])],
    points = new Set(declared.points ?? []),
    angles = [...(declared.angles ?? [])];
  const segment = (line: LineRef, color: 'a' | 'b' | 'result' = 'a') => {
    if (line[0] !== line[1]) segments.push({ line, color });
    line.forEach((p) => points.add(p));
  };
  const contour = (cycle: Cycle, color: 'a' | 'b' = 'a') => {
    cycle.forEach((point, i) => segment([point, cycle[(i + 1) % cycle.length]], color));
  };
  const footCarrier = (foot: string, line: LineRef) => {
    line.forEach((point) => segment([foot, point]));
  };
  const pyramid = (base: Cycle, apex: string, color: 'a' | 'b' = 'a') => {
    contour(base, color);
    base.forEach((point) => segment([apex, point], color));
  };
  // The same volume can be read from two different bases. Show the entire solid
  // each time, keeping the chosen base distinct without labelling all six edges.
  const tetrahedron = (base: Cycle, apex: string, baseColor: CueColor = 'a') => {
    pyramidFaces(base, apex).forEach((cycle, i) => polygons.push({ cycle, color: i === 0 ? baseColor : 'b', filled: true }));
  };
  for (const app of applications) {
    const b = app.binding;
    switch (b.kind) {
      case 'regular.transversal-division': {
        const exterior = hexagonSideExtensions(b.cycle, b.first, b.second);
        if (!exterior) break;
        const { near, other } = exterior;
        contour([near, other, b.point]);
        angles.push({ at: near, first: other, second: b.point, color: 'aux' }, { at: other, first: near, second: b.point, color: 'aux' });
        break;
      }
      case 'angle.linear-dihedral':
        if (b.firstFoot === b.secondFoot) {
          segment([b.firstFoot, b.first], 'a');
          segment([b.secondFoot, b.second], 'b');
          angles.push({ at: b.firstFoot, first: b.first, second: b.second, color: 'aux' });
        }
        break;
      case 'angle.right-ratio':
      case 'angle.right-tangent': {
        const cycle = [b.at, b.a, b.b] as const;
        polygons.push({ cycle, color: 'a', filled: true });
        contour(cycle);
        const rays = cycle.filter((point) => point !== b.right);
        angles.push({ at: b.right, first: rays[0], second: rays[1], color: 'aux' });
        angles.push({ at: b.at, first: b.a, second: b.b, color: 'result' });
        break;
      }
      case 'classification.cube-equator':
        contour(b.equator);
        segment([b.equator[0], b.equator[2]], 'a');
        segment([b.equator[1], b.equator[3]], 'a');
        segment(b.poles, 'b');
        break;
      case 'classification.cube-poles':
        polygons.push({ cycle: b.equator, color: 'a' });
        segment(b.poles, 'b');
        break;
      case 'classification.cube-centre-edges': {
        const triangle = cubeCentreEdgeTriangle(b);
        contour(triangle);
        polygons.push({ cycle: triangle, color: 'a', filled: true });
        angles.push({ at: triangle[1], first: triangle[0], second: triangle[2], color: 'aux' });
        break;
      }
      case 'classification.bipyramid-boundary':
      case 'classification.regular-octahedron':
        for (const face of squareBipyramidFaces(b.equator, b.poles))
          polygons.push({ cycle: face, color: face[0] === b.poles[0] ? 'a' : 'b' });
        break;
      case 'metric.pythagoras':
      case 'metric.pythagoras-leg':
      case 'metric.pythagoras-converse':
        contour([b.at, b.a, b.b]);
        polygons.push({ cycle: [b.at, b.a, b.b], color: 'a', filled: true });
        angles.push({ at: b.at, first: b.a, second: b.b, color: 'aux' });
        break;
      case 'metric.right-triangle-altitude':
        contour([b.at, b.a, b.b]);
        segment([b.at, b.foot], 'result');
        footCarrier(b.foot, [b.a, b.b]);
        break;
      case 'metric.isosceles-altitude':
        contour([b.vertex, b.a, b.b]);
        segment([b.vertex, b.midpoint], 'result');
        break;
      case 'metric.isosceles-trapezoid-altitude':
        polygons.push({ cycle: b.cycle, color: 'a', filled: true });
        contour(b.cycle);
        segment([b.vertex, b.foot], 'result');
        footCarrier(b.foot, b.bases[0]);
        break;
      case 'metric.foot-line-lengths':
        contour([b.point, b.a, b.b]);
        segment([b.point, b.foot], 'result');
        footCarrier(b.foot, [b.a, b.b]);
        break;
      case 'metric.altitude-sine':
        segment([b.at, b.reference]);
        segment(b.line);
        segment([b.at, b.point], 'b');
        segment([b.at, b.foot], 'b');
        segment([b.point, b.foot], 'result');
        angles.push({ at: b.at, first: b.reference, second: b.line.find((end) => end !== b.at)!, color: 'a' });
        angles.push({ at: b.foot, first: b.point, second: b.at, color: 'b' });
        break;
      case 'metric.right-triangle-offset-altitude':
        contour([b.right, b.a, b.b]);
        segment([b.point, b.a], 'b');
        segment([b.a, b.foot], 'b');
        segment([b.point, b.foot], 'result');
        angles.push({ at: b.foot, first: b.point, second: b.a, color: 'b' });
        break;
      case 'metric.congruent-right-triangles':
      case 'section.triangle-scale':
        contour(b.first, 'a');
        contour(b.second, 'b');
        break;
      case 'metric.congruent-corner-cuts':
        b.carriers.forEach(([at], i) => {
          const [first, second] = b.chords[i];
          const color = i === 0 ? 'a' : 'b';
          contour([at, first, second], color);
          angles.push({ at, first, second, color });
        });
        break;
      case 'metric.equilateral-cevians': {
        const [a, end] = b.base;
        const [c, d] = b.apexes;
        contour([a, end, c], 'a');
        contour([a, end, d], 'b');
        segment([a, b.point], 'b');
        segment([b.point, c], 'result');
        segment([b.point, d], 'result');
        angles.push({ at: a, first: c, second: b.point, color: 'a' });
        break;
      }
      case 'metric.affine-length':
        contour([b.vertex, b.a, b.b]);
        segment([b.vertex, b.point], 'result');
        break;
      case 'metric.division-length':
        segment([b.a, b.b]);
        segment([b.a, b.point], 'b');
        segment([b.point, b.b], 'b');
        break;
      case 'metric.equal-segment':
      case 'section.scale-length':
        segment(b.first, 'a');
        segment(b.second, 'b');
        break;
      case 'area.base-altitude':
        contour(b.triangle);
        segment([b.vertex, b.foot], 'result');
        footCarrier(b.foot, b.triangle.filter((point) => point !== b.vertex) as unknown as LineRef);
        break;
      case 'projection.foot-line':
      case 'construction.foot-line':
        segment(b.line);
        segment([b.point, b.foot], 'result');
        footCarrier(b.foot, b.line);
        break;
      case 'construction.foot-plane':
      case 'projection.foot-plane':
        segment([b.point, b.foot], 'result');
        planes.push({ plane: b.plane, color: 'aux' });
        break;
      case 'distance.lines-common-perpendicular':
        segment([b.p, b.q], 'result');
        for (const [foot, other, carrier] of [
          [b.p, b.q, b.first],
          [b.q, b.p, b.second],
        ] as const) {
          segment(carrier, 'b');
          const ray = carrier.find((point) => point !== foot)!;
          angles.push({ at: foot, first: other, second: ray, color: 'aux' });
        }
        break;
      case 'distance.lines-plane':
        segment(b.first);
        segment(b.second, 'b');
        segment(b.carrier, 'b');
        break;
      case 'distance.central-symmetry':
        segment([b.first, b.second], 'b');
        points.add(b.centre);
        break;
      case 'section.diagonal-midpoints':
        segment([b.cycle[0], b.cycle[2]]);
        segment([b.cycle[1], b.cycle[3]], 'b');
        points.add(b.point);
        break;
      case 'distance.perpendicular':
      case 'distance.from-foot':
        segment([b.point, b.foot], 'result');
        break;
      case 'perpendicular.plane-direction':
      case 'perpendicular.parallel-normal':
        segment(b.normal);
        segment(b.line, 'b');
        planes.push({ plane: b.plane, color: 'aux' });
        break;
      case 'perpendicular.two-directions':
        segment(b.line, 'result');
        segment(b.first);
        segment(b.second, 'b');
        planes.push({ plane: b.plane, color: 'aux' });
        break;
      case 'section.area-parallel-bases':
        contour(b.cycle);
        segment([b.vertex, b.foot], 'result');
        break;
      case 'section.area-trapezoid-strip':
        contour(b.cycle);
        b.parts.forEach((part, i) => {
          const color = i === 0 ? 'a' : 'b';
          contour(part, color);
          polygons.push({ cycle: part, color });
        });
        segment(b.transversal, 'result');
        break;
      case 'area.triangle-polygon':
        contour(b.cycle);
        break;
      case 'area.isosceles':
      case 'area.heron':
      case 'area.right-triangle':
      case 'area.equilateral':
        contour(b.triangle);
        break;
      case 'section.area-fan':
        contour(b.cycle);
        b.triangles.forEach((triangle, i) => contour(triangle, i % 2 ? 'b' : 'a'));
        break;
      case 'section.area-partition':
      case 'section.polygon-partition':
        contour(b.cycle);
        b.parts.forEach((part, i) => contour(part, i % 2 ? 'b' : 'a'));
        break;
      case 'section.area-parallelogram':
        contour(b.cycle);
        contour([b.cycle[0], b.cycle[1], b.cycle[2]], 'b');
        break;
      case 'section.area-goal':
      case 'section.boundary':
      case 'section.area-rectangle':
      case 'section.area-trapezoid':
      case 'section.area-perpendicular-diagonals':
        contour(b.cycle);
        if (b.kind === 'section.area-perpendicular-diagonals') {
          segment([b.cycle[0], b.cycle[2]], 'a');
          segment([b.cycle[1], b.cycle[3]], 'b');
        }
        break;
      case 'section.area-projection':
        polygons.push({ cycle: b.cycle, color: 'a' }, { cycle: b.projected, color: 'b' });
        [...b.cycle, ...b.projected].forEach((point) => points.add(point));
        break;
      case 'area.regular-fan':
        // The centre splits the polygon into equal central triangles; the radii are the fan's own construction.
        b.cycle.forEach((point) => segment([b.centre, point]));
        polygons.push({ cycle: [b.centre, b.cycle[0], b.cycle[1]], color: 'a', filled: true });
        break;
      case 'volume.trirectangular':
        // The three mutually perpendicular edges are the factors of the volume; the opposite face closes the tetrahedron.
        b.ends.forEach((end) => segment([b.vertex, end]));
        contour(b.ends, 'b');
        tetrahedron(b.ends, b.vertex, 'b');
        break;
      case 'volume.base-height':
        tetrahedron(b.base, b.apex);
        segment([b.apex, b.foot], 'result');
        break;
      case 'distance.from-volume':
        tetrahedron(b.base, b.point);
        break;
      case 'solid.pyramid-volume':
        pyramid(b.base, b.apex);
        segment([b.apex, b.foot], 'result');
        break;
      case 'solid.pyramid-stated-height-volume':
        pyramid(b.base, b.apex);
        break;
      case 'volume.bipyramid-partition':
      case 'volume.bipyramid-sum':
        pyramid(b.equator, b.poles[0], 'a');
        pyramid(b.equator, b.poles[1], 'b');
        b.poles.forEach((pole) => segment([pole, b.centre], 'result'));
        break;
    }
  }
  // Preserve comparison roles already assigned by the teaching motif. Completing a
  // missing side does not paint a second copy over an explicitly coloured segment.
  const declaredSegments = declared.segments ?? [];
  const declaredLines = new Set(declaredSegments.map(({ line }) => stableKey(canonicalLine(line))));
  const covered = new Set<string>();
  const unique = segments.filter(({ line, color }) => {
    const lineKey = stableKey(canonicalLine(line)),
      key = `${color}:${lineKey}`;
    if (declaredLines.has(lineKey) || covered.has(key)) return false;
    covered.add(key);
    return true;
  });
  return {
    ...declared,
    points: [...points],
    segments: [...declaredSegments, ...unique],
    polygons,
    angles,
    planes: planes.filter(({ plane }, i) => planes.findIndex((other) => other.plane === plane) === i),
  };
}

/** Include the concrete source triangle or perpendicular where the conclusion reuses its measurement. */
export function checkedTeachingApplications(
  proof: import('../claim/types').ReplayedProof,
  applications: readonly Application[],
): readonly Application[] {
  const retained = new Map(applications.map((app) => [app.id, app]));
  const root = proof.applications.find((app) => app.id === proof.root.app);
  const rootBlock = root && retained.has(root.id);
  const distanceWitnesses = new Set<string>();
  if (root?.binding.kind === 'distance.equal-transfer') {
    const archive = new Map(proof.applications.map((app) => [app.id, app]));
    for (const premise of root.premises) {
      const parent = archive.get(premise.app)!;
      const binding = parent.binding;
      if (rootBlock && (binding.kind === 'distance.perpendicular' || binding.kind === 'distance.from-foot')) {
        retained.set(parent.id, parent);
        distanceWitnesses.add(parent.id);
      }
      if (binding.kind !== 'distance.central-symmetry') continue;
      for (const app of applications) {
        const midpoint = app.binding;
        if (midpoint.kind === 'section.diagonal-midpoints' && midpoint.point === binding.centre) distanceWitnesses.add(app.id);
      }
    }
  }
  if (root && rootBlock && root.outputs[proof.root.output].kind === 'angle') {
    const archive = new Map(proof.applications.map((app) => [app.id, app]));
    const seen = new Set<string>();
    const visit = (app: Application) => {
      if (seen.has(app.id)) return;
      seen.add(app.id);
      if (app.binding.kind === 'angle.right-ratio' || app.binding.kind === 'angle.right-tangent') retained.set(app.id, app);
      for (const ref of app.premises) {
        const parent = archive.get(ref.app)!;
        if (parent.outputs[ref.output].kind === 'angle') visit(parent);
      }
    };
    visit(root);
  }
  for (const app of applications) {
    if (app.binding.kind !== 'angle.planes' || !app.binding.edge) continue;
    for (const ref of app.premises) {
      const linear = proof.applications.find(({ id }) => id === ref.app);
      if (linear?.binding.kind === 'angle.linear-dihedral' && linear.binding.firstFoot === linear.binding.secondFoot)
        retained.set(linear.id, linear);
    }
  }
  return [...retained.values()].filter((app) => {
    if (distanceWitnesses.has(app.id)) return true;
    if (app.binding.kind === 'regular.transversal-division')
      return !!hexagonSideExtensions(app.binding.cycle, app.binding.first, app.binding.second);
    return [
      'angle.linear-dihedral',
      'angle.right-ratio',
      'angle.right-tangent',
      'metric.pythagoras',
      'metric.pythagoras-leg',
      'metric.equilateral-cevians',
      'metric.congruent-corner-cuts',
      'metric.isosceles-trapezoid-altitude',
      'metric.right-triangle-offset-altitude',
      'metric.altitude-sine',
      'section.area-parallel-bases',
      'section.area-trapezoid-strip',
      'section.triangle-scale',
      'section.area-projection',
      'area.base-altitude',
      'area.isosceles',
      'section.area-parallelogram',
      'section.area-perpendicular-diagonals',
      'area.regular-fan',
      'distance.central-symmetry',
      'distance.lines-common-perpendicular',
      'distance.lines-plane',
      'distance.from-volume',
      'volume.base-height',
      'volume.trirectangular',
      'classification.cube-equator',
      'classification.cube-poles',
      'classification.bipyramid-boundary',
      'classification.cube-centre-edges',
      'classification.regular-octahedron',
    ].includes(app.binding.kind);
  });
}
