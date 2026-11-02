/** A midline's midpoint lies on the corresponding median, with its proved signed share. */
import { RAD_ONE, radDiv, radEq, radNeg, radFromInt } from '../../math/rad';
import { auxiliaryId, factKey } from '../claim/identity';
import type { Claim, LineRef, Square } from '../claim/types';
import { TraceBoundaryBuilder, member, nc } from './traceBoundaryBuilder';

export function extendMidlineMedianTrace(g: TraceBoundaryBuilder, known: ReadonlySet<string>, skip = 0): string | null {
  const reached = [...known];
  const half = radDiv(RAD_ONE, radFromInt(2))!;
  for (let i = 0; i < reached.length; i++)
    for (let j = i + 1; j < reached.length; j++) {
      const first = g.shares.get(reached[i]),
        second = g.shares.get(reached[j]);
      if (!first || !second) continue;
      for (const apex of [first.a, first.b]) {
        if (![second.a, second.b].includes(apex)) continue;
        const u = first.a === apex ? first.b : first.a,
          v = second.a === apex ? second.b : second.a;
        if (u === v) continue;
        const p = g.share(first.point, apex, u),
          q = g.share(second.point, apex, v);
        if (!radEq(p.t, q.t)) continue;
        for (const native of g.native) {
          if (native.length !== 4 || !native.includes(u) || !native.includes(v) || (native.indexOf(u) + 2) % 4 !== native.indexOf(v))
            continue;
          const cycle = native as Square;
          const source = Object.entries(g.base.sources).find(
            ([, record]) => record.claim.kind === 'square' && factKey(record.claim) === factKey({ kind: 'square', cycle }),
          );
          if (!source) continue;
          let a = native[(native.indexOf(u) + 1) % 4],
            c = native[(native.indexOf(u) + 3) % 4];
          if (known.has(a) && !known.has(c)) [a, c] = [c, a];
          const innerDefinition = { kind: 'midpoint' as const, a: first.point, b: second.point };
          if (known.has(auxiliaryId(innerDefinition))) continue;
          if (skip-- > 0) continue;
          const outer = g.s.addAux({ kind: 'midpoint', a, b: c }, 'O');
          const inner = g.s.addAux(innerDefinition, 'T');
          if (!g.s.construct(outer) || !g.s.construct(inner)) throw Error('A median needs its original midpoint constructors');
          const outerDivision = { kind: 'division' as const, point: outer, a, b: c, t: half };
          const innerDivision = { kind: 'division' as const, point: inner, a: first.point, b: second.point, t: half };
          g.register(outerDivision);
          g.s.add({ kind: 'source.admit', source: source[0] });
          g.s.add({ kind: 'section.diagonal-midpoints', cycle, point: outer }, [source[1].claim, outerDivision]);
          g.noncollinearTriangle([apex, u, v]);
          g.s.add({ kind: 'section.thales-converse', apex, first: [u, v], second: [first.point, second.point] }, [nc([apex, u, v]), p, q]);
          const triangles: Claim = {
            kind: 'parallel-triangles',
            first: [apex, first.point, second.point],
            second: [apex, u, v],
            scale: p.t,
          };
          g.s.add(
            {
              kind: 'section.midline-median',
              apex,
              outer: [u, v],
              inner: [first.point, second.point],
              outerPoint: outer,
              innerPoint: inner,
            },
            [triangles, { kind: 'division', point: outer, a: u, b: v, t: half }, innerDivision],
          );
          g.s.add({ kind: 'incidence.affine', point: inner, carrier: { kind: 'plane', plane: g.question.plane } }, [
            innerDivision,
            member(first.point, g.question.plane),
            member(second.point, g.question.plane),
          ]);
          g.register({ kind: 'division', point: inner, a: apex, b: outer, t: p.t });
          // The opposite native diagonal endpoint is an exterior point of the median's transversal triangle.
          const endpoint: LineRef = [outer, a];
          g.solveDivision({ point: c, a: endpoint[0], b: endpoint[1] }, radNeg(RAD_ONE), [outerDivision]);
          return inner;
        }
      }
    }
  return null;
}
