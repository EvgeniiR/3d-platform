/**
 * The screen ↔ sketch mapping every pointer decision on the “Sketch” page is made through.
 *
 * The sketch stays plain numbers with the y axis up; the page draws them in an SVG whose
 * y axis points down and whose frame pans and zooms. Hit testing, snapping and the gesture
 * machine take this mapping as an argument instead of reaching for the DOM, so each of them
 * runs in a node test with a hand-made mapping.
 */

import type { RefObject } from 'react';
import type { ViewBox } from '../flatFrame';
import { gridUnitsPerPixel } from './sketchGrid';

export type Pt2 = [number, number];

/** What a pointer event contributes to a decision: where it is and what kind of pointer it is. */
export type SketchPointer = Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>;

export interface SketchView {
  /** The place of a screen position in the sketch's coordinates; `null` while the page has no layout. */
  toModel(client: { clientX: number; clientY: number }): Pt2 | null;
  /** The screen position (client pixels) of a sketch point; `null` while the page has no layout. */
  toScreen(point: Pt2): Pt2 | null;
  /** Sketch units per screen pixel (the SVG scales uniformly); 0 while unknown. */
  unitsPerPixel: number;
}

/** The sketch's y axis points up, the SVG's down. */
export function toSvg([x, y]: Pt2): Pt2 {
  return [x, -y];
}

/**
 * The mapping of a laid-out SVG whose user space is the sketch with y flipped (`toSvg`), shown
 * through `box`. The SVG only ever pans and zooms uniformly (`preserveAspectRatio` keeps it
 * so), so one scalar converts either axis; it is read from the live element when asked, the
 * way a pointer event needs it.
 */
export function svgSketchView(svgRef: RefObject<SVGSVGElement | null>, box: ViewBox | null): SketchView {
  return {
    get unitsPerPixel() {
      const rect = svgRef.current?.getBoundingClientRect();
      return box && rect ? gridUnitsPerPixel(box, rect) : 0;
    },
    toModel(client) {
      const matrix = svgRef.current?.getScreenCTM();
      if (!matrix) return null;
      const user = new DOMPoint(client.clientX, client.clientY).matrixTransform(matrix.inverse());
      return [user.x, -user.y];
    },
    toScreen(point) {
      const matrix = svgRef.current?.getScreenCTM();
      if (!matrix) return null;
      const [x, y] = toSvg(point);
      const mapped = new DOMPoint(x, y).matrixTransform(matrix);
      return [mapped.x, mapped.y];
    },
  };
}
