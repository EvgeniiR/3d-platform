import { afterAll, describe, expect, it } from 'vitest';
import { setAppLocale } from './locale';

// The browser resolves its language before importing static task metadata.
setAppLocale('en');
const { LIBRARY, libraryStatementText } = await import('../tasks/library');
const { libraryInput, supportedLibraryMethods } = await import('../tasks/libraryCorpus.testSupport');
const { solve } = await import('../solve/solvers');
const { isClaimKind } = await import('../solve/claims');
const { LIBRARY_LEVELS, LIBRARY_COLLECTIONS, LIBRARY_METHODS, LIBRARY_FIGURES } = await import('../tasks/catalogMetadata');
const { createInitialState, reducer } = await import('../app/store');
const { documentDisplayTitle } = await import('../app/displayTitle');
const { statementText } = await import('../tasks/statement');
const { tr } = await import('./messages');

afterAll(() => setAppLocale('ru'));

function strings(value: unknown, path: string): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => strings(child, `${path}.${key}`));
}

describe('the complete international problem library', () => {
  it('renders every built-in title, statement, learning note and filter without Russian text or unfamiliar exam names', () => {
    const rendered: [string, string][] = strings({ LIBRARY_LEVELS, LIBRARY_COLLECTIONS, LIBRARY_METHODS, LIBRARY_FIGURES }, 'filters');
    for (const task of LIBRARY) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      rendered.push(
        [`${task.id}.title`, documentDisplayTitle(state)],
        [`${task.id}.preview`, libraryStatementText(task)],
        [`${task.id}.statement`, statementText(state)],
      );
      if (task.focus) rendered.push([`${task.id}.focus`, tr(task.focus)]);
    }
    expect(rendered.filter(([, text]) => !text.trim() || /[А-Яа-яЁё]|\b(?:EGE|FIPI)\b|Unified State Exam/i.test(text))).toEqual([]);
  });

  it('renders supported solutions and named retirement refusals entirely in English', () => {
    const failures: [string, string][] = [];
    for (const task of LIBRARY) {
      const prepared = libraryInput(task);
      const supported = new Set(supportedLibraryMethods(task));
      for (const method of task.methods ?? ['coordinate' as const]) {
        const path = `${task.id}/${method}`;
        const result = solve(task.kind, { ...prepared.input, method });
        if (!result.ok) {
          if (supported.has(method)) failures.push([path, result.error]);
          else if (/[А-Яа-яЁё]|\b(?:EGE|FIPI)\b|Unified State Exam/i.test(result.error)) failures.push([path, result.error]);
        } else {
          failures.push(
            ...strings(result.solution, path).filter(([, text]) => /[А-Яа-яЁё]|\b(?:EGE|FIPI)\b|Unified State Exam/i.test(text)),
          );
          // Polygon certificates may name the same sides in a different traversal order.
          if (
            task.expected &&
            task.kind !== 'section-kind' &&
            ((!isClaimKind(task.kind) && task.kind !== 'lines-position') || method === (task.method ?? 'coordinate'))
          ) {
            // Fixtures use Russian decimal commas; the exact expression stays unchanged.
            expect(result.solution.answerTex, path).toBe(task.expected.replace(/(\\approx\s+[−-]?\d+),(\d+)/g, '$1.$2'));
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('names the face or section when explaining a vertex membership', () => {
    for (const task of LIBRARY.filter((task) => task.methods?.includes('traces'))) {
      const { input } = libraryInput(task);
      const result = solve(task.kind, { ...input, method: 'traces' });
      if (result.ok) {
        for (const step of result.solution.steps) {
          expect(step.note).not.toMatch(/is a vertex of (?:face|section)[,:]/);
        }
      }
    }
  }, 120_000);
});
