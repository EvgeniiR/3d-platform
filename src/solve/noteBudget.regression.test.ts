/**
 * Every note of the task book is whole: a note that does not fit the reading budget is replaced by a
 * shorter wording written for the purpose (`fitNote`), never cut off mid-sentence. The check reads the
 * solutions of every entry by every method it declares.
 */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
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
  it.each(LIBRARY.map((task) => task.id))('%s prints whole notes within the reading budget', (id) => {
    for (const { task, method, solution } of librarySolutions(new Set([id])))
      for (const step of solution.steps) {
        const where = `${task.id}/${method}: ${step.title}`;
        expect(step.note?.endsWith('…'), where).not.toBe(true);
        expect((step.note ?? '').length, where).toBeLessThanOrEqual(NOTE_BUDGET);
      }
  });
});
