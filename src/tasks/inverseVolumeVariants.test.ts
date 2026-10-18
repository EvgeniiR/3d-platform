import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import { unitScale } from '../math/dimension';
import { resolveTemplateDimensions } from '../model/templates';
import { radToPlain } from '../math/format';
import { classVariantFromParams, classVariantsLengths, generateClassVariants, variantGivens, checkTeacherVariant } from './classVariants';

function task() {
  let state = reducer(createInitialState(), { type: 'set-template-param', key: 'volumeUnknown', value: 'a' });
  state = reducer(state, { type: 'set-task-kind', kind: 'segment-length' });
  state = reducer(state, { type: 'slot-add-point', key: 'segment', id: 'A' });
  state = reducer(state, { type: 'slot-add-point', key: 'segment', id: 'B' });
  state = reducer(state, { type: 'set-solution-method', method: 'coordinate' });
  return reducer(state, { type: 'set-scale', scale: unitScale('cm') });
}

describe('variants whose given is a volume', () => {
  it('keeps derived box proportions under a cubic volume scale and warns about a long thin variant', () => {
    let source = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    for (const [key, value] of Object.entries({ a: '3', b: '4', c: '6', volumeUnknown: 'c' }))
      source = reducer(source, { type: 'set-template-param', key, value });
    source = reducer(source, { type: 'set-task-kind', kind: 'segment-length' });
    source = reducer(source, { type: 'slot-add-point', key: 'segment', id: 'A' });
    source = reducer(source, { type: 'slot-add-point', key: 'segment', id: 'C1' });
    source = reducer(source, { type: 'set-solution-method', method: 'coordinate' });
    const similar = checkTeacherVariant(source, { a: '6', b: '8', volume: '576' }, []);
    expect(similar.ok).toBe(true);
    if (similar.ok) expect(similar.warnings.some((warning) => warning.kind === 'outside-profile')).toBe(false);
    const thin = checkTeacherVariant(source, { a: '3', b: '4', volume: '1000' }, []);
    expect(thin.ok).toBe(true);
    if (thin.ok) expect(thin.warnings.some((warning) => warning.kind === 'outside-profile')).toBe(true);
  });
  it('labels the input and the card cubically while the derived length remains a length', () => {
    const source = task();
    expect(classVariantsLengths(source)).toMatchObject([{ key: 'volume', original: '64', dimensionPower: 3, inputLabel: 'Объём, см³' }]);
    const result = classVariantFromParams(source, { volume: '125' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(variantGivens(result.variant)).toEqual([{ label: 'Объём', text: '125 см³' }]);
    expect(result.variant.answerTex).toContain('5');
    expect(result.variant.answerTex).not.toContain('^{3}');
  });

  it('varies perfect cubes through their length scale instead of trying arbitrary integer volumes', async () => {
    const result = await generateClassVariants(task(), { count: 2 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants).toHaveLength(2);
    for (const variant of result.variants) {
      const a = resolveTemplateDimensions('cube', variant.params).a;
      expect(radToPlain(a)).toMatch(/^\d+$/);
      expect(Number(variant.params.volume)).toBe(Number(radToPlain(a)) ** 3);
      expect(variant.params.volume).not.toBe('64');
    }
  });
});
