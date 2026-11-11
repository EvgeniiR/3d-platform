import { afterEach, describe, expect, it } from 'vitest';
import { envelopeDocument, type DocumentState } from '../app/document';
import { createInitialState, reducer, toDocumentState } from '../app/store';
import { LIBRARY, libraryStatementText } from '../tasks/library';
import { setAppLocale } from '../i18n/locale';
import { documentStatement, filterSceneCollection, collectionSearchMatches, searchKey } from './taskCollection';

function document(index: number): DocumentState {
  const initial = toDocumentState(createInitialState());
  return {
    ...initial,
    documentId: `lesson-${index}`,
    scene: { ...initial.scene, title: `Lesson ${index}` },
    statement: { mode: 'plain', text: `Surface point ${index}`, edited: true },
  };
}

afterEach(() => setAppLocale('ru'));

describe('task collection search', () => {
  it('matches English names for a rectangular box while preserving source text and specific prism queries', () => {
    setAppLocale('en');
    const names = [
      'rectangular box',
      'rectangular boxes',
      'cuboid',
      'rectangular prism',
      'rectangular cuboid',
      'cuboids',
      'rectangular prisms',
      'rectangular cuboids',
    ];
    for (const name of names)
      for (const query of names) {
        const text = `Teacher’s ${name} ABCD`;
        expect(collectionSearchMatches(text, `  ${query.toUpperCase()}  ABCD`)).toBe(true);
        expect(text).toBe(`Teacher’s ${name} ABCD`);
      }
    expect(collectionSearchMatches('A triangular prism', 'rectangular prism')).toBe(false);
    expect(collectionSearchMatches('A rectangular box', 'triangular prism')).toBe(false);
    const authored = document(0);
    authored.statement = { mode: 'plain', text: 'A rectangular prism ABCD', edited: true };
    const before = JSON.stringify(authored);
    expect(filterSceneCollection([envelopeDocument(authored)], 'cuboid ABCD', 'newest')).toHaveLength(1);
    expect(JSON.stringify(authored)).toBe(before);
    setAppLocale('ru');
    expect(collectionSearchMatches('A rectangular prism', 'cuboid')).toBe(false);
    expect(collectionSearchMatches('Прямоугольный параллелепипед', 'ПАРАЛЛЕЛЕПИПЕД')).toBe(true);
  });
  it('finds every saved scene across a collection larger than the first repository page', () => {
    const items = Array.from({ length: 90 }, (_, index) => envelopeDocument(document(index)));
    for (let index = 0; index < 90; index += 1) {
      const matches = filterSceneCollection(items, `point ${index}`, 'newest');
      expect(matches.some((item) => item.documentId === `lesson-${index}`)).toBe(true);
    }
    expect(filterSceneCollection(items, 'not present', 'newest')).toEqual([]);
    expect(items.map((item) => item.documentId)).toEqual(Array.from({ length: 90 }, (_, index) => `lesson-${index}`));
  });

  it('renders every built-in statement through the board reference renderer without exposing answers', () => {
    for (const task of LIBRARY) {
      const loaded = toDocumentState(reducer(createInitialState(), { type: 'load-library-task', task }));
      const rendered = documentStatement(loaded);
      expect(rendered).not.toMatch(/\{(?:field|figure|param|body):?/);
      expect(searchKey(rendered)).toContain(searchKey(libraryStatementText(task)).slice(0, 12));
      expect(rendered).not.toContain(task.expected ?? '__no_expected_answer__');
      expect(rendered).not.toContain(task.expectedText ?? '__no_expected_answer__');
      const envelope = envelopeDocument(loaded);
      expect(filterSceneCollection([envelope], rendered.slice(0, 30), 'title')).toHaveLength(1);
    }
  });

  it('normalizes composed Unicode, case and whitespace consistently', () => {
    for (const value of ['  ТЕОРЕМА   ЙЕНСЕНА  ', 'Теорема Йенсена', 'теорема И\u0306енсена']) {
      expect(searchKey(value)).toBe('теорема йенсена');
    }
  });

  it('sorts the complete result without mutating saved source order', () => {
    const items = [2, 1, 0].map((index) => envelopeDocument(document(index), undefined, `2026-09-0${index + 1}T00:00:00.000Z`));
    expect(filterSceneCollection(items, '', 'title').map((item) => item.title)).toEqual(['Lesson 0', 'Lesson 1', 'Lesson 2']);
    expect(filterSceneCollection(items, '', 'newest').map((item) => item.title)).toEqual(['Lesson 2', 'Lesson 1', 'Lesson 0']);
    expect(items[0].title).toBe('Lesson 2');
  });
});
