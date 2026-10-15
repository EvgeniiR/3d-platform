import { type RefObject, useLayoutEffect, useRef } from 'react';

export interface NativePointerStream {
  down: (event: PointerEvent) => void;
  move: (event: PointerEvent) => void;
  up: (event: PointerEvent) => void;
  cancel: (event: PointerEvent) => void;
  lostCapture: (event: PointerEvent) => void;
  leave: (event: PointerEvent) => void;
}

/**
 * SVG touch gestures need listeners on the SVG itself. React delegates pointer
 * events to its root; Chrome can terminate a touch stream before delegated SVG
 * handlers receive all moves. The canvas viewport already uses native listeners.
 *
 * `down` is prevented by default before anything else: the canvas's own
 * `mousedown`+`mousemove` sequence otherwise starts a text selection (and the
 * browser's native image drag) on a mouse drag, and the drawing's own gesture —
 * a pan, a blob, a pencil stroke — then runs over a page being highlighted under
 * the hand. `touch-action: none` in CSS does not help: it governs touch gestures
 * only, not the mouse. The WebGL viewport does the same in its `handlePointerDown`
 * (`scene/pointerController.ts`), for the same reason. The listener is not passive, so the
 * call is allowed. One deliberate side effect: a click on the canvas no longer
 * blurs a focused input — the WebGL viewport has always behaved that way too, and
 * every workspace key is already filtered through `isTyping(event.target)` in
 * `App.tsx`, so the field that still holds focus keeps owning its keys.
 */
export function useNativePointerStream(target: RefObject<SVGSVGElement | null>, active: boolean, handlers: NativePointerStream): void {
  const current = useRef(handlers);
  current.current = handlers;

  // Listener must exist before the SVG's first painted frame: an interactive
  // board can deliver its first pointer as soon as the chart becomes visible.
  useLayoutEffect(() => {
    const element = target.current;
    if (!active || !element) return undefined;
    const down = (event: PointerEvent) => {
      event.preventDefault();
      current.current.down(event);
    };
    const move = (event: PointerEvent) => current.current.move(event);
    const up = (event: PointerEvent) => current.current.up(event);
    const cancel = (event: PointerEvent) => current.current.cancel(event);
    const lostCapture = (event: PointerEvent) => current.current.lostCapture(event);
    const leave = (event: PointerEvent) => current.current.leave(event);
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', cancel);
    element.addEventListener('lostpointercapture', lostCapture);
    element.addEventListener('pointerleave', leave);
    element.dataset.nativePointerStream = 'ready';
    return () => {
      delete element.dataset.nativePointerStream;
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', cancel);
      element.removeEventListener('lostpointercapture', lostCapture);
      element.removeEventListener('pointerleave', leave);
    };
  }, [active, target]);
}
