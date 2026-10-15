import { useEffect, useMemo, useRef } from 'react';
import type { MeasureScale } from '../../math/dimension';
import type { ProjectionBase } from '../../geometry/project';
import type { FigureGeometry } from '../../model/figure';
import type { ResolvedScene, Scene } from '../../model/types';
import type { RenderFigure } from '../../scene/renderFigure';
import type { Solution } from '../../solve/types';
import {
  buildBaseOptions,
  buildProjection,
  buildProjectionText,
  chosenBaseKey,
  drawingBaseOf,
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
  revealed: number;
  dragging: boolean;
}) {
  const { figure, geometry, resolved, scene, scale, savedBase, bodies, solution, stepPlaneId, walkthroughOpen, revealed, dragging } = input;
  const projectionBase = useMemo(() => standingProjectionBase(figure, savedBase), [figure, savedBase]);

  // A drag that hides the solution for its duration keeps the plane it started from, instead
  // of flicking to the saved base and back at every frame.
  const lastStepPlane = useRef<StepPlane | null>(null);
  const stepPlane = useMemo(() => {
    if (stepPlaneId === null) return null;
    if (!walkthroughOpen) return null;
    if (!solution) return dragging ? lastStepPlane.current : null;
    return stepPlaneOf(solution, stepPlaneId, revealed);
  }, [solution, stepPlaneId, revealed, dragging, walkthroughOpen]);
  useEffect(() => {
    lastStepPlane.current = stepPlane;
  }, [stepPlane]);

  const drawingBase = useMemo(() => drawingBaseOf(stepPlane, projectionBase), [projectionBase, stepPlane]);
  const projection = useMemo(
    () => buildProjection(figure, geometry, drawingBase),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the analysis and the face count are what is read of the geometry
    [figure, drawingBase, geometry.analysis, geometry.faces.length],
  );
  const projectionText = useMemo(() => buildProjectionText(geometry, drawingBase, scale), [geometry, drawingBase, scale]);
  const baseOptions = useMemo(
    () => buildBaseOptions({ figure, scene, resolved, bodies, stepPlane, stepPlaneId }),
    [figure, resolved, bodies, scene, stepPlaneId, stepPlane],
  );
  /**
   * The saved base the drawing stands on right now — none while it stands on a step's plane.
   * «Смотреть на эту грань» asks it whether pressing would change anything.
   */
  const standingBase: ProjectionBase | null = stepPlane ? null : projectionBase;
  const baseKey = useMemo(
    () => chosenBaseKey(baseOptions, projectionBase, stepPlane, stepPlaneId),
    [baseOptions, projectionBase, stepPlaneId, stepPlane],
  );
  return { projectionBase, stepPlane, drawingBase, projection, projectionText, baseOptions, standingBase, baseKey };
}
