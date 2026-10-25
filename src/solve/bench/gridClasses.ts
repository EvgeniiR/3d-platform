/**
 * Oracle classes of the measurement grid: for every question the structural argument a strong teacher writes,
 * the number of board lines it takes (the estimate) and the triangle the teacher closes in. Computed on
 * coordinates alone (`grid.md` section 2); a measurement tool, not a proof, and it never reads solver output.
 * D is the point domain of the question plus the canonical virtual points: edge midpoints and face centres.
 */
import { cross, dot, norm, sub } from './atlasOracle';
import {
  TOL,
  add,
  centroid,
  cRef,
  isZero,
  mRef,
  near,
  orthogonal,
  parallel,
  refPosition,
  scale,
  type GridFigure,
  type Ref,
  type Vec,
} from './gridGeometry';

export type Closing = 'right' | 'isosceles' | 'general';
export interface GridClass {
  readonly cls: string;
  /** Teacher board lines; null for the classes without a structural argument. */
  readonly estimate: number | null;
  readonly closing: Closing | null;
}

// ---- primitives ----------------------------------------------------------------------------------

interface Line {
  readonly p: Vec;
  readonly d: Vec;
}
interface Plane {
  readonly p: Vec;
  readonly n: Vec;
}
interface DPoint {
  readonly ref: Ref;
  readonly pos: Vec;
  readonly virtual: boolean;
}
export interface GridContext {
  readonly fig: GridFigure;
  readonly domain: ReadonlySet<Ref>;
  readonly D: readonly DPoint[];
}

const distance = (a: Vec, b: Vec): number => norm(sub(a, b));
const distPointLine = (p: Vec, l: Line): number => norm(cross(sub(p, l.p), l.d)) / norm(l.d);
const distPointPlane = (p: Vec, pl: Plane): number => Math.abs(dot(sub(p, pl.p), pl.n)) / norm(pl.n);
const onLine = (p: Vec, l: Line): boolean => distPointLine(p, l) <= TOL;
const onPlane = (p: Vec, pl: Plane): boolean => distPointPlane(p, pl) <= TOL;
const footOnLine = (p: Vec, l: Line): Vec => add(l.p, scale(l.d, dot(sub(p, l.p), l.d) / dot(l.d, l.d)));
const footOnPlane = (p: Vec, pl: Plane): Vec => sub(p, scale(pl.n, dot(sub(p, pl.p), pl.n) / dot(pl.n, pl.n)));

function lineOfRefs(fig: GridFigure, refs: readonly Ref[]): Line {
  const p = refPosition(fig, refs[0]);
  for (const ref of refs.slice(1)) {
    const q = refPosition(fig, ref);
    if (!near(p, q)) return { p, d: sub(q, p) };
  }
  throw new Error('Grid line needs two distinct points');
}
export function planeOfRefs(fig: GridFigure, refs: readonly Ref[]): Plane {
  const pts = refs.map((ref) => refPosition(fig, ref));
  for (let i = 0; i < pts.length; i += 1)
    for (let j = i + 1; j < pts.length; j += 1)
      for (let k = j + 1; k < pts.length; k += 1) {
        const n = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i]));
        if (!isZero(n)) return { p: pts[i], n };
      }
  throw new Error('Grid plane needs three non-collinear points');
}

const contexts = new WeakMap<GridFigure, Map<string, GridContext>>();
export function gridContext(fig: GridFigure, constructed: Ref | null): GridContext {
  let memo = contexts.get(fig);
  if (!memo) contexts.set(fig, (memo = new Map()));
  const key = constructed ?? '';
  let found = memo.get(key);
  if (!found) memo.set(key, (found = buildContext(fig, constructed)));
  return found;
}
function buildContext(fig: GridFigure, constructed: Ref | null): GridContext {
  const domain = new Set<Ref>([...fig.names.map((_, i) => `v${i}`), ...(constructed ? [constructed] : [])]);
  const D: DPoint[] = [];
  const add1 = (ref: Ref, virtual: boolean) => {
    const pos = refPosition(fig, ref);
    if (!D.some((d) => near(d.pos, pos))) D.push({ ref, pos, virtual });
  };
  for (const ref of domain) add1(ref, false);
  for (const [i, j] of fig.edges) add1(mRef(i, j), true);
  for (const face of fig.faces) add1(cRef(face.ring), true);
  return { fig, domain, D };
}
const isVirtual = (ctx: GridContext, p: Vec): boolean => {
  const found = ctx.D.find((d) => near(d.pos, p));
  return !found || found.virtual;
};
const findD = (ctx: GridContext, p: Vec): DPoint | undefined => ctx.D.find((d) => near(d.pos, p));
const inD = (ctx: GridContext, p: Vec): boolean => findD(ctx, p) !== undefined;
const dOnLine = (ctx: GridContext, l: Line): Vec[] => ctx.D.filter((d) => onLine(d.pos, l)).map((d) => d.pos);
const dOnPlane = (ctx: GridContext, pl: Plane): Vec[] => ctx.D.filter((d) => onPlane(d.pos, pl)).map((d) => d.pos);

const RANK: Record<Closing, number> = { right: 0, isosceles: 1, general: 2 };
const better = (a: Closing | null, b: Closing): Closing => (a === null || RANK[b] < RANK[a] ? b : a);
function triangleClosing(a: Vec, b: Vec, c: Vec): Closing {
  const square = (u: Vec) => dot(u, u);
  const [p, q, r] = [square(sub(b, a)), square(sub(c, a)), square(sub(c, b))];
  const tol = 1e-7 * Math.max(1, p, q, r);
  if (Math.abs(p + q - r) <= tol || Math.abs(p + r - q) <= tol || Math.abs(q + r - p) <= tol) return 'right';
  return Math.abs(p - q) <= tol || Math.abs(p - r) <= tol || Math.abs(q - r) <= tol ? 'isosceles' : 'general';
}
const lineThrough = (a: Vec, b: Vec): Line => ({ p: a, d: sub(b, a) });
/** Intersection of two coplanar non-parallel lines, or null. */
function meet(a: Line, b: Line): Vec | null {
  const n = cross(a.d, b.d);
  if (norm(n) <= TOL * Math.max(1, norm(a.d) * norm(b.d))) return null;
  if (Math.abs(dot(sub(b.p, a.p), n)) > TOL * Math.max(1, norm(n))) return null;
  const t = dot(cross(sub(b.p, a.p), b.d), n) / dot(n, n);
  return add(a.p, scale(a.d, t));
}
function planesLine(p1: Plane, p2: Plane): Line | null {
  const u = cross(p1.n, p2.n);
  if (norm(u) <= TOL * Math.max(1, norm(p1.n) * norm(p2.n))) return null;
  const d1 = dot(p1.n, p1.p);
  const d2 = dot(p2.n, p2.p);
  const p = scale(add(scale(cross(p2.n, u), d1), scale(cross(u, p1.n), d2)), 1 / dot(u, u));
  return { p, d: u };
}
const pairsOf = <T>(items: readonly T[]): [T, T][] => items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]));

// ---- angle between planes (and the dihedral angle at an edge) ----------------------------------

export function classifyPlanes(ctx: GridContext, p1: Plane, p2: Plane): GridClass {
  const line = planesLine(p1, p2);
  if (!line) return { cls: 'parallel', estimate: 3, closing: null };
  const domainPos = new Set(ctx.D.filter((d) => !d.virtual).map((d) => d.ref));
  const isDomain = (p: Vec) => {
    const found = findD(ctx, p);
    return !!found && domainPos.has(found.ref);
  };
  const planes: [Plane, Plane][] = [
    [p1, p2],
    [p2, p1],
  ];
  if (orthogonal(p1.n, p2.n))
    for (const [a, b] of planes) {
      const inB = dOnPlane(ctx, b);
      if (pairsOf(inB).some(([x, y]) => parallel(sub(y, x), a.n) && !isZero(sub(y, x))))
        return { cls: 'perpendicular', estimate: 3, closing: null };
    }
  let best: GridClass | null = null;
  for (const [a, b] of planes)
    for (const p of dOnPlane(ctx, a)) {
      if (onLine(p, line)) continue;
      const f = footOnPlane(p, b);
      if (!inD(ctx, f)) continue;
      const h = footOnLine(f, line);
      const estimate = 4 + (isVirtual(ctx, p) || !isDomain(h) ? 1 : 0);
      if (!best || estimate < best.estimate!) best = { cls: 'foot', estimate, closing: 'right' };
    }
  if (best) return best;
  // A common line through one D point and parallel to a D line (opposite lateral faces) is checked before the common
  // foot: there the feet of the two apothems coincide at that D point, the same argument in fewer lines.
  const onBoth = dOnLine(ctx, line);
  if (onBoth.length === 1 && pairsOf(ctx.D.map((d) => d.pos)).some(([x, y]) => parallel(sub(y, x), line.d)))
    return { cls: 'parallel-intersection', estimate: 5, closing: 'isosceles' };
  let common: Closing | null = null;
  for (const x of dOnPlane(ctx, p1))
    for (const y of dOnPlane(ctx, p2)) {
      if (onLine(x, line) || onLine(y, line)) continue;
      const hx = footOnLine(x, line);
      if (near(hx, footOnLine(y, line))) common = better(common, triangleClosing(x, hx, y));
    }
  if (common) return { cls: 'common-foot', estimate: 6, closing: common };
  return { cls: 'other', estimate: null, closing: null };
}

// ---- angle between lines ----------------------------------------------------------------------

export function classifyLines(ctx: GridContext, l1: Line, l2: Line): GridClass {
  if (parallel(l1.d, l2.d)) return { cls: 'parallel', estimate: 2, closing: null };
  const x = meet(l1, l2);
  const on1 = dOnLine(ctx, l1);
  const on2 = dOnLine(ctx, l2);
  if (x && inD(ctx, x)) {
    let closing: Closing | null = null;
    for (const a of on1) for (const b of on2) if (!near(a, x) && !near(b, x)) closing = better(closing, triangleClosing(x, a, b));
    return { cls: 'common-point', estimate: 3, closing: closing ?? 'right' };
  }
  const lines: [Line, Line][] = [
    [l1, l2],
    [l2, l1],
  ];
  if (orthogonal(l1.d, l2.d))
    for (const [a, b] of lines)
      for (const y of ctx.D)
        if (!onLine(y.pos, b) && orthogonal(sub(y.pos, b.p), a.d)) return { cls: 'perpendicular-plane', estimate: 3, closing: null };
  let closing: Closing | null = null;
  for (const [a, b] of lines) {
    // A D line parallel to `a` through a D point y of `b`; the angle is then taken between that line and `b`.
    for (const y of dOnLine(ctx, b))
      for (const z of ctx.D)
        if (!near(z.pos, y) && parallel(sub(z.pos, y), a.d))
          for (const w of dOnLine(ctx, b)) if (!near(w, y)) closing = better(closing, triangleClosing(y, z.pos, w));
  }
  if (closing) return { cls: 'carrier', estimate: closing === 'general' ? 5 : 4, closing };
  return { cls: 'other', estimate: null, closing: null };
}

export function lineRelation(a: Line, b: Line): 'parallel' | 'intersecting' | 'skew' {
  if (parallel(a.d, b.d)) return 'parallel';
  return meet(a, b) ? 'intersecting' : 'skew';
}

// ---- angle between a line and a plane -----------------------------------------------------------

export function classifyLinePlane(ctx: GridContext, l: Line, pl: Plane): GridClass {
  if (orthogonal(l.d, pl.n)) return { cls: 'contained/parallel', estimate: 2, closing: null };
  if (parallel(l.d, pl.n)) return { cls: 'perpendicular', estimate: 2, closing: null };
  const hasFoot = (m: Line) => dOnLine(ctx, m).some((p) => !onPlane(p, pl) && inD(ctx, footOnPlane(p, pl)));
  const meets = (m: Line): Vec => add(m.p, scale(m.d, dot(sub(pl.p, m.p), pl.n) / dot(m.d, pl.n)));
  if (inD(ctx, meets(l)) && hasFoot(l)) return { cls: 'foot', estimate: 3, closing: 'right' };
  if (hasFoot(l)) return { cls: 'carrier-foot', estimate: 4, closing: 'right' };
  for (const [a, b] of pairsOf(ctx.D.map((d) => d.pos)))
    if (parallel(sub(b, a), l.d) && inD(ctx, meets(lineThrough(a, b))) && hasFoot(lineThrough(a, b)))
      return { cls: 'carrier-foot', estimate: 4, closing: 'right' };
  return { cls: 'other', estimate: null, closing: null };
}

// ---- distances --------------------------------------------------------------------------------

function pointPlaneBase(ctx: GridContext, p: Vec, pl: Plane): GridClass | null {
  if (onPlane(p, pl)) return { cls: 'zero', estimate: 1, closing: null };
  const f = footOnPlane(p, pl);
  if (inD(ctx, f)) return { cls: 'foot', estimate: 2, closing: null };
  for (const face of ctx.fig.faces) {
    const fp = ctx.fig.pos[face.ring[0]];
    if (Math.abs(dot(sub(p, fp), face.normal)) <= TOL && orthogonal(face.normal, pl.n))
      return { cls: 'vertical-plane', estimate: 4, closing: null };
  }
  const inPlane = dOnPlane(ctx, pl);
  const centre =
    pairsOf(inPlane).some(
      ([a, b]) => near(f, scale(add(a, b), 0.5)) || near(f, add(a, scale(sub(b, a), 1 / 3))) || near(f, add(b, scale(sub(a, b), 1 / 3))),
    ) ||
    inPlane.some((a, i) =>
      inPlane.some(
        (b, j) => j > i && inPlane.some((c, k) => k > j && near(f, centroid([a, b, c])) && !isZero(cross(sub(b, a), sub(c, a)))),
      ),
    );
  return centre ? { cls: 'normal-centre', estimate: 4, closing: null } : null;
}
export function classifyPointPlane(ctx: GridContext, p: Vec, pl: Plane): GridClass {
  const direct = pointPlaneBase(ctx, p, pl);
  if (direct) return direct;
  let best: number | null = null;
  for (const q of ctx.D) {
    if (near(q.pos, p) || !orthogonal(sub(q.pos, p), pl.n)) continue;
    const other = pointPlaneBase(ctx, q.pos, pl);
    if (other && (best === null || other.estimate! + 1 < best)) best = other.estimate! + 1;
  }
  return best === null ? { cls: 'other', estimate: 6, closing: null } : { cls: 'transfer', estimate: best, closing: null };
}

export function classifyPointLine(ctx: GridContext, p: Vec, l: Line): GridClass {
  if (onLine(p, l)) return { cls: 'zero', estimate: 1, closing: null };
  if (inD(ctx, footOnLine(p, l))) return { cls: 'foot-in-D', estimate: 2, closing: null };
  const on = dOnLine(ctx, l);
  if (pairsOf(on).some(([a, b]) => orthogonal(sub(a, p), sub(b, p)))) return { cls: 'right-vertex', estimate: 3, closing: null };
  if (pairsOf(on).some(([a, b]) => Math.abs(distance(p, a) - distance(p, b)) <= TOL))
    return { cls: 'isosceles', estimate: 3, closing: null };
  for (const r of ctx.D) {
    if (onLine(r.pos, l)) continue;
    if (orthogonal(sub(p, r.pos), l.d) && orthogonal(sub(p, r.pos), sub(r.pos, l.p)))
      return { cls: 'three-perp', estimate: 3, closing: null };
  }
  return { cls: 'other', estimate: null, closing: null };
}

export function classifySkew(ctx: GridContext, l1: Line, l2: Line): GridClass {
  const lines: [Line, Line][] = [
    [l1, l2],
    [l2, l1],
  ];
  if (orthogonal(l1.d, l2.d))
    for (const [a, b] of lines)
      for (const y of ctx.D) {
        if (onLine(y.pos, b) || !orthogonal(sub(y.pos, b.p), a.d)) continue;
        const plane: Plane = { p: b.p, n: a.d };
        const z = add(a.p, scale(a.d, dot(sub(plane.p, a.p), plane.n) / dot(a.d, plane.n)));
        if (inD(ctx, z)) return { cls: 'perp-plane', estimate: 3, closing: null };
      }
  for (const a of dOnLine(ctx, l1))
    for (const b of dOnLine(ctx, l2)) {
      const ab = sub(b, a);
      if (orthogonal(ab, l1.d) && orthogonal(ab, l2.d)) return { cls: 'common-perp-in-D', estimate: 3, closing: null };
    }
  const normal = cross(l1.d, l2.d);
  for (const [, b] of lines)
    for (const y of ctx.D)
      if (!onLine(y.pos, b) && Math.abs(dot(sub(y.pos, b.p), normal)) <= TOL * Math.max(1, norm(normal)))
        return { cls: 'parallel-plane', estimate: 4, closing: null };
  return { cls: 'other', estimate: null, closing: null };
}

// ---- areas and volumes -----------------------------------------------------------------------

export function classifyTriangle(ctx: GridContext, a: Vec, b: Vec, c: Vec): GridClass {
  const closing = triangleClosing(a, b, c);
  if (closing === 'right') return { cls: 'right', estimate: 2, closing };
  if (closing === 'isosceles') return { cls: 'isosceles', estimate: 3, closing };
  const corners = [a, b, c];
  for (let i = 0; i < 3; i += 1) {
    const v = corners[i];
    const side = lineThrough(corners[(i + 1) % 3], corners[(i + 2) % 3]);
    // The three perpendiculars: a D plane through the side whose foot of the vertex is a D point.
    for (const q of ctx.D) {
      if (onLine(q.pos, side)) continue;
      const pl: Plane = { p: side.p, n: cross(side.d, sub(q.pos, side.p)) };
      if (!onPlane(v, pl) && inD(ctx, footOnPlane(v, pl))) return { cls: 'foot-height', estimate: 4, closing: 'right' };
    }
  }
  return { cls: 'other', estimate: 4, closing: 'general' };
}

export function classifyTetra(ctx: GridContext, corners: readonly Vec[]): GridClass {
  const faces = corners.map((v, i) => ({ v, rest: corners.filter((_, j) => j !== i) }));
  const plane = (rest: readonly Vec[]): Plane => ({ p: rest[0], n: cross(sub(rest[1], rest[0]), sub(rest[2], rest[0])) });
  if (faces.some(({ v, rest }) => inD(ctx, footOnPlane(v, plane(rest))))) return { cls: 'face-height', estimate: 3, closing: null };
  // No foot among the points of D: the height is still a known distance of the vertex from the plane of the face
  // (a corner cut off a cube is the standard case: the partition of the solid or the centre of a face).
  if (faces.some(({ v, rest }) => classifyPointPlane(ctx, v, plane(rest)).cls !== 'other'))
    return { cls: 'partition', estimate: 4, closing: null };
  return { cls: 'other', estimate: 5, closing: null };
}

export type { Line, Plane };
export { lineOfRefs, lineThrough };
