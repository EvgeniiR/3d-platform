/** Selection on the "Sketch" page and the relation picker that borrows its drawing. */

import { useEffect, useRef, useState, type Dispatch, type RefObject } from 'react';
import type { Scene } from '../model/types';
import type { Action, CenterView } from './store';
import {
  liveSketchSelections,
  selectSketchObject,
  type SketchRelationPick,
  type SketchSelection,
  type SketchSelections,
} from './sketchSelection';

export interface SketchSelectionInput {
  sketch: Scene['sketch'];
  centerView: CenterView;
  dispatch: (action: Action) => void;
  /** The workspace root: the sketch canvas is looked up inside it to hand focus back. */
  appRoot: RefObject<HTMLElement | null>;
  /** Narrow shell: the left column is a drawer, which the relation picker folds away meanwhile. */
  compactShell: boolean;
  leftOpen: boolean;
  setLeftOpen: Dispatch<boolean>;
}

export function useSketchSelection({ sketch, centerView, dispatch, appRoot, compactShell, leftOpen, setLeftOpen }: SketchSelectionInput) {
  /**
   * Selection on the “Sketch” page — its own state, deliberately apart from
   * `selectedObjects`: see the doc comment on `SketchSelection` for why the two must
   * never merge into one type.
   */
  const [sketchSelections, setSketchSelections] = useState<SketchSelections>([]);
  const [sketchRelationPick, setSketchRelationPick] = useState<SketchRelationPick | null>(null);
  /**
   * A relation picker temporarily needs the drawing's full width on the drawer layout.
   * Keep the exact UI state that led into it: Done/Cancel/Escape can then return both
   * the drawer and keyboard focus instead of stranding the user on a removed checkbox.
   */
  const sketchRelationUi = useRef<{
    restoreLeftOpen: boolean | null;
    trigger: HTMLElement | null;
    focusAfterClose: 'trigger' | 'canvas' | 'none';
  } | null>(null);
  const sketchSelection = sketchSelections[0] ?? null;
  const focusSketchCanvas = (): void => {
    requestAnimationFrame(() => appRoot.current?.querySelector<SVGSVGElement>('[data-testid="sketch"]')?.focus());
  };
  const chooseSketchObject = (selection: SketchSelection | null, additive = false): void => {
    setSketchSelections((current) => selectSketchObject(current, selection, additive));
  };
  const pickSketchRelationBlob = (blobId: string): void => {
    setSketchRelationPick((current) => {
      if (!current) return null;
      if (current.kind === 'perpendicular') return { ...current, blobId };
      return current.blobIds.includes(blobId)
        ? { ...current, blobIds: current.blobIds.filter((id) => id !== blobId) }
        : { ...current, blobIds: [...current.blobIds, blobId] };
    });
  };
  const startSketchRelationPick = (pick: SketchRelationPick): void => {
    sketchRelationUi.current = {
      restoreLeftOpen: compactShell ? leftOpen : null,
      trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      focusAfterClose: 'trigger',
    };
    dispatch({ type: 'set-mode', mode: 'select' });
    if (compactShell) setLeftOpen(false);
    setSketchRelationPick(pick);
  };
  const cancelSketchRelationPick = (focusAfterClose: 'trigger' | 'canvas' | 'none' = 'trigger'): void => {
    if (!sketchRelationPick) return;
    if (sketchRelationUi.current) sketchRelationUi.current.focusAfterClose = focusAfterClose;
    setSketchRelationPick(null);
  };
  const finishSketchRelationPick = (): void => {
    if (!sketchRelationPick) return;
    if (sketchRelationPick.kind === 'occlusion') {
      dispatch({ type: 'set-sketch-line-occluded-by-list', id: sketchRelationPick.lineId, blobIds: sketchRelationPick.blobIds });
    } else {
      if (!sketchRelationPick.blobId) return;
      dispatch({
        type: 'set-sketch-line-perpendicular-to',
        id: sketchRelationPick.lineId,
        value: { blobId: sketchRelationPick.blobId, at: sketchRelationPick.at },
      });
    }
    cancelSketchRelationPick('trigger');
  };
  useEffect(() => {
    if (sketchRelationPick || !sketchRelationUi.current) return undefined;
    const ui = sketchRelationUi.current;
    // The trigger lives in the left drawer, which is inert while closed: reopen it first
    // and hand focus back on the commit that has it open, not on a frame that may come
    // before that commit.
    if (ui.restoreLeftOpen && !leftOpen) {
      setLeftOpen(true);
      return undefined;
    }
    sketchRelationUi.current = null;
    if (ui.restoreLeftOpen === false) setLeftOpen(false);
    const frame = requestAnimationFrame(() => {
      if (ui.focusAfterClose === 'none') return;
      const trigger = ui.trigger;
      if (ui.focusAfterClose === 'trigger' && trigger?.isConnected && !trigger.closest('[inert]')) trigger.focus();
      else appRoot.current?.querySelector<SVGSVGElement>('[data-testid="sketch"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [sketchRelationPick, leftOpen]);

  // Same rule for the sketch's own selection, against its own model.
  useEffect(() => {
    setSketchSelections((current) => liveSketchSelections(current, sketch));
    setSketchRelationPick((current) => {
      if (!current || !sketch.lines.some((line) => line.id === current.lineId)) return null;
      const liveBlobs = new Set(sketch.blobs.map((blob) => blob.id));
      // A picker with no possible choice is not a usable mode. Closing through the same
      // state path restores its drawer and trigger focus (or the canvas when that trigger
      // disappeared with Undo) instead of leaving an empty fieldset over the drawing.
      if (liveBlobs.size === 0) return null;
      return current.kind === 'occlusion'
        ? { ...current, blobIds: current.blobIds.filter((id) => liveBlobs.has(id)) }
        : { ...current, blobId: current.blobId && liveBlobs.has(current.blobId) ? current.blobId : null };
    });
  }, [sketch]);

  useEffect(() => {
    if (centerView !== 'sketch') cancelSketchRelationPick('none');
  }, [centerView]);

  /** Leaves the picker without restoring the drawer or the focus: the workspace is being reset under it. */
  const abandonSketchRelationPick = (): void => {
    if (sketchRelationUi.current) {
      sketchRelationUi.current.restoreLeftOpen = null;
      sketchRelationUi.current.focusAfterClose = 'none';
    }
    setSketchRelationPick(null);
  };

  return {
    sketchSelections,
    setSketchSelections,
    sketchSelection,
    sketchRelationPick,
    abandonSketchRelationPick,
    focusSketchCanvas,
    chooseSketchObject,
    pickSketchRelationBlob,
    startSketchRelationPick,
    cancelSketchRelationPick,
    finishSketchRelationPick,
  };
}
