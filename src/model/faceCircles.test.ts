import { describe, expect, it } from 'vitest';
import { RAD_ONE, radAdd, radEq, radFromInt, radSqrtRat } from '../math/rad';
import { rat } from '../math/rational';
import { v3, v3int, type V3 } from '../math/vec3';
import { faceCircumcircle, faceIncircle } from './faceCircles';

const int = radFromInt;
const sqrt = (n: number) => radSqrtRat(rat(BigInt(n)));

function expectCircle(outcome: ReturnType<typeof faceIncircle>, center: V3, radiusSq: number) {
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  expect(radEq(outcome.circle.center.x, center.x)).toBe(true);
  expect(radEq(outcome.circle.center.y, center.y)).toBe(true);
  expect(radEq(outcome.circle.center.z, center.z)).toBe(true);
  expect(radEq(outcome.circle.radiusSq, int(radiusSq))).toBe(true);
}

describe('circles of a face', () => {
  const right = [v3int(0, 0, 0), v3int(3, 0, 0), v3int(0, 4, 0)];

  it('inscribes a circle in the 3-4-5 triangle', () => {
    // r = (a + b − c)/2 = 1, and the centre stands one unit off both legs.
    expectCircle(faceIncircle(right), v3int(1, 1, 0), 1);
  });

  it('circumscribes the right triangle around the middle of its hypotenuse', () => {
    const outcome = faceCircumcircle(right);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(radEq(outcome.circle.center.x, { terms: [{ r: 1n, c: rat(3n, 2n) }] })).toBe(true);
    expect(radEq(outcome.circle.center.y, int(2))).toBe(true);
    expect(radEq(outcome.circle.center.z, int(0))).toBe(true);
    expect(radEq(outcome.circle.radiusSq, { terms: [{ r: 1n, c: rat(25n, 4n) }] })).toBe(true);
  });

  it('puts both centres of an equilateral triangle in one place', () => {
    const triangle = [v3int(0, 0, 0), v3int(2, 0, 0), v3(RAD_ONE, sqrt(3), radFromInt(0))];
    const inscribed = faceIncircle(triangle);
    const around = faceCircumcircle(triangle);
    expect(inscribed.ok && around.ok).toBe(true);
    if (!inscribed.ok || !around.ok) return;
    expect(radEq(inscribed.circle.center.y, around.circle.center.y)).toBe(true);
    expect(radEq(inscribed.circle.center.x, around.circle.center.x)).toBe(true);
  });

  it('gives a square both circles', () => {
    const square = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(0, 2, 0)];
    expectCircle(faceIncircle(square), v3int(1, 1, 0), 1);
    expectCircle(faceCircumcircle(square), v3int(1, 1, 0), 2);
  });

  it('works on a face standing away from the coordinate planes', () => {
    const shifted = [v3int(1, 1, 5), v3int(4, 1, 5), v3int(1, 5, 5)];
    expectCircle(faceIncircle(shifted), v3int(2, 2, 5), 1);
  });

  it('refuses a circumcircle for a quadrilateral that is not cyclic', () => {
    // A trapezium with unequal legs: three vertices define a circle, the fourth misses it.
    const trapezium = [v3int(0, 0, 0), v3int(4, 0, 0), v3int(3, 2, 0), v3int(0, 2, 0)];
    const outcome = faceCircumcircle(trapezium);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain('не лежат на одной окружности');
  });

  it('refuses an incircle for a rectangle, and grants its circumcircle', () => {
    const rectangle = [v3int(0, 0, 0), v3int(4, 0, 0), v3int(4, 2, 0), v3int(0, 2, 0)];
    const inscribed = faceIncircle(rectangle);
    expect(inscribed.ok).toBe(false);
    if (!inscribed.ok) expect(inscribed.reason).toContain('вписать окружность');
    expectCircle(faceCircumcircle(rectangle), v3int(2, 1, 0), 5);
  });

  it('inscribes a circle in a rhombus, which has no circumcircle', () => {
    const rhombus = [v3int(0, 0, 0), v3int(4, 3, 0), v3int(8, 0, 0), v3int(4, -3, 0)];
    const inscribed = faceIncircle(rhombus);
    expect(inscribed.ok).toBe(true);
    if (inscribed.ok) {
      expect(radEq(inscribed.circle.center.x, int(4))).toBe(true);
      // The distance from the centre to a side: 12/5, so r² = 144/25.
      expect(radEq(inscribed.circle.radiusSq, { terms: [{ r: 1n, c: rat(144n, 25n) }] })).toBe(true);
    }
    expect(faceCircumcircle(rhombus).ok).toBe(false);
  });

  it('says plainly when the sides have no exact length', () => {
    // |P₁P₀|² = (1+√2)² + 1 = 4 + 2√2, and √(4+2√2) is not a sum of our radicals.
    const awkward = [v3int(0, 0, 0), v3(radAdd(RAD_ONE, sqrt(2)), RAD_ONE, radFromInt(0)), v3int(0, 1, 0)];
    const inscribed = faceIncircle(awkward);
    expect(inscribed.ok).toBe(false);
    if (!inscribed.ok) expect(inscribed.reason).toContain('не выражаются точно');
    // The circumcentre needs no lengths at all, so it survives the same face.
    expect(faceCircumcircle(awkward).ok).toBe(true);
  });

  it('refuses a degenerate face', () => {
    const line = [v3int(0, 0, 0), v3int(1, 0, 0), v3int(2, 0, 0)];
    expect(faceIncircle(line).ok).toBe(false);
    expect(faceCircumcircle(line).ok).toBe(false);
  });
});
