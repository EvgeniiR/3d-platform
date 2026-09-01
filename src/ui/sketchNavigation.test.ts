import { describe, expect, it } from 'vitest';
import {
  panSketchFrame,
  scaleSketchFrameAt,
  screenPointInSketch,
  sketchUnitsPerPixel,
} from './sketchNavigation';

const FRAME = { x: -9, y: -9, w: 18, h: 18 };
const WIDE_STAGE = { width: 1000, height: 500 };

describe('sketch navigation with SVG letterboxing', () => {
  it('uses one uniform scale for an 18×18 viewBox in a 1000×500 stage', () => {
    expect(sketchUnitsPerPixel(FRAME, WIDE_STAGE)).toBeCloseTo(18 / 500, 12);
    const topLeft = screenPointInSketch(FRAME, WIDE_STAGE, { x: 250, y: 0 });
    const bottomRight = screenPointInSketch(FRAME, WIDE_STAGE, { x: 750, y: 500 });
    const letterbox = screenPointInSketch(FRAME, WIDE_STAGE, { x: 0, y: 250 });
    expect(topLeft?.[0]).toBeCloseTo(-9, 12);
    expect(topLeft?.[1]).toBeCloseTo(-9, 12);
    expect(bottomRight?.[0]).toBeCloseTo(9, 12);
    expect(bottomRight?.[1]).toBeCloseTo(9, 12);
    expect(letterbox?.[0]).toBeCloseTo(-18, 12);
    expect(letterbox?.[1]).toBeCloseTo(0, 12);
  });

  it('pans both axes by the same user-units-per-pixel scale', () => {
    const panned = panSketchFrame(FRAME, { x: 100, y: -50 }, WIDE_STAGE);
    expect(panned).toEqual({ x: -12.6, y: -7.2, w: 18, h: 18 });
  });

  it('keeps a pinch anchor under a moving midpoint while scaling', () => {
    const anchor = screenPointInSketch(FRAME, WIDE_STAGE, { x: 250, y: 250 });
    if (!anchor) throw new Error('Expected a valid pinch anchor');
    expect(anchor[0]).toBeCloseTo(-9, 12);
    expect(anchor[1]).toBeCloseTo(0, 12);

    const scaled = scaleSketchFrameAt(FRAME, 0.5, anchor, { x: 350, y: 250 }, WIDE_STAGE);
    expect(scaled.x).toBeCloseTo(-10.8, 12);
    expect(scaled.y).toBeCloseTo(-4.5, 12);
    expect(scaled.w).toBe(9);
    expect(scaled.h).toBe(9);
    expect(screenPointInSketch(scaled, WIDE_STAGE, { x: 350, y: 250 })?.[0]).toBeCloseTo(anchor[0], 12);
    expect(screenPointInSketch(scaled, WIDE_STAGE, { x: 350, y: 250 })?.[1]).toBeCloseTo(anchor[1], 12);
  });
});
