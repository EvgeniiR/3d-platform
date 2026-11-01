import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { prepareAngle } from './prepare';
import { planPerpendicularSections } from './perpendicularSectionStrategies';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
afterEach(() => setAppLocale('ru'));

it('requires a square transverse face before proposing the diagonal shortcut', () => {
  const { input } = reviewedTraceInput('cube-line-plane', (task) => {
    task.template = { id: 'box', params: { a: '2', b: '3', c: '4' } };
  });
  const prepared = prepareAngle('angle-line-plane', { ...input, method: 'synthetic' });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const base = prepared.incremental!.source;
  expect(planPerpendicularSections({ base, question: prepared.question, context: prepared.context })).toEqual([]);
});
