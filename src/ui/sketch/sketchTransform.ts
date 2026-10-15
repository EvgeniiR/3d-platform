/**
 * The handles a selected circle or cloud carries (stretch, rotate) and what dragging one does
 * to the shape. Pure: the panel supplies the pointer in sketch coordinates and the handle gap.
 */

import type { SketchBlobFrame } from '../../model/sketch';
import type { SketchBlob, SketchCircle } from '../../model/types';
import { SKETCH_UNIT as UNIT } from './SketchArtwork';
import type { Pt2 } from './sketchView';

export type TransformPayload =
  | { kind: 'circle-x' | 'circle-y' | 'circle-rotate'; circle: SketchCircle; start: Pt2 }
  | {
      kind: 'blob-resize' | 'blob-rotate';
      blob: SketchBlob;
      start: Pt2;
      frame: SketchBlobFrame;
    };

export function rotateAround(point: Pt2, centre: Pt2, degrees: number): Pt2 {
  const radians = (degrees * Math.PI) / 180;
  const dx = point[0] - centre[0];
  const dy = point[1] - centre[1];
  return [centre[0] + dx * Math.cos(radians) - dy * Math.sin(radians), centre[1] + dx * Math.sin(radians) + dy * Math.cos(radians)];
}

export interface BlobHandles {
  corners: [Pt2, Pt2, Pt2, Pt2];
  top: Pt2;
  resize: Pt2;
  rotate: Pt2;
  anchor: Pt2;
}

export function blobHandleGeometry(frame: SketchBlobFrame, gap: number): BlobHandles {
  const centre: Pt2 = [frame.cx, frame.cy];
  const local = (x: number, y: number): Pt2 => rotateAround([frame.cx + x, frame.cy + y], centre, frame.rotation);
  const top = local(0, frame.height / 2);
  return {
    corners: [
      local(-frame.width / 2, frame.height / 2),
      local(frame.width / 2, frame.height / 2),
      local(frame.width / 2, -frame.height / 2),
      local(-frame.width / 2, -frame.height / 2),
    ],
    top,
    resize: local(frame.width / 2, -frame.height / 2),
    rotate: local(0, frame.height / 2 + gap),
    anchor: local(-frame.width / 2, frame.height / 2),
  };
}

export interface CircleHandles {
  centre: Pt2;
  x: Pt2;
  y: Pt2;
  rotate: Pt2;
}

export function circleHandleGeometry(circle: SketchCircle, gap: number): CircleHandles {
  const centre: Pt2 = [circle.cx, circle.cy];
  const rotation = circle.rotation ?? 0;
  return {
    centre,
    x: rotateAround([circle.cx + circle.rx, circle.cy], centre, rotation),
    y: rotateAround([circle.cx, circle.cy + circle.ry], centre, rotation),
    rotate: rotateAround([circle.cx, circle.cy + circle.ry + gap], centre, rotation),
  };
}

/** The circle after its handle was dragged to `spot` (sketch coordinates). */
export function transformedCircle(payload: Extract<TransformPayload, { circle: SketchCircle }>, spot: Pt2): SketchCircle {
  const circle = payload.circle;
  if (payload.kind === 'circle-rotate') {
    return { ...circle, rotation: (Math.atan2(spot[1] - circle.cy, spot[0] - circle.cx) * 180) / Math.PI - 90 };
  }
  const local = rotateAround(spot, [circle.cx, circle.cy], -(circle.rotation ?? 0));
  return {
    ...circle,
    rx: payload.kind === 'circle-x' ? Math.abs(local[0] - circle.cx) : circle.rx,
    ry: payload.kind === 'circle-y' ? Math.abs(local[1] - circle.cy) : circle.ry,
  };
}

/** The frame a cloud takes when its handle is dragged to `spot` (sketch coordinates). */
export function transformedBlobFrame(
  payload: Extract<TransformPayload, { blob: SketchBlob }>,
  spot: Pt2,
  handleGap: number,
): SketchBlobFrame {
  const { frame } = payload;
  if (payload.kind === 'blob-resize') {
    const anchor = blobHandleGeometry(frame, handleGap).anchor;
    const localPointer = rotateAround(spot, anchor, -frame.rotation);
    const width = Math.max(UNIT, localPointer[0] - anchor[0]);
    const height = Math.max(UNIT, anchor[1] - localPointer[1]);
    const centreOffset = rotateAround([anchor[0] + width / 2, anchor[1] - height / 2], anchor, frame.rotation);
    return { cx: centreOffset[0], cy: centreOffset[1], width, height, rotation: frame.rotation };
  }
  const centre: Pt2 = [frame.cx, frame.cy];
  const start = Math.atan2(payload.start[1] - centre[1], payload.start[0] - centre[0]);
  const current = Math.atan2(spot[1] - centre[1], spot[0] - centre[0]);
  return { ...frame, rotation: frame.rotation + ((current - start) * 180) / Math.PI };
}
