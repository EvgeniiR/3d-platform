/** Similar right triangles give the distance of any point on a leg's line to the hypotenuse line. */
import { radDiv, radMul, radSign } from '../../math/rad';
import type { Claim, RuleBinding } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
type Binding = Extract<RuleBinding, { kind: 'metric.right-triangle-offset-altitude' }>;
const geometric = (b: Binding): readonly Claim[] => [
  { kind: 'noncollinear', triangle: [b.right, b.a, b.b] },
  { kind: 'on-line', point: b.point, line: [b.a, b.right] },
  { kind: 'orthogonal-directions', first: [b.right, b.a], second: [b.right, b.b] },
  { kind: 'foot-line', point: b.point, line: [b.a, b.b], foot: b.foot },
];
export const rightTriangleOffsetAltitude = makeRule({
  id: 'metric.right-triangle-offset-altitude',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'metric.right-triangle-offset-altitude') yield b;
    }
  },
  bound: {
    domain: (v, b) => !!direction(v.snapshot, [b.point, b.a]),
    *select(v, b) {
      const p = boundPremises(v, geometric(b));
      if (!p) return;
      const side = (a: string, c: string) => v.matching('length-sq', (x) => sameLine(x.segment, [a, c]) && radSign(x.value) > 0);
      for (const u of side(b.point, b.a))
        for (const w of side(b.right, b.b))
          for (const z of side(b.a, b.b)) {
            if (!v.spend()) return;
            yield [...p, u, w, z];
          }
    },
  },
  hypotheses(s, b, f) {
    if (!direction(s, [b.point, b.a])) return null;
    const side = (a: string, c: string) => findClaim(f, 'length-sq', (x) => sameLine(x.segment, [a, c]) && radSign(x.value) > 0);
    const u = side(b.point, b.a),
      v = side(b.right, b.b),
      w = side(b.a, b.b);
    return u && v && w ? [...geometric(b), u, v, w] : null;
  },
  conclude(_s, b, p) {
    const [u, v, w] = p.slice(4);
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || w.kind !== 'length-sq') return null;
    const value = radDiv(radMul(u.value, v.value), w.value);
    return value && radSign(value) > 0 ? result({ kind: 'length-sq', segment: [b.point, b.foot], value }) : null;
  },
});
