/** Route names describe the carriers consumed by an already replayed construction. */
import { displayName } from '../../math/format';
import { tr } from '../../i18n/messages';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { routeLabels, type RouteCode } from '../routes';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { sectionTraceProofCertificate } from './traceCertificate';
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

/** Decode the displayed trace route from the original replayed boundary, including its special classroom label. */
export function checkedSectionTraceRoute(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const certificate = sectionTraceProofCertificate(snapshot, proof);
  if (!certificate) return { ok: false as const, reason: 'trace-certificate' as const };
  const described = traceProofRoute(
    snapshot,
    certificate.events.map(({ event }) => event),
  );
  if (!described) return { ok: false as const, reason: 'trace-route' as const };
  const routeLabel = proof.applications.some(({ binding }) => binding.kind === 'section.hexagonal-prism-midlevel')
    ? tr('След на полувысоте')
    : described.label;
  return { ok: true as const, route: described.code, routeLabel };
}
