/** Exact structural truth over a bounded point set; planners read it to propose roles, the prover justifies them. */
import { footOnLine as exactFootOnLine, footOnPlane, planeFromPoints, type Plane } from '../../../geometry/section';
import { radEq, radIsZero, radSign, type Rad } from '../../../math/rad';
import { ratToNumber } from '../../../math/rational';
import { vCentroid, vDot, vEq, vIsZero, vLenSq, vMid, vNeg, vParallel, vSub, type V3 } from '../../../math/vec3';
import { canonicalLine, compare, planeId, stableKey } from '../../claim/identity';
import { planeTriple } from '../../claim/planes';
import { resolvePlane, resolvePoint } from '../../claim/truth';
import type { Cycle, LineRef, PointDefinition, PointId, ProofSnapshot } from '../../claim/types';
import { figureStructure } from './figureStructure';
import type { NormalLine, PlaneInput, RightAnglePair, StructuralIndex } from './types';
import { centrePosition, virtualCandidates } from './virtualPoints';

/** Domain plus virtual points never exceed this; pair enumeration is quadratic in it. */
export const INDEX_POINT_CAP = 64;
const RELATIVE_TOLERANCE = 1e-6;
// Keep conversion and subtraction error well below the angular and length screens.
const MAX_RELATIVE_ERROR = RELATIVE_TOLERANCE / 100;
// The tolerance-scaled threshold must stay in the normal floating-point range.
const MIN_SCREEN_MAGNITUDE = Number.MIN_VALUE / Number.EPSILON / RELATIVE_TOLERANCE ** 2;

type F3 = readonly [number, number, number];
interface ApproximateVector {
  readonly value: F3;
  readonly size: number;
  readonly error: number;
}
function approximateRadical(rad: Rad): readonly [value: number, error: number] {
  let value = 0;
  let magnitude = 0;
  let truncation = 0;
  for (const { c, r } of rad.terms) {
    const root = Math.sqrt(Number(r));
    const term = ratToNumber(c) * root;
    value += term;
    magnitude += Math.abs(term);
    // ratToNumber may truncate the coefficient at 18 decimal places. The
    // absolute error scales with the root even when the rounded term is zero.
    if (c.d !== 1n) truncation += 2e-18 * root;
  }
  return [value, truncation + 2 * Number.EPSILON * (rad.terms.length + 8) * magnitude];
}
const withError = (value: F3, error: number): ApproximateVector => ({
  value,
  size: Math.max(Math.abs(value[0]), Math.abs(value[1]), Math.abs(value[2])),
  error,
});
function approximate(v: V3): ApproximateVector {
  const [x, errorX] = approximateRadical(v.x),
    [y, errorY] = approximateRadical(v.y),
    [z, errorZ] = approximateRadical(v.z);
  return withError([x, y, z], Math.max(errorX, errorY, errorZ));
}
function approximateDifference(a: ApproximateVector, b: ApproximateVector): ApproximateVector {
  return withError(
    [a.value[0] - b.value[0], a.value[1] - b.value[1], a.value[2] - b.value[2]],
    a.error + b.error + 2 * Number.EPSILON * (a.size + b.size),
  );
}
const isAccurate = ({ size, error }: ApproximateVector): boolean => Number.isFinite(size) && error <= MAX_RELATIVE_ERROR * size;
const fDot = (a: F3, b: F3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fCrossSq = (a: F3, b: F3): number => {
  const x = a[1] * b[2] - a[2] * b[1],
    y = a[2] * b[0] - a[0] * b[2],
    z = a[0] * b[1] - a[1] * b[0];
  return x * x + y * y + z * z;
};
/** A screen may reject a relation only when both directions and the squared comparison are reliable. */
function maySatisfyAngle(a: ApproximateVector, b: ApproximateVector, measure: (a: F3, b: F3) => number): boolean {
  if (!isAccurate(a) || !isAccurate(b)) return true;
  const magnitude = fDot(a.value, a.value) * fDot(b.value, b.value);
  return (
    !Number.isFinite(magnitude) || magnitude < MIN_SCREEN_MAGNITUDE || measure(a.value, b.value) <= RELATIVE_TOLERANCE ** 2 * magnitude
  );
}
const fDotSq = (a: F3, b: F3): number => fDot(a, b) ** 2;
const mayBeParallel = (a: ApproximateVector, b: ApproximateVector) => maySatisfyAngle(a, b, fCrossSq);
const mayBePerpendicular = (a: ApproximateVector, b: ApproximateVector) => maySatisfyAngle(a, b, fDotSq);

interface State {
  readonly ids: readonly PointId[];
  readonly domainSize: number;
  readonly pos: readonly V3[];
  readonly flo: readonly ApproximateVector[];
  readonly slot: ReadonlyMap<PointId, number>;
  readonly alias: ReadonlyMap<PointId, PointId>;
  readonly virtual: ReadonlyMap<PointId, PointDefinition>;
}

const indexes = new WeakMap<ProofSnapshot, StructuralIndex>();

/** Memoized on the snapshot object. Construction is cheap; point sets and tables are built on first use. */
export function structuralIndex(base: ProofSnapshot): StructuralIndex {
  let known = indexes.get(base);
  if (!known) indexes.set(base, (known = createIndex(base)));
  return known;
}

function createIndex(base: ProofSnapshot): StructuralIndex {
  const structure = figureStructure(base.figure);
  const extra = new Map<PointId, V3 | null>(),
    planes = new Map<string, Plane | null>(),
    lineMembers = new Map<string, readonly PointId[]>(),
    planeMembers = new WeakMap<Plane, readonly PointId[]>(),
    planeNormals = new WeakMap<Plane, readonly NormalLine[]>();
  let built: State | undefined, locator: Map<string, PointId> | undefined, hull: readonly Plane[] | undefined;

  const resolve = (id: PointId): V3 | null => {
    if (!extra.has(id)) extra.set(id, base.points[id] ? resolvePoint(base, id) : null);
    return extra.get(id)!;
  };
  const state = (): State => (built ??= buildState(base, structure, resolve));
  const position = (id: PointId): V3 | null => {
    const s = state(),
      at = s.slot.get(id) ?? s.slot.get(s.alias.get(id) ?? id);
    return at === undefined ? resolve(id) : s.pos[at];
  };
  const locate = (v: V3): PointId | null => {
    if (!locator) {
      locator = new Map();
      const s = state();
      s.ids.forEach((id, i) => {
        const key = stableKey(s.pos[i]);
        if (!locator!.has(key)) locator!.set(key, id);
      });
    }
    return locator.get(stableKey(v)) ?? null;
  };
  const isDomain = (i: number) => i < state().domainSize;
  const virtualCount = (...slots: number[]) => slots.filter((i) => !isDomain(i)).length;

  const planeOf = (input: PlaneInput): Plane | null => {
    const key = typeof input === 'string' ? input : planeId(input);
    if (planes.has(key)) return planes.get(key)!;
    let plane: Plane | null = null;
    const triple = typeof input === 'string' ? planeTriple(base, input) : input;
    if (triple) {
      const [a, b, c] = triple.map(position);
      plane = a && b && c ? planeFromPoints(a, b, c) : null;
    }
    if (!plane && typeof input === 'string') plane = resolvePlane(base, input);
    planes.set(key, plane);
    return plane;
  };
  /** Slots of the points on the line through p along d (d is not zero), in slot order. */
  const collinear = (p: V3, d: V3, pf = approximate(p), df = approximate(d)): number[] => {
    const s = state(),
      result: number[] = [];
    s.ids.forEach((_, k) => {
      if (mayBeParallel(df, approximateDifference(s.flo[k], pf)) && vParallel(d, vSub(s.pos[k], p))) result.push(k);
    });
    return result;
  };
  /** The two lowest-ranked points of distinct position on a carrier: its name. */
  const nameOf = (carrier: readonly number[]): readonly [number, number] | null => {
    const s = state(),
      first = carrier[0],
      second = carrier.find((k) => !vEq(s.pos[k], s.pos[first]));
    return second === undefined ? null : [first, second];
  };
  const lineOf = (pair: readonly [number, number]): LineRef => canonicalLine([state().ids[pair[0]], state().ids[pair[1]]]);
  const direction = (line: LineRef): { p: V3; d: V3 } | null => {
    const [p, q] = line.map(position);
    return p && q && !vEq(p, q) ? { p, d: vSub(q, p) } : null;
  };
  /** Each indexed carrier along the given direction, by name; fewest virtual points first. */
  const carriers = (along: V3, domainOnly: boolean) => {
    const s = state(),
      direction = approximate(along),
      visited = new Set<number>(),
      found: { name: readonly [number, number]; carrier: number[] }[] = [];
    for (let i = 0; i < (domainOnly ? s.domainSize : s.ids.length); i++) {
      if (visited.has(i)) continue;
      for (let j = i + 1; j < s.ids.length; j++) {
        if (!mayBeParallel(direction, approximateDifference(s.flo[j], s.flo[i]))) continue;
        const d = vSub(s.pos[j], s.pos[i]);
        if (vIsZero(d) || !vParallel(along, d)) continue;
        const carrier = collinear(s.pos[i], along, s.flo[i], direction),
          name = nameOf(carrier);
        if (name && name[0] === i && name[1] === j) found.push({ name, carrier });
        // Along one direction a point belongs to just one carrier. Its first
        // noncoincident pair has already selected the carrier's canonical name.
        carrier.forEach((slot) => visited.add(slot));
        break;
      }
    }
    return found.sort((a, b) => virtualCount(...a.name) - virtualCount(...b.name) || a.name[0] - b.name[0] || a.name[1] - b.name[1]);
  };
  const hullPlanes = (): readonly Plane[] => {
    if (hull) return hull;
    const vertices = [...new Set(structure.faces.flat())].map(position);
    if (vertices.length === 0 || vertices.some((v) => !v)) return (hull = []);
    const inner = vCentroid(vertices as V3[]);
    return (hull = structure.faces.flatMap((face) => {
      const [a, b, c] = face.map(position);
      const plane = a && b && c ? planeFromPoints(a, b, c) : null;
      if (!plane) return [];
      const side = radSign(vDot(plane.normal, vSub(inner, plane.point)));
      return side === 0 ? [] : [side > 0 ? plane : { point: plane.point, normal: vNeg(plane.normal) }];
    }));
  };
  const planeMembership = (plane: Plane) => {
    const s = state(),
      normal = approximate(plane.normal),
      origin = approximate(plane.point);
    return (k: number): boolean =>
      mayBePerpendicular(normal, approximateDifference(s.flo[k], origin)) && radIsZero(vDot(plane.normal, vSub(s.pos[k], plane.point)));
  };

  return {
    base,
    structure,
    get domain() {
      return state().ids.slice(0, state().domainSize);
    },
    get virtual() {
      return state().virtual;
    },
    get all() {
      return state().ids;
    },
    position,
    locate,
    canonical: (id) => state().alias.get(id) ?? id,
    midpoint(a, b) {
      const [p, q] = [position(a), position(b)];
      return p && q ? locate(vMid(p, q)) : null;
    },
    centre(cycle: Cycle) {
      const at = centrePosition(cycle, position);
      return at ? locate(at) : null;
    },
    pointsIn(input) {
      const plane = planeOf(input),
        s = state();
      if (!plane) return [];
      const known = planeMembers.get(plane);
      if (known) return known;
      const onPlane = planeMembership(plane);
      const members = Object.freeze(s.ids.filter((_, k) => onPlane(k)));
      planeMembers.set(plane, members);
      return members;
    },
    onLine(line) {
      const ordered = canonicalLine(line);
      const key = stableKey(ordered);
      const known = lineMembers.get(key);
      if (known) return known;
      const at = direction(ordered);
      const members = Object.freeze(at ? collinear(at.p, at.d).map((k) => state().ids[k]) : []);
      lineMembers.set(key, members);
      return members;
    },
    parallels(line) {
      const at = direction(line);
      if (!at) return [];
      const own = new Set(collinear(at.p, at.d));
      return carriers(at.d, false)
        .filter(({ name }) => !own.has(name[0]))
        .map(({ name }) => lineOf(name));
    },
    normals(input): readonly NormalLine[] {
      const plane = planeOf(input);
      if (!plane) return [];
      const known = planeNormals.get(plane);
      if (known) return known;
      const onPlane = planeMembership(plane);
      const normals = Object.freeze(
        carriers(plane.normal, true).map(({ name, carrier }) => {
          const meeting = carrier.find(onPlane);
          return { line: lineOf(name), foot: meeting === undefined ? null : state().ids[meeting] };
        }),
      );
      planeNormals.set(plane, normals);
      return normals;
    },
    foot(point, input) {
      const plane = planeOf(input),
        p = position(point),
        at = plane && p ? footOnPlane(p, plane) : null;
      return at ? locate(at) : null;
    },
    footOnLine(point, line) {
      const p = position(point),
        a = position(line[0]),
        b = position(line[1]),
        at = p && a && b ? exactFootOnLine(p, a, b) : null;
      return at ? locate(at) : null;
    },
    rightAngles(at): readonly RightAnglePair[] {
      const o = position(at),
        s = state();
      if (!o) return [];
      const anchored = isDomain(s.slot.get(s.alias.get(at) ?? at) ?? s.ids.length);
      const of = approximate(o);
      const covered = new Set<number>(),
        rays: { slot: number; d: V3; f: ApproximateVector }[] = [];
      s.ids.forEach((_, k) => {
        if (covered.has(k) || vEq(s.pos[k], o) || (!anchored && !isDomain(k))) return;
        const d = vSub(s.pos[k], o),
          f = approximate(d);
        collinear(o, d, of, f).forEach((c) => covered.add(c));
        rays.push({ slot: k, d, f });
      });
      const result: RightAnglePair[] = [],
        lineTo = (slot: number) => canonicalLine([at, s.ids[slot]]);
      rays.forEach((a, i) =>
        rays.slice(i + 1).forEach((b) => {
          if (mayBePerpendicular(a.f, b.f) && radIsZero(vDot(a.d, b.d))) result.push([lineTo(a.slot), lineTo(b.slot)]);
        }),
      );
      return result;
    },
    equalSegments(line) {
      const at = direction(line);
      if (!at) return [];
      const s = state(),
        lenSq = vLenSq(at.d),
        approximateLength = approximate(at.d),
        lf = fDot(approximateLength.value, approximateLength.value),
        found: [number, number][] = [];
      for (let i = 0; i < s.ids.length; i++)
        for (let j = i + 1; j < s.ids.length; j++) {
          const df = approximateDifference(s.flo[j], s.flo[i]);
          const candidateLength = fDot(df.value, df.value),
            magnitude = Math.max(candidateLength, lf);
          if (
            isAccurate(approximateLength) &&
            isAccurate(df) &&
            magnitude >= MIN_SCREEN_MAGNITUDE &&
            Math.abs(candidateLength - lf) > RELATIVE_TOLERANCE * magnitude
          )
            continue;
          if (!radEq(vLenSq(vSub(s.pos[j], s.pos[i])), lenSq)) continue;
          const named = lineOf([i, j]);
          if (named[0] === canonicalLine(line)[0] && named[1] === canonicalLine(line)[1]) continue;
          found.push([i, j]);
        }
      return found.sort((a, b) => virtualCount(...a) - virtualCount(...b) || a[0] - b[0] || a[1] - b[1]).map(lineOf);
    },
    inside(point) {
      const v = typeof point === 'string' ? position(point) : point,
        planes = hullPlanes();
      return !!v && planes.length > 0 && planes.every((plane) => radSign(vDot(plane.normal, vSub(v, plane.point))) >= 0);
    },
    outside(point) {
      const v = typeof point === 'string' ? position(point) : point,
        planes = hullPlanes();
      return !!v && planes.some((plane) => radSign(vDot(plane.normal, vSub(v, plane.point))) < 0);
    },
  };
}

function buildState(base: ProofSnapshot, structure: ReturnType<typeof figureStructure>, resolve: (id: PointId) => V3 | null): State {
  // Every admitted world has its own domain. Owned auxiliaries are real points
  // here; virtual proposals alone may alias an existing position.
  const admitted = Object.keys(base.points).sort(
    (a, b) => Number(base.points[a].origin === 'auxiliary') - Number(base.points[b].origin === 'auxiliary') || compare(a, b),
  );
  const ids: PointId[] = [],
    pos: V3[] = [],
    slot = new Map<PointId, number>(),
    byPosition = new Map<string, PointId>(),
    alias = new Map<PointId, PointId>(),
    virtual = new Map<PointId, PointDefinition>();
  const add = (id: PointId, at: V3) => {
    slot.set(id, ids.length);
    ids.push(id);
    pos.push(at);
    byPosition.set(stableKey(at), id);
  };
  for (const id of admitted) {
    const at = resolve(id);
    if (at) add(id, at);
  }
  const domainSize = ids.length,
    room = Math.max(0, INDEX_POINT_CAP - domainSize);
  const candidates = virtualCandidates(
    structure.faces,
    structure.rings.map((ring) => ring.cycle),
    new Set(base.admission?.selected ?? []),
    resolve,
  );
  for (const { id, definition, position } of candidates) {
    const same = byPosition.get(stableKey(position));
    if (same !== undefined) {
      if (same !== id) alias.set(id, same);
    } else if (virtual.size < room) {
      virtual.set(id, definition);
      add(id, position);
    }
  }
  return { ids, domainSize, pos, flo: pos.map(approximate), slot, alias, virtual };
}
