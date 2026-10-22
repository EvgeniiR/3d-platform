import { afterAll, describe, expect, it } from 'vitest';
import { buildSolveInput } from '../app/solveInput';
import { createInitialState, reducer } from '../app/store';
import { getMethodOptions } from './methods';
import type { SolutionMethod } from './types';
import { LIBRARY as BOOK } from '../tasks/library';

/**
 * The list of methods says which ones cannot answer a task and why. A reason that ends «Выберите
 * метод следов» while the line above calls the trace method unavailable sends the teacher to a
 * dead end, so every method a refusal names must be one the list shows as available.
 */
const NAMES: readonly { method: SolutionMethod; word: RegExp }[] = [
  { method: 'traces', word: /метод следов/ },
  { method: 'synthetic', word: /геометрическ/ },
  { method: 'coordinate', word: /координатно-векторн/ },
];

describe('the methods a refusal recommends', () => {
  let recommendations = 0;
  it.each(BOOK)(
    '$id recommends only available methods',
    (task) => {
      const wrong: string[] = [];
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      const options = getMethodOptions(state.taskKind, { ...buildSolveInput(state), scale: state.scale });
      for (const option of options) {
        if (option.available || !option.reason) continue;
        // The tail of the reason: the last sentence, where a refusal says what to choose instead.
        const tail = /Выберите[^.]*\.\s*$/.exec(option.reason)?.[0];
        if (!tail) continue;
        recommendations += 1;
        for (const { method, word } of NAMES) {
          if (method === option.method || !word.test(tail)) continue;
          if (!options.find((other) => other.method === method)?.available)
            wrong.push(`${task.id}: ${option.method} says «${tail}», ${method} is unavailable`);
        }
      }
      expect(wrong).toEqual([]);
    },
    120_000,
  );
  afterAll(() => {
    expect(recommendations, 'the sweep met no refusal that recommends a method').toBeGreaterThan(20);
  });
});
