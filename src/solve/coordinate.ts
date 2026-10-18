import { solveAffineVectorDemand } from './affineVectorSolvers';
import { solveAngleLinePlane, solveAngleLines, solveAnglePlanes, solveDihedralEdge } from './coordinateAngles';
import { solveDistancePointLine, solveDistancePointPlane, solveDistanceSkewLines } from './coordinateDistances';
import { solveLinesPosition, solveSegmentLength, solveSegmentRatio } from './coordinateLengths';
import { solvePlaneEquation, solveTetrahedronVolume, solveTriangleArea } from './coordinateMeasures';
import { solveConstructParallelSections, solveConstructSection, solveSection, solveSectionKind } from './coordinateSections';
import { solvePolyhedronKind, solveSolidMeasure } from './coordinateSolids';
import { solveVolumeRatio } from './coordinateVolumeRatio';
import { solveConstructionCoordinate } from './constructionTasks';
import { solveProof } from './proofSolvers';
import { solveSegmentPlane } from './segmentPlaneCoordinates';
import type { SolveInput, SolveOutcome, TaskKind, PerpendicularTaskKind } from './types';
import { scopeRefusal } from './methodScope';
import { wordRefusal } from './methodSupport';

type CoordinateSolver = (input: SolveInput) => SolveOutcome;

/**
 * Solvers of the tasks by the coordinate-vector method, one per task kind.
 *
 * Each solver returns not only the answer but the whole chain of derivations, from the coordinates of
 * the points to the simplification of the roots, and the cues that are highlighted in the scene at the
 * corresponding step. A step's `id` is stable: one and the same mathematical step in a task of one kind
 * always gets one id, and a step that replaces it in another branch gets a different one (it is another
 * step, not the same one in a new form). Equal ids in different kinds of task do not interfere: steps are
 * matched only within one solution.
 */
const COORDINATE_SOLVERS: { [Kind in TaskKind]: CoordinateSolver } = {
  'angle-lines': solveAngleLines,
  'angle-line-plane': solveAngleLinePlane,
  'angle-planes': solveAnglePlanes,
  'dihedral-edge': solveDihedralEdge,
  'distance-point-plane': solveDistancePointPlane,
  'distance-point-line': solveDistancePointLine,
  'distance-skew-lines': solveDistanceSkewLines,
  'segment-length': solveSegmentLength,
  'segment-ratio': solveSegmentRatio,
  'lines-position': solveLinesPosition,
  'prove-lines-perpendicular': (input) => unsupportedCoordinate('prove-lines-perpendicular', input),
  'prove-line-plane-perpendicular': (input) => unsupportedCoordinate('prove-line-plane-perpendicular', input),
  'prove-planes-perpendicular': (input) => unsupportedCoordinate('prove-planes-perpendicular', input),
  'prove-lines-parallel': (input) => solveProof('prove-lines-parallel', input),
  'prove-line-plane-parallel': (input) => solveProof('prove-line-plane-parallel', input),
  'prove-planes-parallel': (input) => solveProof('prove-planes-parallel', input),
  'prove-lines-skew': (input) => solveProof('prove-lines-skew', input),
  'prove-segments-concurrent': (input) => solveProof('prove-segments-concurrent', input),
  'segment-plane-ratio': (input) => solveSegmentPlane(input, 'segment-plane-ratio'),
  'segment-plane-length': (input) => solveSegmentPlane(input, 'segment-plane-length'),
  'plane-equation': solvePlaneEquation,
  'triangle-area': solveTriangleArea,
  'tetrahedron-volume': solveTetrahedronVolume,
  'volume-ratio': solveVolumeRatio,
  'solid-volume': (input) => solveSolidMeasure(input, 'volume'),
  'solid-surface-area': (input) => solveSolidMeasure(input, 'surface'),
  'polyhedron-kind': solvePolyhedronKind,
  section: solveSection,
  'section-kind': solveSectionKind,
  'construct-section': solveConstructSection,
  'construct-parallel-sections': solveConstructParallelSections,
  'construct-parallel-line': (input) => solveConstructionCoordinate('construct-parallel-line', input),
  'construct-projection': (input) => solveConstructionCoordinate('construct-projection', input),
};

export function solveCoordinate(kind: TaskKind, input: SolveInput): SolveOutcome {
  return solveAffineVectorDemand(kind, input) ?? COORDINATE_SOLVERS[kind](input);
}

/** Perpendicularity proofs have no coordinate argument; the entry refuses and names the geometric one (D-091). */
function unsupportedCoordinate(kind: PerpendicularTaskKind, input: SolveInput): SolveOutcome {
  const error = scopeRefusal(kind, { ...input, method: 'coordinate' });
  if (error === null) throw new Error('Missing unsupported coordinate method refusal');
  return { ok: false, error: wordRefusal(error, null) };
}
