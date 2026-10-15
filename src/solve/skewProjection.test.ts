import { describe, expect, it } from 'vitest';
import { displayName } from '../math/format';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { NOTE_BUDGET, type Pt, type Solution, type SolveInput } from './types';
import { boundFor, FAST_TIER } from '../test/tier';
import { templateScene } from '../test/scenes';

/**
 * The distance between skew lines through the plane perpendicular to one of them.
 *
 * Every property is swept over a grid of figures and line pairs rather than shown on the one
 * box of the task book: which lateral edge carries the end of the second line, on which side
 * of the first line the other end lies, whether the foot of the perpendicular falls on the
 * first line's segment, and whether the first line is horizontal, vertical or neither, all
 * decide which branch of the argument is printed.
 */

interface Figure {
  label: string;
  scene: Scene;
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
  return { label, scene, points, input: { scene, allPoints: points, faces: solved.faces.map((face) => face.positions), slots: {} } };
}

const FIGURES = (): Figure[] => [
  figure('cube a=4', 'cube', { definition: 'edge', a: '4' }, [
    ['M', 'A', 'B'],
    ['N', 'C', 'C1'],
  ]),
  figure('box 3×4×12', 'box', { definition: 'edges', a: '3', b: '4', c: '12' }, [
    ['M', 'B', 'B1'],
    ['N', 'A', 'D'],
  ]),
  figure('prism n=3', 'prism', { n: '3', baseMeasure: 'side', a: '6', h: '8', origin: 'vertex' }, [['M', 'A', 'C']]),
  figure('prism n=6', 'prism', { n: '6', baseMeasure: 'side', a: '2', h: '3', origin: 'vertex' }, [['M', 'A', 'B']]),
];

const pairs = <T>(items: T[]): [T, T][] => items.flatMap((first, index) => items.slice(index + 1).map((second): [T, T] => [first, second]));
const titles = (solution: Solution): string[] => solution.steps.map((step) => step.title);
const ROUTE = /^(?:Проекция прямой|Прямые в параллельных плоскостях|Расстояние от точки .* до прямой|Плоскость, перпендикулярная прямой)/;

function geometric(item: Figure, l1: Pt[], l2: Pt[], method: 'synthetic' | 'coordinate' = 'synthetic') {
  return solve('distance-skew-lines', { ...item.input, slots: { l1, l2 }, method, scale: null });
}

describe('the distance through a plane perpendicular to one line', () => {
  it('answers like the coordinate method over every pair of lines of four figures, in readable steps', () => {
    let reached = 0,
      shorter = 0;
    for (const item of FIGURES()) {
      const lines = pairs(item.points);
      // One pair in four of the large prism keeps the sweep inside the time a unit test may take.
      const stride = (item.points.length > 12 ? 4 : 1) * (FAST_TIER ? 6 : 1);
      pairs(lines).forEach(([l1, l2], index) => {
        if (index % stride !== 0) return;
        const result = geometric(item, l1, l2);
        if (!result.ok) return;
        const route = result.solution.steps.some((step) => ROUTE.test(step.title));
        if (!route) return;
        const label = `${item.label}: ${l1.map((p) => displayName(p.name)).join('')} and ${l2.map((p) => displayName(p.name)).join('')}`;
        const coordinate = geometric(item, l1, l2, 'coordinate');
        expect(coordinate.ok, label).toBe(true);
        if (!coordinate.ok) return;
        expect(result.solution.answerTex, label).toBe(coordinate.solution.answerTex);
        for (const step of result.solution.steps) {
          expect((step.note ?? '').length, `${label}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.length, `${label}: ${step.title}`).toBeGreaterThan(0);
        }
        reached += 1;
        if (result.solution.steps.length <= 14) shorter += 1;
      });
    }
    // The route is reached over a large share of the grid, and it keeps its steps few.
    expect(reached).toBeGreaterThan(boundFor(700, 6));
    expect(shorter / reached).toBeGreaterThan(0.9);
  }, 240_000);

  it('gives the box 3×4×12 pair AC and MN a projection in a dozen steps instead of the translation chain', () => {
    const box = FIGURES()[1];
    const named = (...names: string[]) => names.map((name) => box.points.find((point) => point.name === name)!);
    const result = geometric(box, named('A', 'C'), named('M', 'N'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const all = titles(result.solution);
    expect(result.solution.steps.length).toBeLessThanOrEqual(14);
    expect(all).toContain('Плоскость, перпендикулярная прямой AC');
    expect(all.some((title) => /^Проекция прямой MN на плоскость BB₁H/.test(title))).toBe(true);
    expect(all.some((title) => /Параллельный перенос/.test(title))).toBe(false);
    expect(result.solution.answerTex).toContain('\\dfrac{3\\sqrt{34}}{17}');
    const projection = result.solution.steps.find((step) => step.title.startsWith('Проекция прямой'))!;
    expect(projection.lines).toContain('BT=BH+HT=\\dfrac{12}{5}+\\dfrac{6}{5}=\\dfrac{18}{5}');
    const closing = result.solution.steps.at(-1)!;
    expect(closing.lines.some((line) => line.includes('MT^2=36+\\dfrac{324}{25}=\\dfrac{1224}{25}'))).toBe(true);
  });

  it('says in lines of parallel planes that the distance is a lateral edge, in two steps for a cube', () => {
    const cube = FIGURES()[0];
    const named = (...names: string[]) => names.map((name) => cube.points.find((point) => point.name === name)!);
    const result = geometric(cube, named('A', 'C'), named('B1', 'D1'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('d = 4');
    expect(result.solution.steps.length).toBeLessThanOrEqual(4);
  });

  it('puts the foot on the right side: the three wordings of the sum or the difference of the two heights all occur', () => {
    // T lies beyond H when the ends of the second line are on opposite sides of the first line (a sum), and
    // between B and H, or beyond B, when they are on one side (the difference of the two heights, in either order).
    const tokens = (text: string): string[] => text.match(/[A-Z](?:_\{\d+\})?/g) ?? [];
    const wordings = new Set<string>();
    for (const item of FIGURES()) {
      pairs(pairs(item.points)).forEach(([l1, l2], index) => {
        if (index % 7 !== 0) return;
        const result = geometric(item, l1, l2);
        if (!result.ok) return;
        for (const step of result.solution.steps)
          if (step.title.startsWith('Проекция прямой')) {
            const line = step.lines.find((candidate) => /^[A-Z][A-Z0-9_{}]*=[A-Z][A-Z0-9_{}]*[+-][A-Z]/.test(candidate));
            if (!line) continue;
            const [left, right] = line.split('=');
            if (line.includes('+')) wordings.add('sum');
            else wordings.add(tokens(right)[0] === tokens(left)[0] ? 'difference' : 'reversed');
            expect(step.note, line).toMatch(line.includes('+') ? /по разные стороны/ : /по одну сторону/);
          }
      });
    }
    expect([...wordings].sort()).toEqual(['difference', 'reversed', 'sum']);
  }, 240_000);
});
