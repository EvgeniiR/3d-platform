import { describe, expect, it } from 'vitest';
import { sketchBlobFrame } from '../../model/sketch';
import type { SketchBlob, SketchCircle } from '../../model/types';
import { circleFrom } from './sketchPlacement';
import { blobHandleGeometry, circleHandleGeometry, rotateAround, transformedBlobFrame, transformedCircle } from './sketchTransform';

const circle: SketchCircle = { id: 'c', cx: 1, cy: 2, rx: 4, ry: 2, rotation: 0, style: 'solid' } as SketchCircle;

describe('rotateAround', () => {
  it('turns counter-clockwise about the centre and comes back', () => {
    const turned = rotateAround([3, 0], [1, 0], 90);
    expect(turned[0]).toBeCloseTo(1);
    expect(turned[1]).toBeCloseTo(2);
    const back = rotateAround(turned, [1, 0], -90);
    expect(back[0]).toBeCloseTo(3);
    expect(back[1]).toBeCloseTo(0);
  });
});

describe('circle handles', () => {
  it('stand on the two axes and above the top by the gap, turned with the circle', () => {
    const handles = circleHandleGeometry({ ...circle, rotation: 90 }, 1);
    expect(handles.x[0]).toBeCloseTo(1);
    expect(handles.x[1]).toBeCloseTo(6);
    expect(handles.y[0]).toBeCloseTo(-1);
    expect(handles.y[1]).toBeCloseTo(2);
    expect(handles.rotate[0]).toBeCloseTo(-2);
  });

  it('dragging the x handle sets rx from the pointer in the circle’s own frame, and leaves ry', () => {
    const moved = transformedCircle({ kind: 'circle-x', circle, start: [5, 2] }, [8, 2]);
    expect(moved.rx).toBeCloseTo(7);
    expect(moved.ry).toBe(2);
  });

  it('dragging the rotate handle straight above the centre leaves the circle upright, to its left turns it a quarter', () => {
    expect(transformedCircle({ kind: 'circle-rotate', circle, start: [1, 4] }, [1, 9]).rotation).toBeCloseTo(0);
    expect(transformedCircle({ kind: 'circle-rotate', circle, start: [1, 4] }, [-5, 2]).rotation).toBeCloseTo(90);
  });
});

describe('cloud transform', () => {
  const blob = {
    id: 'b',
    path: [
      [-2, -1],
      [2, -1],
      [2, 1],
      [-2, 1],
    ],
    label: '',
  } as unknown as SketchBlob;

  it('keeps the top left corner while the lower right handle is dragged', () => {
    const frame = sketchBlobFrame(blob);
    if (!frame) throw new Error('frame');
    const handles = blobHandleGeometry(frame, 1);
    const target = transformedBlobFrame({ kind: 'blob-resize', blob, start: handles.resize, frame }, [5, -4], 1);
    const anchor = blobHandleGeometry(target, 1).anchor;
    expect(anchor[0]).toBeCloseTo(handles.anchor[0]);
    expect(anchor[1]).toBeCloseTo(handles.anchor[1]);
    expect(target.width).toBeGreaterThan(frame.width);
  });
});

describe('circleFrom', () => {
  it('reads both half-extents separately, and rounds a nearly round drag only when asked', () => {
    expect(circleFrom([0, 0], [5, 4.8], false)).toEqual({ cx: 0, cy: 0, rx: 5, ry: 4.8 });
    expect(circleFrom([0, 0], [5, 4.8], true)).toEqual({ cx: 0, cy: 0, rx: 4.9, ry: 4.9 });
    expect(circleFrom([0, 0], [5, 2], true)).toEqual({ cx: 0, cy: 0, rx: 5, ry: 2 });
  });
});
