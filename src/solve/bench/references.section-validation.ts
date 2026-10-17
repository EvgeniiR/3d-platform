/** Section migration truth witnesses, independent of production section/shape/area solvers.
 * Checks selected exact facts, not theorem provenance, complete proof replay or pedagogy. */
import { radAdd, radCmp, radEq, radIsZero, radMul, radSign, radSqrt, radSquare, radSub, type Rad } from '../../math/rad';
import { vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vParallel, vScale, vSub, type V3 } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import type { SolutionMethod } from '../types';
import type { ReferenceExpected } from './references.expected';
import type { Pair, ReferenceAssertion, ReferencePoint, Triple } from './references.exact';
import { checkSectionBoundary, div, facesOf, len2, need, plane, polygonArea2, q, sourcePlane } from './references.geometry';
import { referencePolygonKind } from './references.qualitative';
import type { ReferenceCheck } from './references.validation';

type TraceConfiguration = 'thales' | 'sides' | 'parallelogram' | 'moved' | 'hourglass' | 'apex';
export interface DirectedShare {
  readonly point: ReferencePoint;
  readonly edge: readonly [string, string];
  readonly share: Rad;
}
export type SectionWitness =
  | {
      readonly kind: 'similarity';
      readonly configuration: Exclude<TraceConfiguration, 'parallelogram'>;
      readonly first: Triple;
      readonly second: Triple;
      readonly scale: Rad;
    }
  | {
      readonly kind: 'parallelogram';
      readonly configuration: 'parallelogram';
      readonly cycle: readonly [ReferencePoint, ReferencePoint, ReferencePoint, ReferencePoint];
    }
  | { readonly kind: 'on-line'; readonly point: ReferencePoint; readonly line: Pair }
  | { readonly kind: 'fan'; readonly triangles: readonly Triple[] }
  | {
      readonly kind: 'projection';
      readonly plane: Triple;
      readonly feet: readonly ReferencePoint[];
      readonly inclination: {
        readonly origin: ReferencePoint;
        readonly sectionPoint: ReferencePoint;
        readonly planePoint: ReferencePoint;
        readonly cosineSquared: Rad;
      };
    }
  | {
      readonly kind: 'rectangle-minus-corners';
      readonly rectangle: readonly [ReferencePoint, ReferencePoint, ReferencePoint, ReferencePoint];
      readonly outline: readonly ReferencePoint[];
      /** At rectangle corner i, the points on its incoming and outgoing sides, respectively. */
      readonly cuts: readonly { readonly corner: number; readonly incoming: ReferencePoint; readonly outgoing: ReferencePoint }[];
      readonly area: Rad;
    };
export interface SectionMigrationReference {
  readonly task: string;
  readonly method: SolutionMethod;
  /** Present only for independently authored mathematical probes, never a product offer. */
  readonly source?: LibraryTask;
  readonly teacherSteps: readonly string[];
  readonly keyRules: readonly string[];
  readonly expected: ReferenceExpected;
  readonly constructions: readonly { readonly name: string; readonly at: ReferencePoint }[];
  readonly boundary: readonly ReferencePoint[];
  /** Exactly one directed edge location per boundary vertex, including reached vertices. */
  readonly corners: readonly DirectedShare[];
  readonly continuations?: readonly DirectedShare[];
  readonly assertions: readonly ReferenceAssertion[];
  readonly witnesses: readonly SectionWitness[];
}

export function validateSectionMigrationReference(
  reference: SectionMigrationReference,
  source: LibraryTask = reference.source ?? need(findLibraryTask(reference.task), 'unknown migration task'),
): ReferenceCheck[] {
  if (source.id !== reference.task) throw new Error('Reference validation: task identity mismatch');
  const kind = reference.expected.quantity === 'polygon-kind' ? 'section-kind' : 'section';
  if (source.kind !== kind) throw new Error('Reference validation: task kind mismatch');
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw new Error(`Reference validation: ${loaded.error}`);
  const resolved = resolveScene(loaded.loaded.scene);
  if (resolved.errors.length) throw new Error('Reference validation: unresolved source');
  const points = new Map(resolved.valid.map((point) => [point.name, point.position]));
  const p = (point: ReferencePoint): V3 => {
    if (typeof point === 'string') return need(points.get(point), `missing point ${point}`);
    if ('mean' in point) return vCentroid(point.mean.map(p));
    if ('along' in point) return vAdd(p(point.along[0]), vScale(vSub(p(point.along[1]), p(point.along[0])), point.along[2]));
    const [from, a, b] = point.footLine.map(p);
    const u = vSub(b, a);
    return vAdd(a, vScale(u, div(vDot(vSub(from, a), u), vLenSq(u))));
  };
  const checks: ReferenceCheck[] = [];
  const check = (claim: string, holds: boolean, role: ReferenceCheck['role'] = 'intermediate'): void => {
    checks.push({ claim, holds, role });
  };
  for (const { name, at } of reference.constructions) {
    const value = p(at);
    if (points.has(name)) check(`${name} agrees with its earlier definition`, vEq(p(name), value), 'construction');
    else points.set(name, value);
  }
  const cut = sourcePlane(source, p);
  const boundary = reference.boundary.map(p);
  checkSectionBoundary(source, p, cut, boundary, check);
  const onPlane = (v: V3, target: typeof cut): boolean => radIsZero(vDot(vSub(v, target.point), target.normal));
  const direction = (pair: Pair): V3 => vSub(p(pair[1]), p(pair[0]));
  const nativeEdges = new Set(facesOf(source).flatMap((face) => face.map((a, i) => [a, face[(i + 1) % face.length]].sort().join('/'))));
  const shareHolds = ({ point, edge, share }: DirectedShare, inside: boolean): boolean => {
    const [a, b] = edge.map(p);
    const u = vSub(b, a);
    if (vIsZero(u) || !nativeEdges.has([...edge].sort().join('/'))) return false;
    // Intersect the plane with the directed native edge independently of the supplied share.
    const slope = vDot(u, cut.normal);
    const unique = !radIsZero(slope);
    const actual = unique ? div(vDot(vSub(cut.point, a), cut.normal), slope) : div(vDot(vSub(p(point), a), u), vLenSq(u));
    return (
      radEq(actual, share) &&
      vEq(p(point), vAdd(a, vScale(u, share))) &&
      onPlane(p(point), cut) &&
      (!inside || (radSign(share) >= 0 && radCmp(share, q(1)) <= 0))
    );
  };
  check(
    'Every boundary corner has exactly one directed native-edge location',
    reference.corners.length === boundary.length && boundary.every((v) => reference.corners.filter((c) => vEq(p(c.point), v)).length === 1),
    'construction',
  );
  for (const corner of reference.corners)
    check('The corner agrees with the independent directed edge intersection', shareHolds(corner, true), 'construction');
  for (const continuation of reference.continuations ?? [])
    check('The continuation has its signed carrier location in the cutting plane', shareHolds(continuation, false), 'construction');
  for (const a of reference.assertions) {
    let holds: boolean;
    switch (a.kind) {
      case 'length2':
        holds = radEq(len2(...(a.points.map(p) as [V3, V3])), a.value);
        break;
      case 'area2':
        holds = radEq(polygonArea2(a.points.map(p)), a.value);
        break;
      case 'dot':
        holds = radEq(vDot(...(a.lines.map(direction) as [V3, V3])), a.value);
        break;
      case 'parallel':
      case 'perpendicular': {
        const [u, v] = a.lines.map(direction);
        holds = !vIsZero(u) && !vIsZero(v) && (a.kind === 'parallel' ? vParallel(u, v) : radIsZero(vDot(u, v)));
        break;
      }
      default:
        throw new Error('Reference validation: unsupported section assertion');
    }
    check(a.claim, holds);
  }
  for (const witness of reference.witnesses) {
    switch (witness.kind) {
      case 'similarity': {
        const [a, b, c] = witness.first.map(p),
          [d, e, f] = witness.second.map(p);
        check(
          `Ordered directed triangles witness ${witness.configuration}`,
          !vIsZero(vCross(vSub(b, a), vSub(c, a))) &&
            !radIsZero(witness.scale) &&
            vEq(vSub(b, a), vScale(vSub(e, d), witness.scale)) &&
            vEq(vSub(c, a), vScale(vSub(f, d), witness.scale)),
        );
        break;
      }
      case 'parallelogram': {
        const [a, b, c, d] = witness.cycle.map(p);
        check('The ordered parallelogram is nondegenerate', !vIsZero(vCross(vSub(b, a), vSub(d, a))) && vEq(vAdd(a, c), vAdd(b, d)));
        break;
      }
      case 'on-line': {
        const u = direction(witness.line);
        check(
          'The reached vertex lies on its nondegenerate trace',
          !vIsZero(u) && vParallel(vSub(p(witness.point), p(witness.line[0])), u),
        );
        break;
      }
      case 'fan': {
        const triangles = witness.triangles.map((t) => t.map(p));
        const anchor = triangles[0]?.[0];
        const index = anchor ? boundary.findIndex((v) => vEq(v, anchor)) : -1;
        const ring = index < 0 ? [] : [...boundary.slice(index), ...boundary.slice(0, index)];
        check(
          'The fan is an ordered, nonoverlapping partition of the full convex cycle',
          triangles.length === boundary.length - 2 &&
            index >= 0 &&
            triangles.every((t, i) => vEq(t[0], ring[0]) && vEq(t[1], ring[i + 1]) && vEq(t[2], ring[i + 2])),
        );
        break;
      }
      case 'projection': {
        const target = plane(...(witness.plane.map(p) as [V3, V3, V3]));
        const feet = witness.feet.map(p);
        check(
          'Every corner has its orthogonal projection, including identity feet',
          feet.length === boundary.length &&
            feet.every((foot, i) => onPlane(foot, target) && vParallel(vSub(boundary[i], foot), target.normal)),
          'construction',
        );
        const angle = witness.inclination;
        const o = p(angle.origin),
          s = p(angle.sectionPoint),
          h = p(angle.planePoint);
        const u = vSub(s, o),
          v = vSub(h, o),
          trace = vCross(cut.normal, target.normal);
        check(
          'The named normal-section angle has the stated exact cosine squared',
          !vIsZero(u) &&
            !vIsZero(v) &&
            !vIsZero(trace) &&
            onPlane(o, cut) &&
            onPlane(s, cut) &&
            onPlane(o, target) &&
            onPlane(h, target) &&
            radIsZero(vDot(u, trace)) &&
            radIsZero(vDot(v, trace)) &&
            radSign(angle.cosineSquared) > 0 &&
            radCmp(angle.cosineSquared, q(1)) <= 0 &&
            radEq(radSquare(vDot(u, v)), radMul(angle.cosineSquared, radMul(vLenSq(u), vLenSq(v)))),
        );
        check(
          'Projection and section squared areas obey the named angle factor',
          radEq(polygonArea2(feet), radMul(polygonArea2(boundary), angle.cosineSquared)),
        );
        break;
      }
      case 'rectangle-minus-corners': {
        const r = witness.rectangle.map(p);
        const [a, b, c, d] = r;
        const rectangle =
          !vIsZero(vSub(b, a)) && !vIsZero(vSub(d, a)) && radIsZero(vDot(vSub(b, a), vSub(d, a))) && vEq(vAdd(a, c), vAdd(b, d));
        check('The enclosing rectangle is nondegenerate', rectangle);
        const cuts = new Map(witness.cuts.map((c) => [c.corner, c]));
        let valid =
          cuts.size === witness.cuts.length && witness.cuts.every((c) => Number.isInteger(c.corner) && c.corner >= 0 && c.corner < 4);
        const share = (v: V3, from: V3, to: V3): Rad => div(vDot(vSub(v, from), vSub(to, from)), len2(from, to));
        const onSide = (v: V3, from: V3, to: V3): boolean => {
          const t = share(v, from, to);
          return radSign(t) >= 0 && radCmp(t, q(1)) <= 0 && vEq(v, vAdd(from, vScale(vSub(to, from), t)));
        };
        const outline: V3[] = [];
        let removed = q(0);
        for (let i = 0; i < 4; i++) {
          const at = cuts.get(i),
            next = cuts.get((i + 1) % 4);
          if (at) {
            const incoming = p(at.incoming),
              outgoing = p(at.outgoing);
            valid &&=
              onSide(incoming, r[(i + 3) % 4], r[i]) &&
              onSide(outgoing, r[i], r[(i + 1) % 4]) &&
              !vEq(incoming, r[i]) &&
              !vEq(outgoing, r[i]);
            outline.push(incoming, outgoing);
            removed = radAdd(removed, need(radSqrt(polygonArea2([r[i], incoming, outgoing])), 'cut triangle area'));
          } else outline.push(r[i]);
          const start = at ? p(at.outgoing) : r[i],
            end = next ? p(next.incoming) : r[(i + 1) % 4];
          valid &&= radCmp(share(start, r[i], r[(i + 1) % 4]), share(end, r[i], r[(i + 1) % 4])) <= 0;
        }
        const unique = outline.filter((v, i) => !vEq(v, outline[(i + outline.length - 1) % outline.length]));
        const actual = witness.outline.map(p);
        valid &&=
          actual.length === unique.length &&
          unique.some((_, offset) => actual.every((v, i) => vEq(v, unique[(i + offset) % unique.length])));
        check('Side intervals and corner cuts partition the rectangle without overlap', valid, 'construction');
        const area = radSub(need(radSqrt(polygonArea2(r)), 'rectangle area'), removed);
        check(
          'The partition subtracts positive areas before squaring',
          radSign(area) > 0 && radEq(area, witness.area) && radEq(polygonArea2(actual), radSquare(area)),
        );
        break;
      }
    }
  }
  if ('squared' in reference.expected)
    check(
      'The exact squared area agrees with the independent full boundary',
      reference.expected.quantity === 'area' && radEq(polygonArea2(boundary), reference.expected.squared),
      'answer',
    );
  else if (reference.expected.quantity === 'polygon-kind') {
    const claimed = reference.expected.boundary.map(p);
    check(
      'The kind answer names the same full boundary cycle',
      claimed.length === boundary.length &&
        boundary.some(
          (_, offset) =>
            claimed.every((v, i) => vEq(v, boundary[(i + offset) % boundary.length])) ||
            claimed.every((v, i) => vEq(v, boundary[(offset - i + boundary.length) % boundary.length])),
        ),
      'construction',
    );
    check(
      'The most specific kind agrees with independent shape invariants',
      referencePolygonKind(boundary) === reference.expected.kind,
      'answer',
    );
  } else throw new Error('Reference validation: unsupported migration answer');
  return checks;
}
