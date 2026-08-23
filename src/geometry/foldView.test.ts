import { describe, expect, test } from 'vitest';
import {
  FOLD_VIEW_MIN_NORMAL_SHARE,
  readableFoldDirection,
  type Direction3,
} from './foldView';

function unit(value: Direction3): Direction3 {
  const length = Math.hypot(...value);
  return [value[0] / length, value[1] / length, value[2] / length];
}

function dot(a: Direction3, b: Direction3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

describe('final fold viewing direction', () => {
  test('a grid of directions and normals remains finite, normalized, and readable', () => {
    const directions: Direction3[] = [];
    for (const x of [-1, -0.35, 0, 0.4, 1]) {
      for (const y of [-1, -0.2, 0.3, 1]) {
        for (const z of [-1, -0.1, 0, 0.6, 1]) {
          if (x !== 0 || y !== 0 || z !== 0) directions.push(unit([x, y, z]));
        }
      }
    }
    const normals = ([
      [0, 0, 1],
      [1, 0, 0],
      [0, -1, 0],
      [1, 2, 3],
      [-2, 1, 0.5],
    ] as Direction3[]).map(unit);

    for (const normal of normals) {
      for (const direction of directions) {
        const result = readableFoldDirection(direction, normal);
        expect(result).not.toBeNull();
        if (!result) continue;
        expect(result.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...result)).toBeCloseTo(1, 12);
        expect(Math.abs(dot(result, normal))).toBeGreaterThanOrEqual(FOLD_VIEW_MIN_NORMAL_SHARE - 1e-12);
      }
    }
  });

  test('already readable normalized directions are unchanged', () => {
    const normal = unit([1, -2, 3]);
    for (const direction of [normal, unit([1, 1, 1]), unit([-2, 1, -1])]) {
      if (Math.abs(dot(direction, normal)) < FOLD_VIEW_MIN_NORMAL_SHARE) continue;
      const result = readableFoldDirection(direction, normal);
      result?.forEach((value, index) => expect(value).toBeCloseTo(direction[index], 14));
    }
  });

  test('the adjustment is continuous at either readability boundary', () => {
    const normal: Direction3 = [0, 0, 1];
    const epsilon = 1e-7;
    for (const sign of [-1, 1]) {
      const at = (share: number): Direction3 => [Math.sqrt(1 - share * share), 0, sign * share];
      const below = readableFoldDirection(at(FOLD_VIEW_MIN_NORMAL_SHARE - epsilon), normal);
      const above = readableFoldDirection(at(FOLD_VIEW_MIN_NORMAL_SHARE + epsilon), normal);
      expect(below).not.toBeNull();
      expect(above).not.toBeNull();
      if (!below || !above) continue;
      expect(Math.hypot(
        below[0] - above[0],
        below[1] - above[1],
        below[2] - above[2],
      )).toBeLessThan(3 * epsilon);
    }
  });
});
