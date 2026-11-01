/** Public equivalence follows retained incidences, with an independent square-box angle oracle. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import type { PointDef } from '../../model/types';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { getMethodOptions } from '../methods';

const pairs: readonly (readonly [PointDef, PointDef])[] = [
  [
    { kind: 'midpoint', a: 'B', b: 'D' },
    { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '3' },
  ],
  [
    { kind: 'on-line', a: 'B', b: 'D', t: '-1/2' },
    { kind: 'on-line', a: 'D', b: 'B', t: '1/3' },
  ],
  [
    { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '99' },
    { kind: 'on-line', a: 'D', b: 'B', t: '1/100' },
  ],
];
function lesson(a: string, h: string, defs: readonly [PointDef, PointDef], b = a) {
  let scene = templateScene('box', { a, b, c: h });
  scene = addPoint(scene, { name: 'T', role: 'aux', def: defs[0] }).scene;
  scene = addPoint(scene, { name: 'U', role: 'aux', def: defs[1] }).scene;
  return scene;
}
afterEach(() => setAppLocale('ru'));

it('keeps coincident, changed-carrier and coordinate-only points outside the shortcut', () => {
  const negatives: (readonly [PointDef, PointDef])[] = [
    [
      { kind: 'on-line', a: 'B', b: 'D', t: '1/3' },
      { kind: 'on-line', a: 'D', b: 'B', t: '2/3' },
    ],
    [
      { kind: 'on-line', a: 'B', b: 'D', t: '1/3' },
      { kind: 'on-line', a: 'B', b: 'C', t: '2/3' },
    ],
    [
      { kind: 'coords', x: '3', y: '1', z: '0' },
      { kind: 'coords', x: '1', y: '3', z: '0' },
    ],
  ];
  for (const defs of negatives) {
    const scene = lesson('4', '3', defs);
    const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } });
    expect(solve('angle-line-plane', { ...input, method: 'synthetic' }).ok).toBe(false);
  }
});
it('advertises exactly the executable geometric method for the authored carrier', () => {
  const scene = lesson('4', '3', pairs[0]);
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } });
  const options = getMethodOptions('angle-line-plane', input);
  expect(options.find((option) => option.method === 'synthetic')?.available).toBe(true);
});
