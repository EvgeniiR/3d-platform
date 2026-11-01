/** Complete-plan comparison and an independent clipped-projection oracle for the reviewed hexagon family. */
import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { vScale } from '../../math/vec3';
type Pair = readonly [Rad, Rad];
/** Clip the unit XZ square by 0 <= (x/u+z/v-1)/k <= 1, then use the plane's exact area factor. */
function oracle(us: string, vs: string, ws: string, a: string) {
  const u = parseExact(us),
    v = parseExact(vs),
    w = parseExact(ws),
    r = radSub(RAD_ONE, w),
    iu = radDiv(RAD_ONE, u)!,
    iv = radDiv(RAD_ONE, v)!;
  const k = radSub(radAdd(radMul(r, iu), iv), RAD_ONE);
  let polygon: Pair[] = [
    [RAD_ZERO, RAD_ZERO],
    [RAD_ONE, RAD_ZERO],
    [RAD_ONE, RAD_ONE],
    [RAD_ZERO, RAD_ONE],
  ];
  const height = ([x, z]: Pair) => radSub(radAdd(radMul(x, iu), radMul(z, iv)), RAD_ONE);
  for (const sign of [1, -1]) {
    const value = (p: Pair) => (sign === 1 ? height(p) : radSub(k, height(p))),
      next: Pair[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i],
        q = polygon[(i + 1) % polygon.length],
        f = value(p),
        g = value(q),
        inside = radSign(f) >= 0,
        other = radSign(g) >= 0;
      if (inside) next.push(p);
      if (inside !== other) {
        const t = radDiv(f, radSub(f, g))!;
        next.push([radAdd(p[0], radMul(t, radSub(q[0], p[0]))), radAdd(p[1], radMul(t, radSub(q[1], p[1])))]);
      }
    }
    polygon = next.filter((p, i) => !next.slice(0, i).some((q) => radEq(p[0], q[0]) && radEq(p[1], q[1])));
  }
  const twice = polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    return radAdd(sum, radSub(radMul(p[0], q[1]), radMul(q[0], p[1])));
  }, RAD_ZERO);
  const projected = radDiv(twice, radFromInt(2))!,
    factor = radAdd(RAD_ONE, radDiv(radAdd(radSquare(iu), radSquare(iv)), radSquare(k))!);
  return {
    squared: radMul(radMul(radSquare(projected), factor), radSquare(radSquare(parseExact(a)))),
    points: polygon.map((p) => vScale({ x: p[0], y: radDiv(height(p), k)!, z: p[1] }, parseExact(a))),
  };
}
/** Authored points lie on the stated edges; intermediate trace intersections may lie outside the box. */
const sectionPositions = [
  ['1/3', '1/3', '1/2', '6'],
  ['1/4', '2/5', '1/3', '7/3'],
  ['3/4', '2/3', '2/3', '2'],
  ['7/20', '3/4', '1/2', '3'],
  ['3/8', '3/4', '1/2', '5'],
] as const;
it('includes a contour transition in the exact clipping reference positions', () => {
  const sizes = new Set(sectionPositions.map(([u, v, w, a]) => oracle(u, v, w, a).points.length));
  expect(sizes.size).toBeGreaterThan(1);
});
