import { stepCuesOf } from './cues';
import type { RevealStage } from '../../solve/steps';
/**
 * What the orthographic drawing stands on and how it is built: the saved base, the plane of a
 * solution step that temporarily replaces it, the projection itself, its exact labels and the
 * list of bases the teacher chooses from. Pure builders over the render model.
 */

import { dimensionalPlain, hasLabel, type MeasureScale } from '../../math/dimension';
import { displayName } from '../../math/format';
import { isFigureless } from '../../geometry/extent';
import {
  baseExists,
  defaultBase,
  isTrueShapeBase,
  project,
  sameProjectionBase,
  type DirectionBase,
  type DrawingBase,
  type ProjectionBase,
} from '../../geometry/project';
import type { Plane } from '../../geometry/section';
import {
  axisDirection,
  COORDINATE_PLANES,
  coordinatePlaneLabel,
  planeAxes,
  planeNormalAxis,
  type CoordinatePlane,
} from '../../model/coordinateFrame';
import { coordinatePlaneOf } from '../../model/planeRef';
import { sectionPlaneRef } from '../../model/sceneObjects';
import { capabilityError, type FigureGeometry } from '../../model/figure';
import type { ResolvedSection } from '../../model/sections';
import { radSign } from '../../math/rad';
import { v3int, vApprox, vNeg, type V3 } from '../../math/vec3';
import type { AxisOfSpace } from '../../geometry/drawnAxes';
import { projectionLabels } from '../../model/projection';
import { faceRefsForDisplay } from '../../model/sceneNames';
import type { ResolvedScene, Scene, SceneSection } from '../../model/types';
import { stepPlaneLabel } from '../../solve/stepViews';
import { tr } from '../../i18n/messages';
import type { Cue, Solution, StepView } from '../../solve/types';
// The one import line of the render types; it moves with them (`scene/renderFigure.ts`).
import type { RenderFigure } from '../../scene/renderFigure';
import type { TrueShapeSubject } from './trueShape';

/**
 * The key of a step's plane in the list of bases. It is never parsed back into a base: the
 * entry is the one already standing, and choosing it changes nothing.
 */
export const STEP_PLANE_KEY = 'step:';

/** A step whose plane the drawing stands on, with its place in the list of steps. */
export interface StepPlane {
  number: number;
  cues: readonly Cue[];
  view: Extract<StepView, { trueShape: true }>;
}

/** One row of the list of bases. */
export interface BaseOption {
  value: string;
  label: string;
  group: string;
}

/** A round body as the base list names it. */
export interface BaseBody {
  id: string;
  kind: string;
  label: string;
}

/** The base of the offset drawing as a string for the choice list and back. */
export function parseBaseKey(value: string): ProjectionBase | null {
  if (value.startsWith('v:')) return { kind: 'vertex', id: value.slice(2) };
  if (value.startsWith('f:')) return { kind: 'face', ids: value.slice(2).split(',') };
  if (value.startsWith('ba:')) return { kind: 'body-axis', id: value.slice(3) };
  if (value.startsWith('bs:')) return { kind: 'body-side', id: value.slice(3) };
  if (value.startsWith('c:')) {
    const plane = COORDINATE_PLANES.find((candidate) => candidate === value.slice(2));
    return plane ? { kind: 'coordinate-plane', plane } : null;
  }
  if (value.startsWith('p:')) return { kind: 'plane', id: value.slice(2) };
  const split = value.indexOf(':');
  const kind = value.slice(0, split);
  if ((kind === 'section' || kind === 'polygon' || kind === 'mark') && split < value.length - 1) {
    return { kind, id: value.slice(split + 1) };
  }
  return null;
}

/**
 * The base survives an edit of the figure while it still has what the drawing was built
 * relative to; if it is gone — the first face is taken, so that the panel does not go empty.
 * A coordinate plane is always there (the frame belongs to every scene, D-102); a plane of space
 * is there while it is drawn. A scene with no figure opens on Oxy.
 */
export function standingProjectionBase(
  figure: RenderFigure,
  chosen: ProjectionBase | null,
  subject?: TrueShapeSubject | null,
): ProjectionBase | null {
  if (chosen?.kind === 'coordinate-plane') return chosen;
  if (isTrueShapeBase(chosen)) {
    if (subject) return subject.base;
  } else if (chosen?.kind === 'plane') {
    const id = chosen.id;
    if (figure.sections.some((section) => section.window && section.id === id)) return chosen;
  } else if (chosen && baseExists(figure, chosen)) {
    return chosen;
  }
  return defaultBase(figure) ?? (isFigureless(figure.points, figure.bodies.length) ? { kind: 'coordinate-plane', plane: 'xy' } : null);
}

/**
 * The exact look onto a plane: across it, from above when the plane is not vertical, otherwise
 * from the side of positive x, and from negative y for a plane x = const. So Oxy shows x to the
 * right and y up, Oyz shows y to the right and z up, Ozx shows x to the right and z up, and a plane
 * that contains Oz keeps z up (D-083).
 */
function lookAcross(normal: V3): V3 {
  if (radSign(normal.z) !== 0) return radSign(normal.z) > 0 ? vNeg(normal) : normal;
  if (radSign(normal.x) !== 0) return radSign(normal.x) > 0 ? vNeg(normal) : normal;
  return radSign(normal.y) < 0 ? vNeg(normal) : normal;
}

function lookOnto(plane: Plane): DirectionBase {
  return { kind: 'direction', direction: lookAcross(plane.normal), through: plane.point };
}

/**
 * What the layout is built relative to for a saved base: a base of the figure as it is, a plane
 * of space as the exact look onto it (the same kind a solution step's plane has). Null when the
 * plane no longer has a window.
 */
export function layoutBaseOf(
  base: ProjectionBase | null,
  sections: readonly ResolvedSection[],
  subject?: TrueShapeSubject | null,
): DrawingBase | null {
  if (!base) return null;
  if (isTrueShapeBase(base)) return subject ? lookOnto(subject.plane) : null;
  if (base.kind === 'coordinate-plane') {
    return lookOnto({ point: v3int(0, 0, 0), normal: axisDirection(planeNormalAxis(base.plane)) });
  }
  if (base.kind === 'plane') {
    const geometry = sections.find((section) => section.id === base.id)?.geometry;
    return geometry?.kind === 'window' ? lookOnto(geometry.plane) : null;
  }
  return base;
}

/**
 * The coordinate plane the saved base stands on: a coordinate plane itself, or the window of a plane
 * of space that is one. Null for a face, a vertex, a round body or any other plane: only a coordinate
 * plane has axes to draw.
 */
export function standingCoordinatePlane(base: ProjectionBase | null, sections: readonly SceneSection[]): CoordinatePlane | null {
  if (base?.kind === 'coordinate-plane') return base.plane;
  if (base?.kind !== 'plane') return null;
  const section = sections.find((candidate) => candidate.id === base.id);
  return section ? coordinatePlaneOf(sectionPlaneRef(section)) : null;
}

/** The two axes lying in a coordinate plane, to be drawn on the drawing that stands on it. */
export function axesOfCoordinatePlane(plane: CoordinatePlane): AxisOfSpace[] {
  return planeAxes(plane).map((axis) => ({ name: axis, direction: vApprox(axisDirection(axis)) }));
}

/**
 * «Вынести на плоскость»: the step whose plane the drawing stands on, while it is a step
 * on screen with a plane of its own. Its view is read from the solution as it is now, so
 * a followed answer carries the drawing along with the moving point.
 */
export function stepPlaneOf(solution: Solution, stepPlaneId: string, revealed: number, stage: RevealStage = 'full'): StepPlane | null {
  const index = solution.steps.findIndex((step) => step.id === stepPlaneId);
  const view = index >= 0 && index < revealed ? solution.steps[index].view : undefined;
  return view?.trueShape ? { number: index + 1, view, cues: stepCuesOf(solution, index, revealed, stage) } : null;
}

/** What the drawing is built relative to: the step's plane, or the base the lesson keeps. */
export function drawingBaseOf(stepPlane: StepPlane | null, projectionBase: DrawingBase | null): DrawingBase | null {
  return stepPlane
    ? {
        kind: 'direction',
        direction: stepPlane.view.direction,
        ...(stepPlane.view.up ? { up: stepPlane.view.up } : {}),
        through: stepPlane.view.plane.through,
      }
    : projectionBase;
}

export function buildProjection(figure: RenderFigure, geometry: FigureGeometry, drawingBase: DrawingBase | null) {
  const built = project(figure, drawingBase ?? { kind: 'face', ids: [] });
  // Same as for the net: for a scene with a single round body the reason is different, and
  // `project` names it itself.
  // A scene with no polyhedron is drawn from what it holds: a round body, or points, lines and planes.
  if (geometry.faces.length === 0 && (figure.bodies.length > 0 || isFigureless(figure.points, 0))) return built;
  const blocked = capabilityError(geometry.analysis, 'projection');
  return blocked ? { ...built, warning: blocked } : built;
}

/**
 * What can be labelled on the drawing is decided by exact arithmetic: a projection shortens
 * lengths and angles, and labelling the shortened one with the true value would be a lie.
 */
export function buildProjectionText(geometry: FigureGeometry, drawingBase: DrawingBase | null, scale: MeasureScale) {
  const labels = drawingBase ? projectionLabels(geometry, drawingBase) : null;
  if (!labels || !hasLabel(scale)) return labels;
  return {
    ...labels,
    heightOf(id: string) {
      const value = labels.heightOf(id);
      return value === null ? null : dimensionalPlain(value, 1, scale);
    },
  };
}

/** The list of bases: a step's plane, the faces, the vertices and the views of round bodies. */
export function buildBaseOptions(input: {
  figure: RenderFigure;
  scene: Scene;
  resolved: ResolvedScene;
  bodies: readonly BaseBody[];
  stepPlane: StepPlane | null;
  stepPlaneId: string | null;
  /** The saved base the drawing stands on: a coordinate plane in use stays in the list. */
  projectionBase: ProjectionBase | null;
  trueShapes?: readonly TrueShapeSubject[];
  /** Whether the axes are drawn: the coordinate planes are rows only where the frame is there to see. */
  axes: boolean;
}): BaseOption[] {
  const { figure, scene, resolved, bodies, stepPlane, stepPlaneId } = input;
  // The frame is there to see where the axes are drawn, and in a scene without a figure, which opens on Oxy.
  const frameShown = input.axes || isFigureless(figure.points, figure.bodies.length) || input.projectionBase?.kind === 'coordinate-plane';
  const nameOf = (id: string) => displayName(resolved.byId.get(id)?.name ?? '?');
  const frameRow = (sectionId: string): CoordinatePlane | null => {
    const section = scene.sections.find((candidate) => candidate.id === sectionId);
    return section ? coordinatePlaneOf(sectionPlaneRef(section)) : null;
  };
  const built = new Set(figure.sections.flatMap((section) => (section.window ? [frameRow(section.id)] : [])));
  return [
    // A step's plane stands in the list as the current entry while the drawing is on it;
    // choosing any other entry — the saved one included — returns to the lesson's bases.
    // It is named by the plane's short name, so the entry fits the list whole.
    ...(stepPlane && stepPlaneId
      ? [
          {
            value: `${STEP_PLANE_KEY}${stepPlaneId}`,
            label: stepPlaneLabel(stepPlane.number, stepPlane.view.plane),
            group: tr('Решение'),
          },
        ]
      : []),
    ...(input.trueShapes ?? []).map(({ base, label }) => ({
      value: `${base.kind}:${base.id}`,
      label,
      group: tr('Истинная величина'),
    })),
    // A face is called in the list by the same name as in the inspector, in the catalogue and
    // in the menu title: its vertex order is one for the whole platform, otherwise «Грань ABCD»
    // («Face ABCD») would have to be looked for in the list under the name «DCBA».
    ...figure.faces.map((face) => {
      const refs = faceRefsForDisplay(scene, face.ids);
      return { value: `f:${refs.join(',')}`, label: refs.map(nameOf).join(''), group: tr('Грани') };
    }),
    ...figure.points
      .filter((point) => point.role === 'vertex')
      .map((point) => ({ value: `v:${point.id}`, label: displayName(point.name), group: tr('Вершины') })),
    ...COORDINATE_PLANES.filter((plane) => frameShown || built.has(plane)).map((plane) => ({
      value: `c:${plane}`,
      label: coordinatePlaneLabel(plane),
      group: tr('Координатные плоскости'),
    })),
    // A coordinate plane built in the scene is the row above, not a plane of its own.
    ...figure.sections
      .filter((section) => section.window && !frameRow(section.id))
      .map((section) => ({ value: `p:${section.id}`, label: section.label ?? '?', group: tr('Плоскости') })),
    ...bodies.flatMap((body) =>
      body.kind === 'sphere'
        ? [{ value: `bs:${body.id}`, label: tr('{{0}}: вид шара', [body.label]), group: tr('Круглые тела') }]
        : [
            { value: `bs:${body.id}`, label: tr('{{0}}: перпендикулярно оси', [body.label]), group: tr('Круглые тела') },
            { value: `ba:${body.id}`, label: tr('{{0}}: вдоль оси', [body.label]), group: tr('Круглые тела') },
          ],
    ),
  ];
}

/**
 * Which list row counts as chosen. The base comes both from the document and from the face
 * menu, and the vertex order in it may be anything — the face does not change from that. So
 * the row is looked up by the base itself, not by a match of keys. A step's plane is its
 * own entry.
 */
export function chosenBaseKey(
  options: readonly BaseOption[],
  projectionBase: ProjectionBase | null,
  stepPlane: StepPlane | null,
  stepPlaneId: string | null,
): string {
  if (stepPlane && stepPlaneId) return `${STEP_PLANE_KEY}${stepPlaneId}`;
  if (!projectionBase) return '';
  const match = options.find((option) => {
    const base = parseBaseKey(option.value);
    return base !== null && sameProjectionBase(base, projectionBase);
  });
  return match?.value ?? '';
}
