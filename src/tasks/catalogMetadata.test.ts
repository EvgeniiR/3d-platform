import { describe, expect, it } from 'vitest';
import { LIBRARY, libraryStatementText } from './library';
import { LIBRARY_FIGURES, LIBRARY_LEVELS, LIBRARY_METHODS, libraryFigure, libraryLevel, libraryMethodLabel, libraryMatchesMethod, matchesLibraryFilters } from './catalogMetadata';

describe('school catalogue filters', () => {
  it('intersects every figure, method, level, and task kind without changing the collection', () => {
    const originalIds = LIBRARY.map((task) => task.id);
    const kinds = [...new Set(LIBRARY.map((task) => task.kind))];
    for (const figure of LIBRARY_FIGURES) for (const method of LIBRARY_METHODS) for (const level of LIBRARY_LEVELS) for (const kind of kinds) {
      const result = LIBRARY.filter((task) => matchesLibraryFilters(task, { figure: figure.id, method: method.id, level: level.id, kind }));
      for (const task of LIBRARY) {
        const expected = libraryFigure(task) === figure.id && libraryMatchesMethod(task, method.id) && libraryLevel(task) === level.id && task.kind === kind;
        expect(result.includes(task)).toBe(expected);
      }
    }
    expect(LIBRARY.map((task) => task.id)).toEqual(originalIds);
  });
  it('gives every advertised family, method, and level a discoverable task', () => {
    for (const figure of LIBRARY_FIGURES) expect(LIBRARY.some((task) => libraryFigure(task) === figure.id), figure.label).toBe(true);
    for (const method of LIBRARY_METHODS) expect(LIBRARY.some((task) => libraryMatchesMethod(task, method.id)), method.label).toBe(true);
    for (const level of LIBRARY_LEVELS) expect(LIBRARY.some((task) => libraryLevel(task) === level.id), level.label).toBe(true);
  });
  it('separates body formula exercises from coordinate and vector arguments', () => {
    // The three kinds that accept either object are sorted by the object they actually
    // hold, not by their kind: a round-solid scene has no polyhedron to measure or cut,
    // so every such exercise there is answered by the body's own formula.
    const measuring = ['solid-volume', 'solid-surface-area', 'section'];
    const formulas = LIBRARY.filter((task) => measuring.includes(task.kind) && ['cylinder', 'cone', 'sphere'].includes(task.template.id));
    expect(formulas.length).toBeGreaterThan(0);
    for (const task of formulas) {
      expect(matchesLibraryFilters(task, { method: 'formula' })).toBe(true);
      expect(matchesLibraryFilters(task, { method: 'coordinate' })).toBe(false);
      expect(libraryMethodLabel(task, 'coordinate')).toBe('По формулам тела');
    }
    expect(LIBRARY.filter((task) => matchesLibraryFilters(task, { method: 'formula' }))).toEqual(formulas);
  });

  it('keeps a volume or surface exercise on a polyhedron among the coordinate arguments', () => {
    const onFigure = LIBRARY.filter((task) => (task.kind === 'solid-volume' || task.kind === 'solid-surface-area')
      && libraryFigure(task) !== 'round');
    expect(onFigure.map((task) => task.kind)).toEqual(expect.arrayContaining(['solid-volume', 'solid-surface-area']));
    for (const task of onFigure) {
      expect(matchesLibraryFilters(task, { method: 'formula' }), task.id).toBe(false);
      expect(matchesLibraryFilters(task, { method: 'coordinate' }), task.id).toBe(true);
      expect(libraryMethodLabel(task, 'coordinate')).toBe('Координатно-векторный');
    }
  });
  it('makes method preferences explicit and keeps independently authored answers in fixtures only', () => {
    for (const task of LIBRARY.filter((entry) => entry.sourceFamily === 'platform-school')) {
      expect(task.methods).toContain(task.method);
      expect(task.methods?.length).toBeGreaterThanOrEqual(2);
      expect(task.expected).toBeTruthy();
      expect(task.oracleReason).toBeTruthy();
      expect(task.focus).toBeTruthy();
      expect(libraryStatementText(task)).not.toMatch(/[{}]|undefined|NaN/);
    }
  });
  it('includes genuinely different constructions instead of scale-only duplicates', () => {
    const authored = LIBRARY.filter((task) => task.sourceFamily === 'platform-school');
    const structures = authored.map((task) => JSON.stringify([task.template.id, task.template.params.n ?? null, task.kind, task.slots, task.extras ?? []]));
    expect(new Set(structures).size).toBe(structures.length);
    expect(new Set(authored.map((task) => task.topic)).size).toBeGreaterThanOrEqual(8);
  });
});
