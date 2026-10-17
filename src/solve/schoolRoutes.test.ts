/**
 * The shorter school arguments of `schoolRoutes.ts` and the Pythagorean length of
 * `SchoolProof`: each is checked against the coordinate argument's exact answer over a sweep
 * of figures, scales and pairs, and against a bound on the steps it prints — the property the
 * general machinery (carry the line, build a parallelogram, measure with the median formula)
 * did not have: ten to thirty steps where a textbook has four or five.
 */
import { describe, expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { computeFigure, toSolvePoints } from '../model/figure';
import type { Scene } from '../model/types';
import { SchoolProof } from './schoolProof';
import { perpendicularClaim } from './schoolOrthogonality';
import { solve } from './solvers';
import type { Solution, TaskKind, SolveInput } from './types';
import type { SolutionMethod } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

function template(id: string, params: Record<string, string>, extra: { name: string; a: string; b: string; t?: 'mid' }[] = []): Scene {
  let scene = templateScene(id, params);
  for (const point of extra) {
    const find = (name: string) => scene.points.find((candidate) => candidate.name === name)!.id;
    scene = addPoint(scene, { name: point.name, role: 'aux', def: { kind: 'midpoint', a: find(point.a), b: find(point.b) } }).scene;
  }
  return scene;
}
function input(scene: Scene, slots: Record<string, string[]>): SolveInput {
  return assembleSolveInput({ scene, slots });
}
function answer(kind: TaskKind, data: SolveInput, method: SolutionMethod): Solution {
  const result = solve(kind, { ...data, method });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}
/** The geometric answer, held to the coordinate one, with its steps. */
function geometric(kind: TaskKind, data: SolveInput, method: SolutionMethod = 'synthetic'): Solution {
  const school = answer(kind, data, method),
    reference = answer(kind, data, 'coordinate');
  expect(school.answerTex).toBe(reference.answerTex);
  expect(school.steps.every((step) => step.cues.length > 0 && step.lines.length > 0)).toBe(true);
  expect(new Set(school.steps.map((step) => step.id)).size).toBe(school.steps.length);
  expect(new Set(school.steps.map((step) => step.title)).size).toBe(school.steps.length);
  return school;
}
const titles = (solution: Solution): string[] => solution.steps.map((step) => step.title);
/** What the textbook does not teach: the median-length formula, Stewart's theorem, a cosine rule on collinear rays. */
const NO_MEDIAN = /медиан|через теорему косинусов|Коллинеарные/;

describe('the length of a segment to a point of an edge is the Pythagorean theorem where the figure gives the right angle', () => {
  it.each([
    ['cube', { a: '4' }],
    ['box', { a: '3', b: '4', c: '12' }],
    ['prism', { n: '6', a: '2', h: '3', origin: 'vertex' }],
  ] as [string, Record<string, string>][])('sweeps every vertex against the midpoint of every lateral edge of %s', (id, params) => {
    const names = sceneFromTemplate(id, params);
    if (!names.ok) throw new Error(names.error);
    const vertices = names.scene.points.filter((point) => point.role === 'vertex').map((point) => point.name);
    const base = vertices.slice(0, vertices.length / (id === 'prism' ? 2 : 2));
    let checked = 0;
    for (const edge of base) {
      const scene = template(id, params, [{ name: 'M', a: edge, b: `${edge}1` }]);
      for (const vertex of vertices) {
        if (vertex === edge || vertex === `${edge}1`) continue;
        const data = input(scene, { segment: [vertex, 'M'] });
        const school = geometric('segment-length', data);
        checked += 1;
        expect(titles(school).join('|'), `${vertex}M`).not.toMatch(NO_MEDIAN);
        expect(school.steps.length, `${vertex}M`).toBeLessThanOrEqual(8);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('a line against a plane through a perpendicular to the plane', () => {
  /** AN against (BDB₁) of a cube: AC ⊥ (BDB₁) because AC ⊥ BD and AC ⊥ BB₁, so sin φ = AC / AN. */
  it('answers the cube in eight steps instead of twenty, with the perpendicular said once', () => {
    const scene = template('cube', { definition: 'space-diagonal', spaceDiagonal: '4*√3' }, [{ name: 'N', a: 'C', b: 'C1' }]);
    const school = geometric('angle-line-plane', input(scene, { line: ['A', 'N'], plane: ['B', 'D', 'B1'] }));
    expect(school.answerTex).toContain('\\operatorname{arcsin}\\left(\\dfrac{2\\sqrt{2}}{3}\\right)');
    expect(school.steps.length).toBeLessThanOrEqual(8);
    expect(school.steps.filter((step) => step.lines.some((line) => line.includes('\\perp (BDB_{1})'))).length).toBe(1);
    expect(titles(school).join('|')).not.toMatch(NO_MEDIAN);
    // The angle with the perpendicular is called θ, the one asked for φ.
    expect(school.steps.some((step) => step.lines.some((line) => line.includes('\\cos\\theta')))).toBe(true);
  });
  it.each([
    ['1/10', '1/3', '5'],
    ['3/2', '2', '√3'],
    ['7', '√2', '1/100'],
  ])('sweeps a box %s × %s × %s: every line through two vertices against the diagonal sections', (a, b, c) => {
    const scene = template('box', { a, b, c });
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.name);
    const lines = vertices.flatMap((p, i) => vertices.slice(i + 1).map((q) => [p, q]));
    let checked = 0;
    for (const line of lines)
      for (const plane of [
        ['B', 'D', 'B1'],
        ['A', 'C', 'A1'],
        ['A', 'B', 'C'],
        ['A', 'B1', 'D1'],
      ]) {
        const data = input(scene, { line, plane });
        const result = solve('angle-line-plane', { ...data, method: 'synthetic' });
        if (!result.ok) continue;
        expect(result.solution.answerTex, `${line.join('')} / ${plane.join('')}`).toBe(
          answer('angle-line-plane', data, 'coordinate').answerTex,
        );
        checked += 1;
      }
    expect(checked).toBeGreaterThan(40);
  });
  /** A square base makes AC ⊥ BD, so the diagonal sections have a perpendicular among the lines of the figure. */
  it.each([
    ['2', '2', '5'],
    ['1/3', '1/3', '7'],
    ['√2', '√2', '1'],
  ])('keeps every line against a diagonal section of a square-based box %s × %s × %s short', (a, b, c) => {
    const scene = template('box', { a, b, c });
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.name);
    let checked = 0;
    for (const [i, p] of vertices.entries())
      for (const q of vertices.slice(i + 1))
        for (const plane of [
          ['B', 'D', 'B1'],
          ['A', 'C', 'A1'],
        ]) {
          const data = input(scene, { line: [p, q], plane });
          const result = solve('angle-line-plane', { ...data, method: 'synthetic' });
          if (!result.ok) continue;
          expect(result.solution.answerTex, `${p}${q} / ${plane.join('')}`).toBe(answer('angle-line-plane', data, 'coordinate').answerTex);
          expect(result.solution.steps.length, `${p}${q} / ${plane.join('')}`).toBeLessThanOrEqual(14);
          checked += 1;
        }
    expect(checked).toBeGreaterThan(30);
  });
});

describe('the angle between planes through the perpendiculars the figure gives at a vertex of the edge', () => {
  /** (AMN) and (ABC) of a cube, M on AB: the planes meet in AB, BC ⊥ AB, NC ⊥ (ABC) so BN ⊥ AB — ∠NBC. */
  it('is the angle NBC in the cube, by the theorem of three perpendiculars, in six steps', () => {
    const scene = template('cube', { definition: 'face-diagonal', faceDiagonal: '4*√2' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'N', a: 'C', b: 'C1' },
    ]);
    const school = geometric('angle-planes', input(scene, { plane1: ['A', 'M', 'N'], plane2: ['A', 'B', 'C'] }));
    expect(school.steps.length).toBeLessThanOrEqual(7);
    const linear = school.steps.find((step) => step.title === 'Линейный угол двугранного угла')!;
    expect(linear.lines.join(' ')).toContain('BN\\perp BA');
    expect(linear.note).not.toMatch(/перенес/);
    expect(titles(school).join('|')).not.toMatch(NO_MEDIAN);
  });
  it.each([
    ['cube', { a: '4' }],
    ['box', { a: '3', b: '4', c: '12' }],
  ] as [string, Record<string, string>][])(
    'sweeps every dihedral angle at an edge of a face of %s, oriented and between planes',
    (id, params) => {
      const scene = template(id, params);
      const find = (name: string) => scene.points.find((point) => point.name === name)!.name;
      const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => find(point.name));
      let checked = 0;
      const edges = [
        ['A', 'B'],
        ['B', 'C'],
        ['A', 'A1'],
        ['B', 'B1'],
        ['A1', 'B1'],
        ['C', 'D'],
      ];
      for (const edge of edges)
        for (const p1 of vertices)
          for (const p2 of vertices) {
            if (edge.includes(p1) || edge.includes(p2) || p1 === p2) continue;
            const data = input(scene, { edge, p1: [p1], p2: [p2] });
            const result = solve('dihedral-edge', { ...data, method: 'synthetic' });
            if (!result.ok) continue;
            const reference = answer('dihedral-edge', data, 'coordinate');
            expect(result.solution.answerTex, `${edge.join('')}: ${p1} ${p2}`).toBe(reference.answerTex);
            checked += 1;
          }
      expect(checked).toBeGreaterThan(30);
    },
  );
});

describe('the angle between lines that are the diagonals of a parallelogram of the figure', () => {
  /** AC₁ and BD₁ of a box: ABC₁D₁ is a parallelogram, the diagonals meet at O and halve each other. */
  it('stands in the triangle AOB of half-diagonals and a side, in six steps', () => {
    const school = geometric('angle-lines', input(template('box', { a: '3', b: '4', c: '12' }), { l1: ['A', 'C1'], l2: ['B', 'D1'] }));
    expect(school.steps.length).toBeLessThanOrEqual(7);
    expect(school.steps[0].title).toBe('Диагонали параллелограмма ABC₁D₁ делятся пополам');
    // BO is derived from the diagonal BD₁ it halves, whichever way the steps are grouped.
    expect(school.steps.some((step) => step.lines.some((line) => /^BO.*BD_\{1\}/.test(line)))).toBe(true);
    expect(titles(school).join('|')).not.toMatch(NO_MEDIAN);
  });
  it.each([
    ['2', '3', '5'],
    ['1/3', '1/3', '2'],
    ['√2', '1', '√3'],
  ])('sweeps both diagonals of every parallelogram section of a box %s × %s × %s', (a, b, c) => {
    const scene = template('box', { a, b, c });
    const sections = [
      ['A', 'B', 'C1', 'D1'],
      ['A', 'D', 'C1', 'B1'],
      ['B', 'C', 'D1', 'A1'],
      ['A', 'B', 'C', 'D'],
      ['A', 'A1', 'C1', 'C'],
    ];
    let checked = 0;
    for (const [p, q, r, s] of sections)
      for (const [l1, l2] of [
        [
          [p, r],
          [q, s],
        ],
        [
          [r, p],
          [s, q],
        ],
        [
          [p, r],
          [s, q],
        ],
      ]) {
        const data = input(scene, { l1, l2 });
        const school = geometric('angle-lines', data);
        expect(school.steps.length, `${l1.join('')} / ${l2.join('')}`).toBeLessThanOrEqual(8);
        checked += 1;
      }
    expect(checked).toBe(15);
  });
});

describe('the distance between skew lines through a segment of the figure parallel to one of them', () => {
  it('reduces the box to the altitude of the base triangle: AC₁ and BB₁ in seven steps instead of twenty-seven', () => {
    const scene = template('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' });
    const school = geometric('distance-skew-lines', input(scene, { l1: ['A', 'C1'], l2: ['B', 'B1'] }));
    expect(school.answerTex).toContain('\\dfrac{12}{5}');
    // The projection onto the plane perpendicular to BB₁ (`skewProjection.ts`) is shorter than the
    // segment of the figure parallel to the second line (`distanceBetweenSkewLines`, nine steps).
    expect(school.steps.length).toBeLessThanOrEqual(7);
    expect(titles(school).join('|')).not.toMatch(NO_MEDIAN);
    expect(school.steps.some((step) => /^Проекция прямой AC₁ на плоскость /.test(step.title))).toBe(true);
  });
  it.each([
    ['3', '4', '12'],
    ['1/2', '2', '3'],
    ['5', '5', '1'],
  ])('sweeps every pair of a lateral edge and a diagonal of a box %s × %s × %s', (a, b, c) => {
    const scene = template('box', { a, b, c });
    let checked = 0;
    for (const edge of [
      ['A', 'A1'],
      ['B', 'B1'],
      ['C', 'C1'],
      ['D', 'D1'],
    ])
      for (const diagonal of [
        ['A', 'C1'],
        ['B', 'D1'],
        ['C', 'A1'],
        ['D', 'B1'],
        ['A', 'C'],
        ['B', 'D'],
      ]) {
        const data = input(scene, { l1: diagonal, l2: edge });
        const result = solve('distance-skew-lines', { ...data, method: 'synthetic' });
        if (!result.ok) continue;
        const reference = answer('distance-skew-lines', data, 'coordinate');
        expect(result.solution.answerTex, `${diagonal.join('')} / ${edge.join('')}`).toBe(reference.answerTex);
        checked += 1;
      }
    expect(checked).toBeGreaterThan(15);
  });
});

describe('the distance from a vertex to the plane of three others of a box', () => {
  it('is 3V/S with V the box less four corners, for the tetrahedron no edge of the box joins', () => {
    const school = geometric(
      'distance-point-plane',
      input(template('box', { a: '3', b: '4', c: '12' }), { point: ['B1'], plane: ['A', 'D1', 'C'] }),
    );
    expect(school.steps.length).toBeLessThanOrEqual(11);
    expect(school.steps.some((step) => step.title === 'Четыре угловых тетраэдра')).toBe(true);
  });
  it.each([
    ['3', '4', '12'],
    ['2', '2', '2'],
    ['1/2', '3', '√2'],
  ])('agrees with the coordinate answer for every inscribed tetrahedron of a box %s × %s × %s, by both arguments', (a, b, c) => {
    const scene = template('box', { a, b, c });
    // The two tetrahedra of pairwise non-adjacent vertices.
    const sets = [
      ['A', 'C', 'B1', 'D1'],
      ['B', 'D', 'A1', 'C1'],
    ];
    for (const set of sets)
      for (const point of set) {
        const plane = set.filter((name) => name !== point);
        const data = input(scene, { point: [point], plane });
        for (const method of ['synthetic', 'volume'] as const) geometric('distance-point-plane', data, method);
      }
  });
});

describe('an angle the figure is defined by is answered by the definition', () => {
  it.each([
    ['face-inclination', 'faceInclination', '45'],
    ['face-inclination', 'faceInclination', '60'],
    ['edge-inclination', 'edgeInclination', '30'],
  ])('names the %s %s° of a regular pyramid in one step', (mode, key, degrees) => {
    for (const n of ['3', '4', '6']) {
      const scene = template('pyramid', { n, baseMeasure: 'side', a: '6', heightMode: mode, [key]: degrees, origin: 'center' });
      const base = ['A', 'B', 'C'];
      const [kind, slots]: [TaskKind, Record<string, string[]>] =
        mode === 'face-inclination'
          ? ['angle-planes', { plane1: ['S', 'A', 'B'], plane2: base }]
          : ['angle-line-plane', { line: ['S', 'A'], plane: base }];
      const school = geometric(kind, input(scene, slots));
      expect(school.steps.length, `${n}-gon ${mode}`).toBe(1);
      expect(school.answerTex).toBe(`\\varphi = ${degrees}^\\circ`);
    }
  });
  it('does not claim an inclination for a pyramid defined by its height', () => {
    const scene = template('pyramid', { n: '4', baseMeasure: 'side', a: '6', heightMode: 'height', h: '3', origin: 'center' });
    const school = geometric('angle-planes', input(scene, { plane1: ['S', 'A', 'B'], plane2: ['A', 'B', 'C'] }));
    expect(school.steps.length).toBeGreaterThan(1);
  });
  it('does not take another face or another angle for the given one', () => {
    const scene = template('pyramid', {
      n: '4',
      baseMeasure: 'side',
      a: '6',
      heightMode: 'face-inclination',
      faceInclination: '45',
      origin: 'center',
    });
    // The angle between two lateral faces is not the inclination of a face to the base.
    const school = geometric('angle-planes', input(scene, { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'C'] }));
    expect(school.steps.some((step) => step.title === 'Угол между боковой гранью и основанием задан условием')).toBe(false);
  });
});

describe('the bodies the geometric method used to refuse', () => {
  it('finds the volume of a parallelepiped as base area times height', () => {
    const scene = template('parallelepiped', {
      baseMode: 'diagonal',
      a: '4',
      b: '3',
      baseDiagonal: '√37',
      verticalMode: 'height',
      h: '4',
      foot: 'mid-AB',
    });
    const school = geometric('solid-volume', input(scene, { body: ['figure'] }));
    expect(school.answerTex).toContain('24\\sqrt{3}');
    expect(school.steps.length).toBeLessThanOrEqual(3);
    expect(school.steps.map((step) => step.title)).toContain('Угол основания по диагонали');
  });
  it.each([
    ['60', '4', '3'],
    ['120', '2', '5'],
    ['90', '1/2', '3'],
  ])('agrees with the coordinate volume of a parallelepiped by SAS (%s°, %s × %s)', (angle, a, b) => {
    const scene = template('parallelepiped', { baseMode: 'sas', a, b, angle, verticalMode: 'height', h: '3', foot: 'A' });
    geometric('solid-volume', input(scene, { body: ['figure'] }));
  });
  it('finds the angle of a diagonal of a right trapezoid-based prism with its base from the base measurements', () => {
    const scene = template('trapezoid-prism', { baseGiven: 'leg', a: '6', b: '2', l: '4', h: '5' });
    const school = geometric('angle-line-plane', input(scene, { line: ['A', 'C1'], plane: ['A', 'B', 'C'] }));
    expect(school.steps.length).toBeLessThanOrEqual(5);
    expect(school.answerTex).toContain('\\dfrac{5\\sqrt{53}}{53}');
  });
  it.each([
    ['height', { k: '3' }],
    ['leg', { l: '4' }],
    ['angle', { baseAngle: '60' }],
  ] as [string, Record<string, string>][])(
    'sweeps every segment from a base vertex to a top vertex of a trapezoid prism given by its %s',
    (given, extra) => {
      const scene = template('trapezoid-prism', { baseGiven: given, a: '6', b: '2', h: '5', ...extra });
      let checked = 0;
      for (const from of ['A', 'B', 'C', 'D'])
        for (const to of ['A1', 'B1', 'C1', 'D1']) {
          if (to === `${from}1`) continue;
          const school = geometric('angle-line-plane', input(scene, { line: [from, to], plane: ['A', 'B', 'C'] }));
          expect(school.steps.length, `${from}${to}`).toBeLessThanOrEqual(5);
          checked += 1;
        }
      expect(checked).toBe(12);
    },
  );
  it('sums the four faces of a tetrahedron given by its six edges, each from its three sides', () => {
    const scene = template('general-tetrahedron', { baseMode: 'six-edges', a: '4', b: '3', c: '5', d: '4', e: '5', f: '5' });
    const school = geometric('solid-surface-area', input(scene, { body: ['figure'] }));
    expect(school.steps[0].title).toBe('Рёбра тетраэдра');
    expect(school.steps.length).toBeLessThanOrEqual(7);
  });
  it.each([
    { a: '3', b: '4', c: '5', d: '2', e: '√13', f: '2*√5' },
    { a: '5', b: '5', c: '6', d: '5', e: '5', f: '6' },
    { a: '2', b: '2', c: '2', d: '2', e: '2', f: '2' },
  ])('agrees with the coordinate surface of the tetrahedron by six edges %o', (edges) => {
    const scene = template('general-tetrahedron', { baseMode: 'six-edges', ...edges });
    geometric('solid-surface-area', input(scene, { body: ['figure'] }));
  });
});

describe('the section of a regular hexagonal prism through A, D₁ and the midpoint of AB', () => {
  /*
   * The textbook construction: AB ∥ ED gives the trace D₁E₁ on the upper base, which meets the
   * line A₁F₁ at X, and F₁ is the midpoint of A₁X; the plane meets FF₁ at the midpoint P₁ and,
   * the opposite faces being parallel, CC₁ at the midpoint P₂. The area comes from the
   * projection on the base, the whole base hexagon, and the angle of the plane with it.
   */
  it.each([
    ['2', '3'],
    ['1', '1/2'],
    ['5', '7'],
  ])('is built by traces and measured by the projection (a=%s, h=%s)', (a, h) => {
    const scene = template('prism', { n: '6', baseMeasure: 'side', a, h, origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'B' }]);
    const school = geometric('section', input(scene, { target: ['figure'], plane: ['A', 'D1', 'M'] }));
    expect(school.steps.length).toBeLessThanOrEqual(24);
    expect(titles(school).join('|')).not.toMatch(NO_MEDIAN);
    expect(school.steps.some((step) => step.title === 'Площадь сечения через площадь проекции')).toBe(true);
    expect(school.steps.some((step) => step.title === 'Равносторонний треугольник за стороной основания')).toBe(true);
  });
});

describe('the perpendicular the figure gives, for a plane named through a point of an edge', () => {
  /** B to the plane ASM of a square pyramid, M the midpoint of SC: (ASM) = (ASC), BO ⊥ AC, BO ⊥ SO, d = BO. */
  it.each([
    ['6', '3'],
    ['4', '5'],
    ['2', '1/2'],
  ])('measures the distance from B to ASM as BO without a foot found from lengths (a=%s, h=%s)', (a, h) => {
    const scene = template('pyramid', { n: '4', baseMeasure: 'side', a, heightMode: 'height', h, origin: 'center' }, [
      { name: 'M', a: 'S', b: 'C' },
    ]);
    const school = geometric('distance-point-plane', input(scene, { point: ['B'], plane: ['A', 'S', 'M'] }));
    // Six: the side of the base is printed in a step of its own before the radius uses it.
    expect(school.steps.length).toBeLessThanOrEqual(7);
    expect(school.steps[0].title).toBe('Плоскость ASM — это плоскость ASC');
    expect(school.steps.some((step) => step.lines.includes('BO\\perp (ASC)'))).toBe(true);
    expect(titles(school).join('|')).not.toMatch(/Пифагора|Коллинеарные|обратной/);
  });
  it('does not rename a plane whose points are all vertices', () => {
    const scene = template('pyramid', { n: '4', baseMeasure: 'side', a: '6', heightMode: 'height', h: '3', origin: 'center' });
    const school = geometric('distance-point-plane', input(scene, { point: ['B'], plane: ['A', 'S', 'C'] }));
    expect(titles(school).join('|')).not.toContain('это плоскость');
  });
});

describe('the angle of an edge with a plane through the plane of the figure perpendicular to it', () => {
  /**
   * AA₁ against BDC₁: the native argument reads it by volumes (the distance from B₁ to the plane, then sin φ = d : BB₁), an
   * EGE-standard technique of the same length as the perpendicular-planes route; the answer, the length and the named angle are held.
   */
  it.each(['4', '1', '7'])('answers the angle of an edge of a cube with edge %s with BDC₁ in at most seven steps', (edge) => {
    const scene = template('cube', { a: edge });
    const school = geometric('angle-line-plane', input(scene, { line: ['A', 'A1'], plane: ['B', 'D', 'C1'] }));
    expect(school.answerTex).toContain('\\operatorname{arcsin}\\left(\\dfrac{\\sqrt{3}}{3}\\right)');
    expect(school.steps.length).toBeLessThanOrEqual(7);
    expect(school.steps.at(-1)!.lines.some((line) => line.includes('\\varphi=\\angle(AA_{1},(BDC_{1}))'))).toBe(true);
  });
});

describe('the perpendiculars the figure gives, as claims', () => {
  const pyramid = () => {
    const scene = template('pyramid', { n: '4', baseMeasure: 'side', a: '6', heightMode: 'height', h: '3', origin: 'center' });
    return new SchoolProof(scene, toSolvePoints(computeFigure(scene, resolveScene(scene))));
  };
  it('takes the height of a regular pyramid across a line of the base that does not pass through its foot', () => {
    const proof = pyramid();
    const [s, o, a, b] = [proof.point(proof.vertices.at(-1)!.id), proof.regularBase!.center, proof.vertices[0], proof.vertices[1]];
    const claim = perpendicularClaim(proof, [s, o], [a, b]);
    expect(claim, 'SO ⊥ AB').not.toBeNull();
    expect(claim!.note).toContain('Высота SO правильной пирамиды');
  });
  it('takes a part of a diagonal of the square base, with the centre on it', () => {
    const proof = pyramid();
    const [o, a, b, c, d] = [proof.regularBase!.center, ...proof.vertices.slice(0, 4)];
    const claim = perpendicularClaim(proof, [b, o], [a, c]);
    expect(claim, 'BO ⊥ AC').not.toBeNull();
    expect(claim!.note).toContain('BO лежит на диагонали BD');
    expect(claim!.before.map((step) => step.title).join('|')).not.toContain('Сторона');
    expect(perpendicularClaim(proof, [b, o], [a, b])).toBeNull();
    void d;
  });
});

describe('the length of a segment between points of a cube or a box is the diagonal of the box built on it', () => {
  it.each([
    ['cube', { a: '6' }],
    ['box', { a: '3', b: '4', c: '12' }],
  ] as [string, Record<string, string>][])(
    'sweeps a point of AB against the midpoint of every upper edge of %s with no cosine rule',
    (id, params) => {
      let checked = 0;
      for (const [m, n] of [
        [1, 2],
        [1, 3],
        [2, 1],
        [1, 5],
      ])
        for (const top of [
          ['C1', 'D1'],
          ['A1', 'D1'],
          ['B1', 'C1'],
        ]) {
          const built = sceneFromTemplate(id, params);
          if (!built.ok) throw new Error(built.error);
          const find = (name: string) => built.scene.points.find((candidate) => candidate.name === name)!.id;
          let scene = addPoint(built.scene, {
            name: 'K',
            role: 'aux',
            def: { kind: 'ratio', a: find('A'), b: find('B'), m: String(m), n: String(n) },
          }).scene;
          scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: find(top[0]), b: find(top[1]) } }).scene;
          const school = geometric('segment-length', input(scene, { segment: ['K', 'M'] }));
          checked += 1;
          expect(titles(school).join('|'), `${top.join('')} ${m}:${n}`).not.toMatch(/по теореме косинусов|Косинус угла/);
          expect(school.steps.length).toBeLessThanOrEqual(5);
        }
      expect(checked).toBe(12);
    },
  );
});
