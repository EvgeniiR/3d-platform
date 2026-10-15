/**
 * The claims the proof tests ask about: every kind's configurations over a spread of the whole space
 * of five figures, each with the truth written in plain float algebra, without the solver's exact
 * arithmetic. Shared by the sweep of the gate and by the sweep of the certificates.
 */
import { radToNumber } from '../math/rad';
import type { V3 } from '../math/vec3';
import type { ClaimKind } from './claims';
import { givenPlane } from './givenPlane';

import type { GivenPlane, Pt, SolveInput } from './types';
import { at, combos, cross, dot, len, spread, sub, world, type Extra, type Vec, type World } from './worlds.testSupport';

const EPS = 1e-9;

/** The midpoint and the 1 : 2 point of every edge, as auxiliary points. */
function withEdges(edges: string[][]): Extra[] {
  return edges.flatMap(([a, b], i) => [
    { name: `P${i + 1}`, a, b },
    { name: `Q${i + 1}`, a, b, m: '1', n: '2' },
  ]);
}

/** «AB» → [A, B]; «A1B1» → [A1, B1]. */
const edgeOf = (edge: string): string[] => edge.match(/[A-DS]1?/g)!;
const BOX_EDGES = ['AB', 'BC', 'CD', 'DA', 'A1B1', 'B1C1', 'C1D1', 'D1A1', 'AA1', 'BB1', 'CC1', 'DD1'].map(edgeOf);

export const CLAIM_FIGURES = (): World[] => [
  world('cube', { a: '6' }, withEdges(BOX_EDGES)),
  world('box', { a: '4', b: '3', c: '5' }, withEdges(BOX_EDGES)),
  world('pyramid', { n: '4', a: '6', h: '6', origin: 'center' }, withEdges(['AB', 'BC', 'CD', 'DA', 'SA', 'SB', 'SC', 'SD'].map(edgeOf))),
  world(
    'prism',
    { n: '3', a: '6', h: '6', origin: 'vertex' },
    withEdges(['AB', 'BC', 'AC', 'A1B1', 'B1C1', 'A1C1', 'AA1', 'BB1', 'CC1'].map(edgeOf)),
  ),
  world('tetrahedron', { a: '6' }, withEdges(['AB', 'AC', 'AD', 'BC', 'BD', 'CD'].map(edgeOf))),
];

export interface ClaimCase {
  where: string;
  input: SolveInput;
  /** The float truth: does the claim hold. */
  holds: boolean;
}

const vec = (v: V3): Vec => [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];
const pairsOf = (points: Pt[]): Pt[][] => combos(points, 2);
const lineOf = (pair: Pt[]): { p: Vec; u: Vec } => ({ p: at(pair[0]), u: sub(at(pair[1]), at(pair[0])) });
const names = (points: Pt[]): string => points.map((point) => point.name).join('');

function linesTruth(l1: Pt[], l2: Pt[]): 'coincident' | 'parallel' | 'intersect' | 'skew' {
  const a = lineOf(l1);
  const b = lineOf(l2);
  const ac = sub(b.p, a.p);
  if (len(cross(a.u, b.u)) < EPS) return len(cross(ac, a.u)) < EPS ? 'coincident' : 'parallel';
  return Math.abs(dot(ac, cross(a.u, b.u))) < EPS ? 'intersect' : 'skew';
}

/** Every plane the figure names — three points or a construction — with its float plane. */
function planesWithFloats(w: World): { label: string; given: GivenPlane; n: Vec; p: Vec }[] {
  const byId = new Map(w.points.map((point) => [point.id, point]));
  const out: { label: string; given: GivenPlane; n: Vec; p: Vec }[] = [];
  const push = (label: string, refs: Pt[], form?: 'parallel-line'): void => {
    const given = givenPlane({ refs: refs.map((point) => point.id), ...(form ? { form } : {}) }, byId);
    if (typeof given !== 'string') out.push({ label, given, n: vec(given.plane.normal), p: vec(given.plane.point) });
  };
  for (const triple of spread(combos(w.points, 3), 220)) push(names(triple), triple);
  const pairs = pairsOf(w.points);
  for (const through of spread(pairs, 25)) {
    for (const direction of spread(pairs, 12)) push(`${names(through)}∥${names(direction)}`, [...through, ...direction], 'parallel-line');
  }
  return out;
}

/**
 * The point where the segments' lines meet and whether it lies strictly inside every one of
 * them; null when the first two lines do not meet in one point or the third misses it.
 */
function commonPoint(segments: Pt[][]): { k: Vec; inside: boolean } | null {
  const [s1, s2, s3] = segments.map(lineOf);
  const ac = sub(s2.p, s1.p);
  const n = cross(s1.u, s2.u);
  if (len(n) < EPS || Math.abs(dot(ac, n)) > EPS) return null;
  const t = dot(cross(ac, s2.u), n) / dot(n, n);
  const k: Vec = [s1.p[0] + t * s1.u[0], s1.p[1] + t * s1.u[1], s1.p[2] + t * s1.u[2]];
  if (len(cross(sub(k, s3.p), s3.u)) > EPS) return null;
  const inside = (s: { p: Vec; u: Vec }): boolean => {
    const r = dot(sub(k, s.p), s.u) / dot(s.u, s.u);
    return r > EPS && r < 1 - EPS;
  };
  return { k, inside: inside(s1) && inside(s2) && inside(s3) };
}

/** The claims of one kind, spread over every figure; `holds` says which are true. */
export function claimCases(kind: ClaimKind): ClaimCase[] {
  const out: ClaimCase[] = [];
  for (const w of CLAIM_FIGURES()) {
    const pairs = pairsOf(w.points);
    switch (kind) {
      case 'prove-lines-parallel':
      case 'prove-lines-skew': {
        // The parallel and coincident pairs are rare in a random sample, so they are gathered by direction.
        const directed = combos(pairs, 2).filter(([a, b]) => len(cross(lineOf(a).u, lineOf(b).u)) < EPS);
        for (const [l1, l2] of [...spread(combos(spread(pairs, 90), 2), 250), ...spread(directed, 120)]) {
          out.push({
            where: `${w.label} ${names(l1)}/${names(l2)}`,
            input: { ...w.input, slots: { l1, l2 } },
            holds: linesTruth(l1, l2) === (kind === 'prove-lines-parallel' ? 'parallel' : 'skew'),
          });
        }
        break;
      }
      case 'prove-line-plane-parallel': {
        for (const plane of spread(planesWithFloats(w), 160)) {
          const relation = (line: Pt[]): 'parallel' | 'contained' | 'meets' => {
            const dir = sub(at(line[1]), at(line[0]));
            if (Math.abs(dot(plane.n, dir)) > EPS * len(plane.n) * len(dir)) return 'meets';
            return Math.abs(dot(plane.n, sub(plane.p, at(line[0])))) < EPS * len(plane.n) ? 'contained' : 'parallel';
          };
          const groups = { parallel: [] as Pt[][], contained: [] as Pt[][], meets: [] as Pt[][] };
          for (const line of pairs) groups[relation(line)].push(line);
          for (const group of Object.values(groups)) {
            for (const line of spread(group, 8)) {
              out.push({
                where: `${w.label} ${names(line)} / ${plane.label}`,
                input: { ...w.input, slots: { line, plane: plane.given.through }, planes: { plane: plane.given } },
                holds: relation(line) === 'parallel',
              });
            }
          }
        }
        break;
      }
      case 'prove-planes-parallel': {
        const planes = planesWithFloats(w);
        const parallel = (a: (typeof planes)[number], b: (typeof planes)[number]): boolean =>
          len(cross(a.n, b.n)) < EPS * len(a.n) * len(b.n);
        const all = combos(planes, 2);
        for (const [a, b] of [
          ...spread(
            all.filter(([x, y]) => parallel(x, y)),
            200,
          ),
          ...spread(
            all.filter(([x, y]) => !parallel(x, y)),
            200,
          ),
        ]) {
          const coincide = parallel(a, b) && Math.abs(dot(a.n, sub(b.p, a.p))) < EPS * len(a.n);
          out.push({
            where: `${w.label} ${a.label} / ${b.label}`,
            input: {
              ...w.input,
              slots: { plane1: a.given.through, plane2: b.given.through },
              planes: { plane1: a.given, plane2: b.given },
            },
            holds: parallel(a, b) && !coincide,
          });
        }
        break;
      }
      case 'prove-segments-concurrent': {
        // The true triples come from the points where two segments cross: every segment through such a point joins them.
        const through = new Map<string, Pt[][]>();
        for (const [s1, s2] of combos(spread(pairs, 260), 2)) {
          const meet = commonPoint([s1, s2, s1]);
          if (!meet?.inside) continue;
          const key = meet.k.map((c) => c.toFixed(6)).join(',');
          through.set(key, [...(through.get(key) ?? []), s1, s2]);
        }
        const family = [...through.values()]
          .map((list) => [...new Set(list)])
          .filter((list) => list.length >= 3)
          .flatMap((list) => combos(list, 3));
        for (const triple of [...spread(family, 150), ...spread(combos(spread(pairs, 60), 3), 250)]) {
          out.push({
            where: `${w.label} ${triple.map(names).join(' ')}`,
            input: { ...w.input, slots: { s1: triple[0], s2: triple[1], s3: triple[2] } },
            holds: commonPoint(triple)?.inside === true,
          });
        }
        break;
      }
    }
  }
  return out;
}
