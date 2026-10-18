/** Goal-relevant source-face carriers, bounded independently of realized section coordinates. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import type { Claim, LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { regularTransversalShare } from '../rules/regularTransversal';
import { TraceBoundaryBuilder, on } from './traceBoundaryBuilder';
import { regularNativeCycles } from './sourceNativeDirectionClosure';
const sameLine = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
export function extendRegularFaceTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  for (const face of regularNativeCycles(g)) {
    const reached = [...known].filter((p) => face.includes(p));
    for (let i = 0; i < reached.length; i++)
      for (let j = i + 1; j < reached.length; j++) {
        const first: LineRef = [reached[i], reached[j]];
        for (let at = 0; at < face.length; at++) {
          const second: LineRef = [face[at], face[(at + 1) % face.length]];
          if ([...known].some((p) => second.includes(p) || (g.shares.has(p) && sameLine([g.shares.get(p)!.a, g.shares.get(p)!.b], second))))
            continue;
          // A carrier matters only if its adjacent face already has a point of the cutting plane.
          if (
            !g.native.some(
              (other) =>
                other !== face &&
                second.every((p) => other.includes(p)) &&
                [...known].some((p) => other.includes(p) && !second.includes(p)),
            )
          )
            continue;
          const t = regularTransversalShare(face, first, second);
          if (!t || radSign(t) === 0 || radEq(t, RAD_ONE)) continue;
          const goal = inventory.goalEdges.some((edge) => sameLine(edge, second));
          const interior = radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
          if (
            goal !== interior ||
            (goal && g.goals.length >= inventory.goalCorners) ||
            (!goal && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries)
          )
            continue;
          if (skip-- > 0) continue;
          const regular: Claim = { kind: 'regular-polygon', cycle: face };
          g.s.add({ kind: 'regular.transversal-direction', cycle: face, first, second }, [regular]);
          const point = g.lineMeet(first, second, g.facePlane(face), 'X', goal);
          g.s.add({ kind: 'regular.transversal-division', cycle: face, first, second, point }, [
            regular,
            on(point, first),
            on(point, second),
          ]);
          g.register({ kind: 'division', point, a: second[0], b: second[1], t });
          return point;
        }
      }
  }
  return null;
}
