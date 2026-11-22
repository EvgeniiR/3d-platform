import { useMemo } from 'react';
import type { DrawingBase } from '../../geometry/project';
import type { ResolvedCircle } from '../../model/circles';
import type { FigureGeometry } from '../../model/figure';
import type { ResolvedPolygon } from '../../model/polygons';
import type { ResolvedPolyhedron } from '../../model/polyhedra';
import type { ResolvedSection } from '../../model/sections';
import type { RenderFigure } from '../../scene/renderFigure';
import type { Cue } from '../../solve/types';
import type { Theme } from '../theme';
import { triangleAltitudeSupports } from '../polygonConstructions';
import { projectCues } from '../../ui/projectionCues';
import type { ProjectionOverlay } from '../../ui/ProjectionPanel';
import type { StatementReference } from '../document';
import type { SceneObjectSelection } from '../selection';
import { statementFocus } from '../statementFocus';
import type { AppState } from '../store';
import type { HiddenObjects } from '../visibility';
import { buildContactCues, buildHoverCues, buildProjectionRayCues, buildTangentCues } from './cues';

/**
 * Everything drawn over the figure besides the solution's own cues: the statement's reference,
 * the object under the cursor in the list, the touch of a grazing plane and the projection
 * rays; and what the orthographic drawing receives of them.
 */
export function useCues(input: {
  state: AppState;
  statementReference: StatementReference | null;
  hoveredObject: SceneObjectSelection | null;
  geometry: FigureGeometry;
  polyhedra: ResolvedPolyhedron[];
  polygons?: readonly ResolvedPolygon[];
  sections: ResolvedSection[];
  circles: ResolvedCircle[];
  hidden: HiddenObjects;
  figure: RenderFigure;
  projection: Parameters<typeof projectCues>[0] & { baseFace: number | null };
  drawingBase: DrawingBase | null;
  /** The cues of the solution step on screen. */
  stepCues: readonly Cue[];
  /** A focused plane excludes unrelated overlays and labels. */
  focusCues?: readonly Cue[] | null;
  projectionFigure?: RenderFigure;
  trueShape?: boolean;
  /** The introduction compares views before it teaches projection planes and rays. */
  practice: boolean;
  theme: Theme;
}) {
  const { state, statementReference, hoveredObject, geometry, polyhedra, sections, circles, hidden, figure, drawingBase, stepCues } = input;
  const {
    resolved: statementReferenceResolved,
    cues: statementCues,
    flat: statementFlatFocus,
  } = useMemo(
    () => statementFocus(state, statementReference, geometry, polyhedra, sections, hidden),
    [state, statementReference, geometry, polyhedra, sections, hidden],
  );
  const hoverCues = useMemo(
    () =>
      buildHoverCues({
        scene: state.scene,
        hovered: hoveredObject,
        hidden,
        geometry,
        circles,
        polyhedra,
        polygons: input.polygons,
        sections,
      }),
    [circles, polyhedra, input.polygons, sections, geometry.faces, geometry.points, hidden, hoveredObject, state.scene],
  );
  const contactCues = useMemo(
    () => [...buildContactCues(sections, hidden.sections), ...buildTangentCues(state.scene, geometry, hidden.sections)],
    [geometry, hidden, sections, state.scene],
  );

  const altitudeSupports = useMemo(
    () => triangleAltitudeSupports(state.scene, geometry.points, figure.segments),
    [state.scene, geometry.points, figure.segments],
  );
  const projectionSegments = (input.projectionFigure ?? figure).segments;
  const projectionAltitudeSupports = useMemo(
    () =>
      projectionSegments === figure.segments
        ? altitudeSupports
        : triangleAltitudeSupports(state.scene, geometry.points, projectionSegments),
    [state.scene, geometry.points, figure.segments, projectionSegments, altitudeSupports],
  );

  /**
   * The step's drawing on the orthographic drawing too: its points lettered, its sides
   * named, its angle marked, projected like the figure (`projectCues`). A letter the figure
   * already writes at the same place is not written twice.
   */
  const projectionOverlay = useMemo<ProjectionOverlay[]>(
    () =>
      projectCues(
        input.projection,
        [...projectionAltitudeSupports, ...(input.focusCues ?? [...stepCues, ...contactCues, ...statementCues, ...hoverCues])],
        state.presentation.flags.labels ? (input.projectionFigure ?? figure).points : [],
      ),
    // `theme` is not read here, but the cue colours `projectCues` writes down are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      contactCues,
      stepCues,
      figure.points,
      hoverCues,
      input.projection,
      input.focusCues,
      input.projectionFigure,
      projectionAltitudeSupports,
      state.presentation.flags.labels,
      statementCues,
      input.theme,
    ],
  );

  // The hints go to the scene — computing them when there is no scene beside the drawing is pointless.
  const raysShown = !input.practice && !input.trueShape && state.presentation.centerView === 'projection' && state.presentation.withFigure;
  const projectionCues = useMemo(
    () => buildProjectionRayCues({ geometry, drawingBase, baseFace: input.projection.baseFace, shown: raysShown }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the face of the projection is what is read of it
    [geometry, input.projection, drawingBase, raysShown],
  );

  /** The drawing plane and the rays go to the scene together with the highlight of a solution step. */
  const sceneCues = useMemo<readonly Cue[]>(
    () => [...altitudeSupports, ...stepCues, ...contactCues, ...projectionCues, ...statementCues, ...hoverCues],
    [altitudeSupports, contactCues, stepCues, hoverCues, projectionCues, statementCues],
  );
  return {
    statementReferenceResolved,
    statementCues,
    statementFlatFocus,
    hoverCues,
    contactCues,
    projectionOverlay,
    projectionCues,
    sceneCues,
  };
}
