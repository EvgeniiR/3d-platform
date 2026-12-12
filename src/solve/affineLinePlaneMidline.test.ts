import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vEq, vScale, vSub } from '../math/vec3';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

function affineTetrahedron(half: boolean): Scene {
  const tetrahedron = templateScene('tetrahedron', { a: '9' });
  const coordinates = [
    [0, 0, 0],
    [5, 3, 0],
    [2, 7, 0],
    [3, 1, 4],
  ];
  let scene: Scene = {
    ...tetrahedron,
    template: null,
    points: tetrahedron.points.map((point, index) => ({
      ...point,
      def: { kind: 'coords', x: String(coordinates[index][0]), y: String(coordinates[index][1]), z: String(coordinates[index][2]) },
    })),
  };
  scene = addPoint(scene, { name: 'I', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'A', m: '2', n: '3' } }).scene;
  scene = addPoint(scene, {
    name: 'U',
    role: 'aux',
    def: half ? { kind: 'midpoint', a: 'D', b: 'C' } : { kind: 'on-line', a: 'D', b: 'C', t: '2/3' },
  }).scene;
  scene = addPoint(scene, {
    name: 'V',
    role: 'aux',
    def: half ? { kind: 'midpoint', a: 'C', b: 'I' } : { kind: 'ratio', a: 'C', b: 'I', m: '1', n: '2' },
  }).scene;
  return scene;
}

describe('affine vector proof for equal shares on two sides through the same apex', () => {
  it.each([
    { half: true, reversed: false, start: 'U', direction: 'DI', fraction: '1/2' },
    { half: false, reversed: true, start: 'V', direction: 'ID', fraction: '1/3' },
  ])(
    'uses a face edge division in a deformed tetrahedron ($fraction, reversed $reversed)',
    ({ half, reversed, direction, start, fraction }) => {
      const line = reversed ? ['V', 'U'] : ['U', 'V'];
      const plane = reversed ? ['B', 'D', 'A'] : ['A', 'D', 'B'];
      const input = assembleSolveInput({ scene: affineTetrahedron(half), taskKind: 'prove-line-plane-parallel', slots: { line, plane } });
      const result = solve('prove-line-plane-parallel', { ...input, method: 'coordinate' });
      if (!result.ok) throw Error(result.error);
      const { solution } = result;
      expect(solution.coordinateFrame).toBe('affine');
      expect(solution.steps.map(({ id }) => id)).toEqual(['affine-shared-division-direction', 'affine-midline-plane-parallel']);
      const [first, second] = solution.steps;
      expect(first.lines.at(-1)).toContain(
        `\\overrightarrow{${line.join('')}}=\\dfrac{1}{${half ? 2 : 3}}\\,\\overrightarrow{${direction}}`,
      );
      expect(second.lines).toContain(`I\\in BA\\subset (${plane.join('')})`);
      expect(second.lines).toContain(`${line.join('')}\\parallel (${plane.join('')})`);
      expect(second.lines.join(' ')).toContain(`${start}\\notin (${plane.join('')})`);
      for (const tex of solution.steps.flatMap(({ lines }) => lines)) expect(() => katex.renderToString(tex)).not.toThrow();
      const point = (id: string) => input.allPoints!.find((p) => p.id === id)!.position;
      expect(vEq(vSub(point(line[1]), point(line[0])), vScale(vSub(point(direction[1]), point(direction[0])), parseExact(fraction)))).toBe(
        true,
      );
      const normal = vCross(vSub(point('D'), point('A')), vSub(point('B'), point('A')));
      expect(radIsZero(vDot(normal, vSub(point(start), point('A'))))).toBe(false);
    },
  );

  it('does not prove strict parallelism for the same points in their containing plane', () => {
    const input = assembleSolveInput({
      scene: affineTetrahedron(true),
      taskKind: 'prove-line-plane-parallel',
      slots: { line: ['U', 'V'], plane: ['C', 'D', 'I'] },
    });
    const result = solve('prove-line-plane-parallel', { ...input, method: 'coordinate' });
    expect(result.ok).toBe(false);
  });
});
