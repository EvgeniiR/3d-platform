/** Canonical constructible points of a figure: the only place that decides which centre or midpoint an id stands for. */
import { radFromRat } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vCentroid, vMid, type V3 } from '../../../math/vec3';
import { auxiliaryId, canonicalLine } from '../../claim/identity';
import type { Cycle, LineRef, PointDefinition } from '../../claim/types';

const TWO_THIRDS = radFromRat(rat(2, 3));

interface VirtualCandidate {
  readonly id: string;
  readonly definition: PointDefinition;
  readonly position: V3;
}

const midpointDefinition = (a: string, b: string): PointDefinition => ({ kind: 'midpoint', a, b });
const midpointId = (a: string, b: string): string => auxiliaryId(midpointDefinition(a, b));

/**
 * The centre of a triangle (its centroid, two thirds along the first median) or of an even-sided polygon (the
 * midpoint of the diagonal between opposite vertices), as `MetricSpine.centre` builds it; `null` for odd polygons
 * beyond a triangle, which have no canonical construction.
 */
function centreDefinition(cycle: Cycle): PointDefinition | null {
  if (cycle.length === 3) return { kind: 'division', a: cycle[0], b: midpointId(cycle[1], cycle[2]), t: TWO_THIRDS };
  if (cycle.length >= 4 && cycle.length % 2 === 0) return midpointDefinition(cycle[0], cycle[cycle.length / 2]);
  return null;
}
export const centreId = (cycle: Cycle): string | null => {
  const definition = centreDefinition(cycle);
  return definition ? auxiliaryId(definition) : null;
};
/** The position of `centreDefinition` from the positions of the cycle's vertices. */
export function centrePosition(cycle: Cycle, at: (id: string) => V3 | null): V3 | null {
  const points = cycle.map(at);
  if (points.some((p) => !p)) return null;
  if (cycle.length === 3) return vCentroid(points as V3[]);
  return cycle.length >= 4 && cycle.length % 2 === 0 ? vMid(points[0]!, points[cycle.length / 2]!) : null;
}

/** Native edges (consecutive vertices of a face), each once, in face order. */
export function nativeEdges(faces: readonly Cycle[]): readonly LineRef[] {
  const seen = new Set<string>(),
    edges: LineRef[] = [];
  for (const face of faces)
    face.forEach((a, i) => {
      const edge = canonicalLine([a, face[(i + 1) % face.length]]);
      if (!seen.has(edge.join('|'))) {
        seen.add(edge.join('|'));
        edges.push(edge);
      }
    });
  return edges;
}

/**
 * Candidates in priority order: midpoints of edges at a question point, centres of rings, then of faces, then the
 * remaining edge midpoints. Positions are exact; the caller drops candidates that coincide with an earlier point.
 */
export function virtualCandidates(
  faces: readonly Cycle[],
  rings: readonly Cycle[],
  question: ReadonlySet<string>,
  at: (id: string) => V3 | null,
): readonly VirtualCandidate[] {
  const edges = nativeEdges(faces),
    result: VirtualCandidate[] = [];
  const midpoint = ([a, b]: LineRef) => {
    const [pa, pb] = [at(a), at(b)];
    if (pa && pb) result.push({ id: midpointId(a, b), definition: midpointDefinition(a, b), position: vMid(pa, pb) });
  };
  const centre = (cycle: Cycle) => {
    const definition = centreDefinition(cycle),
      position = centrePosition(cycle, at);
    if (definition && position) result.push({ id: auxiliaryId(definition), definition, position });
  };
  const incident = (edge: LineRef) => edge.some((end) => question.has(end));
  edges.filter(incident).forEach(midpoint);
  [...rings, ...faces].forEach(centre);
  edges.filter((edge) => !incident(edge)).forEach(midpoint);
  return result;
}
