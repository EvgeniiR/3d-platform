import type { RevealStage } from '../../solve/steps';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MeasureScale } from '../../math/dimension';
import { isTrueShapeBase, project, sameProjectionBase, type ProjectionBase } from '../../geometry/project';
import { tr } from '../../i18n/messages';
import type { FigureGeometry } from '../../model/figure';
import type { ResolvedScene, Scene } from '../../model/types';
import type { RenderFigure } from '../../scene/renderFigure';
import type { ResolvedPolygon } from '../../model/polygons';
import type { ResolvedSection } from '../../model/sections';
import { buildStepFigure, frameStepFigure, stepFigureMeasurements } from './stepFigure';
import type { Solution } from '../../solve/types';
import { hideableRef, type HiddenObjects } from '../visibility';
import { buildTrueShapeFigure, frameTrueShape, trueShapeSubjects } from './trueShape';
import {
  axesOfCoordinatePlane,
  buildBaseOptions,
  buildProjection,
  buildProjectionText,
  chosenBaseKey,
  drawingBaseOf,
  layoutBaseOf,
  standingCoordinatePlane,
  standingProjectionBase,
  stepPlaneOf,
  type BaseBody,
  type StepPlane,
} from './projectionView';

/**
 * The offset drawing: the base it stands on (the lesson's, or a solution step's plane), the
 * projection with its exact labels and the list of bases to choose from.
 */
export function useProjectionModel(input: {
  documentKey: string;
  sections: readonly ResolvedSection[];
  polygons: readonly ResolvedPolygon[];
  figure: RenderFigure;
  geometry: FigureGeometry;
  resolved: ResolvedScene;
  scene: Scene;
  scale: MeasureScale;
  savedBase: ProjectionBase | null;
  bodies: readonly BaseBody[];
  solution: Solution | null;
  stepPlaneId: string | null;
  walkthroughOpen: boolean;
  authoredWalkthrough?: boolean;
  staged?: Pick<HiddenObjects, 'sections' | 'polygons' | 'marks'> | null;
  /** Whether the axes are drawn (`ViewportFlags.axes`). */
  axes: boolean;
  revealed: number;
  revealedStage: RevealStage;
  dragging: boolean;
}) {
  const {
    figure,
    geometry,
    resolved,
    scene,
    scale,
    savedBase,
    bodies,
    solution,
    stepPlaneId,
    walkthroughOpen,
    axes,
    revealed,
    revealedStage,
    dragging,
  } = input;
  const trueShapes = useMemo(
    () => trueShapeSubjects(scene, resolved, input.sections, input.polygons, figure),
    [scene, resolved, input.sections, input.polygons, figure],
  );
  const savedSubject = useMemo(
    () => (isTrueShapeBase(savedBase) ? (trueShapes.find((subject) => sameProjectionBase(subject.base, savedBase)) ?? null) : null),
    [savedBase, trueShapes],
  );
  const projectionBase = useMemo(() => standingProjectionBase(figure, savedBase, savedSubject), [figure, savedBase, savedSubject]);
  const staged = input.staged;
  const stagedBase = Boolean(
    staged &&
    isTrueShapeBase(savedBase) &&
    { section: staged.sections, polygon: staged.polygons, mark: staged.marks }[savedBase.kind].has(savedBase.id) &&
    hideableRef(scene, savedBase),
  );

  // A drag that hides the solution for its duration keeps the plane it started from, instead
  // of flicking to the saved base and back at every frame.
  const lastStepPlane = useRef<StepPlane | null>(null);
  const stepPlane = useMemo(() => {
    if (stepPlaneId === null) return null;
    if (!walkthroughOpen) return null;
    if (!solution) return dragging ? lastStepPlane.current : null;
    return stepPlaneOf(solution, stepPlaneId, revealed, revealedStage);
  }, [solution, stepPlaneId, revealed, revealedStage, dragging, walkthroughOpen]);
  useEffect(() => {
    lastStepPlane.current = stepPlane;
  }, [stepPlane]);

  const [choice, setChoice] = useState({ documentKey: input.documentKey, whole: false });
  const whole = choice.documentKey === input.documentKey && choice.whole;
  const authoredScene = input.authoredWalkthrough ? scene : undefined;
  const subject = useMemo(
    () => (stepPlane ? buildStepFigure(figure, resolved, input.sections, stepPlane, authoredScene) : null),
    [figure, resolved, input.sections, stepPlane, authoredScene],
  );
  const focused = !!subject && !whole;
  const trueShape = stepPlane ? null : savedSubject;
  const authoredFocus = authoredScene !== undefined && stepPlaneId !== null && !whole;
  // A temporary fallback keeps the measurement policy of the drawing the teacher prepared.
  const trueShapePreferences = authoredFocus || (!stepPlane && isTrueShapeBase(savedBase));
  const trueShapeFigure = useMemo(
    () => (trueShape ? buildTrueShapeFigure(figure, scene, resolved, trueShape) : null),
    [figure, scene, resolved, trueShape],
  );
  const projectionFigure = focused ? subject.figure : (trueShapeFigure?.figure ?? figure);
  const drawingBase = useMemo(
    () => drawingBaseOf(stepPlane, layoutBaseOf(projectionBase, input.sections, savedSubject)),
    [projectionBase, stepPlane, input.sections, savedSubject],
  );
  const projection = useMemo(
    () => {
      // The exact witness is already certified in its plane; it needs no polyhedron hull
      // (a circular section of a round body has no hull faces at all).
      if (focused && drawingBase) return frameStepFigure(project(projectionFigure, drawingBase), subject);
      if (trueShape && drawingBase) return frameTrueShape(project(projectionFigure, drawingBase), trueShape);
      return buildProjection(projectionFigure, geometry, drawingBase);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the analysis and the face count are what is read of the geometry
    [projectionFigure, focused, subject, trueShape, drawingBase, geometry.analysis, geometry.faces.length],
  );
  const projectionMeasurements = useMemo(() => (focused ? stepFigureMeasurements(subject, scale) : null), [focused, subject, scale]);
  const projectionText = useMemo(() => buildProjectionText(geometry, drawingBase, scale), [geometry, drawingBase, scale]);
  const baseOptions = useMemo(
    () => buildBaseOptions({ figure, scene, resolved, bodies, stepPlane, stepPlaneId, projectionBase, axes, trueShapes }),
    [figure, resolved, bodies, scene, stepPlaneId, stepPlane, projectionBase, axes, trueShapes],
  );
  /**
   * The saved base the drawing stands on right now — none while it stands on a step's plane.
   * «Смотреть на эту грань» asks it whether pressing would change anything.
   */
  const standingBase: ProjectionBase | null = stepPlane ? null : projectionBase;
  /** The coordinate plane the drawing stands on, if it does: only then are there axes to draw. */
  const planeAxes = useMemo(() => {
    const plane = standingCoordinatePlane(standingBase, scene.sections);
    return plane ? axesOfCoordinatePlane(plane) : null;
  }, [standingBase, scene.sections]);
  const baseKey = useMemo(
    () => chosenBaseKey(baseOptions, projectionBase, stepPlane, stepPlaneId),
    [baseOptions, projectionBase, stepPlaneId, stepPlane],
  );
  return {
    projectionBase,
    stepPlane,
    drawingBase,
    projection,
    projectionText,
    baseOptions,
    standingBase,
    planeAxes,
    baseKey,
    projectionFigure,
    // This is the validated focused rendering path, not merely an available subject while Whole is chosen.
    hasStepFigure: Boolean(focused && drawingBase),
    projectionMeasurements,
    focusCues: focused ? subject.cues : (trueShapeFigure?.cues ?? null),
    trueShape: trueShape !== null || (authoredScene !== undefined && focused),
    trueShapePreferences,
    trueShapeNotice:
      !stepPlane && isTrueShapeBase(savedBase) && !trueShape && !stagedBase
        ? tr('Чертёж в истинную величину недоступен для выбранного объекта. Выберите другую основу чертежа.')
        : null,
    stepFigureChoice: stepPlane
      ? {
          value: focused ? ('step' as const) : ('whole' as const),
          available: subject !== null,
          onChange: (value: 'step' | 'whole') => setChoice({ documentKey: input.documentKey, whole: value === 'whole' }),
        }
      : undefined,
  };
}
