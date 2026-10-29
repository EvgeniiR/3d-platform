/** Exact object declarations for open schemes; no theorem is discharged and no coordinate aliases are merged. */
import { planeId, canonicalLine, stableKey, freezeSnapshot } from '../../claim/identity';
import { definitionParents, resolvePoint } from '../../claim/truth';
import { constructionCandidates, type ConstructionRequest } from '../constructionRequests';
import type { PointDefinition, PointId, Triple } from '../../claim/types';
import type { PlaneInput, StructuralIndex } from '../structure/types';
import type { TechniqueProposal } from './types';

export function techniqueObjects(index: StructuralIndex) {
  const auxiliaries: Record<string, TechniqueProposal['auxiliaries'][string]> = {};
  const planes: Record<string, TechniqueProposal['planes'][string]> = {};
  const point = (id: PointId, preferredName = 'M'): PointId => {
    if (index.base.points[id] || auxiliaries[id]) return id;
    const definition = index.virtual.get(id);
    if (!definition) throw Error('Technique point leaves its structural definition domain');
    for (const parent of definitionParents(definition)) point(parent);
    const requested = request({ kind: 'definition', definition, preferredName });
    if (requested !== id) throw Error('Structural construction request changes point identity');
    return requested;
  };
  // Declarations are proposals only. The common world admission checks the complete
  // dependency union before the goal compiler opens its immutable point domain.
  const snapshot = () => {
    const { id: _id, ...data } = index.base;
    return freezeSnapshot({ ...data, points: { ...index.base.points, ...auxiliaries }, planes: { ...index.base.planes, ...planes } });
  };
  const request = (demand: ConstructionRequest, work?: Pick<import('./types').TechniqueProposalWork, 'spend'>): PointId | null => {
    const candidate = [...constructionCandidates(snapshot(), demand, work)][0];
    if (!candidate) return null;
    for (const parent of definitionParents(candidate.definition)) point(parent);
    if (!index.base.points[candidate.point])
      auxiliaries[candidate.point] ??= { origin: 'auxiliary', definition: candidate.definition, preferredName: candidate.preferredName };
    return candidate.point;
  };
  const construct = (definition: PointDefinition, preferredName: string): PointId => {
    for (const parent of definitionParents(definition)) point(parent);
    const requestedPoint = request({ kind: 'definition', definition, preferredName });
    if (!requestedPoint) throw Error('Unsupported technique construction request');
    return requestedPoint;
  };
  const plane = (input: PlaneInput): string => {
    if (typeof input === 'string') return input;
    const triple = input.map((id) => point(id)) as unknown as Triple;
    const id = planeId(triple);
    planes[id] ??= { triple };
    return id;
  };
  return {
    point,
    construct,
    request,
    plane,
    auxiliaries,
    planes,
    snapshot,
    position: (id: PointId) => index.position(id) ?? resolvePoint(snapshot(), id),
  };
}

/** Relevant source height feet for requested segment lengths; this declares objects, never a measured value or proof. */
export function techniqueMetricFrame(
  index: StructuralIndex,
  objects: ReturnType<typeof techniqueObjects>,
  segments: readonly import('../../claim/types').LineRef[],
  witnesses: readonly PointId[],
  work: import('./types').TechniqueProposalWork,
): PointId[] {
  const native = new Set(index.structure.faces.flat());
  const frame = new Set<PointId>(witnesses);
  const measured = new Set(
    Object.values(index.base.sources).flatMap(({ claim }) => (claim.kind === 'length-sq' ? [stableKey(canonicalLine(claim.segment))] : [])),
  );
  const visit = (point: PointId, active = new Set<PointId>()): void => {
    if (active.has(point)) return;
    if (native.has(point)) {
      frame.add(point);
      return;
    }
    const definition = index.base.points[point]?.definition ?? objects.auxiliaries[point]?.definition ?? index.virtual.get(point);
    if (!definition) return;
    active.add(point);
    for (const parent of definitionParents(definition)) visit(parent, active);
    active.delete(point);
  };
  for (const segment of segments) {
    if (!work.spend()) break;
    segment.forEach((point) => visit(point));
    if (measured.has(stableKey(canonicalLine(segment)))) continue;
    for (const axis of index.structure.normals) {
      if (!work.spend()) return [...frame];
      for (const endpoint of axis.line) {
        const other = segment.find((point) => point !== endpoint);
        if (!segment.includes(endpoint) || !other || !axis.ring.includes(other) || axis.ring.includes(endpoint)) continue;
        const foot = index.canonical(axis.line.find((point) => point !== endpoint)!);
        const named = objects.point(foot, 'O');
        frame.add(named);
        visit(named);
      }
    }
  }
  for (const point of [...frame]) {
    const d = index.base.points[point]?.definition ?? objects.auxiliaries[point]?.definition;
    if (d?.kind !== 'midpoint' && d?.kind !== 'division') continue;
    for (const ring of index.structure.rings) {
      if (!work.spend()) return [...frame];
      if (ring.square && ring.cycle.includes(d.a) && ring.cycle.includes(d.b)) ring.cycle.forEach((point) => frame.add(point));
    }
  }
  return [...frame];
}
