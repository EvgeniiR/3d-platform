import { follow, type Point } from '../engine/hand';
import { canHold, hold, settle, stateOf, type Position, type Show } from '../engine/player';
import type { Grip, Stage } from '../engine/topic';

const HAND_STILL_MS = 450;

export interface Hand {
  /** One frame of the object following the hand. Returns true when the picture changes. */
  tick(seconds: number): boolean;
  cancel(): void;
  release(): void;
}

/** The physical pointer owns the grip up to release. Its drawing may keep easing after that. */
export function attachHand(
  canvas: HTMLCanvasElement,
  stage: Stage,
  show: Show,
  position: { current: Position },
  changed: () => void,
): Hand {
  let grip: Grip | null = null;
  let pointer: number | null = null;
  let at: Point = [0, 0];
  let target: Point = [0, 0];
  let still = 0;
  const local = (event: PointerEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const gripAt = (event: PointerEvent, redraw = false) => {
    if (!canHold(show, position.current)) return null;
    const [x, y] = local(event);
    const step = show.topic.steps[position.current.step].id;
    const state = stateOf(show, position.current);
    if (redraw) stage.draw(state, step, true, position.current.branch?.id);
    return stage.grab(x, y, step, state);
  };
  const rest = () => {
    const { held } = position.current.branch ?? position.current;
    if (!grip || !held) return;
    const stopped = grip.settle(held);
    position.current = settle(show, position.current, stopped.held, stopped.answer);
    changed();
  };
  const release = () => {
    window.clearTimeout(still);
    const id = pointer;
    pointer = null;
    grip = null;
    if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    stage.hand(false);
    canvas.classList.remove('present__view--grab');
  };
  const finish = () => {
    if (grip && canHold(show, position.current)) {
      if (at !== target) position.current = hold(show, position.current, grip.move(...target));
      rest();
    }
    release();
  };
  const onDown = (event: PointerEvent) => {
    if (pointer !== null || !event.isPrimary || event.button !== 0) return;
    // A new press may arrive between the physical release and the last eased frame.
    // Finish the old endpoint first, so the new hit sees its current camera, handles and snap.
    const pending = grip !== null;
    if (pending) finish();
    grip = gripAt(event, pending);
    if (!grip) return;
    pointer = event.pointerId;
    at = target = local(event);
    canvas.setPointerCapture(event.pointerId);
    stage.hand(true);
    changed();
  };
  const onMove = (event: PointerEvent) => {
    if (!grip) {
      canvas.classList.toggle('present__view--grab', gripAt(event) !== null);
      return;
    }
    if (event.pointerId !== pointer) return;
    target = local(event);
    window.clearTimeout(still);
    still = window.setTimeout(rest, HAND_STILL_MS);
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    // A mouse can reuse its previous id while the loss of its first capture is being delivered.
    if (event.type === 'lostpointercapture' && canvas.hasPointerCapture(event.pointerId)) return;
    if (event.type === 'pointerup') target = local(event);
    window.clearTimeout(still);
    pointer = null;
  };
  const onTouch = (event: TouchEvent) => {
    if (pointer !== null) event.preventDefault();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('touchstart', onTouch, { passive: false });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('lostpointercapture', onUp);
  return {
    tick(seconds) {
      if (!grip) return false;
      if (!canHold(show, position.current)) {
        release();
        return true;
      }
      if (at !== target) {
        at = follow(at, target, seconds, canvas.clientHeight);
        position.current = hold(show, position.current, grip.move(...at));
        return true;
      }
      if (pointer !== null) return false;
      finish();
      return true;
    },
    cancel: release,
    release() {
      release();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('touchstart', onTouch);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('lostpointercapture', onUp);
    },
  };
}
