/** A leg is a section height when it lies in a lateral face normal to the base trace. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { canonicalLine, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Cycle, LineRef, Square } from '../claim/types';
import { lengthDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { contained, equal, nc, on, parallel, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const orthogonal = (first: LineRef, second: LineRef) => ({ kind: 'orthogonal-directions' as const, first, second });
const normal = (line: LineRef, plane: string) => ({ kind: 'line-perp-plane' as const, line, plane });

function nativeRightCorner(g: TraceBoundaryBuilder, at: string, a: string, b: string) {
  const right = orthogonal([at, a], [at, b]);
  // Coordinates only screen proposals. The right angle still needs original stated data and school inference.
  if (!holds(g.s.snapshot, right)) return null;
  const stated = Object.entries(g.base.sources).find(([, { claim }]) => factKey(claim) === factKey(right));
  if (stated) return { right, sources: [stated[0]] };
  const entries = Object.entries(g.base.sources);
  const lengths: LineRef[] = [
    [at, a],
    [at, b],
    [a, b],
  ];
  const statedLengths = lengths.map((edge) => entries.find(([, { claim }]) => claim.kind === 'length-sq' && sameLine(claim.segment, edge)));
  const sources = statedLengths.flatMap((entry) => (entry ? [entry[0]] : []));
  if (sources.length === 3) return { right, sources, sides: lengths };
  if (sources.length !== 2) return null;
  const angle = entries.find(([, { claim }]) => {
    if (claim.kind !== 'angle' || claim.target.kind !== 'rays') return false;
    const { at: vertex, first, second } = claim.target;
    return ([first, second] as const).every((end) =>
      lengths.some((edge, index) => !!statedLengths[index] && sameLine(edge, [vertex, end])),
    );
  });
  if (!angle || angle[1].claim.kind !== 'angle' || angle[1].claim.target.kind !== 'rays') return null;
  return { right, sources: [...sources, angle[0]], angle: angle[1].claim.target, sides: lengths };
}

export function extendRightPrismTrapezoid(g: TraceBoundaryBuilder, cycle: Cycle): void {
  if (cycle.length !== 4) return;
  const { laterals, normals } = figureStructure(g.base.figure);
  if (!laterals.length) return;
  const lowerAt = new Map(laterals.map(([lower, upper]) => [upper, lower]));
  for (let i = 0; i < 4; i++) {
    for (const direction of [1, -1]) {
      const [k, p, upperC, upperB] = [0, 1, 2, 3].map((offset) => cycle[(i + 4 + direction * offset) % 4]);
      const b = lowerAt.get(upperB),
        c = lowerAt.get(upperC);
      const placedK = g.shares.get(k),
        placedP = g.shares.get(p);
      const a = placedK && [placedK.a, placedK.b].find((point) => point !== b);
      if (
        !a ||
        !b ||
        !c ||
        !placedK ||
        !placedP ||
        a === c ||
        ![placedK.a, placedK.b].includes(b) ||
        !sameLine([placedP.a, placedP.b], [a, c])
      )
        continue;
      const share = g.share(k, a, b);
      if (radSign(share.t) <= 0 || radSign(radSub(RAD_ONE, share.t)) <= 0 || !radEq(share.t, g.share(p, a, c).t)) continue;
      const lateral: LineRef = [b, upperB];
      const upright = normals.find(
        ({ line, ring, foot }) =>
          ring.length === 3 &&
          [a, b, c].every((point) => ring.includes(point)) &&
          foot !== 'centre' &&
          laterals.some((edge) => sameLine(edge, line)),
      );
      const baseCorner = upright && nativeRightCorner(g, b, a, c);
      if (!upright || !baseCorner) continue;
      const lower: LineRef = [k, p],
        upper: LineRef = [upperB, upperC],
        rim: LineRef = [b, c];
      const leg: LineRef = [k, upperB],
        baseEdge: LineRef = [a, b],
        remainder: LineRef = [b, k];
      const polygon = cycle as Square;
      const base = g.facePlane([a, b, c]);
      const face = g.facePlane([a, b, upperB]);
      const baseNormal = normal(lateral, base);
      nativeParallelFacts(g);

      for (const source of baseCorner.sources) g.s.add({ kind: 'source.admit', source });
      if (baseCorner.angle) {
        const { at, first, second } = baseCorner.angle;
        g.s.add({ kind: 'length.cosine', at, first, second }, [
          lengthDemand(at, first),
          lengthDemand(at, second),
          { kind: 'angle', target: baseCorner.angle },
        ]);
      }
      if (baseCorner.sides)
        g.s.add(
          { kind: 'metric.pythagoras-converse', at: b, a, b: c },
          baseCorner.sides.map((edge) => lengthDemand(...edge)),
        );

      if (!sameLine(lateral, upright.line))
        g.s.add({ kind: 'perpendicular.parallel-normal', line: lateral, normal: upright.line, plane: base }, [
          parallel(lateral, upright.line),
          normal(upright.line, base),
        ]);
      g.contain(rim, base);
      g.contain(baseEdge, base);
      for (const edge of [rim, baseEdge])
        g.s.add({ kind: 'perpendicular.plane-direction', normal: lateral, line: edge, plane: base }, [baseNormal, contained(edge, base)]);
      g.contain(baseEdge, face);
      g.contain(lateral, face);
      g.contain(leg, face);
      g.online(b, baseEdge);
      g.online(b, lateral);
      g.s.add({ kind: 'perpendicular.two-directions', line: rim, first: baseEdge, second: lateral, plane: face, intersection: b }, [
        baseCorner.right,
        orthogonal(lateral, rim),
        contained(baseEdge, face),
        contained(lateral, face),
        on(b, baseEdge),
        on(b, lateral),
      ]);
      g.s.add({ kind: 'perpendicular.plane-direction', normal: rim, line: leg, plane: face }, [normal(rim, face), contained(leg, face)]);
      g.subparallel(remainder, baseEdge);
      g.s.add({ kind: 'parallel.perpendicular-transfer', first: baseEdge, second: remainder, normal: lateral }, [
        parallel(remainder, baseEdge),
        orthogonal(lateral, baseEdge),
      ]);
      g.s.add({ kind: 'metric.division-length', point: k, a, b }, [share, lengthDemand(a, b)]);
      if (!sameLine(lateral, upright.line))
        g.s.add({ kind: 'metric.equal-segment', first: canonicalLine(upright.line), second: canonicalLine(lateral) }, [
          equal(upright.line, lateral),
          lengthDemand(...upright.line),
        ]);
      g.s.add({ kind: 'metric.pythagoras', at: b, a: k, b: upperB }, [
        orthogonal(lateral, remainder),
        lengthDemand(...lateral),
        lengthDemand(...remainder),
      ]);

      const definition = g.s.snapshot.points[p]?.definition;
      const constructionDirection =
        definition?.kind === 'parallel-intersection' && definition.through === k ? definition.direction : undefined;
      const byTrace = constructionDirection && [rim, upper].some((edge) => sameLine(edge, constructionDirection));
      if (byTrace) {
        if (sameLine(constructionDirection, upper)) g.transitive(lower, upper, rim);
        else g.transitive(lower, rim, upper);
        g.thales(a, rim, lower);
      } else {
        g.noncollinearTriangle([a, b, c]);
        g.s.add({ kind: 'section.thales-converse', apex: a, first: rim, second: lower }, [nc([a, b, c]), share, g.share(p, a, c)]);
        g.transitive(lower, rim, upper);
      }
      g.s.add({ kind: 'parallel.perpendicular-transfer', first: rim, second: lower, normal: leg }, [
        parallel(lower, rim),
        orthogonal(rim, leg),
      ]);
      g.s.add({ kind: 'section.scale-length', first: lower, second: rim }, [
        { kind: 'directed-scale', first: lower, second: rim, scale: share.t },
        lengthDemand(...rim),
      ]);
      g.s.add({ kind: 'metric.equal-segment', first: canonicalLine(rim), second: canonicalLine(upper) }, [
        equal(rim, upper),
        lengthDemand(...rim),
      ]);
      g.online(k, lower);
      g.s.add({ kind: 'section.area-parallel-bases', cycle: polygon, bases: [lower, upper], vertex: upperB, foot: k }, [
        { kind: 'convex-polygon', cycle: polygon },
        parallel(lower, upper),
        on(k, lower),
        orthogonal(leg, lower),
        lengthDemand(...lower),
        lengthDemand(...upper),
        lengthDemand(...leg),
      ]);
      return;
    }
  }
}
