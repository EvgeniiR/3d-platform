import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import type { V3 } from '../math/vec3';
import { recognizeFaceCenter } from './faceCenter';

const point = (x: string, y: string, z = '0'): V3 => ({ x: parseExact(x), y: parseExact(y), z: parseExact(z) });

describe('center of a validated face', () => {
  it('recognizes a triangle and a parallelogram', () => {
    expect(recognizeFaceCenter([point('0', '0'), point('3', '0'), point('0', '2')])).toMatchObject({
      supported: true,
      definition: 'triangle-medians',
    });
    expect(recognizeFaceCenter([point('0', '0'), point('3', '0'), point('4', '2'), point('1', '2')])).toMatchObject({
      supported: true,
      definition: 'parallelogram-diagonals',
    });
  });

  it('rejects an arbitrary quadrilateral with a specific reason', () => {
    const result = recognizeFaceCenter([point('0', '0'), point('3', '0'), point('2', '2'), point('0', '1')]);
    expect(result.supported).toBe(false);
    if (!result.supported) expect(result.reason).toContain('не определён однозначно');
  });
});
