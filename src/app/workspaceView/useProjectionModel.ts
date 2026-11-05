import type { RevealStage } from '../../solve/steps';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MeasureScale } from '../../math/dimension';
import { project, type ProjectionBase } from '../../geometry/project';
import type { FigureGeometry } from '../../model/figure';
import type { ResolvedScene, Scene } from '../../model/types';
import type { RenderFigure } from '../../scene/renderFigure';
import type { ResolvedSection } from '../../model/sections';
import { buildStepFigure, frameStepFigure, stepFigureMeasurements } from './stepFigure';
import type { Solution } from '../../solve/types';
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
  const projectionBase = useMemo(() => standingProjectionBase(figure, savedBase), [figure, savedBase]);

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
  const subject = useMemo(
    () => (stepPlane ? buildStepFigure(figure, resolved, input.sections, stepPlane) : null),
    [figure, resolved, input.sections, stepPlane],
  );
  const focused = !!subject && !whole;
  const projectionFigure = focused ? subject.figure : figure;
  const drawingBase = useMemo(
    () => drawingBaseOf(stepPlane, layoutBaseOf(projectionBase, input.sections)),
    [projectionBase, stepPlane, input.sections],
  );
  const projection = useMemo(
    () => {
      // The exact witness is already certified in its plane; it needs no polyhedron hull
      // (a circular section of a round body has no hull faces at all).
      return focused && drawingBase
        ? frameStepFigure(project(projectionFigure, drawingBase), subject)
        : buildProjection(projectionFigure, geometry, drawingBase);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the analysis and the face count are what is read of the geometry
    [projectionFigure, focused, subject, drawingBase, geometry.analysis, geometry.faces.length],
  );
  const projectionMeasurements = useMemo(() => (focused ? stepFigureMeasurements(subject, scale) : null), [focused, subject, scale]);
  const projectionText = useMemo(() => buildProjectionText(geometry, drawingBase, scale), [geometry, drawingBase, scale]);
  const baseOptions = useMemo(
    () => buildBaseOptions({ figure, scene, resolved, bodies, stepPlane, stepPlaneId, projectionBase, axes }),
    [figure, resolved, bodies, scene, stepPlaneId, stepPlane, projectionBase, axes],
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
    focusCues: focused ? subject.cues : null,
    stepFigureChoice: stepPlane
      ? {
          value: focused ? ('step' as const) : ('whole' as const),
          available: subject !== null,
          onChange: (value: 'step' | 'whole') => setChoice({ documentKey: input.documentKey, whole: value === 'whole' }),
        }
      : undefined,
  };
}
