/** Triangle cut roles are proposals; original divisions and triangle areas justify the subtraction. */
import { factKey } from '../claim/identity';
import { figureVertices } from '../claim/sectionTruth';
import type { Claim, ClaimPattern, Cycle, RuleBinding, Triple } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { positionedDivision } from './positionedDivision';

type Cut = Extract<RuleBinding, { kind: 'section.area-triangle-cuts' }>['cuts'][number];
const same = (first: Cycle, second: Cycle) =>
  factKey({ kind: 'convex-polygon', cycle: first }) === factKey({ kind: 'convex-polygon', cycle: second });

/** The polygon left of a triangle by its cuts: two cuts of one side may meet in a point of it. */
export function triangleCutsOutline(triangle: Triple, cuts: readonly Cut[]): Cycle {
  const points = triangle.flatMap((point, corner) => {
    const cut = cuts.find((candidate) => candidate.corner === corner);
    return cut ? [cut.incoming, cut.outgoing] : [point];
  });
  return points.filter((point, at) => point !== points[(at + points.length - 1) % points.length]);
}

export function* triangleCornerCutsInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal,
    snapshot = view.snapshot();
  if (goal.kind !== 'polygon-area-sq' || goal.cycle.length < 3 || goal.cycle.length > 6 || !snapshot.figure) return;
  const vertices = figureVertices(snapshot.figure);
  for (let first = 0; first < vertices.length; first++)
    for (let second = first + 1; second < vertices.length; second++)
      for (let third = second + 1; third < vertices.length; third++) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const triangle: Triple = [vertices[first], vertices[second], vertices[third]];
        const cuts: Cut[] = [],
          placements: Claim[] = [];
        for (let corner = 0; corner < 3; corner++) {
          const at = triangle[corner],
            previous = triangle[(corner + 2) % 3],
            next = triangle[(corner + 1) % 3];
          if (goal.cycle.includes(at)) continue;
          const incoming = goal.cycle.map((point) => positionedDivision(snapshot, point, previous, at)).find((claim) => claim),
            outgoing = goal.cycle.map((point) => positionedDivision(snapshot, point, at, next)).find((claim) => claim);
          if (!incoming || !outgoing) {
            cuts.length = 0;
            break;
          }
          cuts.push({ corner: corner as 0 | 1 | 2, incoming: incoming.point, outgoing: outgoing.point });
          placements.push(incoming, outgoing);
        }
        if (!cuts.length || !same(triangleCutsOutline(triangle, cuts), goal.cycle)) continue;
        const premises: ClaimPattern[] = [
          { kind: 'triangle-area-sq', triangle },
          ...placements,
          ...cuts.map((cut): ClaimPattern => ({ kind: 'triangle-area-sq', triangle: [triangle[cut.corner], cut.incoming, cut.outgoing] })),
        ];
        yield {
          kind: 'row',
          obligation: { binding: { kind: 'section.area-triangle-cuts', triangle, outline: goal.cycle, cuts }, premises, conditions: [] },
        };
      }
}
