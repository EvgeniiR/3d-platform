/** Exact structural truth over a bounded point set; planners read it to propose roles, the prover justifies them. */
import { footOnLine as exactFootOnLine, footOnPlane, planeFromPoints, type Plane } from '../../../geometry/section';
import { radEq, radIsZero, radSign, radToNumber } from '../../../math/rad';
import { vCentroid, vDot, vEq, vLenSq, vMid, vNeg, vParallel, vSub, type V3 } from '../../../math/vec3';
import { canonicalLine, compare, planeId, stableKey } from '../../claim/identity';
import { planeTriple } from '../../claim/planes';
import { resolvePlane, resolvePoint } from '../../claim/truth';
import type { Cycle, LineRef, PointDefinition, PointId, ProofSnapshot } from '../../claim/types';
import { figureStructure } from './figureStructure';
import type { NormalLine, PlaneInput, RightAnglePair, StructuralIndex } from './types';
import { centrePosition, virtualCandidates } from './virtualPoints';

/** Domain plus virtual points never exceed this; pair enumeration is quadratic in it. */
export const INDEX_POINT_CAP = 64;
/** Squared sine (or cosine) below which the floating-point prefilter hands a pair to the exact test. */
const NEAR = 1e-12;

type F3 = readonly [number, number, number];
const toF = (v: V3): F3 => [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];
const fSub = (a: F3, b: F3): F3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const fDot = (a: F3, b: F3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fCrossSq = (a: F3, b: F3): number => {
  const x = a[1] * b[2] - a[2] * b[1],
    y = a[2] * b[0] - a[0] * b[2],
    z = a[0] * b[1] - a[1] * b[0];
  return x * x + y * y + z * z;
};
/** The floating-point screen for "parallel": never rejects a parallel pair (rounding is far below `NEAR`). */
const nearParallel = (a: F3, b: F3): boolean => fCrossSq(a, b) <= NEAR * fDot(a, a) * fDot(b, b);
const nearPerpendicular = (a: F3, b: F3): boolean => fDot(a, b) ** 2 <= NEAR * fDot(a, a) * fDot(b, b);

interface State {
  readonly ids: readonly PointId[];
  readonly domainSize: number;
  readonly pos: readonly V3[];
  readonly flo: readonly F3[];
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
    planes = new Map<string, Plane | null>();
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
  const collinear = (p: V3, d: V3): number[] => {
    const s = state(),
      pf = toF(p),
      df = toF(d),
      result: number[] = [];
    s.ids.forEach((_, k) => {
      const w = fSub(s.flo[k], pf);
      if (fDot(w, w) === 0 || (nearParallel(df, w) && vParallel(d, vSub(s.pos[k], p)))) result.push(k);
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
  /** Each line of the index whose direction matches `accept`, once, by its name; fewest virtual points first. */
  const carriers = (match: (d: V3, df: F3) => boolean, domainOnly: boolean) => {
    const s = state(),
      found: { name: readonly [number, number]; carrier: number[] }[] = [];
    for (let i = 0; i < (domainOnly ? s.domainSize : s.ids.length); i++)
      for (let j = i + 1; j < s.ids.length; j++) {
        const df = fSub(s.flo[j], s.flo[i]);
        if (fDot(df, df) === 0) continue;
        const d = vSub(s.pos[j], s.pos[i]);
        if (!match(d, df)) continue;
        const carrier = collinear(s.pos[i], d),
          name = nameOf(carrier);
        if (name && name[0] === i && name[1] === j) found.push({ name, carrier });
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
  const onPlane = (plane: Plane, k: number): boolean => {
    const s = state(),
      nf = toF(plane.normal),
      w = fSub(s.flo[k], toF(plane.point));
    return (
      Math.abs(fDot(nf, w)) <= 1e-6 * Math.sqrt(fDot(nf, nf)) * (1 + Math.sqrt(fDot(w, w))) &&
      radIsZero(vDot(plane.normal, vSub(s.pos[k], plane.point)))
    );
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
      return plane ? s.ids.filter((_, k) => onPlane(plane, k)) : [];
    },
    onLine(line) {
      const at = direction(line);
      return at ? collinear(at.p, at.d).map((k) => state().ids[k]) : [];
    },
    parallels(line) {
      const at = direction(line);
      if (!at) return [];
      const df = toF(at.d);
      const own = new Set(collinear(at.p, at.d));
      return carriers((d, f) => nearParallel(df, f) && vParallel(at.d, d), false)
        .filter(({ name }) => !own.has(name[0]))
        .map(({ name }) => lineOf(name));
    },
    normals(input): readonly NormalLine[] {
      const plane = planeOf(input);
      if (!plane) return [];
      const nf = toF(plane.normal);
      return carriers((d, f) => nearParallel(nf, f) && vParallel(plane.normal, d), true).map(({ name, carrier }) => {
        const meeting = carrier.find((k) => onPlane(plane, k));
        return { line: lineOf(name), foot: meeting === undefined ? null : state().ids[meeting] };
      });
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
      const covered = new Set<number>(),
        rays: { slot: number; d: V3; f: F3 }[] = [];
      s.ids.forEach((_, k) => {
        if (covered.has(k) || vEq(s.pos[k], o) || (!anchored && !isDomain(k))) return;
        const d = vSub(s.pos[k], o);
        collinear(o, d).forEach((c) => covered.add(c));
        rays.push({ slot: k, d, f: fSub(s.flo[k], toF(o)) });
      });
      const result: RightAnglePair[] = [],
        lineTo = (slot: number) => canonicalLine([at, s.ids[slot]]);
      rays.forEach((a, i) =>
        rays.slice(i + 1).forEach((b) => {
          if (nearPerpendicular(a.f, b.f) && radIsZero(vDot(a.d, b.d))) result.push([lineTo(a.slot), lineTo(b.slot)]);
        }),
      );
      return result;
    },
    equalSegments(line) {
      const at = direction(line);
      if (!at) return [];
      const s = state(),
        lenSq = vLenSq(at.d),
        lf = fDot(toF(at.d), toF(at.d)),
        found: [number, number][] = [];
      for (let i = 0; i < s.ids.length; i++)
        for (let j = i + 1; j < s.ids.length; j++) {
          const df = fSub(s.flo[j], s.flo[i]);
          if (Math.abs(fDot(df, df) - lf) > 1e-9 * lf || !radEq(vLenSq(vSub(s.pos[j], s.pos[i])), lenSq)) continue;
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
  return { ids, domainSize, pos, flo: pos.map(toF), slot, alias, virtual };
}
