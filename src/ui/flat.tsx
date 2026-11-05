/**
 * What the two flat drawings — the net and the detached drawing — share.
 *
 * A segment's styling is set once in the model, and both drawings must show it the same
 * way: a red bold vector stays a red bold vector everywhere. To keep them from drifting
 * apart, they are drawn by one piece of code.
 */

import type { ReactNode } from 'react';
import type { Pt2 } from '../geometry/vec';
import { cssColor } from '../scene/palette';
import './flatDrawing.css';

/** A segment's styling, already parsed: the colour is a ready CSS string. */
export interface FlatStyle {
  color: string;
  bold?: boolean;
  arrow?: boolean;
  /** Dashed over its whole length, whatever hides it (`Segment.dashed`). */
  dashed?: boolean;
  /**
   * A polyhedron edge, not a construction drawn over it.
   *
   * Needed by exactly one rule: a vector's line stops short of its end to leave room for the
   * arrowhead, but an edge's end is a vertex where other edges meet, and a shortened line
   * would leave a hole in the frame. An edge is drawn whole and the arrowhead is set at the
   * vertex.
   */
  edge?: boolean;
}

/** Screen geometry for picking objects on the SVG drawings. */
export function svgScreenPoint(svg: SVGSVGElement, at: Pt2): Pt2 | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = new DOMPoint(at[0], at[1]).matrixTransform(matrix);
  return [point.x, point.y];
}

export function screenSegmentDistance(point: Pt2, from: Pt2, to: Pt2): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-12) return Math.hypot(point[0] - from[0], point[1] - from[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / lengthSq));
  return Math.hypot(point[0] - (from[0] + dx * t), point[1] - (from[1] + dy * t));
}

/**
 * The styling of the figure's constructions. The key is the object's identifier in the model,
 * and circles sit in the same lookup as segments: both drawings ask for the styling the same
 * way, and a red bold line stays a red bold line everywhere.
 */
export function flatStyles(
  segments: readonly { id: string; kind?: 'edge' | 'drawn'; color: number; bold?: boolean; arrow?: boolean; dashed?: boolean }[],
  circles: readonly { id: string; color: number; bold?: boolean }[] = [],
): Map<string, FlatStyle> {
  return new Map([
    ...segments.map((segment): [string, FlatStyle] => [
      segment.id,
      {
        color: cssColor(segment.color),
        bold: segment.bold,
        arrow: segment.arrow,
        dashed: segment.dashed,
        edge: segment.kind === 'edge',
      },
    ]),
    ...circles.map((circle): [string, FlatStyle] => [circle.id, { color: cssColor(circle.color), bold: circle.bold }]),
  ]);
}

/**
 * A segment on the surface is shown in pieces — one per face — and its identifier gets a
 * face mark. The styling is taken from the original segment.
 */
export function baseSegmentId(id: string): string {
  const at = id.indexOf('@');
  return at < 0 ? id : id.slice(0, at);
}

/** The arrowhead triangle at the end `b`. The points are already in SVG coordinates. */
function arrowPoints(a: Pt2, b: Pt2, size: number): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return '';
  const head = Math.min(size, length * 0.4);
  const ux = dx / length;
  const uy = dy / length;
  const baseX = b[0] - ux * head;
  const baseY = b[1] - uy * head;
  const wing = head * 0.36;
  return [`${b[0]},${b[1]}`, `${baseX - uy * wing},${baseY + ux * wing}`, `${baseX + uy * wing},${baseY - ux * wing}`].join(' ');
}

/**
 * A bold line of a flat drawing — a class, never an attribute.
 *
 * Both drawings keep their widths in the stylesheet, in screen pixels stepped by
 * `--flat-line`, and an SVG presentation attribute loses to any CSS rule:
 * `stroke-width="4.5"` on a line already classed `.proj-drawn` did exactly nothing, and
 * «Сделать прямую жирной» never reached a flat drawing at all. Both panels wear the same
 * class, so a bold line stays bold everywhere.
 */
export function flatBoldClass(bold: boolean | undefined): string {
  return bold ? ' flat-bold' : '';
}

/**
 * A dashed line of a flat drawing — a class, for the reason `flatBoldClass` is one. The dash is
 * the line's own look, so a drawing that also dashes hidden lines leaves this one at full
 * strength (`dashedOverHidden`): "hidden from here" is not what it says.
 */
export function flatDashedClass(dashed: boolean | undefined): string {
  return dashed ? ' flat-dashed' : '';
}

/** The hidden-line class of a flat drawing's edge, unless the line is dashed by its own style. */
export function dashedOverHidden(style: FlatStyle | undefined, hiddenDashed: boolean): string {
  return hiddenDashed && !style?.dashed ? ' proj-hidden' : '';
}

/**
 * A drawing segment with its own styling. A vector's line stops short of its end:
 * otherwise it would stick out of the arrowhead's tip.
 */
export function FlatSegment({
  className,
  a,
  b,
  style,
  head,
}: {
  className: string;
  a: Pt2;
  b: Pt2;
  style: FlatStyle | undefined;
  /** The arrowhead length in drawing units. */
  head: number;
}): ReactNode {
  const color = style?.color;
  const classes = `${className}${flatBoldClass(style?.bold)}${flatDashedClass(style?.dashed)}`;
  if (!style?.arrow) {
    return <line className={classes} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} vectorEffect="non-scaling-stroke" />;
  }

  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const cut = style.edge ? 0 : Math.min(head, length * 0.4) * 0.85;
  const tip: Pt2 = [b[0] - (dx / length) * cut, b[1] - (dy / length) * cut];

  return (
    <g>
      <line className={classes} x1={a[0]} y1={a[1]} x2={tip[0]} y2={tip[1]} stroke={color} vectorEffect="non-scaling-stroke" />
      <polygon data-testid="flat-arrow" points={arrowPoints(a, b, head)} fill={color} />
    </g>
  );
}
