import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import type { Claim } from '../claim/types';
import type { SchoolProofAction } from './schoolProofLanguage';
import { distinguishChoices, type SchoolChoiceMember } from './schoolProofDistinguish';
import type { SchoolProofNaming } from './schoolProofText';
import { SAMPLES } from './schoolProofClaimSamples.testSupport';

const naming: SchoolProofNaming = { point: (id) => id, plane: () => undefined };
const idea = (binding: Record<string, unknown>, premises: Claim[], title = 'по определению угла между прямыми'): SchoolChoiceMember => ({
  ...member(binding),
  presentation: { title },
  premises,
});
const member = (binding: Record<string, unknown>, ...requires: string[]): SchoolChoiceMember => ({
  action: {
    kind: 'school-step',
    rule: 'volume.base-height',
    binding: binding as never,
    target: { claim: SAMPLES['tetra-volume-sq'] },
  } satisfies SchoolProofAction,
  presentation: { title: 'по формуле объёма пирамиды' },
  requires: requires.map((title) => ({ title })),
});
afterEach(() => setAppLocale('ru'));

describe('choices that read alike', () => {
  it('are told apart by what each uses that the others do not', () => {
    const [first, second] = distinguishChoices(
      [member({}, 'длина AD', 'длина AB', 'длина CC₁'), member({}, 'площадь треугольника ABD', 'длина CC₁')],
      naming,
      'ru',
    );
    expect(first.title).toBe('по формуле объёма пирамиды — используя: длина AD; длина AB');
    expect(second.title).toBe('по формуле объёма пирамиды — используя: площадь треугольника ABD');
    setAppLocale('en');
    expect(distinguishChoices([member({}, 'a', 'c'), member({}, 'b', 'c')], naming, 'en').map((entry) => entry.title)).toEqual([
      'по формуле объёма пирамиды, using: a',
      'по формуле объёма пирамиды, using: b',
    ]);
  });

  it('fall back to the fields of their bindings in which they differ', () => {
    const titles = distinguishChoices(
      [member({ kind: 'k', base: ['A', 'B', 'D'], foot: 'C' }, 'x'), member({ kind: 'k', base: ['A', 'B', 'D'], foot: 'E' }, 'x')],
      naming,
      'ru',
    ).map((entry) => entry.title);
    expect(titles).toEqual(['по формуле объёма пирамиды — C', 'по формуле объёма пирамиды — E']);
  });

  it('never name a point that is not built, even to tell two choices apart', () => {
    const board: SchoolProofNaming = { ...naming, built: (id) => id !== 'E' };
    const titles = distinguishChoices([member({ kind: 'k', foot: 'C' }, 'x'), member({ kind: 'k', foot: 'E' }, 'x')], board, 'ru').map(
      (entry) => entry.title,
    );
    expect(titles).toEqual(['по формуле объёма пирамиды — C', 'по формуле объёма пирамиды']);
  });

  it('are numbered as a last resort, so no two titles are ever equal', () => {
    const titles = distinguishChoices([member({ kind: 'k' }, 'x'), member({ kind: 'k' }, 'x'), member({ kind: 'k' }, 'x')], naming, 'ru');
    expect(new Set(titles.map((entry) => entry.title)).size).toBe(3);
    expect(titles[2].title).toBe('по формуле объёма пирамиды (вариант 3)');
  });
});

describe('choices named by their idea', () => {
  it('names differing consumed theorem ideas under a common final definition, without future point names', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const first: SchoolChoiceMember = { ...member({}, 'Construct H'), ideas: ['metric.isosceles-altitude', 'metric.pythagoras'] };
      const second: SchoolChoiceMember = { ...member({}, 'Construct X'), ideas: ['area.heron', 'metric.pythagoras'] };
      const titles = distinguishChoices([first, second], { ...naming, built: () => false }, locale).map((entry) => entry.title);
      expect(titles[0]).toBe(
        locale === 'ru' ? 'по свойству высоты равнобедренного треугольника' : 'by the property of the altitude of an isosceles triangle',
      );
      expect(titles[1]).toBe(locale === 'ru' ? 'по формуле Герона' : "by Heron's formula");
      expect(titles.join('|')).not.toMatch(/Construct H|Construct X|используя|using/);
    }
  });

  it('keeps construction requirements distinct when different rules express the same theorem idea', () => {
    const first: SchoolChoiceMember = { ...member({}, 'midpoint of BD'), ideas: ['metric.pythagoras'] };
    const second: SchoolChoiceMember = { ...member({}, 'foot on BD'), ideas: ['metric.foot-line-lengths'] };
    const titles = distinguishChoices([first, second], naming, 'ru').map((entry) => entry.title);
    expect(titles[0]).toContain('midpoint of BD');
    expect(titles[1]).toContain('foot on BD');
  });

  const carried = (to: string): Claim => ({
    kind: 'equal-directed-segments',
    first: ['A', 'C1'],
    second: [to, 'aux:{"kind":"translation"}'],
  });
  const perpendicular = { kind: 'line-perp-plane', line: ['B', 'D'], plane: 'plane:p' } as Claim;

  it('call a line carried to a point a parallel translation, and a perpendicular to a plane by that', () => {
    const planes: SchoolProofNaming = { ...naming, plane: (id) => (id === 'plane:p' ? ['C', 'A', 'C1'] : undefined) };
    const titles = distinguishChoices([idea({}, [carried('B')]), idea({}, [carried('D')]), idea({}, [perpendicular])], planes, 'ru').map(
      (entry) => entry.title,
    );
    expect(titles).toEqual([
      'через параллельный перенос вектора AC1 в точку B',
      'через параллельный перенос вектора AC1 в точку D',
      'через перпендикулярность прямой BD плоскости (CAC1)',
    ]);
    setAppLocale('en');
    expect(distinguishChoices([idea({}, [carried('B')]), idea({}, [carried('D')])], naming, 'en').map((entry) => entry.title)).toEqual([
      'by the parallel translation of the vector AC1 to the point B',
      'by the parallel translation of the vector AC1 to the point D',
    ]);
  });

  it('name a Pythagorean choice by its right triangle, and no point that is not built', () => {
    const right = (at: string, a: string, b: string) => idea({ kind: 'metric.pythagoras', at, a, b }, [], 'по теореме Пифагора');
    expect(distinguishChoices([right('B', 'A', 'M'), right('C', 'A', 'M')], naming, 'ru').map((entry) => entry.title)).toEqual([
      'по теореме Пифагора в треугольнике ABM',
      'по теореме Пифагора в треугольнике ACM',
    ]);
    const board: SchoolProofNaming = { ...naming, built: (id) => id !== 'C' };
    expect(distinguishChoices([right('B', 'A', 'M'), right('C', 'A', 'M')], board, 'ru').map((entry) => entry.title)).toEqual([
      'по теореме Пифагора в треугольнике ABM',
      'по теореме Пифагора',
    ]);
  });

  it('name the volume of a pyramid by the base it takes', () => {
    const volume = (base: string[]) => idea({ kind: 'volume.base-height', base }, [], 'по формуле объёма пирамиды');
    expect(distinguishChoices([volume(['A', 'B', 'D']), volume(['A', 'D', 'A1'])], naming, 'ru').map((entry) => entry.title)).toEqual([
      'по формуле объёма пирамиды с основанием ABD',
      'по формуле объёма пирамиды с основанием ADA1',
    ]);
  });
});
