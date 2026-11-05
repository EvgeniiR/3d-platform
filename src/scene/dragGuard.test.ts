import { describe, expect, it } from 'vitest';
import {
  acceptsDelta,
  continuityBudget,
  DRAG_RADIUS_CAP,
  DRAG_SCALE_SLACK,
  refitDecision,
  worldPerPixelAt,
  worldPerPixelParallel,
} from './dragGuard';

/** An ordinary drag: the grab point is close to the camera, the scene is the size of a cube with side 4. */
const limits = { worldPerPixel: 0.05, sceneRadius: 5 };

describe('drag continuity', () => {
  it('an ordinary drag passes every frame in a row', () => {
    for (let frame = 0; frame < 50; frame += 1) {
      expect(acceptsDelta(0.3, 6, limits)).toBe(true);
    }
  });

  it('the frame from the audit is rejected', () => {
    // 11 px of pointer gave 3678 → 5931 in x on a drag where the world scale is hundredths.
    expect(acceptsDelta(2253, 11, limits)).toBe(false);
  });

  it('zero screen displacement still allows movement', () => {
    // pointermove also arrives with zero displacement: without a floor the drag would stand still.
    expect(continuityBudget(0, limits)).toBeCloseTo(limits.worldPerPixel * DRAG_SCALE_SLACK, 12);
    expect(acceptsDelta(limits.worldPerPixel * DRAG_SCALE_SLACK, 0, limits)).toBe(true);
  });

  it('the budget boundary is inclusive', () => {
    const budget = continuityBudget(6, limits);
    expect(acceptsDelta(budget, 6, limits)).toBe(true);
    expect(acceptsDelta(budget * (1 + 1e-12), 6, limits)).toBe(false);
  });

  it('on a fast gesture the budget is capped by the scene radius and does not grow linearly', () => {
    expect(continuityBudget(10000, limits)).toBe(limits.sceneRadius * DRAG_RADIUS_CAP);
  });

  it('a non-numeric displacement is rejected without an exception', () => {
    expect(acceptsDelta(Number.NaN, 6, limits)).toBe(false);
    expect(acceptsDelta(Number.POSITIVE_INFINITY, 6, limits)).toBe(false);
    expect(acceptsDelta(1, Number.NaN, limits)).toBe(false);
  });
});

describe('camera frame fitting', () => {
  const steady = { requested: false, sceneRadius: 5, fittedRadius: 5, dragging: false };

  it('small coordinate edits do not touch the frame', () => {
    expect(refitDecision({ ...steady, sceneRadius: 5.5 })).toBe('no');
  });

  it('a noticeable growth of the figure refits the frame', () => {
    expect(refitDecision({ ...steady, sceneRadius: 8 })).toBe('now');
    expect(refitDecision({ ...steady, sceneRadius: 3 })).toBe('now');
    expect(refitDecision({ ...steady, requested: true })).toBe('now');
  });

  it('the camera does not move during a drag, but the frame is not lost', () => {
    expect(refitDecision({ ...steady, sceneRadius: 8, dragging: true })).toBe('later');
    expect(refitDecision({ ...steady, requested: true, dragging: true })).toBe('later');
    // There is no reason to refit the frame — nothing to defer either.
    expect(refitDecision({ ...steady, dragging: true })).toBe('no');
  });

  it('the first frame is always fitted', () => {
    expect(refitDecision({ ...steady, fittedRadius: 0 })).toBe('now');
    expect(refitDecision({ ...steady, fittedRadius: 0, followsSize: false })).toBe('now');
  });

  it('a scene without a figure keeps its view whatever a construction does to its size, until a fit is requested', () => {
    const still = { ...steady, followsSize: false };
    for (const sceneRadius of [0.5, 3, 5, 5.5, 8, 40]) {
      expect(refitDecision({ ...still, sceneRadius }), `radius ${sceneRadius}`).toBe('no');
      expect(refitDecision({ ...still, sceneRadius, dragging: true }), `radius ${sceneRadius}, dragging`).toBe('no');
    }
    expect(refitDecision({ ...still, requested: true })).toBe('now');
    expect(refitDecision({ ...still, requested: true, dragging: true })).toBe('later');
  });
});

describe('worldPerPixelAt', () => {
  const fov = (42 * Math.PI) / 180;

  it('on a perpendicular ray it equals the frame height divided by the pixels', () => {
    const distance = 20;
    const height = 900;
    // Half the frame at this distance is distance·tg(fov/2); the whole frame is twice that.
    const analytic = (2 * distance * Math.tan(fov / 2)) / height;
    expect(worldPerPixelAt({ distance, cosIncidence: 1, fov, height })).toBeCloseTo(analytic, 12);
  });

  it('an oblique ray stretches the pixel along the drag surface', () => {
    const straight = worldPerPixelAt({ distance: 20, cosIncidence: 1, fov, height: 900 });
    const oblique = worldPerPixelAt({ distance: 20, cosIncidence: 0.5, fov, height: 900 });
    expect(oblique).toBeCloseTo(straight * 2, 12);
  });

  it('the allowance covers the pointer moving from a right angle to the grazing limit', () => {
    // The scale is taken at the grab point; toward the horizon it grows, and the allowance must
    // cover that, otherwise a legitimate oblique drag would run into the continuity rule.
    // A ray flatter than 0.12 in cosine does not reach the calculation: the gesture is rejected earlier.
    const straight = worldPerPixelAt({ distance: 20, cosIncidence: 1, fov, height: 900 });
    const grazing = worldPerPixelAt({ distance: 20, cosIncidence: 0.12, fov, height: 900 });
    expect(grazing / straight).toBeLessThan(DRAG_SCALE_SLACK);
  });
});

describe('worldPerPixelParallel', () => {
  it('equals the perspective scale at the orbit centre, over a grid', () => {
    let checked = 0;
    for (const distance of [2, 7, 20, 90])
      for (const fovDegrees of [20, 42, 70])
        for (const height of [200, 600, 1080, 2160]) {
          const fov = (fovDegrees * Math.PI) / 180;
          for (const cosIncidence of [1, 0.6, 0.12]) {
            const perspective = worldPerPixelAt({ distance, cosIncidence, fov, height });
            const parallel = worldPerPixelParallel({ halfHeight: distance * Math.tan(fov / 2), cosIncidence, height });
            expect(parallel / perspective, `${distance} ${fovDegrees} ${height} ${cosIncidence}`).toBeCloseTo(1, 12);
            checked += 1;
          }
        }
    expect(checked).toBe(4 * 3 * 4 * 3);
  });

  it('grows as one over the incidence cosine and is unbounded on a zero-height canvas', () => {
    const straight = worldPerPixelParallel({ halfHeight: 5, cosIncidence: 1, height: 800 });
    for (const cos of [0.9, 0.5, 0.2, -0.5]) {
      expect(worldPerPixelParallel({ halfHeight: 5, cosIncidence: cos, height: 800 })).toBeCloseTo(straight / Math.abs(cos), 12);
    }
    expect(worldPerPixelParallel({ halfHeight: 5, cosIncidence: 0, height: 800 })).toBeCloseTo(straight * 1000, 9);
    expect(worldPerPixelParallel({ halfHeight: 5, cosIncidence: 1, height: 0 })).toBe(Infinity);
  });
});
