import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

import { prepareOrdinarySection, solveOrdinarySection } from './ordinary';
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
  // The objective weighs the median against Heron, which a section does not price as a tool. With awkward lengths the median wins
  // (314 against 390 at a=6 c=5 t=2/3); at the half of the edge and with whole lengths it does not (262 against 222 at a=2 c=2 t=1/2).
  it('sweeps cubes and square-based boxes cut by an edge point: the area is exact, by the median of the base where the lengths are awkward', () => {
    for (const a of ['2', '6'])
      for (const c of ['a', '5'])
        for (const t of ['1/3', '1/2', '2/3']) {
          const side = a;
          const height = c === 'a' ? a : c;
          const result = solveSection(edgePointTriangle({ a: side, b: side, c: height }, t), 'section', {});
          const label = `a=${a} c=${height} t=${t}`;
          expect(result.status, label).toBe('proved');
          if (result.status !== 'proved' || result.kind !== 'section') continue;
          expect(radEq(result.squaredArea, expectedAreaSquare(side, side, height, t)), label).toBe(true);
          if (t === '1/2' || (a === '6' && c === 'a')) continue;
          const used = rules(result);
          expect(used, label).not.toContain('area.heron');
          expect(used, label).toContain('metric.isosceles-altitude');
        }
  });

  it('applies no isosceles altitude to a scalene edge-point triangle', () => {
    const result = solveSection(edgePointTriangle({ a: '3', b: '4', c: '10' }, '1/3'), 'section', {});
    expect(result.status).toBe('proved');
    if (result.status !== 'proved' || result.kind !== 'section') return;
    expect(radEq(result.squaredArea, expectedAreaSquare('3', '4', '10', '1/3'))).toBe(true);
    expect(rules(result)).not.toContain('metric.isosceles-altitude');
  });
});

/** One altitude gives the area of a trapezoid: a foot from every vertex would leave no auxiliary for the base centre. */
it('builds one altitude of a trapezoid section and keeps the auxiliaries for its lengths', () => {
  let scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
  scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'C', t: '1/2' } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['A', 'B', 'K'] } }),
    method: 'synthetic' as const,
    chapter: 'polyhedra' as const,
  };
  const prepared = prepareOrdinarySection(input, 'section');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solveOrdinarySection(prepared);
  const feet = new Set(
    outcome.ordinary.agenda.acquisitions.flatMap((entry) => (entry.request.kind === 'foot-line' && entry.point ? [entry.point] : [])),
  );
  expect(feet.size).toBe(1);
});
