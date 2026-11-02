/** Route names describe the carriers consumed by an already replayed construction. */
import { displayName } from '../../math/format';
import type { ProofSnapshot } from '../claim/types';
import { routeLabels, type RouteCode } from '../routes';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SectionTraceEvent } from './types';

export function traceProofRoute(snapshot: ProofSnapshot, events: readonly SectionTraceEvent[]) {
  if (!snapshot.figure) return null;
  const native = sectionNativeFaces(snapshot.figure);
  const sections: string[][] = [];
  for (const event of events) {
    const carrier = snapshot.planes[event.carrier];
    if (!carrier || !('triple' in carrier)) return null;
    const points = [...carrier.triple];
    if (
      !native.some((face) => points.every((id) => face.includes(id))) &&
      !sections.some((other) => points.every((id) => other.includes(id)))
    )
      sections.push(points);
  }
  const code: RouteCode = { kind: 'traces', sections };
  const label = sections.length
    ? routeLabels.tracesSections(sections.map((points) => points.map((id) => displayName(snapshot.points[id].name!)).join('')))
    : routeLabels.tracesFaces();
  return { code, label };
}
