import { describe, expect, it } from 'vitest';
import { v3int, vApprox } from '../math/vec3';
import { recognizePolyhedronCenter } from './polyhedronCenter';

describe('polyhedron centre recognition', () => {
  it('recognizes a centrally symmetric box exactly', () => {
    const result = recognizePolyhedronCenter([
      v3int(-2, -1, -3), v3int(2, -1, -3), v3int(2, 1, -3), v3int(-2, 1, -3),
      v3int(-2, -1, 3), v3int(2, -1, 3), v3int(2, 1, 3), v3int(-2, 1, 3),
    ]);

    expect(result.supported).toBe(true);
    if (!result.supported) return;
    expect(result.definition).toBe('center-of-symmetry');
    expect(vApprox(result.position)).toEqual([0, 0, 0]);
  });

  it('recognizes the common centre of a regular tetrahedron', () => {
    const result = recognizePolyhedronCenter([
      v3int(1, 1, 1), v3int(1, -1, -1), v3int(-1, 1, -1), v3int(-1, -1, 1),
    ]);

    expect(result.supported).toBe(true);
    if (!result.supported) return;
    expect(result.definition).toBe('regular-tetrahedron-center');
    expect(vApprox(result.position)).toEqual([0, 0, 0]);
  });

  it('does not invent one centre for an irregular tetrahedron', () => {
    const result = recognizePolyhedronCenter([
      v3int(0, 0, 0), v3int(3, 0, 0), v3int(0, 2, 0), v3int(0, 0, 1),
    ]);

    expect(result.supported).toBe(false);
    if (result.supported) return;
    expect(result.reason).toContain('нет единственного центра');
  });

  it('rejects a centrally symmetric but flat vertex set', () => {
    const result = recognizePolyhedronCenter([
      v3int(-1, -1, 0), v3int(1, -1, 0), v3int(1, 1, 0), v3int(-1, 1, 0),
    ]);

    expect(result.supported).toBe(false);
    if (result.supported) return;
    expect(result.reason).toContain('объёмной');
  });
});
