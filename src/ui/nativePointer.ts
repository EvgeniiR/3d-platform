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
 */
export function useNativePointerStream(
  target: RefObject<SVGSVGElement | null>,
  active: boolean,
  handlers: NativePointerStream,
): void {
  const current = useRef(handlers);
  current.current = handlers;

  // Listener must exist before the SVG's first painted frame: an interactive
  // board can deliver its first pointer as soon as the chart becomes visible.
  useLayoutEffect(() => {
    const element = target.current;
    if (!active || !element) return undefined;
    const down = (event: PointerEvent) => current.current.down(event);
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
