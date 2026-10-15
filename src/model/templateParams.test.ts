import { describe, expect, it } from 'vitest';
import { activeParams, defaultParams, statedParams, storedTemplateParams, type TemplateDef } from './templateParams';
import { templateBuildContext } from './templates';
import { radToPlain } from '../math/format';

const template: TemplateDef = {
  id: 'conditional-fixture',
  title: 'Fixture',
  group: 'Fixture',
  note: '',
  params: [
    {
      key: 'mode',
      label: 'Given quantities',
      kind: 'choice',
      role: 'givens',
      default: 'height',
      options: [
        { value: 'height', label: 'Height' },
        { value: 'edge', label: 'Edge' },
      ],
    },
    { key: 'a', label: 'Base side', kind: 'expr', default: '4' },
    { key: 'h', label: 'Height', kind: 'expr', default: '3', when: { mode: ['height'] } },
    { key: 'l', label: 'Lateral edge', kind: 'expr', default: '5', when: { mode: ['edge'] } },
    {
      key: 'foot',
      label: 'Projection',
      kind: 'choice',
      default: 'vertex',
      given: 'phrase',
      options: [{ value: 'vertex', label: 'Vertex' }],
      when: { mode: ['edge'] },
    },
    { key: 'ratio', label: 'Ratio', kind: 'expr', default: '2', when: { mode: ['edge'], foot: ['midpoint'] } },
  ],
  build: () => ({ points: [] }),
};
const keys = (values: Record<string, string>) => activeParams(template, values).map((param) => param.key);

describe('conditional figure givens', () => {
  it('selects exactly one branch over all declared modes and ignores hidden drafts', () => {
    for (const mode of ['height', 'edge']) {
      for (const draft of ['', '-1', 'not a number', 'sqrt(3)']) {
        expect(keys({ mode, h: draft, l: draft })).toEqual(mode === 'height' ? ['mode', 'a', 'h'] : ['mode', 'a', 'l', 'foot']);
      }
    }
    expect(keys({})).toEqual(['mode', 'a', 'h']);
    expect(keys({ mode: 'edge', foot: 'midpoint' })).toContain('ratio');
    expect(keys({ mode: 'height', foot: 'midpoint' })).not.toContain('ratio');
  });

  it('states active mathematical givens and omits the data selector', () => {
    expect(statedParams(template).map((param) => param.key)).toEqual(['a', 'h']);
    expect(statedParams(template, { mode: 'edge' }).map((param) => param.key)).toEqual(['a', 'l', 'foot']);
  });

  it('commits the active branch while preserving omitted legacy selectors', () => {
    expect(storedTemplateParams(template, { a: '6', h: '8', l: 'invalid' })).toEqual({ a: '6', h: '8' });
    expect(storedTemplateParams(template, { mode: 'edge', a: '6', h: 'invalid', l: '10' })).toEqual({
      mode: 'edge',
      a: '6',
      l: '10',
      foot: 'vertex',
    });
    expect(defaultParams(template, { mode: 'edge' })).toEqual({ mode: 'edge', a: '4', l: '5', foot: 'vertex' });
  });

  it('builds from active exact inputs and refuses unsupported or hidden input access', () => {
    const context = templateBuildContext(template, { mode: 'edge', a: '2*sqrt(3)', h: 'invalid', l: '5' });
    expect(radToPlain(context.value('a'))).toBe('2√3');
    expect(radToPlain(context.value('l'))).toBe('5');
    expect(() => context.value('h')).toThrow('Inactive numeric parameter');
    expect(() => templateBuildContext(template, { mode: 'unsupported' }).choice('mode')).toThrow();
  });
});
