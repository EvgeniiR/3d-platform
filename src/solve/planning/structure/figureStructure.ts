/** The only place in planning that switches on `figure.kind`: it states what each figure's definition admits. */
import { radEq } from '../../../math/rad';
import { figureCapabilities } from '../../rules/figureCapabilities';
import { figureFaces } from '../../claim/sectionTruth';
import { canonicalLine } from '../../claim/identity';
import type { Cycle, FigureSource, LineRef, PointId, Square } from '../../claim/types';
import type { FigureNormal, FigureRing, FigureStructure } from './types';
import { centreId, nativeEdges } from './virtualPoints';

const EMPTY: FigureStructure = Object.freeze({ faces: [], rings: [], laterals: [], normals: [], parallelClasses: [], equalClasses: [] });
const memo = new WeakMap<FigureSource, FigureStructure>();

const line = (a: PointId, b: PointId): LineRef => canonicalLine([a, b]);
const ring = (cycle: Cycle, regular: boolean, square = regular && cycle.length === 4, base = false, stated = regular): FigureRing => ({
  cycle,
  regular,
  square,
  base,
  stated,
});
const pairs = (bottom: Cycle, top: Cycle): readonly (readonly [PointId, PointId])[] => bottom.map((p, i) => [p, top[i]] as const);
const lateral = (bottom: Cycle, top: Cycle): readonly LineRef[] => bottom.map((p, i) => line(p, top[i]));
const sides = (cycle: Cycle): readonly LineRef[] => cycle.map((p, i) => line(p, cycle[(i + 1) % cycle.length]));
const classes = (...groups: (readonly LineRef[])[]): readonly (readonly LineRef[])[] => groups.filter((group) => group.length > 1);
const oppositeSides = ([a, b, c, d]: Square): readonly (readonly LineRef[])[] => [
  [line(a, b), line(c, d)],
  [line(b, c), line(d, a)],
];

type Foot = readonly [LineRef, PointId | 'centre'];
function normalsOf(rings: readonly FigureRing[], lines: (ring: FigureRing) => readonly Foot[], source: FigureNormal['source']) {
  return rings.flatMap((r) => lines(r).map(([l, foot]): FigureNormal => ({ line: l, ring: r.cycle, foot, source })));
}

function build(figure: FigureSource): FigureStructure {
  const f = figureCapabilities(figure),
    faces = figureFaces(f);
  switch (f.kind) {
    case 'box': {
      // Each of the 6 faces is a ring; the three edges at its vertices that leave the face are its normals.
      const b = f.bottom,
        t = f.top,
        neighbours = (p: PointId): readonly PointId[] => {
          const i = b.indexOf(p),
            row = i >= 0 ? b : t,
            j = i >= 0 ? i : t.indexOf(p),
            other = i >= 0 ? t : b;
          return [row[(j + 1) % 4], row[(j + 3) % 4], other[j]];
        };
      const rings = faces.map((cycle, k) => {
        const square = k < 2 ? radEq(f.edges[0], f.edges[1]) : radEq(f.edges[(k - 2) % 2], f.edges[2]);
        return ring(cycle, square, square, k < 2, false);
      });
      const parallel = [
        [line(b[0], b[1]), line(b[3], b[2]), line(t[0], t[1]), line(t[3], t[2])],
        [line(b[0], b[3]), line(b[1], b[2]), line(t[0], t[3]), line(t[1], t[2])],
        lateral(b, t),
      ];
      return {
        faces,
        rings,
        laterals: pairs(b, t),
        normals: normalsOf(
          rings,
          (r) =>
            r.cycle.map(
              (p) =>
                [
                  line(
                    p,
                    neighbours(p).find((q) => !r.cycle.includes(q))!,
                  ),
                  p,
                ] satisfies Foot,
            ),
          'box-edge',
        ),
        parallelClasses: parallel,
        equalClasses: parallel,
      };
    }
    case 'regular-prism': {
      const rings = [ring(f.bottom, true, undefined, true), ring(f.top, true, undefined, true)];
      const normals = [f.bottom, f.top].flatMap((cycle, k) =>
        cycle.map((_, i): FigureNormal => ({
          line: line(f.bottom[i], f.top[i]),
          ring: cycle,
          foot: k === 0 ? f.bottom[i] : f.top[i],
          source: 'prism-lateral',
        })),
      );
      return {
        faces,
        rings,
        laterals: pairs(f.bottom, f.top),
        normals,
        parallelClasses: classes(
          lateral(f.bottom, f.top),
          ...f.bottom.map((p, i) => [line(p, f.bottom[(i + 1) % f.bottom.length]), line(f.top[i], f.top[(i + 1) % f.top.length])]),
        ),
        equalClasses: classes(lateral(f.bottom, f.top), [...sides(f.bottom), ...sides(f.top)]),
      };
    }
    case 'regular-pyramid': {
      const centre = centreId(f.base),
        rings = [ring(f.base, true, undefined, true)];
      return {
        faces,
        rings,
        laterals: [],
        normals: centre ? normalsOf(rings, () => [[line(f.apex, centre), 'centre']], 'pyramid-axis') : [],
        parallelClasses: [],
        equalClasses: classes(
          f.base.map((p) => line(f.apex, p)),
          sides(f.base),
        ),
      };
    }
    case 'regular-tetrahedron':
      return {
        faces,
        rings: faces.map((c) => ring(c, true)),
        laterals: [],
        normals: [],
        parallelClasses: [],
        equalClasses: classes(nativeEdges(faces)),
      };
    case 'six-edge-tetrahedron':
      return { faces, rings: [], laterals: [], normals: [], parallelClasses: [], equalClasses: [] };
    case 'regular-octahedron': {
      const [p, q] = f.poles,
        e = f.equator;
      return {
        faces,
        rings: [ring(e, true), ring([p, e[0], q, e[2]], true), ring([p, e[1], q, e[3]], true)],
        laterals: [],
        normals: [],
        parallelClasses: [],
        equalClasses: classes(nativeEdges(faces)),
      };
    }
    case 'parallelogram-base': {
      const cycle = f.base.cycle,
        edgeClasses = oppositeSides(cycle);
      return { ...EMPTY, faces, rings: [ring(cycle, false, false, true)], parallelClasses: edgeClasses, equalClasses: edgeClasses };
    }
    case 'general-prism':
    case 'general-pyramid': {
      const cycle = f.base.cycle,
        apex = f.kind === 'general-prism' ? f.top[0] : f.apex,
        foot = f.vertical.foot,
        centre = foot.kind === 'parallelogram-centre' ? centreId(foot.cycle) : null,
        base = ring(cycle, false, false, true);
      const normal: FigureNormal | null =
        foot.kind === 'base-vertex'
          ? { line: line(apex, foot.point), ring: cycle, foot: foot.point, source: 'general-height' }
          : centre
            ? { line: line(apex, centre), ring: cycle, foot: 'centre', source: 'general-height' }
            : null;
      const corresponding =
        f.kind === 'general-prism'
          ? cycle.map((p, i) => [line(p, cycle[(i + 1) % cycle.length]), line(f.top[i], f.top[(i + 1) % cycle.length])])
          : [];
      // Opposite sides are a consequence of the stated parallelogram, not of its measured shape.
      const opposite = f.base.kind === 'parallelogram' ? oppositeSides(f.base.cycle) : [];
      const edgeClasses = classes(...(f.kind === 'general-prism' ? [lateral(cycle, f.top)] : []), ...corresponding, ...opposite);
      return {
        faces,
        rings: [base],
        laterals: f.kind === 'general-prism' ? pairs(cycle, f.top) : [],
        normals: normal ? [normal] : [],
        parallelClasses: edgeClasses,
        equalClasses: edgeClasses,
      };
    }
  }
}

/** Memoized on the figure object. A missing figure has no structure. */
export function figureStructure(figure: FigureSource | null | undefined): FigureStructure {
  if (!figure) return EMPTY;
  let known = memo.get(figure);
  if (!known) memo.set(figure, (known = build(figure)));
  return known;
}
