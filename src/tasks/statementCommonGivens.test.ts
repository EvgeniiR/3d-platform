import { afterEach, describe, expect, it } from 'vitest';

import { sceneCommonGivens } from '../app/document';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { classVariantsEligibility } from './classVariants';
import { statementParts, statementText } from './statement';

afterEach(() => setAppLocale('ru'));

function baseProblem() {
  let state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'segment-length' });
  state = reducer(state, { type: 'slot-add-point', key: 'segment', id: 'A' });
  return reducer(state, { type: 'slot-add-point', key: 'segment', id: 'C1' });
}

describe('authored common givens with a generated question', () => {
  it('stores source prose verbatim and regenerates only the live question in another locale', () => {
    const state = baseProblem();
    const givens = '  Полная поверхность куба равна 96.\n';
    const authored = reducer(state, { type: 'set-statement-givens', text: givens });
    expect(sceneCommonGivens(authored.statement)).toBe(givens);
    expect(statementText(authored)).toBe(givens + 'Найдите длину отрезка AC₁.');
    expect(statementParts(authored).some((part) => part.kind === 'reference' && part.reference.kind === 'taskField')).toBe(true);
    expect(classVariantsEligibility(authored)).toEqual({ ok: false, code: 'authored-givens' });

    const document = parseDocument(JSON.parse(JSON.stringify(toDocumentState(authored))));
    if (!document.ok) throw new Error(JSON.stringify(document.errors));
    expect(document.document.statement).toEqual({ mode: 'generated', generator: { kind: 'scene', commonGivens: givens } });
    setAppLocale('en');
    const restored = applyDocumentState(createInitialState(), document.document);
    expect(statementText(restored)).toBe(givens + 'Find the length of segment AC₁.');
    const renamed = reducer(restored, { type: 'rename-point', id: 'C1', name: 'P' });
    expect(statementText(renamed)).toBe(givens + 'Find the length of segment AP.');
  });

  it('distinguishes deliberately blank givens from automatic givens and undoes both changes', () => {
    const state = baseProblem();
    const blank = reducer(state, { type: 'set-statement-givens', text: '  ' });
    expect(sceneCommonGivens(blank.statement)).toBe('  ');
    expect(statementText(blank)).toBe('Найдите длину отрезка AC₁.');
    const undo = reducer(blank, { type: 'undo' });
    expect(statementText(undo)).toBe(statementText(state));
    const redo = reducer(undo, { type: 'redo' });
    expect(statementText(redo)).toBe(statementText(blank));
    const cleared = reducer(redo, { type: 'set-statement-givens', text: null });
    expect(sceneCommonGivens(cleared.statement)).toBeUndefined();
    expect(statementText(cleared)).toBe(statementText(state));
    expect(statementText(reducer(cleared, { type: 'undo' }))).toBe(statementText(redo));
  });

  it('retains authored givens across ordinary figure edits and respects whole-statement edits', () => {
    const state = baseProblem();
    const given = reducer(state, { type: 'set-statement-givens', text: 'Дан куб.' });
    const edited = reducer(given, { type: 'set-template-param', key: 'a', value: '5' });
    expect(statementText(edited)).toBe(statementText(given));
    const plain = reducer(edited, { type: 'set-statement-mode', mode: 'plain' });
    expect(reducer(plain, { type: 'set-statement-givens', text: 'Новый текст.' })).toBe(plain);
    expect(statementText(plain)).toBe(statementText(given));
  });

  it('rejects a non-text source premise while keeping the existing generated format valid', () => {
    const document = toDocumentState(baseProblem());
    expect(parseDocument(document).ok).toBe(true);
    const parsed = parseDocument({ ...document, statement: { mode: 'generated', generator: { kind: 'scene', commonGivens: 42 } } });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.map((error) => error.path)).toContain('statement.generator.commonGivens');
  });
});
