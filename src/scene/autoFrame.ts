import type { SideCover } from './frame';

/**
 * Whether the camera is still the automatic framing, and what the drawers (and the step
 * caption at the bottom) covered when it was made. Only a camera the teacher has not touched since the last automatic framing follows the
 * drawers: when one opens or closes (or the walkthrough starts with one open) such a frame is made
 * again for what they now leave. Once the teacher has orbited, zoomed, panned, flown or chosen a
 * view, opening a drawer never moves the camera. The drawer's own width never enters here; only
 * whether the cover changed does, so a wide screen, where nothing covers the drawing, refits nothing.
 */
export class AutoFrame {
  private automatic = false;
  private key = '';

  private static keyOf(cover: SideCover): string {
    return `${Math.round(cover.left)}|${Math.round(cover.right)}|${Math.round(cover.bottom ?? 0)}`;
  }

  /** The camera was framed automatically for this cover. */
  framed(cover: SideCover): void {
    this.automatic = true;
    this.key = AutoFrame.keyOf(cover);
  }

  /** The cover changed but the camera was deliberately left: the frame counts as made for it. */
  adopt(cover: SideCover): void {
    this.key = AutoFrame.keyOf(cover);
  }

  /** The teacher (or a flight, or a chosen view) took the camera. */
  touched(): void {
    this.automatic = false;
  }

  /** The camera is still the automatic framing (nothing has taken it since the last fit). */
  get isAutomatic(): boolean {
    return this.automatic;
  }

  /** Should the automatic frame be made again for this cover? */
  needsRefit(cover: SideCover): boolean {
    return this.automatic && AutoFrame.keyOf(cover) !== this.key;
  }
}
