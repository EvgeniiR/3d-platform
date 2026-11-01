/**
 * How much of a drawing an open overlay drawer covers.
 *
 * An overlay drawer — a side column on a narrow screen — comes over
 * the drawing without resizing it, and the workspace records what it takes as
 * `--drawer-left-inset` and `--drawer-right-inset` (`styles.css`, the «Layout» section of
 * the architecture). The corner controls are laid out by those two numbers in CSS; the
 * fit of a flat drawing and the aim of a camera flight read the same two numbers here, so
 * all three agree about where the visible part of the drawing is. The properties are
 * registered as lengths, so the browser hands them over computed, in pixels; where it
 * cannot, nothing counts as covered and the drawing is fitted to its whole pane, as before.
 */

import type { SideCover } from '../scene/frame';

export type { SideCover };

export const NO_COVER: SideCover = { left: 0, right: 0 };

/**
 * What the workspace's insets take from a box: the inset is measured from the workspace's
 * own edge, and a box standing away from that edge — a flat drawing in the right half,
 * beside the figure — is covered only by the part of the inset that reaches it.
 */
export function coverOf(box: { left: number; right: number }, workspace: { left: number; right: number }, insets: SideCover): SideCover {
  const width = Math.max(0, box.right - box.left);
  const left = Math.min(width, Math.max(0, workspace.left + insets.left - box.left));
  const right = Math.min(width, Math.max(0, box.right - (workspace.right - insets.right)));
  return { left, right };
}

function pixels(value: string): number {
  const text = value.trim();
  if (!text.endsWith('px')) return 0;
  const number = Number.parseFloat(text);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** What the open overlay drawers cover of this element right now. */
export function drawerCover(element: Element | null): SideCover {
  const workspace = element?.closest('.workspace');
  if (!element || !workspace || typeof getComputedStyle === 'undefined') return NO_COVER;
  const style = getComputedStyle(workspace);
  const insets = {
    left: pixels(style.getPropertyValue('--drawer-left-inset')),
    right: pixels(style.getPropertyValue('--drawer-right-inset')),
  };
  if (insets.left === 0 && insets.right === 0) return NO_COVER;
  return coverOf(element.getBoundingClientRect(), workspace.getBoundingClientRect(), insets);
}

/**
 * The air kept between the top of the step caption and the drawing: a vertex that the frame
 * leaves just above the caption's edge still reads as clear of it.
 */
const CAPTION_AIR = 12;

/**
 * What covers a drawing's canvas: the open drawers, and the step caption of the folded walkthrough
 * standing over its bottom edge. The caption is a layer that takes no presses
 * (`.step-caption`), so it is not an inset of the workspace; it is read where it stands, and
 * only the part that overlaps this canvas counts — a caption centred over both drawings
 * covers the figure beside a flat drawing only where they meet.
 */
export function sceneCover(element: Element | null): SideCover {
  const sides = drawerCover(element);
  const caption = element?.closest('.workspace')?.querySelector('.step-caption');
  if (!element || !caption) return sides;
  const box = element.getBoundingClientRect();
  const over = caption.getBoundingClientRect();
  if (
    over.width <= 0 ||
    over.height <= 0 ||
    over.right <= box.left ||
    over.left >= box.right ||
    over.bottom <= box.top ||
    over.top >= box.bottom
  )
    return sides;
  const bottom = Math.min(box.height, Math.max(0, box.bottom - over.top + CAPTION_AIR));
  return bottom > 0 ? { ...sides, bottom } : sides;
}
