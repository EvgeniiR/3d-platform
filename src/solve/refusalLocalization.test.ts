import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve, solveAmong } from './solvers';
import { getTaskSpec } from './types';

const boundaries: { source: LibraryTask; ru: string; en: string }[] = [
  {
    source: {
      id: 'activation-boundary-false-perpendicular',
      title: 'perpendicular-box-skew-edges',
      statement: 'Use the exact stated solid and selected objects.',
      template: { id: 'box', params: { a: '6', b: '8', c: '10' } },
      extras: [],
      kind: 'prove-lines-perpendicular',
      slots: { l1: ['A', 'B'], l2: ['A', 'C'] },
      methods: ['synthetic'],
    },
    ru: 'Утверждение неверно: прямые AB и AC не перпендикулярны.',
    en: 'The statement is false: lines AB and AC are not perpendicular.',
  },
  {
    source: {
      id: 'activation-boundary-zero-ratio-denominator',
      title: 'Тетраэдр: средняя линия грани и ребро',
      statement:
        'В правильном тетраэдре {figure} все рёбра равны {param:a}. Точка {point:K} — середина ребра {line:A,B}, точка {point:L} — середина ребра {line:A,C}. Найдите отношение длин отрезков {field:s1} и {field:s2}.',
      template: { id: 'tetrahedron', params: { a: '6' } },
      extras: [
        { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'B' } },
        { name: 'L', def: { kind: 'midpoint', a: 'A', b: 'C' } },
      ],
      kind: 'segment-ratio',
      slots: { s1: ['K', 'L'], s2: ['A', 'A'] },
      methods: ['synthetic', 'coordinate'],
      topic: 'similarity',
    },
    ru: 'Второй отрезок: точки не должны повторяться',
    en: 'Second segment: points must not be repeated',
  },
];

afterEach(() => setAppLocale('ru'));

describe('public refusal wording in the active language', () => {
  for (const { source, ru, en } of boundaries) {
    it(`${source.id} follows Russian to English to Russian without reloading modules or rebuilding the input`, () => {
      const original = structuredClone(source);
      const loaded = loadLibraryTask(source);
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) throw new Error(loaded.error);
      const input = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: source.kind, slots: loaded.loaded.slots }),
        method: 'synthetic' as const,
        scale: null,
      };
      for (const locale of ['ru', 'en', 'ru'] as const) {
        setAppLocale(locale);
        const expected = {
          ok: false,
          error: locale === 'ru' ? ru : en,
          search: { status: 'not-searched', family: 'public', outcome: 'validation' },
        };
        expect(solve(source.kind, input)).toEqual(expected);
        expect(solveAmong(source.kind, input, [])).toEqual(expected);
        expect(source).toEqual(original);
      }
    });
  }

  it('keeps teacher-authored names verbatim inside a translated false claim', () => {
    const source = boundaries[0].source;
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw new Error(loaded.error);
    const input = assembleSolveInput({ scene: loaded.loaded.scene, taskKind: source.kind, slots: loaded.loaded.slots });
    const rename = (id: string, name: string) => (id === input.slots.l1[0].id ? 'Автор' : name);
    const slots = Object.fromEntries(
      Object.entries(input.slots).map(([key, points]) => [key, points.map((point) => ({ ...point, name: rename(point.id, point.name) }))]),
    );
    for (const locale of ['ru', 'en', 'ru'] as const) {
      setAppLocale(locale);
      expect(solve(source.kind, { ...input, slots, method: 'synthetic' })).toMatchObject({
        ok: false,
        error:
          locale === 'ru'
            ? 'Утверждение неверно: прямые АвторB и АвторC не перпендикулярны.'
            : 'The statement is false: lines АвторB and АвторC are not perpendicular.',
      });
    }
  });

  it('reads task field wording in the active language even through a retained specification', () => {
    const spec = getTaskSpec('segment-ratio');
    const denominator = spec.slots[1];
    for (const locale of ['ru', 'en', 'ru'] as const) {
      setAppLocale(locale);
      expect(getTaskSpec('segment-ratio')).toBe(spec);
      expect(spec.slots[1]).toBe(denominator);
      expect(denominator.label).toBe(locale === 'ru' ? 'Второй отрезок' : 'Second segment');
      expect(denominator.hint).toBe(locale === 'ru' ? 'два конца отрезка' : 'two endpoints of the segment');
    }
  });
});
