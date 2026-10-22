/** Alpha-invariant presentation tie-break. It never transports facts or identifies mathematical objects. */
import { stableKey } from './identity';
import { figureVertices } from './sectionTruth';
import type { ProofSnapshot, ReplayedProof } from './types';
export function teachingProofSignature(snapshot: ProofSnapshot, proof: ReplayedProof): string {
  if (snapshot.id !== proof.snapshot) throw Error('Teaching signature snapshot mismatch');
  const native = new Map((snapshot.figure ? figureVertices(snapshot.figure) : []).map((p, i) => [p, i]));
  const points = new Map<string, number>(),
    planes = new Map<string, number>();
  const objects: unknown[] = [],
    carriers: unknown[] = [];
  function normalize(value: unknown): unknown {
    if (typeof value === 'string') {
      if (Object.hasOwn(snapshot.points, value)) {
        if (native.has(value)) return ['vertex', native.get(value)];
        let id = points.get(value);
        if (id === undefined) {
          id = points.size;
          points.set(value, id);
          objects.push(null);
          const record = snapshot.points[value];
          objects[id] = [record.origin, normalize(record.definition)];
        }
        return ['point', id];
      }
      if (Object.hasOwn(snapshot.planes, value)) {
        let id = planes.get(value);
        if (id === undefined) {
          id = planes.size;
          planes.set(value, id);
          carriers.push(null);
          carriers[id] = normalize(snapshot.planes[value]);
        }
        return ['plane', id];
      }
      return value;
    }
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .filter(([k]) => !['name', 'preferredName', 'displayOrder'].includes(k))
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, v]) => [
            k,
            typeof v === 'string' && ['kind', 'clause', 'property', 'form', 'mode', 'templateId', 'source', 'definition'].includes(k)
              ? v
              : normalize(v),
          ]),
      );
    return value;
  }
  const archive = new Map(proof.applications.map((a) => [a.id, a]));
  const order = [proof.root.app],
    index = new Map([[proof.root.app, 0]]),
    nodes: unknown[] = [];
  for (let at = 0; at < order.length; at++) {
    const app = archive.get(order[at]);
    if (!app) throw Error('Foreign teaching dependency');
    const binding = app.binding.kind === 'source.admit' ? { kind: app.rule, source: snapshot.sources[app.binding.source] } : app.binding;
    const normalized = normalize([binding, app.outputs, app.introduces]);
    const premises = app.premises.map((ref) => {
      if (!index.has(ref.app)) {
        index.set(ref.app, order.length);
        order.push(ref.app);
      }
      return [index.get(ref.app), ref.output];
    });
    nodes.push([app.rule, app.revision, normalized, premises]);
  }
  return stableKey([proof.root.output, nodes, objects, carriers]);
}
