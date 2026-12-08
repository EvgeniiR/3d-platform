import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { addPoint } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { solve } from './solvers';
import type { Solution } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

/**
 * The words of the coordinate method's own steps: how the frame is named, what a plane
 * equation is written with, what the area-vector steps are called. `rigorLint.test.ts`
 * sweeps the whole book for the wordings that are gone; these tests pin what stands in
 * their place on single tasks.
 */
function coordinateSolution(id: string): Solution {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(`no task ${id}`);
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'coordinate', scale: null });
  if (!result.ok) throw new Error(`${id}: ${result.error}`);
  return result.solution;
}

const step = (solution: Solution, title: string) => {
  const found = solution.steps.find((candidate) => candidate.title === title);
  if (!found) throw new Error(`no step "${title}" among ${solution.steps.map((candidate) => candidate.title).join(' | ')}`);
  return found;
};

describe('the coordinate frame', () => {
  it('names the origin and the axes of a prism and puts the base in the plane Oxy', () => {
    const frame = step(coordinateSolution('prism6-distance-plane'), 'Система координат');
    expect(frame.lines).toContain('A=(0;0;0),\\quad Ox\\uparrow\\uparrow AB');
    expect(frame.note).toBe(
      'Начало координат — вершина A; Ox — вдоль AB, Oy — в плоскости основания, Oz — вдоль бокового ребра AA₁. Основание лежит в плоскости Oxy (z = 0).',
    );
  });

  it('lifts each used top vertex of a prism by the height instead of writing a subscripted triple', () => {
    const top = step(coordinateSolution('prism6-distance-plane'), 'Координаты верхних вершин');
    expect(top.lines).toEqual(['h=3', 'C_{1}=C+(0;0;h)=\\left(3;\\ \\sqrt{3};\\ 3\\right)']);
    expect(top.note).toContain('z = h');
  });

  it('derives the base and the lifted top of a twelve-sided prism in two compact steps, with no repeated coordinate table', () => {
    const titles = coordinateSolution('school-prism12-surface').steps.map((candidate) => candidate.title);
    expect(titles.slice(0, 3)).toEqual(['Система координат', 'Координаты вершин основания', 'Координаты верхних вершин']);
    expect(titles.some((title) => title.startsWith('Координаты точек'))).toBe(false);
  });

  it('names the centre of the base when the origin is moved there, and points Oz at the apex', () => {
    const frame = step(coordinateSolution('pyramid-dihedral-base'), 'Система координат');
    expect(frame.lines).toContain('O=(0;0;0),\\quad Ox\\uparrow\\uparrow AB');
    expect(frame.note).toContain('Начало координат — центр основания O.');
    expect(frame.note).toContain('Ось x направлена так же, как вектор AB.');
    expect(frame.note).toContain('в сторону вершины S');
    expect(frame.note).toContain('У основания z = 0.');
    expect(frame.cues).toContainEqual({ kind: 'coordinate-frame', color: 'aux' });
  });

  it('reads a centered square from the half-side in both base directions', () => {
    const base = step(coordinateSolution('pyramid-dihedral-base'), 'Координаты вершин основания');
    expect(base.lines[0]).toBe('\\ell=AB=2');
    expect(base.lines.join(' ')).toContain('(-\\ell/2;-\\ell/2;0)');
    expect(base.lines.join(' ')).not.toContain('\\operatorname{tg}');
    expect(base.note).toContain('на половину стороны вдоль каждой из двух осей основания');
  });

  it('writes the named side and tg in the centered hexagon derivation', () => {
    const base = step(coordinateSolution('school-pyramid6-axial-triangle'), 'Координаты вершин основания');
    expect(base.lines[0]).toMatch(/^\\ell=AB=4,/);
    expect(base.lines.join(' ')).toContain('\\operatorname{tg} 30^\\circ');
    expect(base.lines.join(' ')).not.toContain('\\tan');
    expect(base.note).toContain('Сторона AB параллельна оси x');
  });
});

describe('the plane equation and the distance to it', () => {
  it('writes the plane in point–normal form with the real numbers, then expands it', () => {
    const equation = step(coordinateSolution('cube-distance-point-plane'), 'Уравнение плоскости');
    expect(equation.lines).toEqual([
      '\\vec{n} = \\left(1;\\ 1;\\ -1\\right)',
      '\\begin{aligned}&1\\cdot\\left(x-4\\right)+1\\cdot\\left(y-0\\right)\\\\&{}-1\\cdot\\left(z-0\\right) = 0\\end{aligned}',
      'x+y-z-4 = 0',
    ]);
    expect(equation.note).toBe('Плоскость проходит через точку B перпендикулярно нормали n: n·(X − B) = 0; раскрываем скобки.');
  });

  it("writes the distance formula with the equation's own coefficients, not with letters A, B, C, D", () => {
    const distance = step(coordinateSolution('cube-distance-point-plane'), 'Подстановка точки в формулу расстояния');
    expect(distance.lines[0]).toBe(
      '\\rho\\left(A;\\ BDC_{1}\\right) = \\dfrac{\\left|x_{A}+y_{A}-z_{A}-4\\right|}{\\sqrt{1^2+1^2+\\left(-1\\right)^2}}',
    );
  });

  it('measures by the projection on the normal without speaking of an equation it does not write', () => {
    const projection = step(coordinateSolution('prism6-distance-plane'), 'Расстояние через проекцию на нормаль');
    expect(projection.note).toContain('делим на |n| и берём модуль');
    expect(projection.note).not.toMatch(/уравнени/);
  });
});

describe('angles between lateral face diagonals of a regular prism', () => {
  it.each([
    { n: '3', a: '5', h: '6', l1: ['C', 'A1'], l2: ['A', 'B1'], angle: '120', cosine: '\\dfrac{47}{122}' },
    { n: '6', a: '6', h: '5', l1: ['F', 'A1'], l2: ['B1', 'C'], angle: '120', cosine: '\\dfrac{43}{61}' },
    { n: '4', a: '3', h: '3', l1: ['A', 'B1'], l2: ['C', 'D1'], angle: '180', cosine: '0' },
  ])('uses the base directions and signed lateral components of a $n-sided prism', ({ n, a, h, l1, l2, angle, cosine }) => {
    const renamed = new Map([
      ['A1', 'R2'],
      ['B1', 'Q2'],
      ['C', 'M'],
      ['F', 'T'],
    ]);
    const original = templateScene('prism', { n, a, h, origin: 'center' });
    const scene = { ...original, points: original.points.map((p) => ({ ...p, name: renamed.get(p.id) ?? p.name })) };
    const kind = 'angle-lines';
    const input = assembleSolveInput({ scene, taskKind: kind, slots: { l1, l2 } });
    const result = solve(kind, { ...input, method: 'coordinate' });
    const general = solve(kind, { ...input, scene: undefined, method: 'coordinate' });
    if (!result.ok || !general.ok) throw Error('Expected both exact vector derivations');
    expect(result.solution.answerTex).toBe(general.solution.answerTex);
    expect(result.solution.steps.map(({ id }) => id)).toEqual([
      'direction-vectors',
      'dot-product',
      ...(cosine === '0' ? [] : ['cos-angle']),
    ]);
    expect(result.solution.steps[0].lines.some((line) => line.includes(`=${angle}^\\circ`))).toBe(true);
    expect(result.solution.steps[0].lines[0]).toContain(l1.includes('A1') ? 'R_{2}' : 'Q_{2}');
    const last = result.solution.steps.at(-1)!.lines.join(' ');
    expect(last).toContain(cosine === '0' ? '\\varphi=90^\\circ' : `=${cosine}`);
  });

  it('derives a base side from the given circumradius before substituting it into the vector product', () => {
    const scene = templateScene('prism', { n: '6', baseMeasure: 'circumradius', baseCircumradius: '7', h: '4' });
    const kind = 'angle-lines';
    const input = assembleSolveInput({ scene, taskKind: kind, slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } });
    const result = solve(kind, { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps[0].id).toBe('template-given-base-side');
    expect(result.solution.steps[0].lines).toContain('R=7,\\quad\\ell=2R\\sin 30^\\circ=7');
    expect(result.solution.steps[1].id).toBe('direction-vectors');
    expect(result.solution.steps.at(-1)?.lines.join(' ')).toContain('=\\dfrac{81}{130}');
  });
});

describe('the area steps', () => {
  it('call the cross product a cross product', () => {
    const task = LIBRARY.find((task) => task.id === 'cube-section-hexagon')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'coordinate', scale: null });
    if (!result.ok || result.diagnostics?.kind !== 'coordinate-proof') throw Error('Expected a checked coordinate section');
    const { proof, presentation, blocks } = result.diagnostics;
    const products = proof.applications.filter((app) =>
      ['area.fan-cross', 'area.edge-cross', 'area.parallelogram-cross'].includes(app.binding.kind),
    );
    expect(products.length).toBeGreaterThan(0);
    for (const app of products) {
      const owned = new Set(presentation.nodes.filter((node) => node.owner === app.id).map((node) => node.id));
      const steps = result.solution.steps.filter((step) => blocks[step.id]?.some((node) => owned.has(node)));
      expect(steps.some((step) => step.lines.some((line) => line.includes('\\times')))).toBe(true);
      expect(steps.some((step) => /векторн[а-яё]* произведени[а-яё]*/i.test(step.note ?? '') && /площад/.test(step.note ?? ''))).toBe(true);
    }
    expect(result.solution.steps.some((step) => step.title.includes('Вектор площади'))).toBe(false);
  });

  it('do not cut a triangular face into triangles', () => {
    const solution = coordinateSolution('school-octahedron-surface-area');
    const faces = step(solution, 'Площадь грани ABS');
    expect(faces.note).toContain('удвоенной площади');
    const products = solution.steps.filter((step) => step.lines.some((line) => line.includes('\\times')));
    expect(products.length).toBeGreaterThan(0);
    expect(products.some((step) => /векторн[а-яё]* произведени[а-яё]*/i.test(step.note ?? ''))).toBe(true);
    expect(faces.note).not.toContain('Разбиваем');
  });
});

describe('the round bodies', () => {
  /** A section whose plane the construction does not certify, so the coordinate method derives it. */
  function roundCoordinateTitles(
    template: 'cone' | 'cylinder' | 'sphere',
    params: Record<string, string>,
    defs: PointDef[],
    plane: string[],
  ): string[] {
    let scene = templateScene(template, params);
    defs.forEach((def, index) => {
      scene = addPoint(scene, { name: ['M', 'N', 'K'][index], role: 'aux', def }).scene;
    });
    const result = solve('section', assembleSolveInput({ scene, taskKind: 'section', slots: { plane, target: ['body-1'] } }));
    if (!result.ok) throw new Error(result.error);
    return result.solution.steps.map((item) => item.title);
  }

  it('name the radius, the axis and the frame by the body, not by "the solid"', () => {
    const rim = (cap: 'base' | 'top', angle: string): PointDef => ({ kind: 'rim-angle', bodyId: 'body-1', cap, angle });
    expect(roundCoordinateTitles('cone', { r: '3', h: '4' }, [rim('base', '0'), rim('base', '180')], ['S', 'M', 'N'])).toContain(
      'Радиус основания конуса',
    );
    const latitude = (value: string, longitude: string): PointDef => ({
      kind: 'sphere-angle',
      bodyId: 'body-1',
      latitude: value,
      longitude,
    });
    expect(
      roundCoordinateTitles('sphere', { r: '3' }, [latitude('30', '0'), latitude('30', '90'), latitude('45', '180')], ['M', 'N', 'K']),
    ).toEqual(expect.arrayContaining(['Радиус шара', 'Координатные направления шара']));
    expect(roundCoordinateTitles('cylinder', { r: '3', h: '4' }, [rim('base', '0'), rim('top', '180')], ['O1', 'M', 'N'])).toContain(
      'Вектор оси цилиндра',
    );
  });
});

describe('the kind of a polyhedron', () => {
  it('counts vertices, edges and faces in the form their number takes', () => {
    const kinds = LIBRARY.filter((task) => task.kind === 'polyhedron-kind');
    expect(kinds.length).toBeGreaterThan(0);
    for (const task of kinds) {
      const notes = coordinateSolution(task.id)
        .steps.map((s) => s.note ?? '')
        .join(' ');
      expect(notes).not.toMatch(/(?<!\d)(?:[2-4]|[2-9][2-4]) (вершин|рёбер|граней)(?![а-яё])/);
    }
  });
});
