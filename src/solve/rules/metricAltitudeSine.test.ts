import { expect, it } from 'vitest';
import { parseExact as exact } from '../../math/parse';
import { radMul, radSquare } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, PointRecord, RuleBinding } from '../claim/types';
import { metricAltitudeSine } from './metricAltitudeSine';

const fixed = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: v3(exact(x), exact(y), exact('0')) },
});

it.each(['-2', '-1/7', '1/3', '2/3', '3/2', 'sqrt(2)'])(
  'checks an altitude with signed placement %s and both directions of the reference ray',
  (share) => {
    const t = exact(share);
    for (const sign of [-1, 1] as const) {
      const binding = {
        kind: 'metric.altitude-sine',
        point: 'P',
        foot: 'H',
        at: 'A',
        reference: 'C',
        line: ['B', 'A'],
      } satisfies RuleBinding;
      const snapshot = freezeSnapshot({
        points: {
          A: fixed('0', '0'),
          B: fixed('2', '0'),
          C: fixed(String(3 * sign), String(4 * sign)),
          P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'C', t } },
          H: { origin: 'given', definition: { kind: 'foot-line', point: 'P', line: ['A', 'B'] } },
        },
        planes: {},
        sources: {},
        reservedNames: [],
      });
      const premises: Claim[] = [
        { kind: 'on-line', point: 'P', line: ['C', 'A'] },
        { kind: 'foot-line', point: 'P', line: ['A', 'B'], foot: 'H' },
        { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: 'C' }, value: { cosSquared: exact('9/25'), cosSign: sign } },
        { kind: 'length-sq', segment: ['P', 'A'], value: radMul(exact('25'), radSquare(t)) },
      ];
      expect(metricAltitudeSine.check(snapshot, binding, premises)?.outputs).toEqual([
        { kind: 'length-sq', segment: ['H', 'P'], value: radMul(exact('16'), radSquare(t)) },
      ]);
      premises.forEach((_premise, omitted) => {
        expect(
          metricAltitudeSine.check(
            snapshot,
            binding,
            premises.filter((_c, i) => i !== omitted),
          ),
        ).toBeNull();
      });
    }
  },
);
