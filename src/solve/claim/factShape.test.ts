import { describe, expect, it } from 'vitest';
import { q, R } from './core.testSupport';
import { factShape } from './factShape';
import type { Claim } from './types';

describe('discovery fact shapes', () => {
  it('erases selected volume and ratio values without erasing body roles or partition correspondences', () => {
    const volume: Claim = { kind: 'polyhedron-volume-sq', vertices: ['O', 'A', 'B', 'C'], value: q('6400') };
    const ratio: Claim = { kind: 'volume-ratio', numerator: ['O', 'P', 'Q', 'R'], denominator: ['O', 'A', 'B', 'C'], value: q('1/24') };
    expect(factShape(volume)).toBe(factShape({ ...volume, vertices: ['C', 'B', 'A', 'O'], value: q('1') }));
    expect(factShape(ratio)).toBe(factShape({ ...ratio, value: q('1') }));
    expect(factShape(ratio)).not.toBe(factShape({ ...ratio, numerator: ratio.denominator, denominator: ratio.numerator }));
    const partition: Claim = { kind: 'tetrahedron-partition', tetra: ['O', 'A', 'B', 'C'], cut: ['P', 'Q', 'R'] };
    expect(factShape(partition)).toBe(factShape({ ...partition, tetra: ['O', 'B', 'A', 'C'], cut: ['Q', 'P', 'R'] }));
    expect(factShape(partition)).not.toBe(factShape({ ...partition, cut: ['Q', 'P', 'R'] }));
    const concurrent: Claim = {
      kind: 'segments-concurrent',
      segments: [
        ['A', 'B'],
        ['C', 'D'],
        ['E', 'F'],
      ],
      point: 'P',
    };
    expect(factShape(concurrent)).not.toBe(factShape({ ...concurrent, point: 'Q' }));
    expect(factShape(concurrent)).not.toBe(
      factShape({
        ...concurrent,
        segments: [
          ['C', 'D'],
          ['A', 'B'],
          ['E', 'F'],
        ],
      }),
    );
  });
  it('normalizes metric and signed angle values while retaining semantic targets', () => {
    expect(factShape(R)).toBe(factShape({ kind: 'length-sq', segment: ['A', 'B'], value: q('4') }));
    const angle: Claim = {
      kind: 'angle',
      target: { kind: 'rays', at: 'A', first: 'B', second: 'C' },
      value: { cosSquared: q('1/4'), cosSign: -1 },
    };
    expect(factShape(angle)).toBe(factShape({ ...angle, value: { cosSquared: q('1'), cosSign: 1 } }));
    expect(factShape(angle)).not.toBe(factShape({ ...angle, target: { kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] } }));
    const ratio: Claim = { kind: 'length-ratio-sq', numerator: ['A', 'B'], denominator: ['C', 'D'], value: q('4') };
    expect(factShape(ratio)).toBe(factShape({ ...ratio, value: q('9') }));
    expect(factShape(ratio)).not.toBe(factShape({ ...ratio, numerator: ratio.denominator, denominator: ratio.numerator }));
    expect(factShape({ kind: 'solid-surface-area', vertices: ['A', 'B', 'C', 'D'], terms: [] })).toBe(
      factShape({ kind: 'solid-surface-area', vertices: ['D', 'C', 'A', 'B'] }),
    );
  });

  it('retains categorical values, intersection witnesses and exact affine ratios', () => {
    const position = { kind: 'line-position' as const, first: ['A', 'B'] as const, second: ['C', 'D'] as const };
    expect(factShape({ ...position, value: 'parallel' })).not.toBe(factShape({ ...position, value: 'coincident' }));
    expect(factShape({ ...position, value: 'intersecting', point: 'E' })).not.toBe(
      factShape({ ...position, value: 'intersecting', point: 'F' }),
    );
    const shape = { kind: 'section-kind' as const, plane: 'base', cycle: ['A', 'B', 'C', 'D'] };
    expect(factShape({ ...shape, value: 'square' })).not.toBe(factShape({ ...shape, value: 'rectangle' }));
    const division = { kind: 'division' as const, point: 'M', a: 'A', b: 'B' };
    expect(factShape({ ...division, t: q('1/2') })).not.toBe(factShape({ ...division, t: q('1/3') }));
  });
});
