import { afterEach, describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../i18n/locale';
import { schoolRefusalExplanation } from './refusalReasons';
const previous = appLocale();
afterEach(() => setAppLocale(previous));

describe('mathematical school refusal explanations', () => {
  it('names the missing geometric derivation for the actual distance and method', () => {
    setAppLocale('en');
    expect(schoolRefusalExplanation('distance-point-line', 'synthetic', 'configuration')).toContain('from the point to the line');
    expect(schoolRefusalExplanation('distance-point-plane', 'synthetic', 'configuration')).toContain('from the point to the plane');
    expect(schoolRefusalExplanation('distance-skew-lines', 'synthetic', 'configuration')).toContain('common perpendicular');
    expect(schoolRefusalExplanation('distance-point-plane', 'volume', 'configuration')).toContain('independently of the height');
  });

  it('explains actual given-plane and point-construction boundaries without claiming a theorem is false', () => {
    setAppLocale('en');
    expect(schoolRefusalExplanation('angle-line-plane', 'synthetic', 'plane-form')).toContain('parallelism condition');
    expect(schoolRefusalExplanation('angle-lines', 'synthetic', 'closure')).toContain('construction');
    expect(schoolRefusalExplanation('angle-lines', 'synthetic', 'source-mode')).toContain('given lengths and angles');
    expect(schoolRefusalExplanation('volume-ratio', 'synthetic', 'configuration')).toContain('common heights and similarity');
  });

  it('translates all admitted reasons in both interface languages and preserves unknown failure causes', () => {
    for (const reason of [
      'source-mode',
      'template',
      'closure',
      'plane-form',
      'route',
      'target',
      'fields',
      'geometry',
      'definitions',
      'point-mismatch',
      'configuration',
      'closure-exhausted',
    ]) {
      setAppLocale('ru');
      const ru = schoolRefusalExplanation('distance-point-plane', 'synthetic', reason);
      setAppLocale('en');
      const en = schoolRefusalExplanation('distance-point-plane', 'synthetic', reason);
      expect(ru).toBeTruthy();
      expect(en).not.toBe(ru);
      expect(en).not.toMatch(/[А-Яа-я]/u);
    }
    for (const reason of [undefined, 'budget', 'pruned', 'replay', 'presentation', 'unknown'])
      expect(schoolRefusalExplanation('distance-point-plane', 'synthetic', reason)).toBeNull();
  });
});

it('retains the actual authored-construction boundary through public method discovery in both languages', async () => {
  const { loadLibraryTask } = await import('../tasks/library');
  const { taskSolveInput } = await import('../tasks/taskSolveInput');
  const { getMethodOptions } = await import('./methods');
  const loaded = loadLibraryTask({
    id: 'refusal-face-centre-distance',
    title: 'Face-centre distance',
    statement: 'Find the distance.',
    template: { id: 'cube', params: { a: '4' } },
    kind: 'distance-point-line',
    extras: [{ name: 'O', def: { kind: 'face-center', refs: ['A', 'B', 'C', 'D'] } }],
    slots: { point: ['O'], line: ['A', 'C1'] },
  });
  if (!loaded.ok) throw new Error(loaded.error);
  const input = taskSolveInput({
    scene: loaded.loaded.scene,
    taskKind: 'distance-point-line',
    slots: loaded.loaded.slots,
    scale: { kind: 'plain' },
    statement: { mode: 'plain', text: '', edited: false },
  });
  if (!input) throw new Error('Fixture input must resolve');
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const options = getMethodOptions('distance-point-line', input);
    const school = options.find((option) => option.method === 'synthetic')!;
    expect(school.available).toBe(false);
    expect(school.search).toMatchObject({ status: 'not-searched', reason: 'closure' });
    expect(school.reason).toContain(locale === 'en' ? 'construction' : 'построением');
    expect(options.find((option) => option.method === 'coordinate')?.available).toBe(true);
    if (locale === 'en') expect(school.reason).not.toMatch(/[А-Яа-я]/u);
  }
});
