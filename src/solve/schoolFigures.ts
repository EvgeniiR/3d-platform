import { tr } from '../i18n/messages';
import { sixEdgeTetrahedronFaces, solidSurfaceSolution } from './solidSchool';
import { FIGURE_TARGET, type Solution, type TaskKind, isPolyhedronId, type SolveInput } from './types';
import { SchoolProof } from './schoolProof';
import { GENERAL_PROOF_TEMPLATES } from './schoolProofState';
import { SchoolProofError } from './schoolProofError';
import { otherMethodsTail } from './methodSupport';
import { type SchoolMethod } from './schoolChoose';

import { isSixEdgeTetrahedron, sixEdgeAnswers, sixEdgeRefusal, sixEdgeTetrahedronSolution, sixEdgeWholeVolume } from './sixEdgeTetrahedron';
import { pointBodyContext, pointBodyKind, pointBodySurface, pointBodyVolume } from './pointBodySchool';
import { similarityBodySolution } from './similarityBodySchool';
import { trapezoidPrismSchoolSolution } from './trapezoidPrismSchool';
/**
 * What is decided about the figure before a proof is built: the figures that have an argument of
 * their own (a polyhedron on chosen points, a trapezoid prism, a tetrahedron given by its six edges,
 * the bodies of stage 4) and the refusals that name a limit of the figure instead of letting the
 * proof's constructor say that it has no cube in it. What the kind and the method cannot answer at
 * all is refused earlier, once (`methodScope.ts`). The list is in the order the checks are made; an
 * entry either refuses, returns the solution with the proof it was argued on, or passes (`null`).
 */

/** A solution and the proof it was argued on, for the finishing of its steps; `null` when the argument has no proof. */
export interface Handled {
  solution: Solution;
  proof: SchoolProof | null;
}
export type FigureHandler = (kind: TaskKind, input: SolveInput, method: SchoolMethod) => Handled | null;

/** The kind, the volume or the surface of the polyhedron on points `id`, argued on its figure. */
function pointBodySolution(kind: 'polyhedron-kind' | 'solid-volume' | 'solid-surface-area', input: SolveInput, id: string): Handled {
  const found = input.polyhedra?.find((candidate) => candidate.id === id);
  if (!found) throw new SchoolProofError(tr('Выбранный многогранник больше не существует'));
  if (found.error !== null) throw new SchoolProofError(found.error);
  const proof = new SchoolProof(input.scene, input.allPoints, new Set(found.refs), input.planeNames);
  const context = pointBodyContext(proof, input);
  if (kind === 'polyhedron-kind') return { solution: pointBodyKind(context, input, found), proof };
  return { solution: kind === 'solid-volume' ? pointBodyVolume(context, input, found) : pointBodySurface(context, input, found), proof };
}

const polyhedronOnPoints: FigureHandler = (kind, input, method) => {
  /*
   * A polyhedron on chosen points is argued on the figure its points are built on
   * (`pointBodySchool.ts`): the hull is stated, the edges are segments, parts and midlines of
   * the figure. The figure's own kind is its definition, so its kind has nothing to prove and is
   * refused before anything is built.
   */
  if (kind === 'polyhedron-kind' || kind === 'solid-volume' || kind === 'solid-surface-area') {
    const target = input.targets?.[kind];
    const onPoints = target !== undefined && isPolyhedronId(target);
    if (kind === 'polyhedron-kind' && !onPoints)
      throw new SchoolProofError(
        tr(
          'Геометрический метод определяет вид многогранника, построенного на выбранных точках фигуры. Вид самой фигуры задан её построением, он назван в её определении, и доказывать его нечего. ',
        ) + otherMethodsTail(kind, method),
      );
    if (onPoints) return pointBodySolution(kind, input, target);
  }
  return null;
};

const trapezoidPrism: FigureHandler = (kind, input, method) => {
  // This bounded family proof supplies no regular-polygon facts to other tasks.
  if (
    method === 'synthetic' &&
    (kind === 'solid-volume' || kind === 'solid-surface-area' || kind === 'angle-line-plane') &&
    input.scene?.template?.id === 'trapezoid-prism'
  ) {
    return { solution: trapezoidPrismSchoolSolution(kind, input), proof: null };
  }
  return null;
};

const sixEdgeTetrahedron: FigureHandler = (kind, input, method) => {
  // A tetrahedron given by its six edges: the height from a vertex is found from the edges (`sixEdgeTetrahedron.ts`).
  // The dihedral angle and the distance between opposite edges need this height and one more construction each: refused by name, not as a figure without properties.
  if (isSixEdgeTetrahedron(input) && (kind === 'dihedral-edge' || kind === 'angle-planes' || kind === 'distance-skew-lines'))
    throw sixEdgeRefusal(kind, method);
  if (sixEdgeAnswers(kind, input, method)) {
    const built = sixEdgeTetrahedronSolution(kind, input, method);
    return { solution: built.solution, proof: built.proof };
  }
  return null;
};

const similarityBodies: FigureHandler = (kind, input) => {
  /*
   * The stage-4 bodies have no school argument in general (D-091); three bounded similarity
   * patterns and the volume of a prism or a pyramid from the base area and the height are
   * answered on them (`similarityBodySchool.ts`), the rest keeps its refusal.
   */
  if (
    (kind === 'triangle-area' ||
      kind === 'tetrahedron-volume' ||
      (kind === 'solid-volume' &&
        ['parallelepiped', 'general-prism', 'general-triangular-pyramid', 'parallelogram-pyramid'].includes(
          input.scene?.template?.id ?? '',
        ))) &&
    input.scene?.template &&
    (GENERAL_PROOF_TEMPLATES as readonly string[]).includes(input.scene.template.id)
  ) {
    const built = similarityBodySolution(kind, input, isSixEdgeTetrahedron(input) ? (proof) => sixEdgeWholeVolume(proof) : undefined);
    return { solution: built.solution, proof: built.proof };
  }
  return null;
};

const sixEdgeSurface: FigureHandler = (kind, input) => {
  if (
    kind === 'solid-surface-area' &&
    input.scene?.template?.id === 'general-tetrahedron' &&
    input.scene.template.params.baseMode === 'six-edges' &&
    (input.targets?.[kind] ?? FIGURE_TARGET) === FIGURE_TARGET
  ) {
    const proof = new SchoolProof(input.scene, input.allPoints, undefined, input.planeNames, true);
    return { solution: solidSurfaceSolution(proof, input, sixEdgeTetrahedronFaces(proof)), proof };
  }
  return null;
};

export const FIGURE_HANDLERS: readonly FigureHandler[] = [
  polyhedronOnPoints,
  trapezoidPrism,
  sixEdgeTetrahedron,
  similarityBodies,
  sixEdgeSurface,
];
