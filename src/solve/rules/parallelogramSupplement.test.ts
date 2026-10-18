import { describe, expect, it } from 'vitest';
import { radDiv, radFromInt } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { parallelogramSupplement } from './parallelogramSupplement';

describe('adjacent parallelogram ray angles', () => {
  for (const degrees of ['60', '90'])
    for (const reversed of [false, true])
      for (let offset = 0; offset < 4; offset++)
        it(`${degrees}, rotation ${offset}, reversed ${reversed}: preserves the signed actual ray angle`, () => {
          const source = createFigureSnapshot(
            templateScene('parallelogram-pyramid', { a: '6', b: '4', angle: degrees, h: '9', foot: 'A' }),
            [],
            {},
            {},
          )!;
          const native = ['A', 'B', 'C', 'D'],
            order = reversed ? [...native].reverse() : native,
            cycle = [...order.slice(offset), ...order.slice(0, offset)] as unknown as Square;
          const [a, b, c, d] = cycle,
            acute = native.indexOf(a) % 2 === 0,
            sign = degrees === '90' ? 0 : acute ? 1 : -1;
          const shape: Claim = { kind: 'shape', cycle, property: 'parallelogram' },
            angle: Claim = {
              kind: 'angle',
              target: { kind: 'rays', at: a, first: b, second: d },
              value: { cosSquared: radDiv(radFromInt(degrees === '90' ? 0 : 1), radFromInt(4))!, cosSign: sign },
            };
          if (angle.kind !== 'angle') throw Error('Angle required');
          const binding = { kind: 'angle.parallelogram-supplement' as const, cycle };
          const checked = parallelogramSupplement.check(source, binding, [shape, angle]);
          expect(checked?.outputs).toEqual([
            {
              kind: 'angle',
              target: { kind: 'rays', at: b, first: a, second: c },
              value: { cosSquared: angle.value.cosSquared, cosSign: sign === 0 ? 0 : -sign },
            },
          ]);
          expect(parallelogramSupplement.check(source, binding, [angle])).toBeNull();
          expect(
            parallelogramSupplement.check(source, binding, [shape, { ...angle, target: { kind: 'rays', at: a, first: b, second: c } }]),
          ).toBeNull();
          expect(
            parallelogramSupplement.check(source, binding, [shape, { ...angle, target: { kind: 'lines', first: [a, b], second: [a, d] } }]),
          ).toBeNull();
          expect(
            parallelogramSupplement.check(source, binding, [shape, { ...angle, target: { kind: 'rays', at: b, first: b, second: d } }]),
          ).toBeNull();
          expect(
            parallelogramSupplement.check(source, binding, [shape, { ...angle, target: { kind: 'rays', at: a, first: d, second: b } }]),
          ).toEqual(checked);
          const crossed: Square = [a, c, b, d];
          expect(
            parallelogramSupplement.check(source, { ...binding, cycle: crossed }, [
              { kind: 'shape', cycle: crossed, property: 'parallelogram' },
              angle,
            ]),
          ).toBeNull();
        });
  it('admits only the actual authored perpendicular foot and rejects freshly rehashed source forgeries', () => {
    for (const foot of ['A', 'center']) {
      const scene = templateScene('parallelogram-pyramid', { a: '6', b: '4', angle: '60', h: '9', foot });
      const source = createFigureSnapshot(scene, [], {}, {})!;
      expect(FIGURE_AUTHORITY.validate(source)).toBe(true);
      if (source.figure?.kind !== 'general-pyramid') throw Error('General pyramid expected');
      expect(source.figure.vertical.foot.kind).toBe(foot === 'A' ? 'base-vertex' : 'parallelogram-centre');
      const { id, ...payload } = structuredClone(source);
      if (payload.figure?.kind !== 'general-pyramid') throw Error('General pyramid expected');
      payload.figure = { ...payload.figure, vertical: { ...payload.figure.vertical, foot: { kind: 'base-vertex', point: 'B' } } };
      expect(FIGURE_AUTHORITY.validate(freezeSnapshot(payload))).toBe(false);
      for (const record of Object.values(source.sources))
        if (record.origin.kind === 'template') expect(record.origin.clause).not.toBe('resolved-height');
      void id;
    }
    expect(
      createFigureSnapshot(templateScene('parallelogram-pyramid', { a: '6', b: '4', angle: '60', h: '9', foot: 'B' }), [], {}, {}),
    ).toBeNull();
  });
});
