/** Frozen source mathematics, independently of search, presentation and task-book expectations. */
import { describe, expect, it } from 'vitest';
import { radEq, radIsZero, radMul, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub, vTriple } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { loadLibraryTask } from '../../tasks/library';
import { checkSectionBoundary, div, need, plane, sourcePlane } from './references.geometry';
import { NATIVE_FAMILY_REFERENCES } from './references.native-families';
import { referencePolygonKind } from './references.qualitative';

describe('independent native family reference mathematics', () => {
  it.each(NATIVE_FAMILY_REFERENCES)('checks the source definition of $task without invoking a solver', (reference) => {
    const loaded = loadLibraryTask(reference.source);
    if (!loaded.ok) throw Error(loaded.error);
    const resolved = resolveScene(loaded.loaded.scene);
    expect(resolved.errors).toEqual([]);
    const p = (id: string) => need(resolved.valid.find((point) => point.name === id)?.position, `missing source point ${id}`);
    const slot = (key: string, count: number) => {
      const value = reference.source.slots[key];
      if (!Array.isArray(value) || value.length !== count) throw Error(`Unsupported source field ${key}`);
      return value.map(p);
    };
    if (reference.expected.quantity === 'polygon-kind') {
      const corners = reference.expected.boundary.map((point) => {
        if (typeof point !== 'string') throw Error('Native section reference must use native vertices');
        return p(point);
      });
      const checks: boolean[] = [];
      expect(
        checkSectionBoundary(
          reference.source,
          (point) => {
            if (typeof point !== 'string') throw Error('Native source boundary must use native vertices');
            return p(point);
          },
          sourcePlane(reference.source, (point) => {
            if (typeof point !== 'string') throw Error('Native source plane must use native vertices');
            return p(point);
          }),
          corners,
          (_claim, holds) => checks.push(holds),
        ),
      ).toBe(true);
      expect(checks.every(Boolean)).toBe(true);
      expect(referencePolygonKind(corners)).toBe(reference.expected.kind);
    } else if (reference.expected.quantity === 'cosine-angle') {
      const [a, b, c] = slot('plane1', 3),
        [d, e, f] = slot('plane2', 3);
      const n = plane(a, b, c).normal,
        m = plane(d, e, f).normal;
      expect(radEq(div(radSquare(vDot(n, m)), radMul(vLenSq(n), vLenSq(m))), reference.expected.squared)).toBe(true);
      // The claimed intersection DC must lie in both actual source planes.
      for (const point of [p('D'), p('C')]) {
        expect(radIsZero(vDot(vSub(point, a), n))).toBe(true);
        expect(radIsZero(vDot(vSub(point, d), m))).toBe(true);
      }
    } else if (reference.expected.quantity === 'distance') {
      const [a, b] = slot('l1', 2),
        [c, d] = slot('l2', 2);
      const u = vSub(b, a),
        v = vSub(d, c),
        w = vSub(c, a);
      const normal = vCross(u, v);
      expect(radIsZero(vLenSq(normal))).toBe(false);
      expect(radIsZero(vTriple(w, u, v))).toBe(false);
      expect(radEq(div(radSquare(vDot(w, normal)), vLenSq(normal)), reference.expected.squared)).toBe(true);
    } else throw Error('Unsupported native reference answer');
    expect(reference.pedagogy).toBe('agent-drafted/unreviewed');
    expect(reference.acceptance).toMatchObject({ basis: 'engineering-milestone', membership: 'held-out' });
    expect(reference.teacherSteps.length).toBeLessThanOrEqual(reference.acceptance.maxSteps);
  });
});
