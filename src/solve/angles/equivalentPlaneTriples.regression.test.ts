import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

it.each(['0', '1/100', '1/2', '99/100', '1'])('does not infer the original plane from an altered carrier at share %s', (t) => {
  let scene = templateScene('cube', { a: '4' });
  scene = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'C', t } }).scene;
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['B', 'D', 'T'] } });
  const result = solve('angle-line-plane', { ...input, method: 'synthetic' });
  if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
    const proof = result.diagnostics.proof;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    if (root.kind !== 'angle') throw Error('Missing exact angle');
    expect(radEq(root.value.cosSquared, radFromRat(rat(2, 3)))).toBe(false);
  }
});

it('keeps a coordinate-coincident point outside authored division provenance', () => {
  let scene = templateScene('cube', { a: '4' });
  scene = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'coords', x: '4', y: '2', z: '2' } }).scene;
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['B', 'D', 'T'] } });
  expect(solve('angle-line-plane', { ...input, method: 'synthetic' }).ok).toBe(false);
  expect(solve('angle-line-plane', { ...input, method: 'coordinate' }).ok).toBe(true);
});
