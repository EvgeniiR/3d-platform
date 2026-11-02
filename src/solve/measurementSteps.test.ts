import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { radAdd, radFromInt, radSqrt } from '../math/rad';
import { v3, v3int } from '../math/vec3';
import { expectMeasurementStepsEqual } from './measurementSteps.testSupport';
import type { Cue } from './types';

afterEach(() => setAppLocale('ru'));
const origin = v3int(0, 0, 0);
const cue: Cue = {
  kind: 'segment',
  from: origin,
  to: v3int(0, 0, 3),
  color: 'a',
  label: 'AB',
  labelKind: 'measurement',
  measurementName: 'AB',
};
const steps = (mark: Cue) => [{ id: 'measured', lines: ['AB=3'], defines: ['H'], dependsOn: ['construction'], cues: [mark] }];
it.each(['ru', 'en'] as const)('checks each dimensional label before comparing complete geometry in %s', (locale) => {
  setAppLocale(locale);
  const raw = steps(cue);
  for (const [scale, label] of [
    [PLAIN_SCALE, 'AB = 3'],
    [SYMBOL_SCALE, 'AB = 3a'],
    [unitScale('cm'), locale === 'ru' ? 'AB = 3\u00a0см' : 'AB = 3\u00a0cm'],
  ] as const) {
    expectMeasurementStepsEqual(steps({ ...cue, label }), scale, raw, 'raw');
  }
});
it('keeps unsupported exact lengths name-only without a measurement marker', () => {
  const unsupported = { ...cue, to: v3(radAdd(radFromInt(1), radSqrt(radFromInt(2))!), radFromInt(1), radFromInt(0)) };
  expectMeasurementStepsEqual(steps({ ...unsupported, labelKind: undefined }), SYMBOL_SCALE, steps(unsupported), 'raw');
});
it('rejects wrong raw/finalized labels and markers before canonicalization', () => {
  const raw = steps(cue);
  for (const bad of [
    { ...cue, label: 'AB = 4a' },
    { ...cue, label: 'AB = 3a', labelKind: undefined },
  ])
    expect(() => expectMeasurementStepsEqual(steps(bad), SYMBOL_SCALE, raw, 'raw')).toThrow();
  expect(() => expectMeasurementStepsEqual(steps({ ...cue, label: 'AB = 3' }), 'raw', raw, 'raw')).toThrow();
});
it('retains endpoint, disclosure, formula and nonmeasurement cue differences', () => {
  const measured = steps({ ...cue, label: 'AB = 3' });
  const point: Cue = { kind: 'point', at: origin, color: 'aux', label: 'H' };
  const raw = [{ ...steps(cue)[0], cues: [cue, point] }];
  const finalized = [{ ...measured[0], cues: [measured[0].cues[0], point] }];
  for (const bad of [
    [{ ...finalized[0], dependsOn: [] }],
    [{ ...finalized[0], lines: ['AB=4'] }],
    [{ ...finalized[0], cues: [measured[0].cues[0], { ...point, label: 'K' }] }],
    [{ ...finalized[0], cues: [{ ...cue, from: v3int(1, 0, 0), to: v3int(1, 0, 3), label: 'AB = 3' }, point] }],
  ])
    expect(() => expectMeasurementStepsEqual(bad, PLAIN_SCALE, raw, 'raw')).toThrow();
});
