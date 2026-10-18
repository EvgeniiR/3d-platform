import { describe, expect, it } from 'vitest';
import { radSign } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vApprox, vCross, vDot, vEq, vIsZero, vSub, vScaleRat } from '../math/vec3';
import { normalPlaneCues } from './coordinateCueGeometry';

describe('the mathematical picture of a coordinate plane', () => {
  it('keeps a schematic normal proportional to the diagram over a range of input scales', () => {
    for (let exponent = -20; exponent <= 20; exponent += 2) {
      const factor = exponent < 0 ? rat(1n, 10n ** BigInt(-exponent)) : rat(10n ** BigInt(exponent));
      const a = v3int(0, 0, 0),
        b = vScaleRat(v3int(4, 0, 0), factor),
        c = vScaleRat(v3int(0, 3, 0), factor);
      const normal = normalPlaneCues(a, [
        [a, b],
        [a, c],
      ]).find((cue) => cue.kind === 'vector' && cue.label === 'n')!;
      if (normal.kind !== 'vector') throw Error('Missing normal');
      const length = Math.hypot(...vApprox(vSub(normal.to, normal.from)));
      const reach = Math.hypot(...vApprox(b));
      expect(vIsZero(vSub(normal.to, normal.from))).toBe(false);
      // Below the viewport’s numeric coordinate precision, exact cues still remain nonzero.
      if (reach === 0) continue;
      expect(length / reach).toBeGreaterThanOrEqual(0.275 - 1e-12);
      expect(length / reach).toBeLessThanOrEqual(0.55 + 1e-12);
    }
  });
  it('draws both directed operands and an exactly perpendicular, bounded normal', () => {
    const a = v3int(1, 2, 3),
      b = v3int(5, 2, 3),
      c = v3int(1, 5, 7);
    const cues = normalPlaneCues(a, [
      [a, b],
      [a, c],
    ]);
    const arrows = cues.filter((cue) => cue.kind === 'vector');
    expect(arrows.map((cue) => cue.label)).toEqual(['u', 'v', 'n']);
    expect(vEq(arrows[0].from, a) && vEq(arrows[0].to, b)).toBe(true);
    const n = vSub(arrows[2].to, arrows[2].from);
    expect(vIsZero(n)).toBe(false);
    for (const p of [b, c]) expect(radSign(vDot(n, vSub(p, a)))).toBe(0);
    expect(vIsZero(vCross(n, vCross(vSub(b, a), vSub(c, a))))).toBe(true);
  });

  it('preserves the selected normal orientation over positive and negative exact rescalings', () => {
    for (let exponent = -12; exponent <= 12; exponent += 2)
      for (const sign of [-1n, 1n]) {
        const factor = exponent < 0 ? rat(sign, 10n ** BigInt(-exponent)) : rat(sign * 10n ** BigInt(exponent));
        const a = v3int(1, 2, 3),
          b = v3int(4, 2, 3),
          c = v3int(1, 5, 7);
        const selected = vScaleRat(vCross(vSub(b, a), vSub(c, a)), factor);
        const cue = normalPlaneCues(
          a,
          [
            [a, b],
            [a, c],
          ],
          'n',
          undefined,
          true,
          selected,
        ).find((cue) => cue.kind === 'vector' && cue.label === 'n')!;
        if (cue.kind !== 'vector') throw Error('Missing selected normal');
        const drawn = vSub(cue.to, cue.from);
        expect(vIsZero(vCross(drawn, selected))).toBe(true);
        expect(radSign(vDot(drawn, selected))).toBe(1);
      }
    expect(() =>
      normalPlaneCues(
        v3int(0, 0, 0),
        [
          [v3int(0, 0, 0), v3int(1, 0, 0)],
          [v3int(0, 0, 0), v3int(0, 1, 0)],
        ],
        'n',
        undefined,
        true,
        v3int(1, 0, 0),
      ),
    ).toThrow('Selected normal');
  });

  it('keeps the normal in equation steps and refuses a degenerate plane', () => {
    const a = v3int(0, 0, 0),
      b = v3int(4, 0, 0),
      c = v3int(0, 3, 0);
    expect(
      normalPlaneCues(
        a,
        [
          [a, b],
          [a, c],
        ],
        'n',
        undefined,
        false,
      ).map((cue) => cue.kind),
    ).toEqual(['plane', 'vector']);
    expect(
      normalPlaneCues(a, [
        [a, b],
        [b, a],
      ]),
    ).toEqual([]);
  });
});
