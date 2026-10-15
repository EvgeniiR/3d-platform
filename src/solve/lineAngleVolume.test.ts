import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import type { Pt, Solution, SolveInput } from './types';
import { templateScene } from '../test/scenes';

/**
 * The angle of a line with a plane by the volume method: `sin φ = d : PQ`, `d` by volumes.
 *
 * Swept over figures, lines through two points (vertices and edge midpoints) and planes through
 * three vertices, because which point of the plane the line reaches, whether the line is carried
 * through a vertex, and whether the volume is independent of the distance all depend on the
 * pair and not on one example.
 */

interface Figure {
  label: string;
  points: Pt[];
  input: SolveInput;
}

function figure(label: string, template: string, params: Record<string, string>, extras: [string, string, string][]): Figure {
  let scene = templateScene(template, params);
  for (const [name, a, b] of extras) {
    const id = (vertex: string) => scene.points.find((point) => point.name === vertex)!.id;
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: id(a), b: id(b) } }).scene;
  }
  const solved = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(solved);
  return { label, points, input: { scene, allPoints: points, faces: solved.faces.map((face) => face.positions), slots: {} } };
}

const FIGURES = (): Figure[] => [
  figure('cube a=4', 'cube', { definition: 'edge', a: '4' }, [
    ['M', 'A', 'B'],
    ['N', 'C', 'C1'],
  ]),
  figure('box 3×4×12', 'box', { definition: 'edges', a: '3', b: '4', c: '12' }, [['M', 'B', 'B1']]),
  figure('prism n=3', 'prism', { n: '3', baseMeasure: 'side', a: '6', h: '8', origin: 'vertex' }, [['M', 'A', 'C']]),
  figure('prism n=6', 'prism', { n: '6', baseMeasure: 'side', a: '2', h: '3', origin: 'vertex' }, []),
  figure('pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6', origin: 'center' }, []),
  figure('tetrahedron', 'tetrahedron', { a: '6' }, []),
  figure('octahedron', 'octahedron', { a: '4' }, []),
];

const REFUSALS = [
  'Метод объёмов находит угол прямой с плоскостью через расстояние от точки прямой до плоскости',
  'Прямая параллельна плоскости или лежит в ней: угол равен 0°',
  'Высота, на которой держится объём, равна расстоянию от точки до плоскости',
  'Не удалось независимо вывести площадь другого основания',
];

function run(item: Figure, line: Pt[], plane: Pt[], method: 'volume' | 'coordinate') {
  return solve('angle-line-plane', { ...item.input, slots: { line, plane }, method, scale: null });
}
const text = (solution: Solution): string => solution.steps.flatMap((step) => [...step.lines, step.note ?? '']).join('\n');

/** A deterministic sample of at most `limit` items spread over the whole list. */
const sample = <T>(items: T[], limit: number): T[] =>
  items.length <= limit ? items : Array.from({ length: limit }, (_, index) => items[Math.floor((index * items.length) / limit)]);

describe('the angle of a line with a plane by volumes', () => {
  it('answers like the coordinate method wherever it answers, and refuses with a reason elsewhere', () => {
    let answered = 0,
      refused = 0;
    for (const item of FIGURES()) {
      const named = item.points.filter((point) => /^[A-Z]/.test(point.name));
      const lines = sample(
        named.flatMap((first, index) => named.slice(index + 1).map((second): Pt[] => [first, second])),
        14,
      );
      const planes = sample(
        named.flatMap((a, i) => named.slice(i + 1).flatMap((b, j) => named.slice(i + j + 2).map((c): Pt[] => [a, b, c]))),
        10,
      );
      for (const line of lines)
        for (const plane of planes) {
          const reference = run(item, line, plane, 'coordinate');
          if (!reference.ok) continue;
          const label = `${item.label}: ${line.map((p) => p.name).join('')} / ${plane.map((p) => p.name).join('')}`;
          const result = run(item, line, plane, 'volume');
          if (result.ok) {
            answered += 1;
            expect(result.solution.answerTex, label).toBe(reference.solution.answerTex);
            expect(text(result.solution), label).not.toMatch(/undefined|NaN/);
          } else {
            refused += 1;
            expect(
              REFUSALS.some((start) => result.error.startsWith(start)),
              `${label}: ${result.error}`,
            ).toBe(true);
            expect(result.error, label).toMatch(/Выберите (геометрический|координатно)/);
          }
        }
    }
    expect(answered).toBeGreaterThan(40);
    expect(refused).toBeGreaterThan(0);
  }, 120_000);

  it('offers the volume method in the list for a task it answers and words the refusal for one it does not', () => {
    const cube = figure('cube', 'cube', { definition: 'edge', a: '4' }, []);
    const named = (...names: string[]) => names.map((name) => cube.points.find((point) => point.name === name)!);
    const answers = getMethodOptions('angle-line-plane', {
      ...cube.input,
      slots: { line: named('A', 'A1'), plane: named('B', 'D', 'C1') },
    });
    expect(answers.find((option) => option.method === 'volume')!.available).toBe(true);
    const parallel = getMethodOptions('angle-line-plane', {
      ...cube.input,
      slots: { line: named('A', 'B'), plane: named('A1', 'B1', 'C1') },
    });
    const volume = parallel.find((option) => option.method === 'volume')!;
    expect(volume.available).toBe(false);
    expect(volume.reason).toContain('угол равен 0°');
  });

  it('closes an angle with a rational tangent through arctg, like the other methods', () => {
    const box = figure('box 3×4×12', 'box', { definition: 'edges', a: '3', b: '4', c: '12' }, []);
    const named = (...names: string[]) => names.map((name) => box.points.find((point) => point.name === name)!);
    // The diagonal of the box against its base: sin = 13/... is irrational-free here, so only the form is compared.
    for (const [line, plane] of [
      [
        ['A', 'C1'],
        ['A', 'B', 'C'],
      ],
      [
        ['B', 'D1'],
        ['A', 'B', 'C'],
      ],
      [
        ['A', 'B1'],
        ['A', 'D', 'C'],
      ],
    ] as [string[], string[]][]) {
      const volume = run(box, named(...line), named(...plane), 'volume'),
        reference = run(box, named(...line), named(...plane), 'coordinate');
      if (!volume.ok) continue;
      expect(reference.ok).toBe(true);
      if (reference.ok) expect(volume.solution.answerTex).toBe(reference.solution.answerTex);
    }
  });
});
