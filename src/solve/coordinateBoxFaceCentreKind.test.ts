import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { computeFigure } from '../model/figure';
import { withPolyhedron } from '../model/polyhedra';
import { aux } from '../model/polyhedra.testSupport';
import { resolveScene } from '../model/resolveScene';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));

it('classifies changed box face centres by the edge families, regardless of tied axis or source order', () => {
  setAppLocale('en');
  for (const [a, b, c, faceKind, regular] of [
    ['8', '4', '6', 'scalene triangle', false],
    ['3', '3', '5', 'isosceles triangle', false],
    ['3', '5', '5', 'isosceles triangle', false],
    ['5', '3', '5', 'isosceles triangle', false],
    ['7/2', '7/2', '7/2', 'equilateral triangle', true],
  ] as const) {
    const box = templateScene('box', { a, b, c });
    const names = ['U', 'V', 'W', 'X', 'Y', 'Z'];
    const shape = computeFigure(box, resolveScene(box));
    const withCentres = shape.faces.reduce(
      (scene, face, at) =>
        aux(scene, names[at], { kind: 'face-center', refs: [...face.ids].reverse(), definition: 'parallelogram-diagonals' }),
      box,
    );
    const selected = withPolyhedron({ ...withCentres, points: [...withCentres.points].reverse() }, [...names].reverse());
    const taskKind = 'polyhedron-kind';
    const input = assembleSolveInput({ scene: selected, taskKind, slots: { body: [selected.polyhedra[0].id] } });
    const outcome = solve(taskKind, { ...input, method: 'coordinate' });
    if (!outcome.ok) throw Error(outcome.error);
    const [equator, hull, evidence] = outcome.solution.steps;
    expect(equator.title).toContain('Rhombus');
    expect(hull.lines).toContain('4+4=8');
    expect(evidence.lines).toHaveLength(3);
    expect(evidence.note).toContain(faceKind);
    expect(outcome.solution.answerText?.endsWith('octahedron')).toBe(true);
    expect(outcome.solution.answerText?.includes('regular octahedron')).toBe(regular);
  }
});
