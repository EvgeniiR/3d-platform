import { describe, expect, it } from 'vitest';
import { dist, type Vec } from '../../geometry/vec';
import { setAppLocale } from '../../i18n/locale';
import { arc, reading, rightAngle, viewCamera, type Pixel } from './diagramGeometry';

const origin: Vec = [0, 0, 0];

describe('orthographic drawing and the classroom hand', () => {
  it('maps a press anywhere inside the grip to the same world movement on every sized plate', () => {
    const anchor: Vec = [0.6, -1.3, 1],
      end: Vec = [2.3, 0.2, 1];
    for (const width of [640, 1280, 1920]) {
      for (const height of [480, 800, 1080]) {
        for (const yaw of [-2, 0, 0.7, 1.35]) {
          const camera = viewCamera(
            { x: 24, y: 130, width, height },
            {
              rect: [0.35, 0.1, 0.6, 0.7],
              target: [1, -2, 2],
              eye: [Math.cos(yaw), Math.sin(yaw), 0.7],
              radius: 4,
            },
          );
          const [ax, ay] = camera.project(anchor),
            [ex, ey] = camera.project(end);
          for (const t of [-0.4, 0, 0.3, 1.7]) {
            const press: Pixel = [ax - 18, ay + 11];
            const hand = camera.hand(anchor, press, [press[0] + (ex - ax) * t, press[1] + (ey - ay) * t]);
            expect(hand.along(anchor, end)).toBeCloseTo(t, 10);
            expect(hand.deltaAlong(anchor, end)).toBeCloseTo(t, 10);
            const point = hand.onPlane(anchor, [0, 0, 1])!;
            const expected: Vec = [anchor[0] + t * (end[0] - anchor[0]), anchor[1] + t * (end[1] - anchor[1]), 1];
            expect(dist(point, expected)).toBeLessThan(1e-9);
          }
        }
      }
    }
  });

  it('anchors two independent screen axes for a planar move and declines a plane parallel to the eye', () => {
    const camera = viewCamera({ x: 20, y: 30, width: 650, height: 400 }, { eye: [0, 0, 2], up: [0, 0, 1], radius: 4 });
    const press = camera.project(origin);
    const hand = camera.hand(origin, press, [press[0] + 50, press[1] - 100]);
    expect(hand.dx).toBe(0.125);
    expect(hand.dy).toBe(-0.25);
    expect(hand.onPlane(origin, [0, 0, 1])).toEqual([1, 2, 0]);
    expect(hand.onPlane(origin, [0, 1, 0])).toBeNull();
    expect(hand.along(origin, [0, 0, 4])).toBe(0);
  });

  it('sizes a circle to the short side of its inset and preserves its right-angle and arc constructions in space', () => {
    const camera = viewCamera(
      { x: 10, y: 80, width: 1200, height: 600 },
      {
        rect: [0.4, 0.2, 0.5, 0.5],
        eye: [0, 0, 1],
        up: [0, 1, 0],
        radius: 3,
      },
    );
    expect(camera.rect).toEqual({ x: 490, y: 200, width: 600, height: 300 });
    expect(camera.project(origin)).toEqual([790, 350]);
    expect(camera.project([3, 0, 0])).toEqual([940, 350]);
    expect(rightAngle(origin, [2, 0, 0], [0, 3, 0], 0.5).points).toEqual([
      [0.5, 0, 0],
      [0.5, 0.5, 0],
      [0, 0.5, 0],
    ]);
    expect(rightAngle(origin, [1, 0, 0], [2, 1, 0], 0.5).points).toEqual([]);
    for (const phi of [0.06, 0.7, Math.PI / 2, 2.9]) {
      const end: Vec = [Math.cos(phi), 0, Math.sin(phi)];
      const { points } = arc(origin, [1, 0, 0], end, 0.8);
      expect(dist(points[0], [0.8, 0, 0])).toBeLessThan(1e-9);
      expect(dist(points.at(-1)!, [0.8 * end[0], 0, 0.8 * end[2]])).toBeLessThan(1e-9);
      for (const point of points) {
        expect(dist(point, origin)).toBeCloseTo(0.8, 12);
        expect(point[1]).toBe(0);
      }
    }
  });

  it('keeps a broad construction inside a narrow inset through scene resizing', () => {
    for (const width of [360, 480, 600, 960, 1600]) {
      const rect = { x: 70, y: 130, width, height: 510 };
      const camera = viewCamera(rect, { eye: [0, 0, 1], radius: 2.4, minWidth: 8 });
      const [left] = camera.project([-4, 0, 0]),
        [right] = camera.project([4, 0, 0]);
      expect(left).toBeGreaterThanOrEqual(rect.x);
      expect(right).toBeLessThanOrEqual(rect.x + width);
      expect(right - left).toBeCloseTo(Math.min(width, (8 * 510) / 4.8));
    }
  });

  it('preserves exact and explicitly rounded values in both classroom languages', () => {
    for (const locale of ['en', 'ru'] as const) {
      setAppLocale(locale);
      expect(reading(3, 2)).toBe('3');
      expect(reading(0.25, 2)).toBe(locale === 'en' ? '0.25' : '0,25');
      expect(reading(Math.SQRT2, 2)).toBe(locale === 'en' ? '≈ 1.41' : '≈ 1,41');
    }
  });
});
