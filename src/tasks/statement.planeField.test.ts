import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import type { PlaneSlotValue } from '../solve/types';
import { createSceneStatement, resolveStatementReference, statementParts, statementText } from './statement';

afterEach(() => setAppLocale('ru'));

/** The same live field reads as a compact label or a construction within its sentence. */
describe('the statement token of a plane field holding a plane given by parallelism', () => {
  const start = reducer(createInitialState(), { type: 'set-task-kind', kind: 'section' });
  const id = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
  const held = (value: PlaneSlotValue | string[]) => {
    const state = { ...start, slots: { ...start.slots, plane: value } };
    return { ...state, statement: createSceneStatement(state) };
  };
  const token = (value: PlaneSlotValue | string[]) => resolveStatementReference(held(value), { kind: 'taskField', key: 'plane' });

  const forms: { form: PlaneSlotValue['form']; names: string[]; text: string; ru: string; en: string }[] = [
    {
      form: 'parallel-line',
      names: ['A', 'B', 'C', 'C1'],
      text: '(A, B ∥ CC₁)',
      ru: 'плоскостью, проходящей через A и B параллельно прямой CC₁',
      en: 'the plane through A and B parallel to line CC₁',
    },
    {
      form: 'parallel-lines',
      names: ['A', 'B', 'C', 'B', 'B1'],
      text: '(A ∥ BC, BB₁)',
      ru: 'плоскостью, проходящей через A параллельно прямым BC и BB₁',
      en: 'the plane through A parallel to lines BC and BB₁',
    },
    {
      form: 'parallel-plane',
      names: ['A1', 'A', 'B', 'C'],
      text: '(A₁ ∥ ABC)',
      ru: 'плоскостью, проходящей через A₁ параллельно плоскости ABC',
      en: 'the plane through A₁ parallel to plane ABC',
    },
  ];

  for (const { form, names, text, ru, en } of forms) {
    it(`${form}: one symbolic name, valid, every ref among its points`, () => {
      const refs = names.map(id);
      const resolved = token({ refs, form });
      expect(resolved.text).toBe(text);
      expect(resolved.valid).toBe(true);
      expect(resolved.broken).toBe(false);
      expect(new Set(resolved.pointIds)).toEqual(new Set(refs));
      const state = held({ refs, form });
      expect(statementText(state)).toContain(`Постройте сечение ${ru}. Найдите его площадь.`);
      const operandTokens = statementParts(state).filter(
        (part) => part.kind === 'reference' && part.reference.kind === 'taskField' && part.reference.key === 'plane',
      );
      expect(operandTokens).toEqual([expect.objectContaining({ text: ru, pointIds: refs, valid: true })]);
      setAppLocale('en');
      expect(statementText(held({ refs, form }))).toContain(`Construct the section by ${en}. Find its area.`);
    });
  }

  it('a plane through three points keeps its joined letters', () => {
    expect(token(['A', 'B', 'C'].map(id)).text).toBe('ABC');
  });

  it('a plane whose point is gone is broken, not valid', () => {
    const resolved = token({ refs: ['A', 'gone', 'C', 'C1'].map((name) => id(name) || name), form: 'parallel-line' });
    expect(resolved.valid).toBe(false);
    expect(resolved.broken).toBe(true);
  });

  it('a field that does not take a parallel plane never reads it as valid', () => {
    const state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'plane-equation' });
    const refs = ['A', 'B', 'C', 'C1'].map((name) => state.scene.points.find((point) => point.name === name)?.id ?? '');
    const resolved = resolveStatementReference(
      { ...state, slots: { ...state.slots, plane: { refs, form: 'parallel-line' } } },
      { kind: 'taskField', key: 'plane' },
    );
    expect(resolved.valid).toBe(false);
  });
});

/** The clauses of the plane-and-segment questions read their fields live, the start twice over. */
describe('the statement of the plane-and-segment questions', () => {
  const filled = (kind: 'segment-plane-ratio' | 'segment-plane-length', to: string) => {
    const start = reducer(createInitialState(), { type: 'set-task-kind', kind });
    const id = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
    return { ...start, slots: { plane: ['A1', 'D', 'C1'].map(id), from: [id('B')], to: [id(to)] } };
  };

  it('names the plane, the segment and where the count starts', () => {
    expect(statementText(filled('segment-plane-ratio', 'D1'))).toContain(
      'Найдите, в каком отношении плоскость A₁DC₁ делит отрезок BD₁, считая от точки B.',
    );
    expect(statementText(filled('segment-plane-length', 'B1'))).toContain(
      'Найдите длину отрезка от точки B до точки пересечения прямой BB₁ с плоскостью A₁DC₁.',
    );
  });

  it('follows the field when it changes, never a copy of the old point', () => {
    const changed = statementText(filled('segment-plane-ratio', 'C1'));
    expect(changed).toContain('делит отрезок BC₁, считая от точки B.');
    expect(changed).not.toContain('BD₁');
  });
});
