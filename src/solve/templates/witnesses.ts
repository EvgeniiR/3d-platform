/** Explicit, finite geometric witnesses supplied by a checked theorem or teaching motif. */
import { displayName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import type { Application, Cycle, LineRef, NamingContext, ProofSnapshot } from '../claim/types';
import type { Cue, CueColor } from '../types';
export interface NamedWitnesses {
  readonly points?: readonly string[];
  readonly segments?: readonly { readonly line: LineRef; readonly color: CueColor; readonly label?: boolean }[];
  readonly polygons?: readonly { readonly cycle: Cycle; readonly color: CueColor; readonly filled?: boolean }[];
  readonly planes?: readonly { readonly plane: string; readonly color: CueColor }[];
  readonly angles?: readonly { readonly at: string; readonly first: string; readonly second: string; readonly color: CueColor }[];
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
  for (const ray of witnesses.angles ?? [])
    cues.push({
      kind: 'angle',
      at: point(ray.at).position,
      toward1: point(ray.first).position,
      toward2: point(ray.second).position,
      color: ray.color,
    });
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
    points = new Set(declared.points ?? []);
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
  for (const app of applications) {
    const b = app.binding;
    switch (b.kind) {
      case 'metric.pythagoras':
      case 'metric.pythagoras-leg':
      case 'metric.pythagoras-converse':
        contour([b.at, b.a, b.b]);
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
      case 'metric.foot-line-lengths':
        contour([b.point, b.a, b.b]);
        segment([b.point, b.foot], 'result');
        footCarrier(b.foot, [b.a, b.b]);
        break;
      case 'metric.right-triangle-offset-altitude':
        contour([b.right, b.a, b.b]);
        segment([b.point, b.a]);
        segment([b.point, b.foot], 'result');
        points.add(b.point);
        break;
      case 'metric.congruent-right-triangles':
      case 'section.triangle-scale':
        contour(b.first, 'a');
        contour(b.second, 'b');
        break;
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
        b.parts.forEach((part, i) => contour(part, i % 2 ? 'b' : 'a'));
        segment(b.transversal, 'result');
        break;
      case 'area.triangle-polygon':
        contour(b.cycle);
        break;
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
      case 'section.area-goal':
      case 'section.boundary':
      case 'section.area-rectangle':
      case 'section.area-parallelogram':
      case 'section.area-trapezoid':
      case 'section.area-perpendicular-diagonals':
        contour(b.cycle);
        if (b.kind === 'section.area-perpendicular-diagonals') {
          segment([b.cycle[0], b.cycle[2]], 'a');
          segment([b.cycle[1], b.cycle[3]], 'b');
        }
        break;
      case 'section.area-projection':
        contour(b.cycle, 'a');
        contour(b.projected, 'b');
        break;
      case 'solid.pyramid-volume':
      case 'volume.base-height':
        pyramid(b.base, b.apex);
        segment([b.apex, b.foot], 'result');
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
    planes: planes.filter(({ plane }, i) => planes.findIndex((other) => other.plane === plane) === i),
  };
}
