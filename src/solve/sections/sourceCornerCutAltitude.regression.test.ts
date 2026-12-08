import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radAdd, radEq, radMul, radMulRat, radSquare } from '../../math/rad';
import { rat } from '../../math/rational';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { prepareSectionSource } from './prepare';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';

it('proposes a projected altitude for a corner cut at different shares on a rectangular box', () => {
  let scene = templateScene('box', { a: '8', b: '9', c: '12' });
  for (const [name, end, t] of [
    ['U', 'B1', '1/3'],
    ['V', 'D1', '2/5'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: 'A1', b: end, t } }).scene;
  const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { refs: [id('V'), id('U'), 'B1', 'A'], form: 'parallel-line' } } }),
    method: 'traces' as const,
  };
  const prepared = prepareSectionSource(input, 'section');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const { plans } = sourceTraceSectionBoundaries(prepared, { cornerCutAltitude: true });
  const altitude = plans.find(({ demands }) => demands.some(({ binding }) => binding.kind === 'perpendicular.three'));
  if (!altitude) throw Error('Expected a projected section altitude');
  expect(altitude.demands.some(({ binding }) => binding.kind === 'area.base-altitude')).toBe(true);
  expect(altitude.demands.some(({ binding }) => binding.kind === 'metric.right-triangle-altitude')).toBe(true);

  const solved = solve('section', input);
  if (!solved.ok || solved.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked geometric section');
  const { proof } = solved.diagnostics;
  const root = proof.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
  if (root?.kind !== 'section-area-sq') throw Error('Expected a squared section area');
  const [x, y, z] = ['8/3', '18/5', '4'].map(parseExact);
  const products = [radMul(x, y), radMul(y, z), radMul(x, z)].map(radSquare);
  expect(radEq(root.value, radMulRat(products.reduce(radAdd), rat(1, 4)))).toBe(true);
});
