import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq } from '../../math/rad';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord } from '../claim/types';
import { rightTriangleOffsetAltitude } from './rightTriangleOffsetAltitude';
const fixed = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: q('0') } },
});
describe('offset altitude in a right triangle', () => {
  it('retains similarity and foot premises across both ray extensions and exact dimensions', () => {
    for (const w of ['2', '3/2', 'sqrt(2)'])
      for (const h of ['3', '2/3', 'sqrt(3)'])
        for (const t of ['-2', '-1/2', '0', '1/3', '2/3', '2']) {
          const definition = { kind: 'foot-line' as const, point: 'K', line: ['P', 'M'] as const },
            foot = auxiliaryId(definition),
            snapshot = freezeSnapshot({
              points: {
                D: fixed('0', '0'),
                P: fixed(w, '0'),
                M: fixed('0', h),
                K: fixed(`(${t})*(${w})`, '0'),
                [foot]: { origin: 'auxiliary', definition },
              },
              planes: {},
              sources: {},
              reservedNames: [],
            }),
            premises: Claim[] = [
              { kind: 'noncollinear', triangle: ['D', 'P', 'M'] },
              { kind: 'on-line', point: 'K', line: ['P', 'D'] },
              { kind: 'orthogonal-directions', first: ['D', 'P'], second: ['D', 'M'] },
              { kind: 'foot-line', point: 'K', line: ['P', 'M'], foot },
              { kind: 'length-sq', segment: ['K', 'P'], value: q(`(1-(${t}))^2*(${w})^2`) },
              { kind: 'length-sq', segment: ['D', 'M'], value: q(`(${h})^2`) },
              { kind: 'length-sq', segment: ['P', 'M'], value: q(`(${w})^2+(${h})^2`) },
            ],
            binding = { kind: 'metric.right-triangle-offset-altitude' as const, point: 'K', a: 'P', b: 'M', right: 'D', foot },
            result = rightTriangleOffsetAltitude.check(snapshot, binding, premises);
          expect(result).not.toBeNull();
          result!.outputs.forEach((output) => expect(holds(snapshot, output)).toBe(true));
          const output = result!.outputs[0];
          if (output.kind !== 'length-sq') throw Error('Expected squared altitude');
          expect(radEq(output.value, q(`(1-(${t}))^2*(${w})^2*(${h})^2/((${w})^2+(${h})^2)`))).toBe(true);
          for (let at = 0; at < premises.length; at++)
            expect(
              rightTriangleOffsetAltitude.check(
                snapshot,
                binding,
                premises.filter((_, i) => i !== at),
              ),
            ).toBeNull();
          expect(rightTriangleOffsetAltitude.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
        }
  });
});
