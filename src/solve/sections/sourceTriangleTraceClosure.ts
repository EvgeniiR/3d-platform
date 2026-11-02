/** Signed Menelaus extends source-face traces across goal edges and interior diagonal carriers. */
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import type { LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder, nc } from './traceBoundaryBuilder';
const sameEdge = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));
export function extendTriangleTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
  diagonal = false,
): string | null {
  for (const face of g.carriers)
    for (const apex of face) {
      const rays = [...known].flatMap((point) => {
        const d = g.shares.get(point);
        if (!d || ![d.a, d.b].includes(apex)) return [];
        const end = d.a === apex ? d.b : d.a;
        return face.includes(end) ? [{ point, end }] : [];
      });
      for (let i = 0; i < rays.length; i++)
        for (let j = i + 1; j < rays.length; j++) {
          const { point: first, end: a } = rays[i],
            { point: second, end: c } = rays[j];
          if (a === c || first === second) continue;
          const target: LineRef = [a, c];
          const nativeEdge = g.native.some((native) =>
            native.some((point, at) => sameEdge(target, [point, native[(at + 1) % native.length]])),
          );
          if (nativeEdge === diagonal) continue;
          const onEdge = (point: string, edge: LineRef) => {
            const d = g.shares.get(point);
            return edge.includes(point) || (!!d && sameEdge([d.a, d.b], edge));
          };
          if ([...known].some((point) => onEdge(point, target))) continue;
          const p = g.share(first, apex, a),
            q = g.share(second, apex, c);
          if ([p.t, q.t, radSub(RAD_ONE, p.t), radSub(RAD_ONE, q.t)].some(radIsZero) || radEq(p.t, q.t)) continue;
          const goal = inventory.goalEdges.some((edge) => sameEdge(edge, target));
          if (
            (!goal && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries) ||
            (goal && g.goals.length >= inventory.goalCorners)
          )
            continue;
          if (skip-- > 0) continue;
          g.noncollinearTriangle([apex, a, c]);
          g.s.add({ kind: 'section.thales-nonparallel', apex, first: [a, c], second: [first, second] }, [nc([apex, a, c]), p, q]);
          const point = g.lineMeet([first, second], target, g.facePlane(face), 'X', goal);
          g.menelaus([a, apex, c], first, second, point);
          return point;
        }
    }
  return null;
}
