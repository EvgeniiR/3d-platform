import { describe, expect, it } from 'vitest';
import { displayName, lengthAnswer, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { radDiv, radIsZero, radSquare } from '../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../math/vec3';
import { SKEW_ACTIVATION_ENABLED } from './skew/registry';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { NOTE_BUDGET, type Pt, type SolveInput } from './types';
import { templateScene } from '../test/scenes';

/** Exact line-distance oracles survive retirement of the old projection routes. */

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
function geometric(item: Figure, l1: Pt[], l2: Pt[], method: 'synthetic' | 'coordinate' = 'synthetic') {
  return solve('distance-skew-lines', { ...item.input, slots: { l1, l2 }, method, scale: null });
}

describe('skew distances after projection-route retirement', () => {
  it('agrees with the exact coordinate distance across the figure grid wherever the geometric proof answers', () => {
    expect(SKEW_ACTIVATION_ENABLED).toBe(true);
    let geometricSolved = 0;
    for (const item of FIGURES()) {
      let checked = 0;
      const lines = pairs(item.points);
      const stride = item.points.length > 12 ? 4 : 1;
      pairs(lines).forEach(([l1, l2], index) => {
        if (index % stride !== 0) return;
        const cross = vCross(vSub(l1[1].position, l1[0].position), vSub(l2[1].position, l2[0].position));
        const normalSquare = vLenSq(cross);
        const triple = vDot(vSub(l2[0].position, l1[0].position), cross);
        // Strictly skew lines avoid incidence answers which precede method dispatch.
        if (radIsZero(normalSquare) || radIsZero(triple)) return;
        const label = `${item.label}: ${l1.map((p) => displayName(p.name)).join('')} and ${l2.map((p) => displayName(p.name)).join('')}`;
        const square = radDiv(radSquare(triple), normalSquare)!;
        const coordinate = geometric(item, l1, l2, 'coordinate');
        expect(coordinate.ok, label).toBe(true);
        if (!coordinate.ok) return;
        expect(coordinate.solution.answerTex, label).toBe(`d = ${lengthAnswer(rootValue(square))}`);
        // The geometric argument either reaches the very same distance or declines in the standard words; it never answers differently.
        const result = geometric(item, l1, l2);
        if (result.ok) {
          expect(result.solution.answerTex, label).toBe(coordinate.solution.answerTex);
          geometricSolved++;
        } else expect(result.error, label).toMatch(/доказательств/);
        for (const step of coordinate.solution.steps) {
          expect(step.lines.length, label).toBeGreaterThan(0);
          expect(step.note?.length ?? 0, label).toBeLessThanOrEqual(NOTE_BUDGET);
        }
        checked++;
      });
      expect(checked, item.label).toBeGreaterThan(0);
    }
    expect(geometricSolved).toBeGreaterThan(0);
  });

  it.each([
    [1, ['A', 'C'], ['M', 'N'], '306/289'],
    [0, ['A', 'C'], ['B1', 'D1'], '16'],
  ] as const)('retains the independent exact coordinate example for figure %s', (index, first, second, answer) => {
    const item = FIGURES()[index];
    const named = (names: readonly string[]) => names.map((name) => item.points.find((point) => point.name === name)!);
    const coordinate = geometric(item, named(first), named(second), 'coordinate');
    expect(coordinate.ok).toBe(true);
    if (coordinate.ok) expect(coordinate.solution.answerTex).toBe(`d = ${lengthAnswer(rootValue(parseExact(answer)))}`);
    const school = geometric(item, named(first), named(second));
    // These two admitted configurations stay with the coordinate argument: the geometric proof declines them in words.
    expect(school.ok).toBe(false);
    if (!school.ok) expect(school.error.trim().length).toBeGreaterThan(0);
  });
});
