/**
 * Every note of the task book is whole: a note that does not fit the reading budget is replaced by a
 * shorter wording written for the purpose (`fitNote`), never cut off mid-sentence. The check reads the
 * solutions of every entry by every method it declares.
 */
import { describe, expect, it } from 'vitest';
import { librarySolutions } from '../tasks/libraryCorpus.testSupport';
import { fitNote, NOTE_BUDGET } from './types';

describe('fitNote', () => {
  it('takes the fullest wording that fits and falls back to the last one', () => {
    const fits = 'x'.repeat(NOTE_BUDGET);
    const over = 'y'.repeat(NOTE_BUDGET + 1);
    expect(fitNote(fits, 'short')).toBe(fits);
    expect(fitNote(over, fits, 'short')).toBe(fits);
    expect(fitNote(over, over + 'z', 'short')).toBe('short');
    expect(fitNote(over, over + 'z')).toBe(over + 'z');
    expect(fitNote(over)).toBe(over);
  });
});

describe('the notes of the task book', () => {
  const steps = librarySolutions().flatMap(({ task, method, solution }) =>
    solution.steps.map((step) => ({ where: `${task.id} / ${method}: ${step.title}`, note: step.note ?? '' })),
  );

  it('never end in an ellipsis', () => {
    expect(steps.filter(({ note }) => note.endsWith('…')).map(({ where }) => where)).toEqual([]);
  });

  it('fit the reading budget', () => {
    expect(steps.filter(({ note }) => note.length > NOTE_BUDGET).map(({ where }) => where)).toEqual([]);
  });
});
