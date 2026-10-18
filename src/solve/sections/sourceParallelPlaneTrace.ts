/** Opposite native-face traces close by corresponding similar triangles, without exterior meetings. */
import { RAD_ONE, radDiv, radMul, radSign, radSub } from '../../math/rad';
import type { Claim, LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { directedScaleValue } from '../rules/sectionRatios';
import { TraceBoundaryBuilder, parallel } from './traceBoundaryBuilder';
import { nativeParallelFacts, sourceParallel } from './sourceNativeDirectionClosure';
const same = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
type Scale = Extract<Claim, { kind: 'equal-directed-segments' | 'directed-scale' }>;
export function extendParallelPlaneTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  const facts = nativeParallelFacts(g),
    scales = facts.filter((c): c is Scale => c.kind === 'equal-directed-segments' || c.kind === 'directed-scale');
  const relation = (a: LineRef, b: LineRef) => scales.find((c) => directedScaleValue(c, a, b));
  const onEdge = (point: string, edge: LineRef) => {
    const d = g.shares.get(point);
    return edge.includes(point) || (!!d && same([d.a, d.b], edge));
  };
  for (const source of g.native)
    for (const origin of source)
      for (const first of known) {
        const p = g.shares.get(first);
        if (!p || ![p.a, p.b].includes(origin)) continue;
        const u = p.a === origin ? p.b : p.a;
        if (!source.includes(u)) continue;
        for (const second of known) {
          const q = g.shares.get(second);
          if (!q || second === first || ![q.a, q.b].includes(origin)) continue;
          const v = q.a === origin ? q.b : q.a;
          if (v === u || !source.includes(v)) continue;
          const dp = g.share(first, origin, u),
            dq = g.share(second, origin, v);
          for (const face of g.native) {
            if (face === source || face.some((id) => source.includes(id))) continue;
            for (const apex of face)
              for (const through of known) {
                const d = g.shares.get(through);
                if (!d || ![d.a, d.b].includes(apex)) continue;
                const a = d.a === apex ? d.b : d.a;
                if (!face.includes(a)) continue;
                const horizontal = relation([apex, a], [origin, u]);
                if (!horizontal) continue;
                for (const b of face) {
                  const target: LineRef = [apex, b];
                  if (b === apex || b === a || !inventory.goalEdges.some((edge) => same(edge, target))) continue;
                  if ([...known].some((point) => onEdge(point, target))) continue;
                  const vertical = relation([origin, v], target);
                  if (!vertical) continue;
                  const dt = g.share(through, apex, a),
                    coefficient = radDiv(radMul(dt.t, directedScaleValue(horizontal, [apex, a], [origin, u])!), dp.t);
                  if (!coefficient) continue;
                  const t = radMul(radMul(coefficient, dq.t), directedScaleValue(vertical, [origin, v], target)!);
                  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0 || g.goals.length >= inventory.goalCorners) continue;
                  if (skip-- > 0) continue;
                  const sourcePlane = g.facePlane(source),
                    plane = g.facePlane(face),
                    along: LineRef = [first, second];
                  // Equal directed native sides establish the two plane directions.
                  if (!sourceParallel(g, [origin, u], [apex, a], facts) || !sourceParallel(g, [origin, v], target, facts))
                    throw Error('Missing native face correspondence');
                  g.parallelPlanes(
                    sourcePlane,
                    plane,
                    [
                      [origin, u],
                      [origin, v],
                    ],
                    [[apex, a], target],
                  );
                  g.inDirection(along, sourcePlane);
                  g.inDirection(along, g.question.plane);
                  g.planeDirection(along, sourcePlane, plane);
                  g.nonparallel([origin, second], along, [origin, first, second]);
                  g.subparallel([origin, second], [origin, v]);
                  g.transitive(target, [origin, v], [origin, second]);
                  g.subparallel(along, along);
                  g.transferNonparallel(target, along, [origin, second], along);
                  const point = g.parallelMeet(through, along, target, plane, 'X');
                  const throughScale = g.divisionScale(through, apex, a),
                    firstScale = g.divisionScale(first, origin, u),
                    secondScale = g.divisionScale(second, origin, v);
                  const base = g.compose([apex, through], [apex, a], [origin, u], throughScale, horizontal),
                    knownScale = g.compose([apex, through], [origin, u], [origin, first], base, firstScale);
                  g.subparallel([apex, through], [apex, a]);
                  g.subparallel([origin, first], [origin, u]);
                  g.transitive([apex, through], [apex, a], [origin, u]);
                  g.transitive([apex, through], [origin, u], [origin, first]);
                  g.subparallel([apex, point], target);
                  g.subparallel([origin, second], [origin, v]);
                  g.transitive([apex, point], target, [origin, v]);
                  g.transitive([apex, point], [origin, v], [origin, second]);
                  g.triangleScale(
                    [apex, through, point],
                    [origin, first, second],
                    [apex, through],
                    [origin, first],
                    [
                      parallel([apex, through], [origin, first]),
                      parallel([apex, point], [origin, second]),
                      parallel([through, point], along),
                      knownScale,
                    ],
                  );
                  const side = g.compose([origin, second], [origin, v], target, secondScale, vertical),
                    result = g.compose([apex, point], [origin, second], target, g.relation([apex, point], [origin, second]), side);
                  g.asDivision(point, apex, b, t, result);
                  return point;
                }
              }
          }
        }
      }
  return null;
}
