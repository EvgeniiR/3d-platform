import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { prepareAngle } from './prepare';
import { definitionBox } from '../rules/definitionBoxPrism';
import { squareDiagonalDirections } from '../rules/pilotSquarePyramid';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
afterEach(() => setAppLocale('ru'));

it.each([
  { a: '2', b: '3', c: '4' },
  { a: '1/3', b: 'sqrt(2)', c: '5/2' },
])('requires a proven square for the diagonal shortcut over unequal dimensions $a/$b/$c', (params) => {
  const { input } = reviewedTraceInput('cube-line-plane', (task) => {
    task.template = { id: 'box', params };
  });
  const prepared = prepareAngle('angle-line-plane', { ...input, method: 'synthetic' });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const base = prepared.incremental!.source;
  if (base.figure?.kind !== 'box') throw Error('Expected box source');
  const original = definitionBox.check(base, { kind: 'definition.box', source: 'figure', planes: [] }, [])!;
  expect(original.outputs.some((claim) => claim.kind === 'square')).toBe(false);
  expect(
    squareDiagonalDirections.check(base, { kind: 'square.diagonal-directions', square: base.figure.bottom }, original.outputs),
  ).toBeNull();
});
