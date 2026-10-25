import { afterEach, expect, it } from 'vitest';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import type { PointDef } from '../../model/types';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { solve } from '../solvers';
import { yieldSweep } from '../../test/sweep';

const definitions: PointDef[] = [
  { kind: 'midpoint', a: 'B', b: 'C1' },
  { kind: 'ratio', a: 'B', b: 'C1', m: '1', n: '1' },
  { kind: 'on-line', a: 'B', b: 'C1', t: '1/2' },
];
const orders = [
  ['B', 'D', 'T'],
  ['B', 'T', 'D'],
  ['D', 'B', 'T'],
  ['D', 'T', 'B'],
  ['T', 'B', 'D'],
  ['T', 'D', 'B'],
];
afterEach(() => setAppLocale('ru'));
it.each(definitions)(
  'derives native incidence from the authored $kind plane triple',
  async (def) => {
    // The default tier takes the scales 1/3 and sqrt(2) and every second order of the plane's points; `DEEP=1` takes all.
    for (const scale of sweepSize(['1/3', 'sqrt(2)'], ['1/3', '4', 'sqrt(2)']))
      for (const renamed of [false, true])
        for (const plane of orders.filter((_order, at) => DEEP || at % 2 === 0))
          for (const reverse of [false, true]) {
            await yieldSweep();
            let scene = templateScene('cube', { a: scale });
            scene = addPoint(scene, { name: 'T', role: 'aux', def }).scene;
            if (renamed) scene.points.reverse().forEach((point, i) => (point.name = `Teacher${i + 1}`));
            setAppLocale(renamed ? 'en' : 'ru');
            const input = assembleSolveInput({
              scene,
              taskKind: 'angle-line-plane',
              slots: { line: reverse ? ['A1', 'A'] : ['A', 'A1'], plane },
            });
            const result = solve('angle-line-plane', { ...input, method: 'synthetic' });
            const coordinate = solve('angle-line-plane', { ...input, method: 'coordinate' });
            if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Missing proof' : result.error);
            expect(coordinate.ok).toBe(true);
            const proof = result.diagnostics.proof;
            const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
            if (root.kind !== 'angle') throw Error('Missing exact angle');
            expect(radEq(root.value.cosSquared, radFromRat(rat(2, 3)))).toBe(true);
            expect(result.solution.answerTex).toBe(coordinate.ok ? coordinate.solution.answerTex : '');
            expect(proof.applications.some((app) => app.rule === 'incidence.replace-carrier')).toBe(true);
            expect(proof.applications.some((app) => app.rule === 'angle.line-plane-section')).toBe(true);
          }
  },
  120_000,
);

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
