import { useCallback, useEffect, useRef } from 'react';
import { tr } from '../i18n/messages';
import { displayName, radIsSimpleRational } from '../math/format';
import { tryParseExact } from '../math/parse';
import type { PointDef, Scene } from '../model/types';
import { finishExactDragActions, type PendingExactDrag } from './exactDragFrame';
import type { Action } from './store';

/**
 * Coordinates written as something other than a rational number: √3, (1+√5)/2 and the like.
 * Dragging overwrites them, so they are warned about separately.
 */
function exactAxes(def: Extract<PointDef, { kind: 'coords' }>): string[] {
  return (['x', 'y', 'z'] as const)
    .filter((axis) => {
      const parsed = tryParseExact(def[axis]);
      return parsed.ok && !radIsSimpleRational(parsed.value);
    })
    .map((axis) => def[axis]);
}

/**
 * The handlers of a point drag. Frames arrive more often than they need redrawing: the latest
 * is accumulated and handed to the store once per animation frame, and the end and the abort
 * of the gesture settle that pending frame so none of them is lost or arrives late.
 */
export function useExactDrag(dispatch: (action: Action) => void, scene: Scene) {
  const pendingDrag = useRef<PendingExactDrag | null>(null);
  const dragFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(dragFrame.current), []);

  const onDragMove = useCallback((id: string, at: [number, number, number]) => {
    pendingDrag.current = { id, at };
    if (dragFrame.current) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = 0;
      const pending = pendingDrag.current;
      pendingDrag.current = null;
      if (pending) dispatch({ type: 'drag-move', id: pending.id, at: pending.at });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dispatch` is stable for the life of the workspace
  }, []);

  // The gesture is aborted. The accumulated frame must die with it: otherwise it would arrive
  // after the cancellation and return the point to where it has just been taken from.
  const onDragCancel = useCallback(() => {
    pendingDrag.current = null;
    if (dragFrame.current) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = 0;
    }
    dispatch({ type: 'drag-cancel' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pointer-up can beat the RAF that carries the latest pointer position. Cancel that
  // callback and synchronously dispatch its move before `drag-end`; otherwise the final
  // frame is either lost or arrives after the reducer has closed the transaction.
  const onDragEnd = useCallback(() => {
    if (dragFrame.current) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = 0;
    }
    const actions = finishExactDragActions(pendingDrag.current);
    pendingDrag.current = null;
    for (const action of actions) dispatch(action);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The overwriting of exact coordinates is warned about once per session: after that the person knows.
  const warnedAboutExact = useRef(false);
  const onDragStart = (id: string) => {
    dispatch({ type: 'drag-start', id });
    const point = scene.points.find((p) => p.id === id);
    if (warnedAboutExact.current || !point || point.def.kind !== 'coords') return;
    const exact = exactAxes(point.def);
    if (exact.length === 0) return;
    warnedAboutExact.current = true;
    dispatch({
      type: 'set-message',
      message: tr('Координаты точки {{0}} были точными ({{1}}) — перетаскивание заменит их числами сетки', [
        displayName(point.name),
        exact.join(', '),
      ]),
    });
  };

  return { onDragStart, onDragMove, onDragCancel, onDragEnd };
}
