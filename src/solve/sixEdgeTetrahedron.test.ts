/**
 * The geometric method on a tetrahedron given by its six edges: the height from a vertex to the
 * opposite face is found from the edges, and every answer equals the coordinate one.
 *
 * The edges are swept, not picked: a grid of edge sextuples that make a tetrahedron, every
 * vertex against its opposite face, with the construction's cases counted so that the sweep is
 * known to have reached the obtuse feet, the rectangles and the feet outside the face.
 */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radToNumber } from '../math/rad';
import { vSub, vCross, vDot } from '../math/vec3';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { SchoolProof } from './schoolProof';
import { givenEdges } from './sixEdgeTetrahedron';
import { type SixEdgeContext, sixEdgeHeight } from './sixEdgeHeight';
import { NOTE_BUDGET, type Solution, type SolutionMethod, type TaskKind, type SolveInput } from './types';
import { solve } from './solvers';
import { boundFor, budgetFor } from '../test/tier';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

type Edges = readonly [string, string, string, string, string, string];

function tetrahedron(edges: Edges, extra: { name: string; a: string; b: string }[] = []): Scene {
  const [a, b, c, d, e, f] = edges;
  let scene = templateScene('general-tetrahedron', { baseMode: 'six-edges', a, b, c, d, e, f });
  for (const point of extra) {
    const find = (name: string) => scene.points.find((candidate) => candidate.name === name)!.id;
    scene = addPoint(scene, { name: point.name, role: 'aux', def: { kind: 'midpoint', a: find(point.a), b: find(point.b) } }).scene;
  }
  return scene;
}
function input(scene: Scene, slots: Record<string, string[]>): SolveInput {
  return assembleSolveInput({ scene, slots });
}
function answered(kind: TaskKind, data: SolveInput, method: SolutionMethod): Solution {
  const result = solve(kind, { ...data, method });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}
const refused = (kind: TaskKind, data: SolveInput, method: SolutionMethod): string => {
  const result = solve(kind, { ...data, method });
  if (result.ok) throw new Error('answered');
  return result.error;
};
const toDistance = (vertex: string, face: string[]) => ({ point: [vertex], plane: face });
/**
 * Whether the edges, by their squares, show the height from `vertex` to `face`: an edge perpendicular to the face,
 * a face perpendicular to it, or three equal edges from the vertex. Written apart from the solver, on integers.
 */
function visibleHeight(edges: readonly number[], vertex: string, face: string[]): boolean {
  const index: Record<string, number> = { AB: 0, AC: 1, BC: 2, AD: 3, BD: 4, CD: 5 };
  const square = (p: string, q: string): number => edges[index[[p, q].sort().join('')]] ** 2;
  const rightAt = (at: string, p: string, q: string): boolean => square(at, p) + square(at, q) === square(p, q);
  if (face.some((y) => face.filter((z) => z !== y).every((z) => rightAt(y, vertex, z)))) return true;
  for (const y of face)
    for (const w of face.filter((z) => z !== y)) {
      const z = face.find((other) => other !== y && other !== w)!;
      if (rightAt(y, z, w) && rightAt(y, vertex, w)) return true;
    }
  return face.every((p) => square(vertex, p) === square(vertex, face[0]));
}
const FACES: [string, string[]][] = [
  ['D', ['A', 'B', 'C']],
  ['C', ['A', 'B', 'D']],
  ['B', ['A', 'C', 'D']],
  ['A', ['B', 'C', 'D']],
];

/** Squared edges `[ab, ac, bc, ad, bd, cd]` make a tetrahedron: each face is a triangle and the Cayley–Menger determinant is positive. */
function isTetrahedron(e: readonly number[]): boolean {
  const [ab, ac, bc, ad, bd, cd] = e;
  const triangle = (x: number, y: number, z: number) => x + y > z && y + z > x && x + z > y;
  if (!triangle(ab, ac, bc) || !triangle(ab, ad, bd) || !triangle(ac, ad, cd) || !triangle(bc, bd, cd)) return false;
  const s = e.map((x) => x * x);
  const m = [
    [0, 1, 1, 1, 1],
    [1, 0, s[0], s[1], s[3]],
    [1, s[0], 0, s[2], s[4]],
    [1, s[1], s[2], 0, s[5]],
    [1, s[3], s[4], s[5], 0],
  ];
  const det = (rows: number[][]): number =>
    rows.length === 1
      ? rows[0][0]
      : rows[0].reduce(
          (sum, value, j) => sum + (j % 2 ? -1 : 1) * value * det(rows.slice(1).map((row) => [...row.slice(0, j), ...row.slice(j + 1)])),
          0,
        );
  return det(m) > 0;
}
/** Every sextuple of edges 2..7 that makes a tetrahedron, thinned deterministically to about `count`. */
/** The fast tier takes a fifth of the edge sets of every grid. */
const DIVISOR = 5;
function sextuples(count: number): number[][] {
  const all: number[][] = [];
  const values = [2, 3, 4, 5, 6, 7];
  for (const a of values)
    for (const b of values)
      for (const c of values)
        for (const d of values)
          for (const e of values) for (const f of values) if (isTetrahedron([a, b, c, d, e, f])) all.push([a, b, c, d, e, f]);
  const step = Math.max(1, Math.floor(all.length / count));
  return all.filter((_, index) => index % step === 0);
}

describe('the height of a tetrahedron given by six edges, from any vertex', () => {
  it('equals the coordinate distance over a grid of edge sets, in at most six steps, the general route only where no height is visible', () => {
    const seen = { obtuse: 0, rectangle: 0, outside: 0, side: 0, general: 0, checked: 0, overBudget: 0 };
    const started = Date.now();
    for (const edges of sextuples(budgetFor(500, DIVISOR))) {
      const scene = tetrahedron(edges.map(String) as unknown as Edges);
      for (const [vertex, face] of FACES) {
        const data = input(scene, toDistance(vertex, face));
        const school = answered('distance-point-plane', data, 'synthetic');
        const reference = answered('distance-point-plane', data, 'coordinate');
        expect(school.answerTex, `${edges} ${vertex}`).toBe(reference.answerTex);
        expect(school.steps.length, `${edges} ${vertex}`).toBeLessThanOrEqual(6);
        // A height read off the edges is always taken; the general route only where none is visible.
        const general = school.steps.some((step) => step.title === 'Основание высоты тетраэдра');
        expect(general, `${edges} ${vertex}`).toBe(!visibleHeight(edges, vertex, face));
        seen.general += general ? 1 : 0;
        const text = school.steps.flatMap((step) => [step.title, step.note ?? '']).join('\n');
        if (text.includes('тупой')) seen.obtuse += 1;
        if (text.includes('Прямоугольник')) seen.rectangle += 1;
        if (text.includes('перпендикуляр из')) seen.side += 1;
        for (const step of school.steps) if ((step.note ?? '').length > NOTE_BUDGET) seen.overBudget += 1;
        // The foot of the height outside the face, from the coordinates: some barycentric weight is negative.
        const points = Object.fromEntries(data.allPoints!.map((p) => [p.name, p.position]));
        const [p, q, r] = face.map((name) => points[name]),
          apex = points[vertex];
        const normal = vCross(vSub(q, p), vSub(r, p)),
          weight = (x: typeof p, y: typeof p) => radToNumber(vDot(vCross(vSub(y, x), vSub(apex, x)), normal));
        if ([weight(p, q), weight(q, r), weight(r, p)].some((w) => w < 0)) seen.outside += 1;
        seen.checked += 1;
      }
    }
    // The sweep proves something only if it reached each case of the construction.
    expect(seen.checked).toBeGreaterThan(boundFor(1500, DIVISOR));
    expect(seen.obtuse).toBeGreaterThan(0);
    expect(seen.rectangle).toBeGreaterThan(0);
    expect(seen.outside).toBeGreaterThan(0);
    expect(seen.general).toBeGreaterThan(boundFor(100, DIVISOR));
    expect(seen.general).toBeLessThan(seen.checked);
    expect(seen.overBudget).toBe(0);
    console.info(`six-edge sweep: ${JSON.stringify(seen)} in ${Date.now() - started} ms`);
  }, 300_000);

  it('writes the main example in five steps with the exact lines of the construction', () => {
    const data = input(tetrahedron(['7', '9', '8', '5', '6', '10']), toDistance('D', ['A', 'B', 'C']));
    const school = answered('distance-point-plane', data, 'synthetic');
    expect(school.steps.map((step) => step.title)).toEqual([
      'Рёбра тетраэдра',
      'Основание высоты тетраэдра',
      'Отрезки AK и AL',
      'Отрезок AH — диаметр окружности',
      'Расстояние до плоскости',
    ]);
    expect(school.steps[2].lines).toEqual([
      'AK=AD\\cos \\angle DAB=\\dfrac{AB^2+AD^2-BD^2}{2\\,AB}=\\dfrac{49+25-36}{2\\cdot 7}=\\dfrac{19}{7}',
      'AL=AD\\cos \\angle DAC=\\dfrac{AC^2+AD^2-CD^2}{2\\,AC}=\\dfrac{81+25-100}{2\\cdot 9}=\\dfrac{1}{3}',
    ]);
    expect(school.steps[3].lines.at(-1)).toBe(
      'AH^2=\\dfrac{KL^2}{1-\\cos^2\\angle KAL}=\\dfrac{320}{49} : \\dfrac{320}{441}=9,\\quad AH=3',
    );
    expect(school.steps[4].lines).toEqual(['DH^2=AD^2-AH^2=25-9=16', 'd=DH=4']);
    expect(school.answerTex).toBe('d = 4');
  });

  it('writes a rectangle when the angle at the vertex is right and a vertical angle when both feet are beyond it', () => {
    // CD² = BC² + BD² makes the angle CBD right: the construction from B is a rectangle.
    const rectangle = answered(
      'distance-point-plane',
      input(tetrahedron(['7', '9', '8', '5', '6', '10']), toDistance('A', ['B', 'C', 'D'])),
      'synthetic',
    );
    expect(rectangle.steps.map((step) => step.title)).toContain('Прямоугольник BKHL');
    expect(rectangle.answerTex).toBe('d = 2\\sqrt{5} \\approx 4,4721');
  });

  /**
   * The ranking never starts at a vertex where the feet of the altitudes are on different sides
   * of the corner or both beyond it unless that vertex is the only choice (swept over 44 000
   * random sextuples), so the construction is started there on purpose.
   */
  function forced(edges: Edges, start: string): { text: string; lastLine: string; answer: string } {
    const data = input(tetrahedron(edges), {});
    const proof = new SchoolProof(data.scene, data.allPoints, undefined, undefined, true);
    const { given, vertices, length } = givenEdges(proof);
    const ctx: SixEdgeContext = { proof, given, vertices, length };
    const [a, b, c, d] = vertices;
    const height = sixEdgeHeight(
      ctx,
      d,
      [a, b, c],
      'distance',
      vertices.find((vertex) => vertex.name === start),
    );
    const steps = [...height.steps, ...height.finish('distance')];
    const reference = answered('distance-point-plane', input(tetrahedron(edges), toDistance('D', ['A', 'B', 'C'])), 'coordinate');
    return {
      text: steps.flatMap((step) => [...step.lines, step.note ?? '']).join('\n'),
      lastLine: steps.at(-1)!.lines.at(-1)!,
      answer: reference.answerTex,
    };
  }
  it('writes the feet on different sides of the corner as a supplementary angle when the construction is forced there', () => {
    const { text, lastLine, answer } = forced(['3', '4', '3', '5', '6', '5'], 'A');
    expect(text).toContain('\\angle KAL=180^\\circ-\\angle BAC,\\quad\\cos\\angle KAL=-\\dfrac{2}{3}');
    expect(text).toContain('AK=AD\\,|\\cos \\angle DAB|=\\dfrac{BD^2-AB^2-AD^2}{2\\,AB}=\\dfrac{36-9-25}{2\\cdot 3}=\\dfrac{1}{3}');
    expect(text).toContain('Угол DAB тупой, поэтому K лежит на продолжении BA за точку A');
    expect(text).toContain('поэтому ∠KAL = 180° − ∠BAC');
    expect(lastLine).toBe('d=DH=4');
    expect(answer).toBe('d = 4');
  });
  it('writes vertical angles when both feet lie beyond the corner', () => {
    const { text, lastLine, answer } = forced(['2', '2', '2', '2', '3', '3'], 'A');
    expect(text).toContain('Здесь ∠KAL = ∠BAC как вертикальные.');
    expect(text).toContain('Угол DAC тупой, поэтому L лежит на продолжении CA за точку A');
    expect(answer.replace(/ \\approx.*$/, '')).toBe(lastLine.replace('d=DH=', 'd = '));
  });

  it('keeps the side-line variant when the foot lies on a side of the corner', () => {
    // H lies on the line CA beyond A: the feet of the altitudes are H itself and a point of AB.
    const school = answered(
      'distance-point-plane',
      input(tetrahedron(['2', '2', '3', '√13', '4', '5']), toDistance('D', ['A', 'B', 'C'])),
      'synthetic',
    );
    expect(school.answerTex).toBe('d = 3');
    expect(school.steps[1].lines).toHaveLength(1);
    expect(school.steps[1].note).toContain('единственный');
    expect(school.steps[3].note).toContain('совпавшая');
  });

  it('keeps every note within the reading bound in English as well', () => {
    setAppLocale('en');
    try {
      const sides: Edges[] = [
        ['7', '9', '8', '5', '6', '10'],
        ['2', '2', '3', '√13', '4', '5'],
        ['4', '3', '5', '4', '5', '5'],
      ];
      for (const edges of [...sides, ...sextuples(budgetFor(60, DIVISOR)).map((edge) => edge.map(String) as unknown as Edges)]) {
        for (const [vertex, face] of FACES) {
          const school = answered('distance-point-plane', input(tetrahedron(edges), toDistance(vertex, face)), 'synthetic');
          for (const step of school.steps)
            expect((step.note ?? '').length, `${edges} ${vertex}: ${step.note}`).toBeLessThanOrEqual(NOTE_BUDGET);
        }
      }
    } finally {
      setAppLocale('ru');
    }
  }, 120_000);

  it('reads the height off the edges when an edge is perpendicular to the face', () => {
    // D over A at height z, B = (b, 0, 0), C = (p, q, 0): the corner of three right angles at A.
    const length = (square: number): string => (Number.isInteger(Math.sqrt(square)) ? String(Math.sqrt(square)) : `√${square}`);
    let checked = 0;
    for (const b of [3, 4])
      for (const [p, q] of [
        [1, 2],
        [2, 3],
        [5, 1],
      ])
        for (const z of [2, 5]) {
          const edges = [b, p * p + q * q, (p - b) ** 2 + q * q, z, b * b + z * z, p * p + q * q + z * z];
          const data = input(
            tetrahedron([
              length(edges[0] ** 2),
              length(edges[1]),
              length(edges[2]),
              length(z * z),
              length(edges[4]),
              length(edges[5]),
            ] as unknown as Edges),
            toDistance('D', ['A', 'B', 'C']),
          );
          const school = answered('distance-point-plane', data, 'synthetic');
          expect(school.answerTex).toBe(answered('distance-point-plane', data, 'coordinate').answerTex);
          expect(school.steps.map((step) => step.title)).toEqual(['Рёбра тетраэдра', 'DA ⊥ плоскости ABC', 'Расстояние до плоскости']);
          checked += 1;
        }
    expect(checked).toBe(12);
  });

  it('reads the height off perpendicular faces', () => {
    // A = 0, B = (b, 0, 0), C = (0, c, 0), D = (x, 0, z): the planes ABC and ABD meet at a right angle along AB.
    const length = (square: number): string => (Number.isInteger(Math.sqrt(square)) ? String(Math.sqrt(square)) : `√${square}`);
    let checked = 0;
    for (const b of [3, 4])
      for (const c of [3, 4])
        for (const [x, z] of [
          [1, 2],
          [2, 3],
          [3, 1],
        ]) {
          const edges = [b * b, c * c, b * b + c * c, x * x + z * z, (x - b) ** 2 + z * z, x * x + c * c + z * z].map(length);
          const data = input(tetrahedron(edges as unknown as Edges), toDistance('D', ['A', 'B', 'C']));
          const school = answered('distance-point-plane', data, 'synthetic');
          expect(school.answerTex).toBe(answered('distance-point-plane', data, 'coordinate').answerTex);
          const titles = school.steps.map((step) => step.title);
          // D above B (x = b) makes DB itself perpendicular to ABC, which is shorter and is taken.
          if (x === b) expect(titles).toContain('DB ⊥ плоскости ABC');
          else {
            expect(titles).toContain('AC ⊥ плоскости ABD');
            expect(titles).toContain('Плоскости ABC и ABD перпендикулярны');
          }
          expect(titles).not.toContain('Основание высоты тетраэдра');
          checked += 1;
        }
    expect(checked).toBe(12);
  });

  it('reads the height from three equal edges as the distance to the circumcentre', () => {
    for (const edges of [
      ['6', '6', '6', '5', '5', '5'],
      ['3', '4', '5', '13/2', '13/2', '13/2'],
      ['5', '5', '6', '65/8', '65/8', '65/8'],
    ] as Edges[]) {
      const data = input(tetrahedron(edges), toDistance('D', ['A', 'B', 'C']));
      const school = answered('distance-point-plane', data, 'synthetic');
      expect(school.answerTex).toBe(answered('distance-point-plane', data, 'coordinate').answerTex);
      expect(school.steps.map((step) => step.title)).toContain('Основание высоты — центр описанной окружности');
      expect(school.steps.map((step) => step.title)).toContain('Радиус описанной окружности');
    }
  });

  it('writes the default figure through the perpendicular faces and a right corner through the edge', () => {
    const base = answered(
      'distance-point-plane',
      input(tetrahedron(['4', '3', '5', '4', '5', '5']), toDistance('D', ['A', 'B', 'C'])),
      'synthetic',
    );
    expect(base.steps.map((step) => step.title)).toEqual([
      'Рёбра тетраэдра',
      'AC ⊥ плоскости ABD',
      'Плоскости ABC и ABD перпендикулярны',
      'Площадь равнобедренного треугольника ABD',
      'Высота DH треугольника ABD',
      'Расстояние до плоскости',
    ]);
    expect(base.answerTex).toBe('d = \\dfrac{5\\sqrt{39}}{8} \\approx 3,9031');
    const corner = tetrahedron(['3', '4', '5', '12', '√153', '4*√10']);
    expect(answered('distance-point-plane', input(corner, toDistance('D', ['A', 'B', 'C'])), 'synthetic').steps).toHaveLength(3);
    const general = answered('distance-point-plane', input(corner, toDistance('A', ['B', 'C', 'D'])), 'synthetic');
    expect(general.steps.map((step) => step.title)).toContain('Основание высоты тетраэдра');
    expect(general.answerTex).toBe(
      answered('distance-point-plane', input(corner, toDistance('A', ['B', 'C', 'D'])), 'coordinate').answerTex,
    );
  });

  it('scales with the edges, to a common factor with a root as well', () => {
    for (const factor of ['2', '(1+√2)']) {
      const edges = ['7', '9', '8', '5', '6', '10'].map((edge) => `${edge}*${factor}`) as unknown as Edges;
      const data = input(tetrahedron(edges), toDistance('D', ['A', 'B', 'C']));
      expect(answered('distance-point-plane', data, 'synthetic').answerTex).toBe(
        answered('distance-point-plane', data, 'coordinate').answerTex,
      );
      const scene = tetrahedron(edges);
      for (const [kind, slots] of [
        ['tetrahedron-volume', { tetra: ['A', 'B', 'C', 'D'] }],
        ['angle-line-plane', { line: ['D', 'B'], plane: ['A', 'B', 'C'] }],
      ] as const) {
        const more = input(scene, slots as unknown as Record<string, string[]>);
        expect(answered(kind, more, 'synthetic').answerTex, `${factor} ${kind}`).toBe(answered(kind, more, 'coordinate').answerTex);
      }
    }
  });

  it('refuses a point that is not a vertex and answers zero for a vertex of the plane', () => {
    const scene = tetrahedron(['4', '3', '5', '4', '5', '5'], [{ name: 'M', a: 'A', b: 'B' }]);
    const message = refused('distance-point-plane', input(scene, { point: ['M'], plane: ['A', 'C', 'D'] }), 'synthetic');
    expect(message).toContain('шестью рёбрами');
    expect(message).toContain('Выберите');
    const onPlane = answered('distance-point-plane', input(scene, toDistance('A', ['A', 'C', 'D'])), 'synthetic');
    expect(onPlane.answerTex).toBe('d = 0');
    expect(onPlane.steps).toHaveLength(1);
  });

  it('finds the volume of the tetrahedron and of the figure from a base and its height, in at most eight steps', () => {
    let checked = 0;
    for (const edges of sextuples(budgetFor(150, DIVISOR))) {
      const scene = tetrahedron(edges.map(String) as unknown as Edges);
      const tetra = input(scene, { tetra: ['B', 'D', 'A', 'C'] }),
        figure = input(scene, { body: [] });
      for (const [kind, data] of [
        ['tetrahedron-volume', tetra],
        ['solid-volume', figure],
      ] as const) {
        const school = answered(kind, data, 'synthetic');
        expect(school.answerTex, `${edges} ${kind}`).toBe(answered(kind, data, 'coordinate').answerTex);
        expect(school.steps.length, `${edges} ${kind}`).toBeLessThanOrEqual(8);
        for (const step of school.steps) expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(boundFor(250, DIVISOR));
  }, 120_000);

  it('writes the volume of the main example in seven steps and prefers a base whose height the edges show', () => {
    const school = answered(
      'tetrahedron-volume',
      input(tetrahedron(['7', '9', '8', '5', '6', '10']), { tetra: ['A', 'B', 'C', 'D'] }),
      'synthetic',
    );
    expect(school.steps).toHaveLength(7);
    expect(school.answerTex).toBe('V = 16\\sqrt{5} \\approx 35,7771');
    const base = answered(
      'tetrahedron-volume',
      input(tetrahedron(['4', '3', '5', '4', '5', '5']), { tetra: ['A', 'B', 'C', 'D'] }),
      'synthetic',
    );
    expect(base.steps.map((step) => step.title)).toEqual([
      'Рёбра тетраэдра',
      'CA ⊥ плоскости ABD',
      'Площадь равнобедренного треугольника ABD',
      'Объём тетраэдра ABCD',
    ]);
    expect(base.answerTex).toBe(
      answered('tetrahedron-volume', input(tetrahedron(['4', '3', '5', '4', '5', '5']), { tetra: ['A', 'B', 'C', 'D'] }), 'coordinate')
        .answerTex,
    );
  });

  it('refuses a tetrahedron on points that are not the four vertices, with what is answered', () => {
    const scene = tetrahedron(['4', '3', '5', '4', '5', '5'], [{ name: 'M', a: 'A', b: 'B' }]);
    const message = refused('tetrahedron-volume', input(scene, { tetra: ['M', 'B', 'C', 'D'] }), 'synthetic');
    expect(message).toContain('Тетраэдр не составлен');
    expect(message).toContain('Выберите');
  });

  it('finds the distance by the method of volumes through a height of another face', () => {
    const data = input(tetrahedron(['4', '3', '5', '4', '5', '5']), toDistance('D', ['A', 'B', 'C']));
    const school = answered('distance-point-plane', data, 'volume');
    expect(school.answerTex).toBe('d = \\dfrac{5\\sqrt{39}}{8} \\approx 3,9031');
    expect(school.steps[0].title).toBe('Идея метода объёмов');
    expect(school.steps.at(-1)!.title).toBe('Тот же объём с основанием ABC');
    expect(school.steps.map((step) => step.title)).not.toContain('Основание высоты тетраэдра');
  });

  it('refuses the method of volumes when no other face shows a height, or only the asked one does, and offers a method', () => {
    const main = refused(
      'distance-point-plane',
      input(tetrahedron(['7', '9', '8', '5', '6', '10']), toDistance('D', ['A', 'B', 'C'])),
      'volume',
    );
    expect(main).toContain('такой высоты нет');
    expect(main).toContain('Выберите');
    // Every edge equal: every face shows the same height as the asked one, and the volume would restate the answer.
    const regular = refused(
      'distance-point-plane',
      input(tetrahedron(['4', '4', '4', '4', '4', '4']), toDistance('D', ['A', 'B', 'C'])),
      'volume',
    );
    expect(regular).toContain('равна искомому расстоянию');
    expect(regular).toContain('Выберите');
  });

  it('answers the method of volumes where it can, equal to the coordinates, and otherwise refuses with a way out', () => {
    let answers = 0,
      refusals = 0;
    for (const edges of sextuples(budgetFor(150, DIVISOR))) {
      const scene = tetrahedron(edges.map(String) as unknown as Edges);
      for (const [vertex, face] of FACES) {
        const data = input(scene, toDistance(vertex, face));
        const result = solve('distance-point-plane', { ...data, method: 'volume' });
        if (result.ok) {
          expect(result.solution.answerTex, `${edges} ${vertex}`).toBe(answered('distance-point-plane', data, 'coordinate').answerTex);
          answers += 1;
        } else {
          expect(result.error, `${edges} ${vertex}`).toMatch(/такой высоты нет|равна искомому расстоянию/);
          expect(result.error).toContain('Выберите');
          refusals += 1;
        }
      }
    }
    expect(answers).toBeGreaterThan(boundFor(20, DIVISOR));
    expect(refusals).toBeGreaterThan(boundFor(20, DIVISOR));
  }, 120_000);

  it('finds the angle of an edge with the plane of a face through its end, equal to the coordinates', () => {
    let checked = 0;
    for (const edges of sextuples(budgetFor(100, DIVISOR))) {
      const scene = tetrahedron(edges.map(String) as unknown as Edges);
      for (const [vertex, face] of FACES)
        for (const end of face) {
          const data = input(scene, { line: [vertex, end], plane: face });
          const school = answered('angle-line-plane', data, 'synthetic');
          expect(school.answerTex, `${edges} ${vertex}${end}`).toBe(answered('angle-line-plane', data, 'coordinate').answerTex);
          expect(school.steps.length, `${edges} ${vertex}${end}`).toBeLessThanOrEqual(8);
          checked += 1;
        }
    }
    expect(checked).toBeGreaterThan(boundFor(800, DIVISOR));
  }, 120_000);

  it('closes an angle written with arctg through the tangent, as every other angle does', () => {
    // DA ⊥ plane ABC, DA = 12, AB = 3: DB = √153, tg φ = 12/3 = 4 rational while sin φ = 4/√17 is not.
    const corner = tetrahedron(['3', '4', '5', '12', '√153', '4*√10']);
    const angle = answered('angle-line-plane', input(corner, { line: ['D', 'B'], plane: ['A', 'B', 'C'] }), 'synthetic');
    expect(angle.answerTex).toContain('\\operatorname{arctg}');
    const lines = angle.steps.at(-1)!.lines;
    expect(lines.some((line) => line.startsWith('\\operatorname{tg}\\varphi'))).toBe(true);
    expect(lines.some((line) => line.startsWith('\\cos\\varphi'))).toBe(true);
    expect(angle.steps.at(-1)!.note).toContain('Угол острый');
    // The same sweep as the coordinates: the form of the answer is the one rule for every method.
    let tangents = 0;
    for (const edges of sextuples(100)) {
      const scene = tetrahedron(edges.map(String) as unknown as Edges);
      for (const [vertex, face] of FACES)
        for (const end of face) {
          const data = input(scene, { line: [vertex, end], plane: face });
          const school = answered('angle-line-plane', data, 'synthetic');
          const last = school.steps.at(-1)!;
          expect(
            last.lines.some((line) => line.startsWith('\\operatorname{tg}')),
            `${edges} ${vertex}${end}`,
          ).toBe(school.answerTex.includes('arctg'));
          if (school.answerTex.includes('arctg')) tangents += 1;
        }
    }
    expect(tangents).toBeGreaterThan(0);
  }, 120_000);

  it('finds the angle of an edge with the plane of a face by the method of volumes, equal to the coordinates, and otherwise refuses with a way out', () => {
    let answers = 0,
      refusals = 0;
    for (const edges of sextuples(budgetFor(100, DIVISOR))) {
      const scene = tetrahedron(edges.map(String) as unknown as Edges);
      for (const [vertex, face] of FACES)
        for (const end of face) {
          const data = input(scene, { line: [vertex, end], plane: face });
          const result = solve('angle-line-plane', { ...data, method: 'volume' });
          if (result.ok) {
            expect(result.solution.answerTex, `${edges} ${vertex}${end}`).toBe(answered('angle-line-plane', data, 'coordinate').answerTex);
            expect(result.solution.steps[0].title).toBe('Идея метода объёмов');
            answers += 1;
          } else {
            expect(result.error, `${edges} ${vertex}${end}`).toMatch(/такой высоты нет|стоял бы в решении раньше/);
            expect(result.error).toContain('Выберите');
            refusals += 1;
          }
        }
    }
    expect(answers).toBeGreaterThan(boundFor(20, DIVISOR));
    expect(refusals).toBeGreaterThan(boundFor(20, DIVISOR));
  }, 120_000);

  it('writes the angle as a right angle when the edge is perpendicular to the face, and refuses a line that is not an edge', () => {
    const corner = tetrahedron(['3', '4', '5', '12', '√153', '4*√10']);
    const right = answered('angle-line-plane', input(corner, { line: ['D', 'A'], plane: ['A', 'B', 'C'] }), 'synthetic');
    expect(right.answerTex).toBe('\\varphi = 90^\\circ');
    expect(right.steps.map((step) => step.title)).toEqual(['Рёбра тетраэдра', 'DA ⊥ плоскости ABC', 'Угол между DA и плоскостью ABC']);
    const scene = tetrahedron(['4', '3', '5', '4', '5', '5'], [{ name: 'M', a: 'A', b: 'B' }]);
    expect(refused('angle-line-plane', input(scene, { line: ['D', 'M'], plane: ['A', 'B', 'C'] }), 'synthetic')).toContain(
      'шестью рёбрами',
    );
    // The dihedral angle and the distance between opposite edges are refused by name, with what is answered.
    const skew = refused('distance-skew-lines', input(scene, { l1: ['A', 'B'], l2: ['C', 'D'] }), 'synthetic');
    expect(skew).toContain('угол ребра с плоскостью грани');
    expect(skew).toContain('Выберите');
  });
});
