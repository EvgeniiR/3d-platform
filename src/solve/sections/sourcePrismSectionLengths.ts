/** Reuse the native lateral edge when a trace joins corresponding points of the two bases. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Cycle, LineRef, ProofSnapshot, Square } from '../claim/types';
import { lengthDemand, metricLine } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { type Division, type TraceBoundaryBuilder, contained, equal, member, parallel } from './traceBoundaryBuilder';

/** Two adjoining base cuts whose corresponding upper edges also meet the requested section. */
export function nativeBaseTracePair(snapshot: ProofSnapshot, plane: string, edges: readonly LineRef[]) {
  if (edges.length !== 4) return;
  const { laterals } = figureStructure(snapshot.figure);
  const image = new Map(laterals);
  const lower = edges.filter((edge) => edge.every((point) => image.has(point)));
  if (lower.length !== 2) return;
  const anchor = lower[0].find((point) => lower[1].includes(point));
  if (!anchor) return;
  const ends = lower.map((edge) => edge.find((point) => point !== anchor)!);
  const upperAnchor = image.get(anchor)!;
  if (!holds(snapshot, { kind: 'direction-in-plane', line: [anchor, upperAnchor], plane })) return;
  if (!ends.every((end) => edges.some((edge) => sameLine(edge, [upperAnchor, image.get(end)!])))) return;
  return {
    lower,
    accepts: ([a, b, q, p]: readonly [string, string, string, string]) =>
      a === anchor && b === upperAnchor && ends.includes(p) && q === image.get(p),
  };
}

type Lateral = { from: string; to: string; edge: LineRef; shares?: readonly [Division, Division] };

function lateral(g: TraceBoundaryBuilder, from: string, to: string, image: ReadonlyMap<string, string>): Lateral | null {
  if (image.get(from) === to) return { from, to, edge: [from, to] };
  const lower = g.shares.get(from),
    upper = g.shares.get(to);
  if (!lower || !upper || radSign(lower.t) <= 0 || radSign(radSub(RAD_ONE, lower.t)) <= 0) return null;
  const p = image.get(lower.a),
    q = image.get(lower.b);
  if (!p || !q || ![upper.a, upper.b].includes(p) || ![upper.a, upper.b].includes(q)) return null;
  const translated = g.share(to, p, q);
  return radEq(lower.t, translated.t) ? { from, to, edge: [lower.a, p], shares: [lower, translated] } : null;
}

function rectangle(
  g: TraceBoundaryBuilder,
  cycle: Square,
  left: Lateral,
  right: Lateral,
  firstPlane: string,
  secondPlane: string,
  native: ReadonlySet<string>,
): void {
  const [a, b, c, d] = cycle;
  const normal = [right, left].find(({ edge }) => native.has(factKey({ kind: 'line-perp-plane', line: edge, plane: firstPlane })));
  if (!normal) return;
  if (!sameLine(left.edge, right.edge) && !native.has(factKey({ kind: 'parallel-directions', first: left.edge, second: right.edge })))
    return;

  const lateral: LineRef = [normal.from, normal.to];
  const nativeNormal = { kind: 'line-perp-plane' as const, line: normal.edge, plane: firstPlane };
  const normalToBase = { ...nativeNormal, line: lateral };
  if (normal.shares)
    g.s.add({ kind: 'perpendicular.parallel-normal', line: lateral, normal: normal.edge, plane: firstPlane }, [
      parallel(lateral, normal.edge),
      nativeNormal,
    ]);
  const first = g.contain([a, b], firstPlane),
    second = g.contain([c, d], secondPlane),
    cutting = g.question.plane;
  g.contain(first, cutting);
  g.contain(second, cutting);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: lateral, line: first, plane: firstPlane }, [
    normalToBase,
    contained(first, firstPlane),
  ]);
  g.s.add({ kind: 'position.parallel-plane-traces', first, second, firstPlane, secondPlane, cutting }, [
    contained(first, firstPlane),
    contained(second, secondPlane),
    contained(first, cutting),
    contained(second, cutting),
  ]);

  const carriers: LineRef[] = [[a, d], left.edge, right.edge, [b, c]];
  const chain = carriers.filter((line, i) => i === 0 || !sameLine(line, carriers[i - 1]));
  for (let i = 2; i < chain.length; i++) g.transitive(chain[0], chain[i - 1], chain[i]);

  const convex = { kind: 'convex-polygon' as const, cycle };
  const parallelogram = { kind: 'shape' as const, property: 'parallelogram' as const, cycle };
  const rectangle = { kind: 'shape' as const, property: 'rectangle' as const, cycle };
  g.s.add({ kind: 'section.shape', property: 'parallelogram', cycle }, [convex, parallel(first, second), parallel([a, d], [b, c])]);
  g.s.add({ kind: 'section.shape', property: 'rectangle', cycle }, [
    convex,
    parallelogram,
    { kind: 'orthogonal-directions', first, second: lateral },
  ]);
  g.s.add({ kind: 'section.area-rectangle', cycle }, [rectangle, lengthDemand(a, b), lengthDemand(b, c)]);
}

/** A full base projection uses the native perpendicular carrier of each edge point. */
export function extendNativePrismProjection(g: TraceBoundaryBuilder, cycle: Cycle): void {
  const { rings, normals } = figureStructure(g.base.figure);
  for (const { cycle: ring, base } of rings) {
    if (!base || ring.length !== cycle.length) continue;
    const carriers = normals.filter((normal) => normal.ring === ring && normal.foot !== 'centre');
    const projection = cycle.map((point) => {
      if (ring.includes(point)) return { point, foot: point };
      const share = g.shares.get(point);
      const normal = carriers.find(({ line }) => line.includes(point) || (share && sameLine(line, [share.a, share.b])));
      return normal && normal.foot !== 'centre' && { point, foot: normal.foot, edge: normal.line };
    });
    if (projection.some((entry) => !entry) || new Set(projection.map((entry) => entry && entry.foot)).size !== ring.length) continue;
    const plane = g.facePlane(ring);
    const facts = new Set(nativeParallelFacts(g).map(factKey));
    for (const entry of projection) {
      if (!entry || !('edge' in entry) || !entry.edge) continue;
      const { point, foot, edge } = entry;
      const native = { kind: 'line-perp-plane' as const, line: edge, plane };
      if (!facts.has(factKey(native))) continue;
      const line: LineRef = [point, foot];
      const perpendicular = { ...native, line };
      if (!sameLine(line, edge))
        g.s.add({ kind: 'perpendicular.parallel-normal', line, normal: edge, plane }, [g.subparallel(line, edge), native]);
      g.s.add({ kind: 'projection.foot-plane', point, foot, plane }, [member(foot, plane), perpendicular]);
    }
  }
}

export function extendPrismSectionLengths(g: TraceBoundaryBuilder, cycle: Cycle): void {
  if (cycle.length !== 4) return;
  // The native parallel classes also identify the other two pairs of opposite faces of a box.
  const { faces, parallelClasses } = figureStructure(g.base.figure);
  for (const base of faces) {
    for (const generators of parallelClasses) {
      const image = new Map<string, string>();
      for (const [a, b] of generators) {
        const first = base.includes(a),
          second = base.includes(b);
        if (first !== second) image.set(first ? a : b, first ? b : a);
      }
      const translated = [...new Set(image.values())];
      if (image.size !== base.length || translated.length !== base.length) continue;
      const opposite = faces.find((face) => face.length === base.length && translated.every((point) => face.includes(point)));
      if (!opposite) continue;
      for (const at of [0, 1, 2, 3]) {
        const order: Square = [cycle[at], cycle[(at + 1) % 4], cycle[(at + 2) % 4], cycle[(at + 3) % 4]];
        const [a, b, c, d] = order;
        const left = lateral(g, a, d, image),
          right = lateral(g, b, c, image);
        if (!left || !right || (!left.shares && !right.shares)) continue;
        const plane = g.facePlane(base);
        const native = new Set(nativeParallelFacts(g).map(factKey));
        const transfers = [left, right].flatMap(({ from, to, edge, shares }) => {
          if (!shares) return [];
          const [lower, upper] = shares;
          const witness = {
            kind: 'equal-directed-segments' as const,
            first: [lower.a, lower.b] as LineRef,
            second: [upper.a, upper.b] as LineRef,
          };
          return [{ from, to, edge, lower, upper, witness }];
        });
        if (transfers.some(({ witness }) => !native.has(factKey(witness)))) continue;
        for (const { from, to, edge, lower, upper, witness } of transfers) {
          const kind = radEq(lower.t, radSub(RAD_ONE, lower.t)) ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer';
          const side: LineRef = [from, to];
          const relation = equal(side, edge);
          g.s.add({ kind, a: lower.a, b: lower.b, p: upper.a, q: upper.b, h: from, m: to }, [witness, lower, upper]);
          g.s.add({ kind: 'metric.equal-segment', first: metricLine(...edge), second: metricLine(...side) }, [
            relation,
            lengthDemand(...edge),
          ]);
        }
        rectangle(g, order, left, right, plane, g.facePlane(opposite), native);
        return;
      }
    }
  }
}
