/** Semantic polygon algebra identities, independent of symbols and presentation grouping. */
import { stableKey } from '../claim/identity';
import { radAbs, radAdd, radAsRat, radEq, radIsZero, radSquare } from '../../math/rad';
import { vSub } from '../../math/vec3';
import type { CheckedCoordinateProof, CoordinateBinding, CoordinateCandidate, CoordinateOutput } from './types';

/** For two bases parallel to Ox, the distance between their lines is measured in the yz-plane. */
export function axisTrapezoid(polygon: Extract<CoordinateOutput, { kind: 'boundary' }>) {
  if (polygon.cycle.length !== 4) return;
  for (const start of [0, 1]) {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => polygon.cycle[(start + i) % 4].position);
    const ab = vSub(b, a),
      dc = vSub(c, d),
      between = vSub(d, a);
    if (![ab.y, ab.z, dc.y, dc.z].every(radIsZero) || radIsZero(ab.x) || radIsZero(dc.x)) continue;
    const bases = [radAbs(ab.x), radAbs(dc.x)] as const;
    if (radEq(...bases)) continue;
    const offset = [between.y, between.z] as const;
    const heightSquared = radAdd(radSquare(offset[0]), radSquare(offset[1]));
    // The compact coordinate presentation is for rational offsets and lengths.
    if (![...bases, ...offset].every(radAsRat) || radIsZero(heightSquared)) continue;
    return { start, bases, offset, heightSquared };
  }
}

export function coordinateFanIndices(
  binding: Extract<CoordinateBinding, { kind: 'area.fan-cross' }>,
  n: number,
): readonly [number, number, number] {
  const origin = binding.origin ?? 0;
  return [origin, (origin + binding.index) % n, (origin + binding.index + 1) % n];
}

/** The partition forgets traversal and algebraic symbol names, while keeping point identity. */
function coordinatePartitionKey(triangles: readonly (readonly string[])[]): string {
  return stableKey(triangles.map((triangle) => stableKey([...triangle].sort())).sort());
}

export function coordinateFanPartitionKey(points: readonly string[], origin: number): string {
  return coordinatePartitionKey(
    Array.from({ length: points.length - 2 }, (_, index) =>
      coordinateFanIndices({ kind: 'area.fan-cross', plane: '', symbol: '', origin, index: index + 1 }, points.length).map(
        (i) => points[i],
      ),
    ),
  );
}

/** Equal vertex fans share the same unoriented triangle partition, including triangle and quadrilateral duplicates. */
export function coordinateCandidateKey(candidate: CoordinateCandidate): string {
  const boundary = candidate.applications.find((app) => app.output.kind === 'boundary')?.output;
  if (boundary?.kind !== 'boundary') throw new Error('Missing coordinate boundary');
  if (['box-parallelogram', 'polygon-vector-area', 'axis-trapezoid'].includes(candidate.recipe)) return candidate.recipe;
  const triangles = candidate.applications.flatMap((app) =>
    app.binding.kind === 'area.fan-cross'
      ? [coordinateFanIndices(app.binding, boundary.cycle.length).map((i) => boundary.cycle[i].point)]
      : [],
  );
  return coordinatePartitionKey(triangles);
}

/** Exact algebra wiring breaks cost ties; display nodes and block boundaries are absent. */
export function coordinateProofSignature(proof: CheckedCoordinateProof): string {
  return stableKey([
    proof.candidate.root,
    [...proof.applications].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((app) => [app.id, app.premises]),
  ]);
}
