/** What a press on a drawing means: the pick handlers of the 3D scene, and the one set the net and the projection share. */

import { tr } from '../i18n/messages';
import { bodyClickToPointDef } from '../model/bodySurface';
import type { BodyGeometry } from '../model/bodies';
import { canonicalEdgeKey } from '../model/sceneObjects';
import type { SlotSpec } from '../solve/types';
import { FIGURE_TARGET, targetTakes } from '../solve/types';
import type { FlatDrawingProps } from '../ui/useFlatDrawingInteraction';
import type { ScenePanel } from '../ui/ScenePanel';
import type { ComponentProps } from 'react';
import type { SceneObjectSelection, SceneObjectSelections, OperandKind } from './selection';
import type { Action, AppState } from './store';
import type { StatementReference } from './document';
import type { RenderFigure } from '../scene/renderFigure';
import type { useObjectInteraction } from './useObjectInteraction';
import type { useSceneInteraction } from './workspaceView/useSceneInteraction';

type ScenePanelProps = ComponentProps<typeof ScenePanel>;
type SceneLookups = Pick<
  ReturnType<typeof useSceneInteraction>,
  'cornersOf' | 'lengthOf' | 'crossingsOn' | 'segmentBetween' | 'previewFace' | 'previewSegment' | 'previewCircle'
>;

/** The scene's pick handlers, spread into `ScenePanel`. */
export type ScenePicks = Pick<
  ScenePanelProps,
  | 'onPickPoint'
  | 'onPickSegment'
  | 'onPickPolyhedron'
  | 'onPickPolyhedronFace'
  | 'onPickCircle'
  | 'onPickAxis'
  | 'onPickGrid'
  | 'onPickSection'
  | 'onPickPolygon'
  | 'onPickMark'
  | 'onPickFace'
  | 'onPickBody'
  | 'onPickNothing'
  | 'onContextObject'
>;

export function drawingPicks({
  state,
  dispatch,
  practice,
  figure,
  bodies,
  topologyEdges,
  lookups,
  selectedObjects,
  wantedOperands,
  selectObject,
  selectFlatObject,
  captureSurfacePoint,
  clearSelectionOnMiss,
  openContextMenu,
  statementPickActive,
  pickStatementReference,
  activeSlotSpec,
  bodyTargetPickActive,
  taskPickActive,
  planeFieldWaiting,
}: {
  state: AppState;
  dispatch: (action: Action) => void;
  practice: boolean;
  figure: RenderFigure;
  bodies: readonly { id: string; geometry: BodyGeometry | null }[];
  topologyEdges: ReadonlySet<string>;
  lookups: SceneLookups;
  selectedObjects: SceneObjectSelections;
  wantedOperands: readonly OperandKind[] | null;
  selectObject: (selection: SceneObjectSelection | null, revealInspector?: boolean, additive?: boolean) => void;
  selectFlatObject: (selection: SceneObjectSelection, additive?: boolean) => void;
  /** A press on a body's surface answers a request that waits for a point on it; false when none does. */
  captureSurfacePoint: (bodyId: string, at: [number, number, number]) => boolean;
  clearSelectionOnMiss: () => void;
  openContextMenu: ReturnType<typeof useObjectInteraction>['openContextMenu'];
  statementPickActive: boolean;
  pickStatementReference: (reference: StatementReference) => boolean;
  activeSlotSpec: SlotSpec | undefined;
  bodyTargetPickActive: boolean;
  taskPickActive: boolean;
  planeFieldWaiting: boolean;
}): { scenePicks: ScenePicks; flatDrawing: FlatDrawingProps } {
  const { cornersOf, lengthOf, crossingsOn, segmentBetween, previewFace, previewSegment, previewCircle } = lookups;
  /**
   * A press that names a polyhedron on points, by a side or by its fill: the object a statement
   * reference or a body field is waiting for, otherwise the selection in `select` mode.
   */
  const pickPolyhedron = (polyhedronId: string, additive: boolean): void => {
    if (statementPickActive) {
      pickStatementReference({ kind: 'polyhedron', polyhedronId });
    } else if (bodyTargetPickActive && activeSlotSpec) {
      if (targetTakes(activeSlotSpec.target, 'polyhedron')) {
        dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: polyhedronId });
      }
    } else if (state.mode === 'select' && state.activeSlot === null) {
      selectObject({ kind: 'polyhedron', id: polyhedronId }, true, additive);
    }
  };
  const scenePicks: ScenePicks = {
    onPickPoint: (id, additive) => {
      if (statementPickActive) {
        pickStatementReference({ kind: 'point', pointId: id });
      } else {
        if (state.mode === 'select' && state.activeSlot === null) selectObject({ kind: 'point', id }, true, additive);
        dispatch({ type: 'pick-point', id });
      }
    },
    onPickSegment: (ids, at, additive, polyhedronId) => {
      // A side of a polyhedron on points names the polyhedron, wherever a press is waiting for an object.
      if (polyhedronId !== undefined && (statementPickActive || (bodyTargetPickActive && activeSlotSpec))) {
        pickPolyhedron(polyhedronId, additive);
        return;
      }
      if (statementPickActive) {
        pickStatementReference({ kind: 'line', a: ids[0], b: ids[1] });
        return;
      }
      if (
        bodyTargetPickActive &&
        activeSlotSpec &&
        targetTakes(activeSlotSpec.target, 'figure') &&
        topologyEdges.has(canonicalEdgeKey(ids[0], ids[1]))
      ) {
        dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: FIGURE_TARGET });
        return;
      }
      const segment = segmentBetween(ids);
      if (state.mode === 'select' && state.activeSlot === null) {
        // A side of a polyhedron on points is not a line of the scene: the press is on
        // the polyhedron, which is what the class sees there.
        if (polyhedronId !== undefined) {
          pickPolyhedron(polyhedronId, additive);
          return;
        }
        if (segment) {
          selectObject({ kind: 'segment', id: segment.id, pointIds: ids }, state.activeSlot === null, additive);
        } else {
          const key = canonicalEdgeKey(ids[0], ids[1]);
          if (topologyEdges.has(key)) selectObject({ kind: 'edge', key, pointIds: ids }, state.activeSlot === null, additive);
        }
      }
      dispatch({ type: 'pick-segment', ids, at, crossings: crossingsOn(ids) });
    },
    onPickPolyhedronFace: (id, ids, additive) => {
      if (state.mode === 'select' && state.activeSlot === null && !statementPickActive && !taskPickActive)
        selectObject({ kind: 'polyhedron-face', polyhedronId: id, ids: [...ids] }, true, additive);
    },
    onPickPolyhedron: (id, additive) => {
      pickPolyhedron(id, additive);
    },
    onPickCircle: (id, at, additive) => {
      if (state.mode === 'points' || state.mode === 'draw') dispatch({ type: 'pick-circle', id, at });
      else if (!taskPickActive) selectObject({ kind: 'circle', id }, true, additive);
    },
    onPickAxis: (axis, at, additive) => {
      // An axis names nothing a statement, a task field or a body field is waiting for; it is
      // selected, or taken as the operand of the request that asked for one (`selectObject`).
      // The Point tool and the segment tool put a point on it by its coordinate.
      if (statementPickActive || taskPickActive || bodyTargetPickActive) return;
      if (state.mode === 'points' || state.mode === 'draw') dispatch({ type: 'pick-axis', axis, at });
      if (state.mode === 'select' && state.activeSlot === null) selectObject({ kind: 'axis', axis }, true, additive);
    },
    onPickGrid: (at) => {
      // The grid is a target of the tools that place a point, in a scene without a figure (D-102).
      if (statementPickActive || taskPickActive || bodyTargetPickActive) return;
      if (state.mode === 'points' || state.mode === 'draw') dispatch({ type: 'pick-grid', at });
    },
    onPickSection: (id, at, additive) => {
      // A section names a plane, so a plane field takes it; the tools that place a point put one
      // on a plane in space (the press only reaches here for such a plane), and outside a task
      // pick it is selected.
      if (state.mode === 'points' || state.mode === 'draw') {
        if (!statementPickActive && !taskPickActive && !bodyTargetPickActive) dispatch({ type: 'pick-plane', id, at });
      } else if (planeFieldWaiting) dispatch({ type: 'pick-section', id });
      else if (!taskPickActive) selectObject({ kind: 'section', id }, true, additive);
    },
    onPickPolygon: (id, additive) => {
      if (state.mode === 'select' && state.activeSlot === null && !statementPickActive && !taskPickActive && !bodyTargetPickActive)
        selectObject({ kind: 'polygon', id }, true, additive);
    },
    onPickMark: (id, additive) => {
      // A mark names nothing a statement, a task field or a body field is waiting for: it is selected.
      if (state.mode === 'select' && state.activeSlot === null && !statementPickActive && !taskPickActive && !bodyTargetPickActive)
        selectObject({ kind: 'mark', id }, true, additive);
    },
    onPickFace: (ids, hit, additive) => {
      if (statementPickActive) {
        pickStatementReference({ kind: 'face', refs: [...ids] });
      } else if (bodyTargetPickActive && activeSlotSpec && targetTakes(activeSlotSpec.target, 'figure')) {
        dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: FIGURE_TARGET });
      } else {
        if (state.mode === 'select' && state.activeSlot === null) {
          const capturesFigure = wantedOperands?.includes('figure') && !wantedOperands.includes('face');
          selectObject(capturesFigure ? { kind: 'figure' } : { kind: 'face', ids: [...ids] }, true, additive);
        }
        dispatch({ type: 'pick-face', ids, hit });
      }
    },
    onPickBody: (id, hit, additive) => {
      if (statementPickActive) {
        pickStatementReference({ kind: 'body', bodyId: id });
        return;
      }
      if (bodyTargetPickActive && activeSlotSpec) {
        dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: id });
        return;
      }
      if (state.mode === 'select') {
        if (captureSurfacePoint(id, hit.at)) return;
        selectObject({ kind: 'body', id }, true, additive);
        return;
      }
      if (state.mode === 'points' || state.mode === 'draw') {
        const geometry = bodies.find((body) => body.id === id)?.geometry;
        const def = geometry ? bodyClickToPointDef(id, geometry, hit.at, undefined, { snap: state.faceSnap }) : null;
        if (def) dispatch({ type: 'pick-body-surface', def, at: hit.at });
        else dispatch({ type: 'set-message', message: tr('Точку на этой поверхности нельзя задать точно') });
      }
    },
    /*
  A click that misses says «none of these»: the selection goes and the
  inspector closes. A miss cancels nothing that was started — a waiting
  task field, an unfinished segment and statement reference capture all
  stay: each has its own Escape rung and its own visible button.
*/
    onPickNothing: () => {
      clearSelectionOnMiss();
    },
    onContextObject: (selection, hit, x, y) => {
      if (!practice) openContextMenu('scene', selection, hit, x, y);
    },
  };
  const flatDrawing: FlatDrawingProps = {
    figure,
    mode: state.mode,
    showLabels: state.presentation.flags.labels,
    labelScale: state.presentation.labelScale,
    referencePickActive: statementPickActive || bodyTargetPickActive,
    taskPickActive,
    planePickActive: planeFieldWaiting,
    onPickReference: (reference) => {
      if (statementPickActive) {
        pickStatementReference(reference);
      } else if (bodyTargetPickActive && activeSlotSpec && reference.kind === 'body') {
        dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: reference.bodyId });
      }
    },
    selectedObjects,
    wantedOperands,
    onSelectObject: practice ? () => {} : selectFlatObject,
    onPickNothing: clearSelectionOnMiss,
    onContextObject: (drawing, selection, x, y, fitView) => {
      if (!practice) openContextMenu(drawing, selection, null, x, y, fitView);
    },
    lengthOf,
    onPickFace: (ids, at) => {
      if (statementPickActive) {
        pickStatementReference({ kind: 'face', refs: [...ids] });
        return;
      }
      const corners = cornersOf(ids);
      if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
    },
    onPickCircle: (id, at) => dispatch({ type: 'pick-circle', id, at: [...at] }),
    onPreviewCircle: previewCircle,
    onPickPoint: (id) => dispatch({ type: 'pick-point', id }),
    onPickSegment: (ids, at) => dispatch({ type: 'pick-segment', ids, at: [...at], crossings: crossingsOn(ids) }),
    onPreviewSegment: (ids, at) => previewSegment(ids, [...at]),
    onPreviewFace: (ids, at) => {
      const corners = cornersOf(ids);
      return corners ? previewFace(ids, { corners, at: [...at] }) : null;
    },
  };
  return { scenePicks, flatDrawing };
}
