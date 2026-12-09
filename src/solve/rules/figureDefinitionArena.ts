/** Eligible authored definitions are immutable source data; discovery activates only a demanded closure. */
import { immutable, stableKey } from '../claim/identity';
import { definitionParents } from '../claim/truth';
import type { PointDefinition, PointRecord, ProofSnapshot } from '../claim/types';
import { definitionSemanticKey } from '../definitions/declarations';
import { figureVertices } from '../claim/sectionTruth';
import { authoredFigureDefinition, createFigureSnapshot, selectedDefinitionClosure, sourceClosureEligible } from './figureSources';

export interface FigureDefinitionArena {
  readonly entries: Readonly<Record<string, PointRecord>>;
  readonly byDefinition: Readonly<Record<string, readonly string[]>>;
  readonly rejected: readonly string[];
  readonly examined: number;
  readonly complete: boolean;
}
const arenas = new WeakMap<object, Map<NonNullable<ProofSnapshot['admission']>['scope'], FigureDefinitionArena>>();
const MAX_DEFINITIONS = 512;
const MAX_INVENTORY_BYTES = 131072;
/** Inventory capacity is separate from the figure's forty-vertex and active theorem-domain bounds. */
export function figureDefinitionArena(snapshot: ProofSnapshot): FigureDefinitionArena {
  const scene = snapshot.admission?.scene;
  if (!scene || !snapshot.figure || snapshot.admission?.lifecycle !== 'definition-arena-v1')
    return immutable({ entries: {}, byDefinition: {}, rejected: [], examined: 0, complete: true });
  const scope = snapshot.admission.scope;
  const byScope = arenas.get(scene) ?? new Map<typeof scope, FigureDefinitionArena>();
  const known = byScope.get(scope);
  if (known) return known;
  const entries: Record<string, PointRecord> = {},
    byDefinition: Record<string, string[]> = {},
    rejected: string[] = [];
  let examined = 0,
    scanned = 0,
    bytes = 0,
    limited = false;
  for (const point of scene.points) {
    if (scanned >= MAX_DEFINITIONS) {
      limited = true;
      break;
    }
    scanned++;
    examined++;
    if (point.role === 'vertex' || point.def.kind === 'coords') continue;
    const closure = selectedDefinitionClosure(scene, [point.id]);
    examined += closure?.size ?? 1;
    const definition =
      closure &&
      sourceClosureEligible(scene, closure, snapshot.figure) &&
      authoredFigureDefinition(scene, closure, snapshot.figure, point.id);
    if (!definition) rejected.push(point.id);
    else {
      const record: PointRecord = { origin: 'given', definition, name: point.name };
      const key = definitionSemanticKey(definition);
      const size = new TextEncoder().encode(stableKey([point.id, record, key])).byteLength;
      if (bytes + size > MAX_INVENTORY_BYTES) {
        limited = true;
        break;
      }
      bytes += size;
      entries[point.id] = record;
      (byDefinition[key] ??= []).push(point.id);
    }
  }
  const made = immutable({ entries, byDefinition, rejected, examined, complete: !limited && scanned === scene.points.length });
  byScope.set(scope, made);
  arenas.set(scene, byScope);
  return made;
}

/** Semantic matching never aliases coincident coordinates or rewrites a teacher's chosen name. */
export function eligibleDefinition(snapshot: ProofSnapshot, definition: PointDefinition, spend: () => boolean): string | undefined {
  if (!spend()) return;
  return figureDefinitionArena(snapshot).byDefinition[definitionSemanticKey(definition)]?.[0];
}

/** Fresh source admission authenticates the complete dependency closure before any active-domain mutation. */
export function activateFigureDefinition(snapshot: ProofSnapshot, point: string): ProofSnapshot | null {
  if (snapshot.points[point]) return snapshot;
  if (!figureDefinitionArena(snapshot).entries[point] || !snapshot.admission) return null;
  const auxiliaries = Object.fromEntries(Object.entries(snapshot.points).filter(([, record]) => record.origin === 'auxiliary'));
  const admitted = createFigureSnapshot(
    snapshot.admission.scene,
    [...snapshot.admission.selected, point],
    snapshot.planes,
    auxiliaries,
    'definition-arena-v1',
    snapshot.admission.scope,
  );
  if (!admitted) return null;
  const { id: _id, ...data } = admitted;
  // The constructor catalogue belongs to generated auxiliaries, independently of offered authored definitions.
  return importSnapshot({
    ...data,
    admission: {
      ...admitted.admission!,
      ...(snapshot.admission.question ? { question: snapshot.admission.question } : {}),
      initialSelected: snapshot.admission.initialSelected ?? snapshot.admission.selected,
    },
    ...(snapshot.section ? { section: snapshot.section } : {}),
    constructors: snapshot.constructors,
  });
}
import { freezeSnapshot as importSnapshot } from '../claim/identity';

/**
 * A definition the teacher adds after the search generated the same point is not an unused addition: a fresh
 * search names that point by the authored one, so the retained proof, which holds the generated point, is not reused.
 */
function coincidesWithGenerated(previous: ProofSnapshot, source: ProofSnapshot, auxiliaries: Record<string, PointRecord>): boolean {
  const generated = new Set(Object.values(auxiliaries).map((record) => definitionSemanticKey(record.definition)));
  if (!generated.size) return false;
  const known = figureDefinitionArena(previous).byDefinition;
  return Object.entries(figureDefinitionArena(source).byDefinition).some(
    ([key, ids]) => generated.has(key) && ids.some((id) => !known[key]?.includes(id)),
  );
}
/** Rebind display/source inventory while keeping each already active definition authenticated. */
export function refreshFigureDefinitions(previous: ProofSnapshot, source: ProofSnapshot): ProofSnapshot | null {
  if (!source.admission) return null;
  const native = new Set(previous.figure ? figureVertices(previous.figure) : []);
  const active = Object.keys(previous.points).filter((id) => previous.points[id].origin === 'given' && !native.has(id));
  const auxiliaries = Object.fromEntries(Object.entries(previous.points).filter(([, record]) => record.origin === 'auxiliary'));
  if (coincidesWithGenerated(previous, source, auxiliaries)) return null;
  const admitted = createFigureSnapshot(
    source.admission.scene,
    [...new Set([...source.admission.selected, ...active])],
    { ...previous.planes, ...source.planes },
    auxiliaries,
    'definition-arena-v1',
    source.admission.scope,
  );
  if (!admitted) return null;
  const { id: _id, ...data } = admitted;
  return importSnapshot({
    ...data,
    admission: {
      ...admitted.admission!,
      ...(source.admission.question ? { question: source.admission.question } : {}),
      initialSelected: source.admission.initialSelected ?? source.admission.selected,
    },
    ...(previous.section ? { section: previous.section } : {}),
    constructors: previous.constructors,
  });
}

export function definitionDomainIdentity(snapshot: ProofSnapshot): string {
  return stableKey(
    Object.fromEntries(
      Object.entries(figureDefinitionArena(snapshot).entries).map(([id, record]) => [
        id,
        { definition: record.definition, parents: definitionParents(record.definition) },
      ]),
    ),
  );
}
