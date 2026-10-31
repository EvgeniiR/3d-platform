import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as n } from '../../math/parse';
import { radEq, radMulRat, radSquare } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Claim } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { metricAltitudeArea } from './altitudeArea';

describe('the altitude from the area', () => {
  it('gives twice the area over the side for a triangle of any shape, and needs all three premises', () => {
    // A is the apex over the right angle B: the foot of the altitude from A on the line BC is B, whatever the side is.
    for (const size of ['1/7', '2', 'sqrt(3)']) {
      const snapshot = createFigureSnapshot(templateScene('cube', { a: size }), [], {}, {})!;
      const sq = radSquare(n(size));
      const facts: Claim[] = [
        { kind: 'foot-line', point: 'A', line: ['B', 'C'], foot: 'B' },
        { kind: 'length-sq', segment: ['B', 'C'], value: sq },
        { kind: 'triangle-area-sq', triangle: ['C', 'A', 'B'], value: radMulRat(radSquare(sq), rat(1n, 4n)) },
      ];
      const binding = { kind: 'metric.altitude-area' as const, at: 'A', a: 'B', b: 'C', foot: 'B' };
      const checked = metricAltitudeArea.check(snapshot, binding, facts);
      expect(checked?.outputs).toHaveLength(1);
      const [height] = checked!.outputs;
      expect(height.kind === 'length-sq' && radEq(height.value, sq)).toBe(true);
      for (let i = 0; i < facts.length; i++)
        expect(
          metricAltitudeArea.check(
            snapshot,
            binding,
            facts.filter((_, j) => i !== j),
          ),
        ).toBeNull();
    }
  });
});
