/**
 * §8, example 5 in the geometric method: the ratio of two parallel segments on lines a construction
 * built, by parallel projection onto the face of one of them. The textbook example and exercise
 * 8.2 by name, then a sweep over the figure and every share the statement fixes, each answer
 * compared with the coordinate method's.
 */
import { describe, expect, it } from 'vitest';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { TEMPLATES } from '../model/templates';
import { projectionRoutes } from './projectionRatioSchool';
import { routeCost } from './routes';
import { SchoolProof } from './schoolProof';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Solution } from './types';

const task = (id: string): LibraryTask => LIBRARY.find((entry) => entry.id === id)!;

function solved(entry: LibraryTask, method: 'synthetic' | 'coordinate' = 'synthetic'): Solution {
  const result = solve(entry.kind, { ...libraryInput(entry).input, method });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

function expectReadable(solution: Solution): void {
  for (const step of solution.steps) {
    expect(step.note && step.note.length > 0 && step.note.length <= NOTE_BUDGET, step.note).toBe(true);
    // A planar step is drawn face-on in the plane it argues in (D-060); the set-up, an image of a point on an edge and
    // the image of PQ leave the face, and are seen in the figure.
    const spatial =
      step.title.startsWith('Проектируем') ||
      step.title.startsWith('Проекция отрезка') ||
      (step.title.startsWith('Проекция точки') && !step.view);
    if (!spatial) expect(step.view?.trueShape, step.title).toBe(true);
  }
}

describe('§8, example 5: PQ ∥ CM, P on the median AK, Q on the median BL', () => {
  const solution = solved(task('supplement1-tetrahedron-pq-parallel-cm'));

  it('projects along BL onto ABC and closes with the textbook equation', () => {
    expect(solution.steps.map((step) => step.title)).toEqual([
      'Проектируем на грань ABC вдоль BL',
      'Проекция точки D — точка E',
      'Проекция точки K — точка F',
      'Проекция отрезка PQ — отрезок GB',
      'Точка T на продолжении CM',
      'Подобие треугольников FBG и FCT',
      'Средняя линия MT треугольника ABG',
      'Уравнение для PQ : CM',
    ]);
    expect(solution.steps[1].lines).toContain('CB=BE');
    const equation = solution.steps.at(-1)!.lines;
    expect(equation).toEqual(expect.arrayContaining(['CT=3x,\\ MT=\\dfrac{1}{2}x', 'CT=CM+MT', '3x=y+\\dfrac{1}{2}x', 'y=\\dfrac{5}{2}x']));
    expect(equation.at(-1)).toBe('\\dfrac{PQ}{CM}=\\dfrac{GB}{CM}=\\dfrac{2}{5}');
    expect(answerKey(solution)).toBe(answerKey(solved(task('supplement1-tetrahedron-pq-parallel-cm'), 'coordinate')));
    expectReadable(solution);
  });

  it('is the one route, by projection along BL onto ABC', () => {
    expect(solution.route).toEqual({ kind: 'projection', points: ['A', 'B', 'C'], along: ['B', 'L'] });
    expect(solution.routes).toBeUndefined();
    const { input } = libraryInput(task('supplement1-tetrahedron-pq-parallel-cm'));
    const proof = new SchoolProof(input.scene, input.allPoints, undefined, input.planeNames);
    const options = projectionRoutes(proof, input, [input.slots.s1[0], input.slots.s1[1]], [input.slots.s2[0], input.slots.s2[1]])!;
    expect(options).toHaveLength(1);
    const [option] = options;
    expect(option.label).toBe('параллельным проектированием на грань ABC вдоль BL');
    // Set-up; D → E: trace, Thales, beyond the face; K → F: trace, beyond the face; PQ → GB: trace and
    // parallelogram; T beyond the face; “pyramid”; midline; the equation.
    expect(option.shape).toEqual([
      'projection',
      'trace',
      'lemma',
      'outside-point',
      'trace',
      'outside-point',
      'trace',
      'lemma',
      'outside-point',
      'lemma',
      'lemma',
      'linear-equation',
    ]);
    expect(option.cost).toBe(routeCost(option.shape));
    expect(option.cost).toBe(15);
  });
});

describe('exercise 8.2: PQ ∥ CK, P on the median BM, Q on CN', () => {
  it('projects along CN onto ABC, where Q goes to C and PQ to a part of CK', () => {
    const solution = solved(task('supplement1-tetrahedron-pq-parallel-ck'));
    expect(solution.steps.map((step) => step.title)).toEqual([
      'Проектируем на грань ABC вдоль CN',
      'Проекция точки D — точка E',
      'Проекция точки M — точка F',
      'Проекция отрезка PQ — отрезок GC',
      'Средняя линия CF треугольника EBA',
      'Подобные треугольники CGF и KGB',
      'Отношение PQ : CK',
    ]);
    expect(solution.steps.at(-1)!.lines.at(-1)).toBe('\\dfrac{PQ}{CK}=\\dfrac{CG}{CG+GK}=\\dfrac{2}{2+3}=\\dfrac{2}{5}');
    expect(solution.route).toEqual({ kind: 'projection', points: ['A', 'B', 'C'], along: ['C', 'N'] });
    expect(answerKey(solution)).toBe(answerKey(solved(task('supplement1-tetrahedron-pq-parallel-ck'), 'coordinate')));
    expectReadable(solution);
  });
});

/**
 * The sweep: the figure and every share the statement fixes. Each case answers word for word as the
 * coordinate method does, by the projection route, with every step readable (the engine and the
 * images certify each printed fact as they write it).
 */
describe('the sweep over figures and shares', () => {
  // A general tetrahedron has no school argument at all (D-091); the regular triangular pyramid SABC is the tetrahedron
  // with the apex S for D and lateral edges unequal to the base.
  const pyramid = TEMPLATES.find((template) => template.id === 'pyramid')!;
  const figures: { label: string; apex: string; template: LibraryTask['template'] }[] = [
    { label: 'regular tetrahedron', apex: 'D', template: { id: 'tetrahedron', params: { a: '6' } } },
    {
      label: 'regular pyramid SABC',
      apex: 'S',
      template: {
        id: 'pyramid',
        params: { ...Object.fromEntries(pyramid.params.map((param) => [param.key, param.default])), n: '3', a: '6', h: '5' },
      },
    },
  ];
  const share = (value: string): { m: string; n: string } => {
    const [m, d] = value.split('/');
    return { m, n: String(Number(d) - Number(m)) };
  };
  const point = (name: string, a: string, b: string, value: string) =>
    value === '1/2' ? { name, def: { kind: 'midpoint' as const, a, b } } : { name, def: { kind: 'ratio' as const, a, b, ...share(value) } };

  function check(base: LibraryTask, apex: string, template: LibraryTask['template'], extras: NonNullable<LibraryTask['extras']>): void {
    const entry: LibraryTask = { ...base, statement: base.statement.replaceAll(',D}', `,${apex}}`), template, extras };
    const school = solve(entry.kind, { ...libraryInput(entry).input, method: 'synthetic' });
    const exact = solve(entry.kind, { ...libraryInput(entry).input, method: 'coordinate' });
    expect(school.ok, school.ok ? '' : school.error).toBe(true);
    expect(exact.ok).toBe(true);
    if (!school.ok || !exact.ok) return;
    expect(answerKey(school.solution)).toBe(answerKey(exact.solution));
    expect(school.solution.route?.kind).toBe('projection');
    expectReadable(school.solution);
  }

  for (const figure of figures) {
    it(`PQ ∥ CM (§8, example 5), ${figure.label}: M on AB, L on CD, K on BD`, () => {
      const base = task('supplement1-tetrahedron-pq-parallel-cm');
      for (const m of ['1/3', '1/2', '2/3'])
        for (const l of ['1/2', '1/3'])
          for (const k of ['1/2', '2/3']) {
            check(base, figure.apex, figure.template, [
              point('K', 'B', figure.apex, k),
              point('L', 'C', figure.apex, l),
              point('M', 'A', 'B', m),
              ...base.extras!.slice(3),
            ]);
          }
    });

    it(`PQ ∥ CK (exercise 8.2), ${figure.label}: K on AB, M on AD, N on BD`, () => {
      const base = task('supplement1-tetrahedron-pq-parallel-ck');
      for (const k of ['1/4', '1/3', '1/2', '2/3'])
        for (const m of ['1/2', '1/3'])
          for (const n of ['1/2', '2/3']) {
            check(base, figure.apex, figure.template, [
              point('M', 'A', figure.apex, m),
              point('N', 'B', figure.apex, n),
              point('K', 'A', 'B', k),
              ...base.extras!.slice(3),
            ]);
          }
    });
  }
});
