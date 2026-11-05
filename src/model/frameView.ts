import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { isCoordinatePlaneForm } from './planeRef';
import { withoutPoint } from './sceneObjects';
import { SPACE_TARGET, type PointDef, type Scene } from './types';

/**
 * What the solver sees of a scene that uses the coordinate frame (D-102, D-069).
 *
 * The solvers have not learned a projection onto an axis or a coordinate plane, a point on an axis
 * or the origin as a construction, and they read every definition they receive. So they never
 * receive one: a point whose definition names an axis or a frame plane is left out together with
 * everything built on it (`withoutPoint`: the segments, sections, bodies and points that hang on
 * it), and each point left out maps to the sentence a task that names it is refused with. The
 * origin is rewritten to the point (0; 0; 0) it is by definition, which loses nothing: the solver
 * has no use for the assertion «this is O», only for the position.
 */
export interface SolverFrameView {
  scene: Scene;
  /** For every point left out, why a task naming it is not solved. */
  excluded: ReadonlyMap<string, string>;
}

/** The definition names the frame itself: an axis, or a coordinate plane or a plane perpendicular to an axis. */
export function usesFrame(def: PointDef): boolean {
  switch (def.kind) {
    case 'on-plane':
    case 'translate':
      return true;
    case 'cross-plane':
      return def.form === 'perpendicular-line' || isCoordinatePlaneForm(def.form);
    case 'reflect-plane':
    case 'normal-offset':
      return def.form === 'perpendicular-line';
    case 'on-line':
    case 'foot-line':
      return def.axis !== undefined;
    case 'foot-plane':
      return isCoordinatePlaneForm(def.form) || def.form === 'perpendicular-line';
    default:
      return false;
  }
}

export function solverFrameView(scene: Scene): SolverFrameView {
  const seeds = scene.points.filter((point) => usesFrame(point.def));
  const origins = scene.points.some((point) => point.def.kind === 'origin');
  const planes = scene.sections.some((section) => section.target === SPACE_TARGET);
  if (seeds.length === 0 && !origins && !planes) return { scene, excluded: new Map() };

  // A plane in space cuts nothing, so no solver has a use for it; a task names planes by their points (D-103).
  let view = planes ? { ...scene, sections: scene.sections.filter((section) => section.target !== SPACE_TARGET) } : scene;
  for (const seed of seeds) view = withoutPoint(view, seed.id);
  const kept = new Set(view.points.map((point) => point.id));
  const excluded = new Map<string, string>();
  for (const point of scene.points) {
    if (!kept.has(point.id)) {
      excluded.set(
        point.id,
        tr('Точка {{0}} построена от координатных осей или плоскостей; решения задач с такими построениями пока нет', [
          displayName(point.name),
        ]),
      );
    }
  }
  if (origins) {
    view = {
      ...view,
      points: view.points.map((point) =>
        point.def.kind === 'origin' ? { ...point, def: { kind: 'coords', x: '0', y: '0', z: '0' } } : point,
      ),
    };
  }
  return { scene: view, excluded };
}
