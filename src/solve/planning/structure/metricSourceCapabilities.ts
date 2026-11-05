/** Existing admitted source/definition language for open metric prerequisites, without leaf proof construction. */
import { freezeSnapshot, planeId, stableKey } from '../../claim/identity';
import { definitionDeclarations, definitionParents, definitionWitnesses, relativeDefinitionEligible } from '../../definitions/declarations';
import { figureVertices } from '../../claim/sectionTruth';
import type { ProofSnapshot, RuleBinding } from '../../claim/types';
import { figureCapabilities } from '../../rules/figureCapabilities';
import { sourceDeclarationPlanes } from '../../rules/definitionBoxPrism';
import { figureStructure } from './figureStructure';
import type { MetricGoalCapability } from './metricGoalCapabilities';

/** Original source declaration bindings shared by admission closure and quantity discovery. */
export function sourceDeclarationBindings(snapshot: Pick<ProofSnapshot, 'figure'> & Partial<Pick<ProofSnapshot, 'planes'>>): readonly RuleBinding[] {
  const figure = figureCapabilities(snapshot.figure);
  if (!figure) return [];
  const declarations: RuleBinding[] = [];
    if (snapshot.figure?.kind === 'six-edge-tetrahedron' && figure.kind === 'regular-tetrahedron')
      declarations.push({ kind: 'recognition.regular-tetrahedron', vertices: snapshot.figure.vertices });
    if (figure.kind === 'box') declarations.push({ kind: 'definition.box', source: 'figure', planes: sourceDeclarationPlanes(snapshot) });
    if (figure.kind === 'regular-prism')
      declarations.push({ kind: 'definition.prism', source: 'figure', planes: sourceDeclarationPlanes(snapshot) });
    if (figure.kind === 'regular-octahedron')
      declarations.push({ kind: 'definition.octahedron', source: 'figure', planes: sourceDeclarationPlanes(snapshot) });
    if (figure.kind === 'general-prism') declarations.push({ kind: 'definition.general-extrusion', source: 'figure' });
    if ((figure.kind === 'general-prism' || figure.kind === 'general-pyramid') && figure.vertical.mode === 'height' && figure.vertical.foot.kind === 'base-vertex')
      declarations.push({
        kind: 'definition.general-height',
        apex: figure.kind === 'general-prism' ? figure.top[0] : figure.apex,
        foot: figure.vertical.foot.point,
        base: figure.basePlane,
      });
    if ((figure.kind === 'general-prism' || figure.kind === 'general-pyramid') && figure.base.kind === 'parallelogram')
      declarations.push({ kind: 'definition.general-base', source: 'figure' });
    for (const ring of figureStructure(figure).rings)
      if (ring.stated)
        declarations.push({
          kind: 'definition.regular-base',
          source: 'figure',
          cycle: ring.cycle,
          planes: sourceDeclarationPlanes(snapshot),
        });
  return declarations;
}

/** Finite metadata inventory for the already selected source closure, not the whole scene. */
export const METRIC_SOURCE_DOMAIN_LIMITS = Object.freeze({ points: 40, work: 4096, depth: 32, bytes: 65536 });
export type MetricSourceDomainLimits = { readonly points: number; readonly work: number; readonly depth: number; readonly bytes: number };
export function metricSourceCapabilities(
  snapshot: Pick<ProofSnapshot, 'figure' | 'points'> & Partial<Pick<ProofSnapshot, 'planes'>>,
  requested: Partial<MetricSourceDomainLimits> = {},
  unboundedWork = false,
) {
  for (const [name, limit] of Object.entries(requested))
    if (
      !Object.hasOwn(METRIC_SOURCE_DOMAIN_LIMITS, name) ||
      !Number.isSafeInteger(limit) ||
      limit < 0 ||
      limit > METRIC_SOURCE_DOMAIN_LIMITS[name as keyof MetricSourceDomainLimits]
    )
      throw Error('Invalid metric source domain limit');
  const limits = { ...METRIC_SOURCE_DOMAIN_LIMITS, ...requested };
  let examined = 0,
    bytes = 0,
    capHit = false,
    ancestryDepth = 0,
    invalid = false;
  const reasons: Record<string, number> = {};
  const reject = (reason: string, resource = false) => {
    reasons[reason] = (reasons[reason] ?? 0) + 1;
    if (resource) capHit = true;
    else invalid = true;
    return null;
  };
  const spend = () => {
    if (!unboundedWork && examined >= limits.work) return (reject('definition-work', true), false);
    examined++;
    return true;
  };
  const retain = (value: unknown) => {
    const size = new TextEncoder().encode(stableKey(value)).byteLength;
    if (bytes + size > limits.bytes) return (reject('definition-memory', true), false);
    bytes += size;
    return true;
  };
  const figure = figureCapabilities(snapshot.figure),
    native = new Set(figure ? figureVertices(figure) : []);
  const declarations: RuleBinding[] = [],
    divisions: MetricGoalCapability['divisions'][number][] = [],
    constructions: RuleBinding[] = [];
  const depths = new Map<string, number>(),
    active = new Set<string>();
  const visit = (point: string): number | null => {
    // Memo lookups and parent traversals both consume work; retained entries consume bytes once.
    if (!spend()) return null;
    if (depths.has(point)) return depths.get(point)!;
    if (active.has(point)) return reject('cyclic-definition');
    const record = snapshot.points[point];
    if (!record) return reject('missing-definition');
    if (!retain([point, record.definition])) return null;
    if (native.has(point)) {
      if (record.origin !== 'given' || record.definition.kind !== 'fixed') return reject('unsupported-definition');
      depths.set(point, 0);
      return 0;
    }
    const def = record.definition;
    if (!relativeDefinitionEligible(def)) return reject(def.kind === 'division' ? 'unsupported-division-share' : 'unsupported-definition');
    active.add(point);
    const parents = definitionParents(def).map(visit);
    active.delete(point);
    if (parents.some((depth) => depth === null)) return null;
    const depth = 1 + Math.max(0, ...(parents as number[]));
    if (depth > limits.depth) return reject('definition-depth', true);
    // These are requests only. Original source and constructor checkers still authorize every relationship.
    for (const witness of definitionWitnesses(point, def)) {
      if (!spend()) return null;
      if (witness.kind === 'division') divisions.push(witness);
    }
    for (const declaration of definitionDeclarations({ points: snapshot.points, planes: snapshot.planes ?? {} }, point)) {
      if (!spend() || !retain(declaration.binding)) return null;
      constructions.push(declaration.binding);
    }
    depths.set(point, depth);
    ancestryDepth = Math.max(ancestryDepth, depth);
    return depth;
  };
  if (Object.keys(snapshot.points).length > limits.points) reject('point-domain-limit', true);
  else if (figure) {
    declarations.push(...sourceDeclarationBindings(snapshot));
    for (const point of new Set([...native, ...Object.keys(snapshot.points)])) {
      if (capHit || invalid) break;
      visit(point);
    }
  } else reject('unsupported-figure');
  const groups = new Map<string, { line: readonly [string, string]; points: string[] }>();
  for (const division of divisions) {
    if (invalid || capHit || !spend()) break;
    const line = [division.a, division.b].sort() as [string, string],
      key = JSON.stringify(line);
    let group = groups.get(key);
    if (!group) {
      group = { line, points: [...line] };
      if (!retain(group)) break;
      groups.set(key, group);
    }
    if (!retain(division.point)) break;
    group.points.push(division.point);
  }
  const capability: MetricGoalCapability | null =
    figure && !capHit && !invalid
      ? {
          id: 'admitted-metric-source-productions-v1',
          declarations,
          constructions,
          divisions,
          carrierGroups: [...groups.values()],
          ancestryDepth,
          pyramid:
            figure.kind === 'regular-pyramid' && figure.base.length === 4
              ? { apex: figure.apex, base: figure.base as import('../../claim/types').Square, basePlane: figure.basePlane }
              : undefined,
        }
      : null;
  return {
    capability,
    generation: {
      id: 'metric-source-domain',
      examined,
      generated: divisions.length,
      capHit,
      retainedBytes: bytes,
      limits: unboundedWork ? { points: limits.points, depth: limits.depth, bytes: limits.bytes } : { ...limits },
      reasons: { ...reasons, ...(capability ? { 'enrolled-definition-closure': 1 } : {}) },
    },
  };
}
export function declareMetricSourcePlanes(snapshot: ProofSnapshot): ProofSnapshot {
  if (!snapshot.figure || Object.keys(snapshot.points).length > METRIC_SOURCE_DOMAIN_LIMITS.points) return snapshot;
  const planes = { ...snapshot.planes };
  for (const cycle of figureStructure(figureCapabilities(snapshot.figure)!).faces) {
    const triple = [cycle[0], cycle[1], cycle[2]] as const;
    planes[planeId(triple)] ??= { triple };
  }
  const { id: _id, ...data } = snapshot;
  return freezeSnapshot({ ...data, planes });
}
