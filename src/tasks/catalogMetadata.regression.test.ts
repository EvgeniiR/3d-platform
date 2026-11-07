import { ORACLE_REASONS } from './book/oracleReasons.testSupport';
import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../model/templates';
import { LIBRARY, libraryStatementText, type LibraryTask } from './library';
import {
  LIBRARY_COLLECTIONS,
  LIBRARY_FIGURES,
  LIBRARY_LEVELS,
  LIBRARY_METHODS,
  libraryCollection,
  libraryCollectionLabel,
  libraryCollectionsPresent,
  libraryFigure,
  libraryLevel,
  libraryMethodLabel,
  libraryMatchesMethod,
  matchesLibraryFilters,
} from './catalogMetadata';

describe('school catalogue filters', () => {
  // One test per figure: the sweep is figures x methods x levels x kinds x the whole library, and the
  // library is long enough that a single test for all of them nears the time limit.
  const kinds = [...new Set(LIBRARY.map((task) => task.kind))];
  for (const figure of LIBRARY_FIGURES) {
    it(`intersects every method, level, and task kind for the figure «${figure.label}» without changing the collection`, () => {
      const originalIds = LIBRARY.map((task) => task.id);
      for (const method of LIBRARY_METHODS)
        for (const level of LIBRARY_LEVELS)
          for (const kind of kinds) {
            const result = LIBRARY.filter((task) =>
              matchesLibraryFilters(task, { figure: figure.id, method: method.id, level: level.id, kind }),
            );
            for (const task of LIBRARY) {
              const expected =
                libraryFigure(task) === figure.id &&
                libraryMatchesMethod(task, method.id) &&
                libraryLevel(task) === level.id &&
                task.kind === kind;
              expect(result.includes(task)).toBe(expected);
            }
          }
      expect(LIBRARY.map((task) => task.id)).toEqual(originalIds);
    });
  }
  it('gives every advertised family, method, and level a discoverable task', () => {
    for (const figure of LIBRARY_FIGURES)
      expect(
        LIBRARY.some((task) => libraryFigure(task) === figure.id),
        figure.label,
      ).toBe(true);
    for (const method of LIBRARY_METHODS)
      expect(
        LIBRARY.some((task) => libraryMatchesMethod(task, method.id)),
        method.label,
      ).toBe(true);
    for (const level of LIBRARY_LEVELS)
      expect(
        LIBRARY.some((task) => libraryLevel(task) === level.id),
        level.label,
      ).toBe(true);
  });
  it('files every template under a listed figure family and never an unknown one as a round body', () => {
    const listed = LIBRARY_FIGURES.map((figure) => figure.id);
    for (const template of TEMPLATES) {
      const params = Object.fromEntries(template.params.map((param) => [param.key, param.default]));
      const family = libraryFigure({ ...LIBRARY[0], template: { id: template.id, params } });
      expect(listed, template.id).toContain(family);
    }
    expect(() => libraryFigure({ ...LIBRARY[0], template: { id: 'no-such-template', params: {} } })).toThrow();
  });
  it('files the coordinate-system entry with the figures given by coordinates', () => {
    expect(libraryFigure({ ...LIBRARY[0], template: { id: 'coordinate-system', params: {} } })).toBe('coordinates');
  });
  it('separates body formula exercises from coordinate and vector arguments', () => {
    // The three kinds that accept either object are sorted by the object they actually
    // hold, not by their kind: a round-solid scene has no polyhedron to measure or cut,
    // so every such exercise there is answered by the body's own formula.
    const measuring = ['solid-volume', 'solid-surface-area', 'section'];
    const formulas = LIBRARY.filter(
      (task) => measuring.includes(task.kind) && ['cylinder', 'cone', 'frustum-cone', 'sphere'].includes(task.template.id),
    );
    expect(formulas.length).toBeGreaterThan(0);
    for (const task of formulas) {
      expect(matchesLibraryFilters(task, { method: 'formula' })).toBe(true);
      expect(matchesLibraryFilters(task, { method: 'coordinate' })).toBe(false);
      expect(libraryMethodLabel(task, 'coordinate')).toBe('По формулам тела');
    }
    expect(LIBRARY.filter((task) => matchesLibraryFilters(task, { method: 'formula' }))).toEqual(formulas);
  });

  it('keeps a volume or surface exercise on a polyhedron among the coordinate arguments', () => {
    const onFigure = LIBRARY.filter(
      (task) => (task.kind === 'solid-volume' || task.kind === 'solid-surface-area') && libraryFigure(task) !== 'round',
    );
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
      // Stored method preferences describe the authored lesson. Runtime availability
      // is established by the solver for its exact source data.
      expect(task.methods?.length, task.id).toBeGreaterThanOrEqual(1);
      if (Object.values(task.slots).some((value) => !Array.isArray(value))) expect(task.methods).toContain('coordinate');
      expect(task.expected).toBeTruthy();
      expect(ORACLE_REASONS[task.id], task.id).toBeTruthy();
      expect(task.focus).toBeTruthy();
      expect(libraryStatementText(task)).not.toMatch(/[{}]|undefined|NaN/);
    }
  });
  it('keeps an oracle reason for every platform-school task and for no other', () => {
    const authored = LIBRARY.filter((task) => task.sourceFamily === 'platform-school').map((task) => task.id);
    expect(Object.keys(ORACLE_REASONS).sort()).toEqual([...authored].sort());
  });
  it('advertises the admitted methods of the general-body similarity tasks', () => {
    for (const id of [
      'supplement1-prism-face-centres-triangle',
      'supplement1-parallelepiped-tetrahedron-volume',
      'supplement1-tetrahedron-face-centres-volume',
    ]) {
      const task = LIBRARY.find((entry) => entry.id === id);
      expect(task?.methods, id).toEqual(['coordinate']);
      expect(task?.method, id).toBe('coordinate');
    }
  });
  it('includes genuinely different constructions instead of scale-only duplicates', () => {
    const authored = LIBRARY.filter((task) => task.sourceFamily === 'platform-school');
    const structures = authored.map((task) =>
      JSON.stringify([task.template.id, task.template.params.n ?? null, task.kind, task.slots, task.extras ?? [], task.polyhedra ?? []]),
    );
    expect(new Set(structures).size).toBe(structures.length);
    expect(new Set(authored.map((task) => task.topic)).size).toBeGreaterThanOrEqual(8);
  });
});

describe('taskbook collections', () => {
  // Every shipped task without its own `collection` code — most of them — reads as `core`.
  it('defaults an unmarked task to the core collection', () => {
    for (const task of LIBRARY.filter((entry) => entry.collection === undefined)) {
      expect(libraryCollection(task)).toBe('core');
    }
    expect(LIBRARY_COLLECTIONS.map((collection) => collection.id)).toContain('core');
  });
  it('labels a task by its own collection, not by the default', () => {
    const supplement: LibraryTask = { ...LIBRARY[0], collection: 'supplement-1' };
    expect(libraryCollection(supplement)).toBe('supplement-1');
    expect(libraryCollectionLabel(supplement)).toBe('Дополнение 1');
    expect(matchesLibraryFilters(supplement, { collection: 'supplement-1' })).toBe(true);
    expect(matchesLibraryFilters(supplement, { collection: 'core' })).toBe(false);
    expect(matchesLibraryFilters(supplement, {})).toBe(true);
  });
  // A collection with nothing in it does not appear — the shipped catalogue currently has
  // no `supplement-1` task, and a synthetic list exercises both sides of that rule at once.
  it('lists a collection only when a task actually belongs to it', () => {
    const core: LibraryTask = { ...LIBRARY[0] };
    expect(libraryCollectionsPresent([core]).map((collection) => collection.id)).toEqual(['core']);
    const withSupplement: LibraryTask = { ...LIBRARY[0], collection: 'supplement-1' };
    expect(libraryCollectionsPresent([core, withSupplement]).map((collection) => collection.id)).toEqual(['core', 'supplement-1']);
    expect(libraryCollectionsPresent([])).toEqual([]);
  });
});
