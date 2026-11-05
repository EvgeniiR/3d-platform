import { useCallback, useMemo } from 'react';
import type { MeasureScale } from '../../math/dimension';
import { canonicalEdgeKey } from '../../model/sceneObjects';
import type { ResolvedBody } from '../../model/bodies';
import { collectCrossings } from '../../model/crossings';
import type { DragConstraint } from '../../model/drag';
import type { FigureGeometry } from '../../model/figure';
import type { Vec } from '../../model/onFace';
import type { SegmentCrossing } from '../../model/onSegment';
import type { ResolvedScene, Scene } from '../../model/types';
import type { BodyPreview, FacePickHit, FacePreview } from '../../scene/renderFigure';
import type { InteractionMode } from '../store';
import type { HiddenObjects } from '../visibility';
import { buildDragConstraints } from './dragConstraints';
import { edgeLengthLabel, faceCorners, segmentBetween as findSegmentBetween } from './lookups';
import type { CoordinateAxis } from '../../model/coordinateFrame';
import { previewAxis, previewBody, previewCircle, previewFace, previewGrid, previewSegment } from './previews';

/**
 * What the drawings need to answer a pointer over the figure: the constraints of a drag, the
 * intersection points a click snaps to, the ghost that follows the cursor and a few lookups.
 */
export function useSceneInteraction(input: {
  scene: Scene;
  scale: MeasureScale;
  mode: InteractionMode;
  faceSnap: boolean;
  resolved: ResolvedScene;
  geometry: FigureGeometry;
  hidden: HiddenObjects;
  bodies: readonly ResolvedBody[];
  topologyEdges: ReadonlySet<string>;
}) {
  const { scene, scale, mode, faceSnap, resolved, geometry, hidden, bodies, topologyEdges } = input;
  const cornersOf = useCallback((ids: readonly string[]) => faceCorners(resolved, ids), [resolved]);
  const lengthOf = useCallback((a: string, b: string) => edgeLengthLabel(resolved, scale, a, b), [resolved, scale]);

  // What can be moved with the mouse: a map of ready constraints for the scene.
  const draggable = useMemo<ReadonlyMap<string, DragConstraint>>(
    () => (mode === 'move' ? buildDragConstraints(scene, resolved) : new Map()),
    [mode, scene, resolved],
  );

  // Intersection points to which a click snaps. They are computed exactly and therefore only
  // where the figure is clicked: in the transfer mode and in object selection they are not
  // needed. A line removed from the drawing takes no part in them — the same `hidden` that
  // decides what is drawn and what the ray hits: the invisible is never an active area.
  const crossings = useMemo<ReadonlyMap<string, SegmentCrossing[]>>(() => {
    if (mode !== 'points' && mode !== 'draw') return new Map();
    return collectCrossings(scene, resolved, geometry.faces, hidden.segments);
  }, [mode, scene, resolved, geometry.faces, hidden.segments]);

  /**
   * Candidates by the line in question: the key is the canonical pair of ends, not the
   * segment's identifier. An edge comes from the faces of the shell and has no segment of its
   * own, but intersections with it are needed just the same — on it and on its dashed
   * continuation.
   */
  const crossingsOn = useCallback(
    (ids: readonly string[]): readonly SegmentCrossing[] | undefined => crossings.get(canonicalEdgeKey(ids[0], ids[1])),
    [crossings],
  );
  const segmentBetween = useCallback((ids: readonly string[]) => findSegmentBetween(scene.segments, ids), [scene.segments]);

  const onPreviewFace = useCallback(
    (ids: string[], hit: FacePickHit): FacePreview | null => previewFace({ scene, faceSnap, topologyEdges }, ids, hit),
    [faceSnap, scene, topologyEdges],
  );
  const onPreviewSegment = useCallback(
    (ids: string[], at: [number, number, number]): FacePreview | null =>
      previewSegment({ scene, faceSnap, topologyEdges, resolved, crossingsOn }, ids, at),
    [crossingsOn, resolved, faceSnap, scene, topologyEdges],
  );
  const onPreviewCircle = useCallback(
    (id: string, at: Vec): FacePreview | null => previewCircle({ scene, faceSnap, hiddenPoints: hidden.points }, id, at),
    [scene, faceSnap, hidden.points],
  );
  const onPreviewAxis = useCallback(
    (axis: CoordinateAxis, at: [number, number, number]): FacePreview | null => previewAxis({ scene, faceSnap, topologyEdges }, axis, at),
    [faceSnap, scene, topologyEdges],
  );
  const onPreviewGrid = useCallback(
    (at: [number, number, number]): FacePreview | null => previewGrid({ scene, faceSnap, topologyEdges, scale }, at),
    [faceSnap, scale, scene, topologyEdges],
  );
  const onPreviewBody = useCallback(
    (id: string, hit: { at: [number, number, number] }): BodyPreview | null =>
      previewBody({ scene, faceSnap, hiddenPoints: hidden.points, bodies, scale }, id, hit),
    [bodies, hidden.points, faceSnap, scale, scene],
  );

  return {
    cornersOf,
    lengthOf,
    draggable,
    crossingsOn,
    segmentBetween,
    previewFace: onPreviewFace,
    previewSegment: onPreviewSegment,
    previewCircle: onPreviewCircle,
    previewAxis: onPreviewAxis,
    previewGrid: onPreviewGrid,
    previewBody: onPreviewBody,
  };
}
