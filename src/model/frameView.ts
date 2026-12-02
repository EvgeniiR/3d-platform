import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { isSolverBlindForm } from './planeRef';
import { definitionCircleId } from './definitions';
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
 *
 * The constructions of `usesUnreadConstruction` are left out the same way: exact points the solvers have no
 * reading for, each refused with a sentence that says what it is.
 */
export interface SolverFrameView {
  scene: Scene;
  /** For every point left out, why a task naming it is not solved. */
  excluded: ReadonlyMap<string, string>;
}

/** The definition names what no solver has learned: an axis, a coordinate plane, a plane perpendicular to an axis or a line, a tangent plane. */
export function usesFrame(def: PointDef): boolean {
  switch (def.kind) {
    case 'on-plane':
    case 'translate':
      return true;
    case 'tetrahedron-box':
      // A completed parallelepiped is an exact construction the solvers have not learned: it stays out of their sight.
      return true;
    case 'cross-axis-plane':
    case 'cross-planes':
      return true;
    case 'cross-plane':
      return def.form === 'perpendicular-line' || isSolverBlindForm(def.form);
    case 'reflect-plane':
    case 'normal-offset':
      return def.form === 'perpendicular-line';
    case 'on-line':
    case 'foot-line':
      return def.axis !== undefined;
    case 'foot-plane':
      return isSolverBlindForm(def.form) || def.form === 'perpendicular-line';
    default:
      return false;
  }
}

/** Exact constructions with no solver reading. */
export function usesUnreadConstruction(def: PointDef): boolean {
  return (
    def.kind === 'ray-length' ||
    def.kind === 'sss-point' ||
    def.kind === 'triangle-point' ||
    def.kind === 'bisector-foot' ||
    def.kind === 'common-perpendicular' ||
    def.kind === 'dihedral-arm' ||
    def.kind === 'surface-route-crossing' ||
    def.kind === 'cross-sphere' ||
    def.kind === 'homothety' ||
    (def.kind === 'cross-plane' && def.b !== undefined && def.bounds !== undefined)
  );
}

/**
 * The scene without what no solver reads: a teacher's marks and own solution (D-104) and auxiliary polygons. It returns the scene itself when it holds none. The proof identities serialize the scene with sorted keys, and one more key reorders ties in the
 * search, so a scene with such a field could solve differently. The solvers never see these fields.
 */
function withoutAnnotations(scene: Scene): Scene {
  if (scene.marks === undefined && scene.teacherSolution === undefined && scene.polygons === undefined) return scene;
  const { marks: _marks, teacherSolution: _teacherSolution, polygons: _polygons, ...rest } = scene;
  return rest;
}

const BOX_CONSTRUCTION = (name: string): string =>
  tr(
    'Точка {{0}} построена от вершины параллелепипеда, до которого достроен тетраэдр; площадка пока не решает задачи с такими построениями',
    [name],
  );

export function solverFrameView(source: Scene): SolverFrameView {
  const scene = withoutAnnotations(source);
  const unsupportedCircles = new Set(
    scene.circles.filter((circle) => circle.kind === 'three-point' || circle.kind === 'center-radius').map((circle) => circle.id),
  );
  const sectionIds = new Set(scene.sections.map((section) => section.id));
  const usesNewCircle = (def: PointDef): boolean => {
    const id = definitionCircleId(def);
    return id !== null && (unsupportedCircles.has(id) || sectionIds.has(id));
  };
  const seeds = scene.points.filter((point) => usesFrame(point.def) || usesUnreadConstruction(point.def) || usesNewCircle(point.def));
  const origins = scene.points.some((point) => point.def.kind === 'origin');
  const planes = scene.sections.some((section) => section.target === SPACE_TARGET);
  if (seeds.length === 0 && !origins && !planes && unsupportedCircles.size === 0) return { scene, excluded: new Map() };

  // A plane in space cuts nothing, so no solver has a use for it; a task names planes by their points (D-103).
  let view = planes ? { ...scene, sections: scene.sections.filter((section) => section.target !== SPACE_TARGET) } : scene;
  const excluded = new Map<string, string>();
  for (const seed of seeds) {
    const before = new Set(view.points.map((point) => point.id));
    view = withoutPoint(view, seed.id);
    const kept = new Set(view.points.map((point) => point.id));
    // The first seed to take a point out says why; its dependants share the sentence.
    for (const id of before) {
      if (kept.has(id) || excluded.has(id)) continue;
      const name = displayName(scene.points.find((point) => point.id === id)?.name ?? '?');
      const reason = usesNewCircle(seed.def) ? CIRCLE_CONSTRUCTION(name) : pointConstructionRefusal(seed.def, name);
      excluded.set(id, reason);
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
  if (unsupportedCircles.size > 0) {
    view = { ...view, circles: view.circles.filter((circle) => !unsupportedCircles.has(circle.id)) };
  }
  return { scene: view, excluded };
}

function pointConstructionRefusal(def: PointDef, name: string): string {
  if (equationDependent(def)) return EQUATION_CONSTRUCTION(name);
  switch (def.kind) {
    case 'tetrahedron-box':
      return BOX_CONSTRUCTION(name);
    case 'cross-sphere':
      return SPHERE_INTERSECTION_CONSTRUCTION(name);
    case 'cross-plane':
      if (def.b !== undefined && def.bounds !== undefined) return FACE_TRACE_CONSTRUCTION(name);
      break;
    case 'dihedral-arm':
      return tr('Точка {{0}} зависит от построения линейного угла. Площадка пока не решает задачи с такими построениями.', [name]);
    case 'ray-length':
    case 'sss-point':
      return LENGTH_CONSTRUCTION(name);
    case 'surface-route-crossing':
      return tr('Точка {{0}} зависит от маршрута по поверхности, который пока не поддерживается в автоматических решениях', [name]);
    case 'homothety':
      return tr('Точка {{0}} построена гомотетией. Автоматическое решение с таким построением пока недоступно.', [name]);
  }
  return usesUnreadConstruction(def) ? UNREAD_CONSTRUCTION(name) : FRAME_CONSTRUCTION(name);
}

function equationDependent(def: PointDef): boolean {
  switch (def.kind) {
    case 'on-plane':
    case 'cross-plane':
    case 'foot-plane':
      return def.form === 'equation';
    case 'cross-axis-plane':
      return def.plane.form === 'equation';
    case 'cross-planes':
      return def.planes.some((plane) => plane.form === 'equation');
    default:
      return false;
  }
}

const EQUATION_CONSTRUCTION = (name: string): string =>
  tr('Точка {{0}} построена от плоскости, заданной уравнением; площадка пока не решает задачи с такими построениями', [name]);

const FRAME_CONSTRUCTION = (name: string): string =>
  tr('Точка {{0}} построена от координатных осей или плоскостей; площадка пока не решает задачи с такими построениями', [name]);

const FACE_TRACE_CONSTRUCTION = (name: string): string =>
  tr('Точка {{0}} зависит от пересечения плоскости с гранью. Автоматическое решение с таким построением пока недоступно.', [name]);

const UNREAD_CONSTRUCTION = (name: string): string =>
  tr(
    'Точка {{0}} зависит от центра треугольника, основания биссектрисы или общего перпендикуляра; площадка пока не решает задачи с такими построениями',
    [name],
  );

const SPHERE_INTERSECTION_CONSTRUCTION = (name: string): string =>
  tr('Точка {{0}} зависит от пересечения прямой со сферой; площадка пока не решает задачи с такими построениями', [name]);

const LENGTH_CONSTRUCTION = (name: string): string =>
  tr('Точка {{0}} зависит от построения по длинам; площадка пока не решает задачи с такими построениями', [name]);

const CIRCLE_CONSTRUCTION = (name: string): string =>
  tr('Точка {{0}} построена на вспомогательной окружности или окружности сечения. Для неё доступны измерения на чертеже.', [name]);
