/** Need-owned acquisition of indexed definitions and semantic carriers; these proposals carry no evidence. */
import { canonicalLine, planeId } from '../claim/identity';
import { definitionParents } from '../definitions/declarations';
import type { LineRef, ProofSnapshot, Triple } from '../claim/types';
import { resolvePoint } from '../claim/truth';
import { centreId, virtualCandidates } from '../planning/structure/virtualPoints';
import { eligibleDefinition } from './figureDefinitionArena';
import { structuralIndex } from '../planning/structure';
import type { IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

/** An authored division with one of its defining endpoints names the same line as the full segment. */
export function authoredSegmentCarrier(snapshot: ProofSnapshot, line: LineRef): LineRef | undefined {
  for (const point of line) {
    const record = snapshot.points[point];
    const definition = record?.definition;
    if (
      record?.origin === 'given' &&
      (definition?.kind === 'division' || definition?.kind === 'midpoint') &&
      (line.includes(definition.a) || line.includes(definition.b))
    )
      return canonicalLine([definition.a, definition.b]);
  }
}

export function* acquireIndexedDefinition(
  view: IncrementalGeometryView,
  id: string,
  preferredName = 'M',
  active = new Set<string>(),
  structural = false,
  continuation = false,
): Generator<IncrementalGeometryEvent, string | null, string | null> {
  if (view.snapshot().points[id]) return id;
  if (!view.spend() || active.has(id)) return null;
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  let definition = index.virtual.get(id);
  // The positional screen can collapse an eligible virtual parent onto an authored
  // point. Keep its original definition available so admission, rather than that
  // coordinate coincidence, decides whether the authored point is reusable.
  if (!definition)
    for (const candidate of virtualCandidates(
      index.structure.faces,
      index.structure.rings.map((ring) => ring.cycle),
      new Set(snapshot.admission?.selected ?? []),
      (point) => resolvePoint(snapshot, point),
    )) {
      if (!view.spend()) return null;
      if (candidate.id === id) {
        definition = candidate.definition;
        break;
      }
    }
  if (!definition || (definition.kind !== 'midpoint' && definition.kind !== 'division')) return null;
  // The centre of an even ring is the midpoint of each of its diameters: one the figure already bisects stands for it.
  for (const { cycle } of index.structure.rings) {
    if (cycle.length < 4 || cycle.length % 2 !== 0 || centreId(cycle) !== id) continue;
    const half = cycle.length / 2;
    for (let at = 0; at < half; at++) {
      const authored = eligibleDefinition(snapshot, { kind: 'midpoint', a: cycle[at], b: cycle[at + half] }, view.spend);
      const point = authored ? yield { kind: 'acquire', request: { kind: 'authored-point', point: authored } } : null;
      if (point) return point;
    }
  }
  active.add(id);
  const parents: string[] = [];
  for (const parent of definitionParents(definition)) {
    const admitted = yield* acquireIndexedDefinition(view, parent, preferredName, active, structural);
    if (!admitted) {
      active.delete(id);
      return null;
    }
    parents.push(admitted);
  }
  active.delete(id);
  return yield {
    kind: 'acquire',
    request: {
      kind: 'definition',
      definition: { ...definition, a: parents[0], b: parents[1] },
      preferredName,
      ...(structural ? { structural: true as const } : {}),
      ...(continuation ? { continuation: true as const } : {}),
    },
  };
}

export function* acquireSemanticPlane(
  view: IncrementalGeometryView,
  triple: Triple,
): Generator<IncrementalGeometryEvent, string | null, string | null> {
  const id = planeId(triple);
  if (view.snapshot().planes[id]) return id;
  if (!view.spend()) return null;
  return yield { kind: 'acquire', request: { kind: 'plane', triple } };
}
