import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { SECTION_AREA_PLANNERS } from './registry';
import { solveSection } from './solve';

// Independent reference: 4 S² = a²b² + z²(a²+b²) for B(a,0,0), D(0,b,0), K(a,b,z) over the vertex C.
function expectedAreaSquare(a: string, b: string, c: string, t: string) {
  const x = radSquare(q(a)),
    y = radSquare(q(b)),
    z = radSquare(radMul(q(c), q(t)));
  return radDiv(radAdd(radMul(x, y), radMul(z, radAdd(x, y))), q('4'))!;
}
function edgePointTriangle(params: { a: string; b: string; c: string }, t: string) {
  const scene = addPoint(templateScene('box', params), {
    name: 'K',
    role: 'aux',
    def: { kind: 'on-line', a: 'C', b: 'C1', t },
  }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['B', 'D', 'K'] } }),
    method: 'synthetic' as const,
    chapter: 'polyhedra' as const,
  };
}
const rules = (result: Extract<ReturnType<typeof solveSection>, { status: 'proved' }>) => result.proof.applications.map((app) => app.rule);
afterEach(() => setAppLocale('ru'));

describe('the area of an isosceles section triangle is half the base times the median altitude', () => {
  it('sweeps cubes and square-based boxes cut by an edge point: the median of the base, never Heron', () => {
    for (const a of ['2', '6'])
      for (const c of ['a', '5'])
        for (const t of ['1/3', '1/2', '2/3']) {
          const side = a;
          const height = c === 'a' ? a : c;
          const result = solveSection(edgePointTriangle({ a: side, b: side, c: height }, t), 'section', {
            planners: SECTION_AREA_PLANNERS,
          });
          const label = `a=${a} c=${height} t=${t}`;
          expect(result.status, label).toBe('proved');
          if (result.status !== 'proved' || result.kind !== 'section') continue;
          expect(radEq(result.squaredArea, expectedAreaSquare(side, side, height, t)), label).toBe(true);
          const used = rules(result);
          expect(used, label).toContain('metric.isosceles-altitude');
          expect(used, label).toContain('area.base-altitude');
          expect(used, label).not.toContain('area.heron');
          expect(result.solution.steps.length, label).toBeLessThanOrEqual(7);
        }
  });

  it('keeps the three-side formula for a scalene edge-point triangle', () => {
    const result = solveSection(edgePointTriangle({ a: '3', b: '4', c: '10' }, '1/3'), 'section', { planners: SECTION_AREA_PLANNERS });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(rules(result)).toContain('area.heron');
    expect(rules(result)).not.toContain('metric.isosceles-altitude');
  });
});
