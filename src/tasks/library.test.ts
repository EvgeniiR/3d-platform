import { describe, expect, it } from 'vitest';

import { LIBRARY, libraryStatementText, loadLibraryTask, type LibraryTask } from './library';

describe('authored task collection', () => {
  it('keeps stable unique identifiers', () => {
    const ids = LIBRARY.map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(15);
  });
});

describe('a task-book record with a plane given by parallelism', () => {
  const record = (patch: Partial<LibraryTask> = {}): LibraryTask => ({
    id: 'test-parallel-plane',
    title: 'Пирамида: сечение через K и L параллельно SC',
    statement: 'В пирамиде {figure} постройте сечение плоскостью {field:plane}.',
    template: { id: 'pyramid', params: { n: '3', a: '6', h: '4' } },
    extras: [
      { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'S' } },
      { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'S' } },
    ],
    kind: 'section',
    slots: { plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
    ...patch,
  });

  it('loads the field by point ids and keeps the form', () => {
    const loaded = loadLibraryTask(record());
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const idOf = (name: string) => loaded.loaded.scene.points.find((point) => point.name === name)?.id;
    expect(loaded.loaded.slots.plane).toEqual({ refs: ['K', 'L', 'S', 'C'].map(idOf), form: 'parallel-line' });
  });

  it('previews the field in its field style', () => {
    expect(libraryStatementText(record())).toContain('плоскостью (K, L ∥ SC)');
  });

  it('refuses a record no document could hold', () => {
    // Structure first: a parallel-line plane is four points.
    expect(loadLibraryTask(record({ slots: { plane: { refs: ['K', 'L', 'S'], form: 'parallel-line' } } })).ok).toBe(false);
    // Only a field that accepts the form may hold it.
    expect(
      loadLibraryTask(
        record({
          kind: 'angle-line-plane',
          statement: 'Найдите угол между {field:line} и {field:plane}.',
          slots: { line: ['A', 'B'], plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
        }),
      ).ok,
    ).toBe(false);
    // Names are resolved as in every other field.
    expect(loadLibraryTask(record({ slots: { plane: { refs: ['K', 'L', 'S', 'Z'], form: 'parallel-line' } } })).ok).toBe(false);
  });
});
