import { describe, expect, it } from 'vitest';
import { vEq } from '../math/vec3';
import { sceneFromTemplate } from './sceneTemplate';
import { resolveScene } from './resolveScene';
import { planTemplateParamChange } from './templateTransitions';

const cases = [
  ['cube', { a: '4' }, ['a']],
  ['box', { a: '3', b: '4', c: '5' }, ['a', 'b', 'c']],
  ['prism', { n: '4', a: '4', h: '6' }, ['a', 'h']],
  ['pyramid', { n: '4', a: '6', h: '6' }, ['a', 'h']],
  ['tetrahedron', { a: '4' }, ['a']],
  ['octahedron', { a: '4' }, ['a']],
] as const;

describe('changing to inverse volume givens', () => {
  it('derives the current volume without changing any vertex for every supported missing dimension', () => {
    for (const [id, params, unknowns] of cases) {
      const source = sceneFromTemplate(id, { ...params });
      if (!source.ok) throw Error(source.error);
      const expected = resolveScene(source.scene).valid;
      for (const unknown of unknowns) {
        const transition = planTemplateParamChange(source.scene, id, source.scene.template!.params, 'volumeUnknown', unknown);
        expect(transition.error, `${id}.${unknown}`).toBeNull();
        expect(transition.params.volume).toBeTruthy();
        const rebuilt = sceneFromTemplate(id, transition.params);
        if (!rebuilt.ok) throw Error(`${id}.${unknown}: ${rebuilt.error}`);
        expect(rebuilt.scene.template!.params[unknown]).toBeUndefined();
        const actual = resolveScene(rebuilt.scene).valid;
        expect(actual).toHaveLength(expected.length);
        actual.forEach((point, index) => expect(vEq(point.position, expected[index].position), `${id}.${unknown} ${point.id}`).toBe(true));
      }
    }
  });

  it('keeps the stated volume when choosing another missing box edge and derives its newly visible edge', () => {
    const source = sceneFromTemplate('box', { volumeUnknown: 'a', volume: '60', b: '4', c: '5' });
    if (!source.ok) throw Error(source.error);
    const transition = planTemplateParamChange(source.scene, 'box', source.scene.template!.params, 'volumeUnknown', 'b');
    expect(transition.error).toBeNull();
    expect(transition.params.volume).toBe('60');
    expect(transition.params.a).toBe('3');
    const rebuilt = sceneFromTemplate('box', transition.params);
    if (!rebuilt.ok) throw Error(rebuilt.error);
    const before = resolveScene(source.scene).valid,
      after = resolveScene(rebuilt.scene).valid;
    after.forEach((point, index) => expect(vEq(point.position, before[index].position)).toBe(true));
  });
});

describe('inverse volume transitions from alternative givens', () => {
  it('derives newly activated canonical sides and the exact angle instead of using defaults', () => {
    for (const [id, params, unknown] of [
      [
        'pyramid',
        { n: '4', baseMeasure: 'circumradius', baseCircumradius: '3', heightMode: 'apothem', apothem: 'sqrt(17)', origin: 'center' },
        'h',
      ],
      ['general-prism', { baseMode: 'sss', a: '3', b: '4', c: '5', verticalMode: 'height', h: '6', foot: 'mid-AB' }, 'h'],
      ['box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: 'sqrt(61)' }, 'b'],
    ] as const) {
      const source = sceneFromTemplate(id, { ...params });
      if (!source.ok) throw Error(source.error);
      const changed = planTemplateParamChange(source.scene, id, source.scene.template!.params, 'volumeUnknown', unknown);
      expect(changed.error, id).toBeNull();
      if (id === 'general-prism') expect(changed.params.angle).toBe('90');
      const inverse = sceneFromTemplate(id, changed.params);
      if (!inverse.ok) throw Error(`${id}: ${inverse.error}`);
      const before = resolveScene(source.scene).valid,
        after = resolveScene(inverse.scene).valid;
      after.forEach((point, index) => expect(vEq(point.position, before[index].position), `${id}.${point.id}`).toBe(true));
    }
  });

  it('refuses the inverse SAS switch when an SSS figure has no supported exact angle', () => {
    const source = sceneFromTemplate('general-prism', { baseMode: 'sss', a: '3', b: '4', c: '6', verticalMode: 'height', h: '6' });
    if (!source.ok) throw Error(source.error);
    const changed = planTemplateParamChange(source.scene, 'general-prism', source.scene.template!.params, 'volumeUnknown', 'h');
    expect(changed.error).toContain('поддерживаемом точном виде');
    expect(changed.params.angle).toBe('');
    expect(sceneFromTemplate('general-prism', changed.params).ok).toBe(false);
  });
});
