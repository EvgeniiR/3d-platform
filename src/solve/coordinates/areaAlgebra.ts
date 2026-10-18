/** Semantic polygon algebra identities, independent of symbols and presentation grouping. */
import { stableKey } from '../claim/identity';
import type { CheckedCoordinateProof, CoordinateBinding, CoordinateCandidate } from './types';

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
  if (candidate.recipe === 'box-parallelogram' || candidate.recipe === 'polygon-vector-area') return candidate.recipe;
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
