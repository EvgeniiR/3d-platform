/** A trace certificate records constructor ancestry and the boundary already authenticated by original replay. */
import { compare, factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, ProofContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { SectionTraceEvent } from './types';
import { sectionArgumentFrame } from './argumentSource';
import { sectionNativeFaces } from '../rules/sectionIncidence';

const edgeKey = (edge: LineRef) => stableKey([...edge].sort(compare));

export interface SectionTraceCertificate {
  readonly snapshot: string;
  readonly method: 'synthetic' | 'traces';
  readonly context: ProofContext;
  readonly plane: string;
  readonly cycle: Cycle;
  readonly boundaryApplication: string;
  readonly events: readonly { readonly event: SectionTraceEvent; readonly application: string }[];
}
/** A read-only trace of original boundary evidence; neither discovery labels nor proposed events authorize it. */
export function sectionTraceProofCertificate(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTraceCertificate | null {
  if (proof.snapshot !== snapshot.id || proof.context.method === 'volume') return null;
  let frame: ReturnType<typeof sectionArgumentFrame>;
  try {
    const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
    frame = sectionArgumentFrame(snapshot, proof, root?.kind === 'section-boundary');
  } catch {
    return null;
  }
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const used = new Set<string>(),
    pending = [proof.root];
  while (pending.length) {
    const ref = pending.pop()!,
      app = byId.get(ref.app);
    if (!app || !app.outputs[ref.output] || factKey(app.outputs[ref.output]) !== ref.fact) return null;
    if (used.has(app.id)) continue;
    used.add(app.id);
    pending.push(...app.premises);
  }
  const boundaryKey = factKey({ kind: 'section-boundary', plane: frame.question.plane, cycle: frame.cycle });
  const boundary = proof.applications.find(
    (app) => used.has(app.id) && app.rule === 'section.boundary' && app.outputs.some((claim) => factKey(claim) === boundaryKey),
  );
  if (!boundary || boundary.binding.kind !== 'section.boundary') return null;
  const ancestors = new Set<string>(),
    queue = [boundary.id];
  while (queue.length) {
    const id = queue.pop()!;
    if (ancestors.has(id)) continue;
    const app = byId.get(id);
    if (!app) return null;
    ancestors.add(id);
    queue.push(...app.premises.map((ref) => ref.app));
  }
  const nativeEdges = snapshot.figure ? sectionNativeFaces(snapshot.figure).flatMap((face) =>
    face.map((point, at): LineRef => [point, face[(at + 1) % face.length]])) : [];
  const events: { event: SectionTraceEvent; application: string }[] = [];
  for (const app of proof.applications) {
    if (!ancestors.has(app.id)) continue;
    const binding = app.binding;
    if (binding.kind === 'construction.parallel-intersection')
      events.push({
        application: app.id,
        event: {
          kind: 'parallel',
          carrier: binding.plane,
          through: binding.through,
          along: binding.direction,
          target: binding.point,
          edge: binding.carrier,
        },
      });
    else if (binding.kind === 'construction.line-intersection') {
      const edge = boundary.binding.placements.find((role) => role.point === binding.point)?.edge ??
        [binding.first, binding.second].find((line) => nativeEdges.some((native) => edgeKey(native) === edgeKey(line)));
      if (!edge) continue;
      const through =
        edgeKey(binding.first) === edgeKey(edge)
          ? binding.second
          : edgeKey(binding.second) === edgeKey(edge)
            ? binding.first
            : null;
      if (through)
        events.push({
          application: app.id,
          event: { kind: 'join', carrier: binding.plane, through, target: binding.point, edge },
        });
    }
  }
  for (const [index, point] of boundary.binding.cycle.entries()) {
    const next = boundary.binding.cycle[(index + 1) % boundary.binding.cycle.length];
    const face = boundary.binding.faces[index];
    const placement = boundary.binding.placements.find((role) => role.point === next);
    const carrier = Object.entries(snapshot.planes).find(
      ([, record]) => 'triple' in record && record.triple.every((id) => face.includes(id)),
    );
    if (!placement || !carrier) return null;
    events.push({
      application: boundary.id,
      event: { kind: 'join', carrier: carrier[0], through: [point, next], target: next, edge: placement.edge },
    });
  }
  return immutable({
    snapshot: snapshot.id,
    method: proof.context.method,
    context: proof.context,
    plane: frame.question.plane,
    cycle: frame.cycle,
    boundaryApplication: boundary.id,
    events,
  });
}
