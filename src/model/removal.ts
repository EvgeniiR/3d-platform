/**
 * What an action takes out of the scene, found by comparing the scene before and after it.
 *
 * Every question of the form «what will disappear with this» — the confirmation before a
 * deletion, the line under the drawing after it, the question before the figure is replaced —
 * is answered from here, by the same comparison of the same two scenes, so that what the
 * dialog promises is by construction what the toast reports and what the reducer did
 * (D-047, D-072). The reducer's own code decides *what* goes; this module only reads the
 * difference, and so it cannot fall behind a new kind of dependant.
 */
import { scenePolygons } from './polygons';
import { sceneMarks } from './markDefinition';
import type { Scene, SceneBody, SceneCircle, SceneMark, ScenePoint, ScenePolyhedron, ScenePolygon, SceneSection, Segment } from './types';

/** The objects of `before` that `after` no longer holds, apart from the ones the action named itself. */
export interface SceneRemoval {
  points: ScenePoint[];
  segments: Segment[];
  circles: SceneCircle[];
  polyhedra: ScenePolyhedron[];
  polygons: ScenePolygon[];
  sections: SceneSection[];
  bodies: SceneBody[];
  marks: SceneMark[];
}

export interface RemovalOptions {
  /** The objects the action was asked to remove: they are the target, not what goes «with it». */
  targets?: Iterable<string>;
  /**
   * The figure's own vertices and solids. Replacing the template replaces them by definition;
   * naming them as a loss would list the cube among the things lost when a cube becomes a prism.
   */
  figure?: { points: ReadonlySet<string>; bodies: ReadonlySet<string> };
}

function gone<T extends { id: string }>(before: readonly T[], after: readonly T[], skip: (id: string) => boolean): T[] {
  const kept = new Set(after.map((item) => item.id));
  return before.filter((item) => !kept.has(item.id) && !skip(item.id));
}

export function sceneRemoval(before: Scene, after: Scene, options: RemovalOptions = {}): SceneRemoval {
  const targets = new Set(options.targets ?? []);
  const own = (id: string) => targets.has(id);
  return {
    points: gone(before.points, after.points, (id) => own(id) || options.figure?.points.has(id) === true),
    segments: gone(before.segments, after.segments, own),
    circles: gone(before.circles, after.circles, own),
    polyhedra: gone(before.polyhedra, after.polyhedra, own),
    polygons: gone(scenePolygons(before), scenePolygons(after), own),
    sections: gone(before.sections, after.sections, own),
    marks: gone(sceneMarks(before), sceneMarks(after), own),
    bodies: gone(before.bodies, after.bodies, (id) => own(id) || options.figure?.bodies.has(id) === true),
  };
}

/** How many objects the removal names. */
export function sceneRemovalCount(removal: SceneRemoval): number {
  return (
    removal.points.length +
    removal.segments.length +
    removal.circles.length +
    removal.polyhedra.length +
    removal.polygons.length +
    removal.sections.length +
    removal.bodies.length +
    removal.marks.length
  );
}
