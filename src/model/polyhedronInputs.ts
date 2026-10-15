import { tr } from '../i18n/messages';
/**
 * The polyhedra of a scene as the solver reads them (`SolveInput.polyhedra`).
 *
 * One helper for every place that builds a solve input — the application, the library corpus
 * and the variants of a task — so none of them carries a reading of its own of what a
 * polyhedron on points hands to the solver.
 */

import type { V3 } from '../math/vec3';
import { pointName } from './sceneNames';
import { describePolyhedron } from './sceneWording';
import type { ResolvedPolyhedron } from './polyhedra';
import type { Scene } from './types';

export interface PolyhedronSolveInput {
  id: string;
  /** “polyhedron MNKPQR”. */
  label: string;
  /** «MNKPQR»: the points in the order the teacher chose them. */
  name: string;
  /** The ids of those points, in the same order: the order the object's vertices are read in. */
  refs: string[];
  /** The faces of the hull, outward; empty when the object cannot be built. */
  faces: V3[][];
  /** Why it cannot be built (D-069); null when it can. */
  error: string | null;
}

export function polyhedronSolveInputs(scene: Scene, resolved: readonly ResolvedPolyhedron[]): PolyhedronSolveInput[] {
  return scene.polyhedra.map((polyhedron) => {
    const found = resolved.find((candidate) => candidate.id === polyhedron.id);
    return {
      id: polyhedron.id,
      label: describePolyhedron(scene, polyhedron),
      name: polyhedron.refs.map((ref) => pointName(scene, ref)).join(''),
      refs: [...polyhedron.refs],
      faces: found && found.error === null ? found.faces.map((face) => [...face.positions]) : [],
      error: found ? found.error : tr('Многогранник не удалось построить'),
    };
  });
}
