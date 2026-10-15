/**
 * The ratio on a meeting of two lines of one plane (F1): the textbook's tetrahedron example by
 * name, then a sweep over the points E and F of two medians, every answered ratio compared with
 * the coordinate method's and every refusal checked to name the other methods.
 */
import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type SolveInput } from './types';
import { templateScene } from '../test/scenes';

interface Made {
  name: string;
  def: (id: (name: string) => string) => PointDef;
}

/** A regular tetrahedron with the named points added in order, and the solver input for two segments. */
function tetrahedron(made: Made[], s1: [string, string], s2: [string, string]): SolveInput {
  let scene = templateScene('tetrahedron', { a: '6' });
  const idOf = (name: string): string => scene.points.find((point) => point.name === name)!.id;
  for (const point of made) scene = addPoint(scene, { name: point.name, role: 'aux', def: point.def(idOf) }).scene;
  const geometry = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(geometry);
  const named = (name: string) => points.find((p) => p.name === name)!;
  return { scene, allPoints: points, faces: geometry.faces.map((face) => face.positions), slots: { s1: s1.map(named), s2: s2.map(named) } };
}

const share = (m: number, n: number): { m: string; n: string } => ({ m: String(m), n: String(n) });

/** E on the median BL and F on AL of the plane through AB and the midpoint L of CD; G = AE ∩ BF. */
const onMedians = (e: [number, number], f: [number, number]): Made[] => [
  { name: 'L', def: (id) => ({ kind: 'midpoint', a: id('C'), b: id('D') }) },
  { name: 'E', def: (id) => ({ kind: 'ratio', a: id('B'), b: id('L'), ...share(...e) }) },
  { name: 'F', def: (id) => ({ kind: 'ratio', a: id('A'), b: id('L'), ...share(...f) }) },
  { name: 'G', def: (id) => ({ kind: 'cross-lines', a: id('A'), b: id('E'), c: id('B'), d: id('F') }) },
];

function both(input: SolveInput) {
  return {
    school: solve('segment-ratio', { ...input, method: 'synthetic' }),
    exact: solve('segment-ratio', { ...input, method: 'coordinate' }),
  };
}

describe('the altitudes of two faces of a tetrahedron (textbook: AG : GE = 3 : 1)', () => {
  const faceCentres: Made[] = [
    { name: 'E', def: (id) => ({ kind: 'face-center', refs: [id('B'), id('C'), id('D')], definition: 'triangle-medians' }) },
    { name: 'F', def: (id) => ({ kind: 'face-center', refs: [id('A'), id('C'), id('D')], definition: 'triangle-medians' }) },
    { name: 'G', def: (id) => ({ kind: 'cross-lines', a: id('A'), b: id('E'), c: id('B'), d: id('F') }) },
  ];

  it('builds the plane through AB and the midpoint L of CD, proves EF ∥ AB and closes with the hourglass', () => {
    const { school, exact } = both(tetrahedron(faceCentres, ['A', 'G'], ['G', 'E']));
    expect(school.ok && exact.ok).toBe(true);
    if (!school.ok || !exact.ok) return;
    expect(school.solution.steps.map((step) => step.title)).toEqual([
      'Сечение через ребро AB и середину L ребра CD',
      'Подобие треугольников LBA и LEF',
      'Подобные треугольники AGB и EGF',
    ]);
    expect(answerKey(school.solution)).toBe(answerKey(exact.solution));
    expect(school.solution.answerTex).toBe('AG:GE = 3:1');
    expect(school.solution.steps[0].defines).toBe('L');
    for (const step of school.solution.steps) {
      expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(step.view?.trueShape).toBe(true);
    }
  });

  it('answers the other part of the altitude as well', () => {
    const { school, exact } = both(tetrahedron(faceCentres, ['G', 'E'], ['A', 'G']));
    expect(school.ok && exact.ok).toBe(true);
    if (school.ok && exact.ok) expect(answerKey(school.solution)).toBe(answerKey(exact.solution));
  });
});

describe('E and F on the medians BL and AL: G = AE ∩ BF over a grid of ratios', () => {
  const grid: [number, number][] = [
    [1, 1],
    [1, 2],
    [2, 1],
    [1, 3],
    [3, 1],
    [2, 3],
    [3, 2],
    [1, 4],
  ];
  const cases = grid.flatMap((e) => grid.map((f): [[number, number], [number, number]] => [e, f]));
  let answered = 0;

  for (const [e, f] of cases) {
    it(`BE:EL = ${e.join(':')}, AF:FL = ${f.join(':')}`, () => {
      const { school, exact } = both(tetrahedron(onMedians(e, f), ['A', 'G'], ['G', 'E']));
      expect(exact.ok).toBe(true);
      if (!exact.ok) return;
      if (school.ok) {
        answered += 1;
        expect(answerKey(school.solution)).toBe(answerKey(exact.solution));
        for (const step of school.solution.steps) expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
      } else {
        expect(school.error).toMatch(/координатно-векторный/i);
      }
      // The equal shares make EF ∥ AB: the hourglass answers them for sure.
      if (e[0] * f[1] === e[1] * f[0]) expect(school.ok, school.ok ? '' : school.error).toBe(true);
    });
  }

  it('answers the whole grid: unequal shares need an auxiliary line, equal shares the midline-like similarity', () => {
    expect(answered).toBe(cases.length);
  });
});
