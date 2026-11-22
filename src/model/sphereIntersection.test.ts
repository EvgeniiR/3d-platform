import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq, radSign } from '../math/rad';
import { v3, v3int, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import { intersectLineSphere } from './sphereIntersection';

const sphere = { kind: 'sphere' as const, center: v3int(2, -4, 7), radiusSq: parseExact('25') };

describe('exact line–sphere intersection', () => {
  it('sweeps spatial secants, tangents and misses past the segment in both directions', () => {
    const direction = v3int(1, 2, 2);
    const normal1 = v3int(2, 1, -2);
    const normal2 = v3int(-2, 2, -1);
    for (let x = -12; x <= 12; x += 1) {
      for (let y = -12; y <= 12; y += 1) {
        // An orthogonal basis of length 3, with the line at squared distance (x² + y²)/4.
        const offset = vAdd(vScale(normal1, parseExact(`${x}/6`)), vScale(normal2, parseExact(`${y}/6`)));
        const closest = vAdd(sphere.center, offset);
        const a = vAdd(closest, vScale(direction, parseExact('2')));
        const b = vAdd(a, direction);
        const forward = intersectLineSphere(sphere, a, b);
        const backward = intersectLineSphere(sphere, b, a);
        if (!forward.ok || !backward.ok) throw new Error('Rational line coefficients must give exact intersections');
        const hits = forward.intersections;
        const distance = x * x + y * y;
        expect(hits).toHaveLength(distance < 100 ? 2 : distance === 100 ? 1 : 0);
        expect(backward.intersections).toHaveLength(hits.length);
        for (const [index, { branch, position }] of hits.entries()) {
          expect(branch).toBe(index === 0 ? 'first' : 'second');
          expect(radEq(vLenSq(vSub(position, sphere.center)), sphere.radiusSq)).toBe(true);
          expect(vIsZero(vCross(vSub(position, a), direction))).toBe(true);
          expect(radSign(vDot(vSub(position, a), direction))).toBe(-1);
          expect(vEq(position, backward.intersections[hits.length - index - 1].position)).toBe(true);
        }
        if (hits.length === 2) expect(radSign(vDot(vSub(hits[1].position, hits[0].position), direction))).toBe(1);
        if (distance === 0) expect(radEq(vLenSq(vSub(hits[1].position, hits[0].position)), parseExact('100'))).toBe(true);
      }
    }
  });

  it('distinguishes a degenerate line and an unsupported radical from a disjoint line', () => {
    expect(intersectLineSphere(sphere, sphere.center, sphere.center)).toEqual({
      ok: false,
      reason: 'Для прямой нужны две различные точки',
    });
    const from = vAdd(sphere.center, v3(parseExact('0'), parseExact('1+sqrt(2)'), parseExact('0')));
    expect(intersectLineSphere(sphere, from, vAdd(from, v3int(1, 0, 0)))).toEqual({
      ok: false,
      reason: 'Точки пересечения прямой со сферой не выражаются точно',
    });
    expect(intersectLineSphere(sphere, v3int(2, 2, 7), v3int(3, 2, 7))).toEqual({ ok: true, intersections: [] });
  });
});
