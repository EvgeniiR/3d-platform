/** Independent closed-form skew distances check the volume argument, the geometric argument and the coordinate derivation alike. */
import { describe, expect, it } from 'vitest';
import { radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { radDiv, radSqrtRat } from '../math/rad';
import { rat } from '../math/rational';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

describe('exact skew distances by every method', () => {
  for (const family of ['cube', 'tetrahedron'] as const)
    it.each(['1/10', '3/2', '√2', '7'])('%s: ' + family, (a) => {
      const scene = templateScene(family, { a });
      const slots = family === 'cube' ? { l1: ['A', 'B1'], l2: ['B', 'C1'] } : { l1: ['A', 'B'], l2: ['C', 'D'] };
      const input = assembleSolveInput({ scene, taskKind: 'distance-skew-lines', slots });
      const coordinate = solve('distance-skew-lines', { ...input, method: 'coordinate' });
      expect(coordinate.ok).toBe(true);
      if (!coordinate.ok) return;
      // Cube triple product: a³/(a²√3). Opposite regular-tetrahedron edges: a/√2.
      const expected = radDiv(parseExact(a)!, radSqrtRat(rat(family === 'cube' ? 3 : 2)))!;
      expect(coordinate.solution.answerTex.split(' \\approx ')[0]).toBe(`d = ${radToTex(expected)}`);
      for (const method of ['synthetic', 'volume'] as const) {
        const school = solve('distance-skew-lines', { ...input, method });
        expect(school.ok, `${method}: ${school.ok ? '' : school.error}`).toBe(true);
        if (school.ok) expect(school.solution.answerTex.split(' \\approx ')[0], method).toBe(`d = ${radToTex(expected)}`);
      }
      expect(coordinate.solution.steps.every((step) => step.lines.length && step.note?.trim().length)).toBe(true);
    });
});
