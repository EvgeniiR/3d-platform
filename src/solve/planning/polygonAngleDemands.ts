/** Directed midlines transfer the angles of a checked native equilateral triangle. */
import { radEq, radIsZero } from '../../math/rad';
import { vCross, vEq, vIsZero, vLenSq, vSub } from '../../math/vec3';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePoint } from '../claim/truth';
import type { Claim, Cycle, LineRef, Triple } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import { MetricSpine, lengthDemand, metricLine } from './metricDemands';
import { appendNativeDirectedEquality } from './schoolConstructions';
import type { ClaimDemand } from './demandTypes';

/** The geometry filters proposals; scales, triangle sides and angle consequences remain checked premises. */
export function appendStructuralPolygonAngles(s: MetricSpine, cycle: Cycle): ClaimDemand[] | null {
  if (cycle.length < 5 || s.base.figure?.kind !== 'box') return null;
  const position = (id: string) => resolvePoint(s.snapshot, id)!;
  const vector = (l: LineRef) => vSub(position(l[1]), position(l[0]));
  const parallel = (a: LineRef, b: LineRef) => !vIsZero(vector(a)) && !vIsZero(vector(b)) && vIsZero(vCross(vector(a), vector(b)));
  const sides = cycle.map((p, i): LineRef => [p, cycle[(i + 1) % cycle.length]]);
  const vertices = figureVertices(s.base.figure);
  let reference: Triple | undefined;
  outer: for (let i = 0; i < vertices.length; i++)
    for (let j = i + 1; j < vertices.length; j++)
      for (let k = j + 1; k < vertices.length; k++) {
        const t = [vertices[i], vertices[j], vertices[k]] as const;
        const edges: LineRef[] = [
          [t[0], t[1]],
          [t[0], t[2]],
          [t[1], t[2]],
        ];
        const lengths = edges.map((e) => vLenSq(vector(e)));
        if (
          radIsZero(lengths[0]) ||
          !lengths.every((l) => radEq(l, lengths[0])) ||
          !sides.every((side) => edges.some((edge) => parallel(side, edge)))
        )
          continue;
        reference = t;
        break outer;
      }
  if (!reference) return null;
  const scales = s.demands.flatMap(({ facts }) =>
    facts.filter(
      (c): c is Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }> =>
        c.kind === 'equal-directed-segments' || (c.kind === 'directed-scale' && 'scale' in c),
    ),
  );
  function transfer(target: LineRef, native: LineRef): ClaimDemand | null {
    for (const relation of scales) {
      const support =
        metricLine(...relation.first).join('\0') === metricLine(...target).join('\0')
          ? relation.second
          : metricLine(...relation.second).join('\0') === metricLine(...target).join('\0')
            ? relation.first
            : null;
      if (!support || !parallel(support, native)) continue;
      const direct = directedScaleValue(relation, target, native);
      if (direct) return relation;
      const oriented: LineRef = vEq(vector(support), vector(native)) ? support : [support[1], support[0]];
      if (!vEq(vector(oriented), vector(native))) continue;
      const equal = appendNativeDirectedEquality(s, oriented, native);
      if (!equal) continue;
      const t = directedScaleValue(relation, target, oriented);
      if (!t) continue;
      s.add({ kind: 'section.scale-compose', first: target, via: oriented, second: native }, [relation, equal]);
      return { kind: 'directed-scale', first: target, second: native, scale: t };
    }
    return null;
  }
  for (let i = 0; i < 3; i++) if (!s.ensureLength(reference[i], reference[(i + 1) % 3])) return null;
  const facts: ClaimDemand[] = [];
  for (let i = 0; i < cycle.length; i++) {
    const at = cycle[i],
      a = cycle[(i + cycle.length - 1) % cycle.length],
      b = cycle[(i + 1) % cycle.length];
    let added = false;
    for (const o of reference) {
      const remaining = reference.filter((p) => p !== o);
      for (const [u, v] of [remaining, [...remaining].reverse()]) {
        if (!parallel([at, a], [o, u]) || !parallel([at, b], [o, v])) continue;
        const first = transfer([at, a], [o, u]),
          second = transfer([at, b], [o, v]);
        if (!first || !second) continue;
        const triangle: Triple = [o, u, v];
        s.add(
          { kind: 'angle.equilateral', at: o, a: metricLine(u, v)[0], b: metricLine(u, v)[1] },
          triangle.map((p, j) => lengthDemand(p, triangle[(j + 1) % 3])),
        );
        s.add({ kind: 'angle.scaled-rays', at, a, b, reference: triangle }, [
          { kind: 'angle', target: { kind: 'rays', at: o, first: u, second: v } },
          first,
          second,
        ]);
        facts.push({ kind: 'angle', target: { kind: 'rays', at, first: a, second: b } });
        added = true;
        break;
      }
      if (added) break;
    }
    if (!added) return null;
  }
  return facts;
}
