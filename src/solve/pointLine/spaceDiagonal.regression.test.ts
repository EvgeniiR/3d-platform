import { describe, expect, it } from 'vitest';
import { radDiv, radEq } from '../../math/rad';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { POINT_LINE_RULES } from './registry';
import { solvePointLine } from './solve';

const BOTTOM = ['A', 'B', 'C', 'D'];
// Opposite vertices of a box: each bottom vertex with the top vertex two places further round.
const DIAGONALS = BOTTOM.map((name, at) => [name, `${BOTTOM[(at + 2) % 4]}1`] as const);

const FIGURES = [{ a: '6' }, { a: '4', b: '3', c: '5' }, { a: '7/3', b: '5/2', c: '11/5' }] as Record<string, string>[];

describe('distance from a box vertex to a space diagonal', () => {
  // One test per figure: each holds 48 full solves, and a grid in a single test would own the whole time limit.
  it.each(FIGURES)('answers every other vertex against every space diagonal of %o, in four steps at most', (params) => {
    const scene = templateScene(params.b ? 'box' : 'cube', params);
    const vertices = [...BOTTOM, ...BOTTOM.map((name) => `${name}1`)];
    for (const [from, to] of DIAGONALS)
      for (const reversed of [false, true])
        for (const point of vertices) {
          if (point === from || point === to) continue;
          const line = reversed ? [to, from] : [from, to];
          const input = {
            ...assembleSolveInput({ scene, taskKind: 'distance-point-line', slots: { point: [point], line } }),
            method: 'synthetic' as const,
          };
          const label = `${JSON.stringify(params)} ${point}/${line.join('')}`;
          const result = solvePointLine(input, { rules: POINT_LINE_RULES });
          expect(result.status, label).toBe('proved');
          if (result.status !== 'proved') continue;
          const [p] = input.slots.point.map((item) => item.position),
            [a, b] = input.slots.line.map((item) => item.position);
          // Independent reference: |AP x AB|^2 / |AB|^2.
          expect(radEq(result.squared, radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a)))!), label).toBe(true);
          expect(result.solution.steps.length, label).toBeLessThanOrEqual(4);
        }
  });
});
