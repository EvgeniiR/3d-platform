/** Native right triangles are preferred before a general affine-length identity. */
import { radEq, radFromRat, radIsZero } from '../../math/rad';
import { rat } from '../../math/rational';
import { vDot, vEq, vLenSq, vSub } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
import type { Cycle, LineRef, ProofSnapshot } from '../claim/types';
import type { MetricSpine } from './metricDemands';
import { appendGeneralHeight } from './generalMetric';
import { figureStructure } from './structure/figureStructure';

const length = (a: string, b: string) => ({ kind: 'length-sq' as const, segment: [a, b] as LineRef });

/** The regular bases of a prism or a pyramid, in the figure's order. */
export function regularBases(base: ProofSnapshot): readonly Cycle[] {
  return figureStructure(base.figure)
    .rings.filter((ring) => ring.base && ring.stated)
    .map((ring) => ring.cycle);
}

/** The bottom and top cycles of a box or a prism whose lateral edges the definition makes perpendicular to the bases. */
export function verticalSides(base: ProofSnapshot): { readonly bottom: Cycle; readonly top: Cycle } | null {
  const structure = figureStructure(base.figure);
  if (!structure.normals.some((normal) => normal.source === 'box-edge' || normal.source === 'prism-lateral')) return null;
  return structure.laterals.length > 0
    ? { bottom: structure.laterals.map(([bottom]) => bottom), top: structure.laterals.map(([, top]) => top) }
    : null;
}

/** Coordinates select a possible altitude; the regular polygon theorem proves it. */
export function appendNativeAltitude(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  for (const cycle of regularBases(s.base)) {
    if (![3, 4, 6].includes(cycle.length)) continue;
    for (const [rawSide, altitude] of [
      [first, second],
      [second, first],
    ] as const) {
      const side: LineRef = rawSide[0] < rawSide[1] ? rawSide : [rawSide[1], rawSide[0]];
      if (!cycle.some((p, i) => side.includes(p) && side.includes(cycle[(i + 1) % cycle.length]))) continue;
      const foot = side.find((p) => altitude.includes(p)),
        vertex = altitude.find((p) => p !== foot);
      if (!foot || !vertex || !cycle.includes(vertex)) continue;
      const [a, b, c] = [side[0], side[1], vertex].map((p) => resolvePoint(s.snapshot, p));
      const h = resolvePoint(s.snapshot, foot);
      if (!a || !b || !c || !h || !radIsZero(vDot(vSub(a, b), vSub(c, h)))) continue;
      if (!s.ensureLength(...side) || !s.membership(foot, { kind: 'line', line: side })) continue;
      s.add({ kind: 'regular.side-altitude', cycle, side, vertex, foot }, [
        { kind: 'regular-polygon', cycle },
        length(...side),
        { kind: 'on-line', point: foot, line: side },
      ]);
      return true;
    }
  }
  return false;
}

/** A hexagon's native short diagonal is an altitude; its diameter follows by Pythagoras. */
export function appendNativeChord(s: MetricSpine, cycle: Cycle, a: string, b: string): boolean {
  if (cycle.length !== 6) return false;
  const i = cycle.indexOf(a),
    j = cycle.indexOf(b);
  if (i < 0 || j < 0) return false;
  const gap = Math.min((j - i + 6) % 6, (i - j + 6) % 6);
  if (gap === 2) {
    for (const [foot, vertex] of [
      [a, b],
      [b, a],
    ])
      for (const end of cycle) if (end !== foot && appendNativeAltitude(s, [foot, end], [foot, vertex])) return true;
  }
  if (gap === 3) {
    for (const at of cycle)
      if (at !== a && at !== b) {
        const [p, q, r] = [at, a, b].map((id) => resolvePoint(s.snapshot, id));
        if (p && q && r && radIsZero(vDot(vSub(q, p), vSub(r, p))) && s.pythagoras(at, a, b)) return true;
      }
  }
  return false;
}

/** A known division on a perpendicular carrier supplies a real school right triangle. */
export function appendDivisionRightTriangle(s: MetricSpine, a: string, b: string): boolean {
  for (const [point, vertex] of [
    [a, b],
    [b, a],
  ]) {
    const d = s.division(point);
    if (!d) continue;
    for (const foot of [d.a, d.b]) {
      if (foot === vertex || foot === point) continue;
      const [p, q, r] = [foot, point, vertex].map((id) => resolvePoint(s.snapshot, id));
      if (!p || !q || !r || !radIsZero(vDot(vSub(q, p), vSub(r, p)))) continue;
      if (s.pythagoras(foot, point, vertex)) return true;
    }
  }
  return false;
}

const HALF = radFromRat(rat(1, 2));
const ROLES = 6;
const sorted = (a: string, b: string): LineRef => (a < b ? [a, b] : [b, a]);

/**
 * Lengths the figure-specific derivations did not reach, in the teacher's order: the height of a general figure, the
 * hypotenuse of a right triangle whose right angle the index shows at a point of the figure, the altitude of an
 * isosceles triangle onto the midpoint of its base.
 */
export function appendStructuralLength(s: MetricSpine, a: string, b: string): boolean {
  return [generalHeight, rightCorner, isoscelesAltitude].some((technique) => s.guarded((t) => technique(t, a, b)));
}

/** The segment from the apex of a general prism or pyramid to the foot of its height. */
function generalHeight(s: MetricSpine, a: string, b: string): boolean {
  const [x, y] = sorted(a, b);
  if (!figureStructure(s.base.figure).normals.some((n) => n.source === 'general-height' && n.line[0] === x && n.line[1] === y))
    return false;
  return (
    !!appendGeneralHeight(s) &&
    s.demands.some(
      ({ binding }) => binding.kind === 'definition.general-height' && sorted(binding.apex, binding.foot).join() === `${x},${y}`,
    )
  );
}

/** The hypotenuse `ab` of a triangle with a right angle at a point of the index, from its legs and Pythagoras. */
function rightCorner(s: MetricSpine, a: string, b: string): boolean {
  const index = s.index,
    [pa, pb] = [index.position(a), index.position(b)];
  if (s.techniqueDepth >= 2 || !pa || !pb) return false;
  const corners = index.all.filter((o) => {
    const at = index.position(o);
    return o !== a && o !== b && !!at && !vEq(at, pa) && !vEq(at, pb) && radIsZero(vDot(vSub(pa, at), vSub(pb, at)));
  });
  s.techniqueDepth++;
  try {
    for (const corner of corners.slice(0, ROLES)) {
      if (s.techniqueBudget && s.techniqueBudget.left-- <= 0) break;
      const { value } = s.probe((fork) => {
        const point = fork.indexPoint(corner);
        return !!point && fork.pythagoras(point, a, b);
      });
      if (value) return s.pythagoras(s.indexPoint(corner)!, a, b);
    }
    return false;
  } finally {
    s.techniqueDepth--;
  }
}

/**
 * The median of an isosceles triangle onto the midpoint `foot` of the base `ab` is its altitude: the length of the
 * median, and the right angle with the base.
 */
export function appendIsoscelesAltitude(s: MetricSpine, vertex: string, foot: string, a: string, b: string): boolean {
  const sides = [a, b].map((end) => (s.ensureLength(vertex, end) ? end : null));
  if (!s.construct(foot) || sides.includes(null) || !s.ensureLength(a, b)) return false;
  const division = s.division(foot);
  if (!division || !radEq(division.t, HALF) || ![division.a, division.b].every((end) => end === a || end === b)) return false;
  s.add({ kind: 'metric.isosceles-altitude', vertex, a, b, midpoint: foot }, [
    division,
    length(vertex, a),
    length(vertex, b),
    length(a, b),
  ]);
  s.registerLength(vertex, foot);
  return true;
}

/** A segment from the apex of an isosceles triangle to the midpoint of its base. */
function isoscelesAltitude(s: MetricSpine, a: string, b: string): boolean {
  if (s.techniqueDepth >= 2) return false;
  for (const [vertex, foot] of [
    [a, b],
    [b, a],
  ] as const) {
    const d = s.division(foot);
    if (!d || !radEq(d.t, HALF) || d.a === vertex || d.b === vertex) continue;
    const [apex, p, q] = [vertex, d.a, d.b].map((id) => resolvePoint(s.snapshot, id));
    if (!apex || !p || !q || !radEq(vLenSq(vSub(apex, p)), vLenSq(vSub(apex, q)))) continue;
    s.techniqueDepth++;
    try {
      if (s.commit((t) => appendIsoscelesAltitude(t, vertex, foot, d.a, d.b))) return true;
    } finally {
      s.techniqueDepth--;
    }
  }
  return false;
}
