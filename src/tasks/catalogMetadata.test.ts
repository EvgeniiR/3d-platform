import { describe, expect, it } from 'vitest';
import { LIBRARY, libraryStatementText, type LibraryTask } from './library';
import { KIND_METHODS } from '../solve/methodSupport';
import {
  LIBRARY_COLLECTIONS, LIBRARY_FIGURES, LIBRARY_LEVELS, LIBRARY_METHODS,
  libraryCollection, libraryCollectionLabel, libraryCollectionsPresent,
  libraryFigure, libraryLevel, libraryMethodLabel, libraryMatchesMethod, matchesLibraryFilters,
} from './catalogMetadata';

/**
 * Tasks that advertise one method although their kind has two, each with the reason. A reason that
 * belongs to a whole family of tasks is a rule in the test below instead: a plane given by parallelism,
 * a point built by a construction, a body on chosen points.
 */
const SINGLE_METHOD: Record<string, string> = {
  'supplement1-prism-proof-a1l-abc': 'the school criterion finds no line of the plane ABC that the figure and the givens make parallel to A₁L: L is a point on B₁C₁ that no property of the prism ties to the base, so only the coordinate proof solves it',
  'supplement1-cube-construct-projection-centre': 'the centre lies inside the cube, so the auxiliary plane through it meets the first face in a single known point with no direction of the trace, and the trace method has nothing to continue from',
};

describe('school catalogue filters', () => {
  // One test per figure: the sweep is figures x methods x levels x kinds x the whole library, and the
  // library is long enough that a single test for all of them nears the time limit.
  const kinds = [...new Set(LIBRARY.map((task) => task.kind))];
  for (const figure of LIBRARY_FIGURES) {
    it(`intersects every method, level, and task kind for the figure «${figure.label}» without changing the collection`, () => {
      const originalIds = LIBRARY.map((task) => task.id);
      for (const method of LIBRARY_METHODS) for (const level of LIBRARY_LEVELS) for (const kind of kinds) {
        const result = LIBRARY.filter((task) => matchesLibraryFilters(task, { figure: figure.id, method: method.id, level: level.id, kind }));
        for (const task of LIBRARY) {
          const expected = libraryFigure(task) === figure.id && libraryMatchesMethod(task, method.id) && libraryLevel(task) === level.id && task.kind === kind;
          expect(result.includes(task)).toBe(expected);
        }
      }
      expect(LIBRARY.map((task) => task.id)).toEqual(originalIds);
    }, 30000);
  }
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
      // A kind that only one method can answer (the mutual position of lines) advertises just that one.
      // A task can advertise fewer methods than its kind could ever have when the geometry decides it: the
      // plane-and-segment questions have the trace method only where the segment lies on an edge and every
      // trace can be drawn, a ratio over points built by a construction (a projection, a meeting of lines)
      // has no school proof the geometric method could give, and a plane given by parallelism is never argued
      // by the geometric method and the trace method refuses where no face holds two of its points. Such a
      // task advertises what solves it; where the plane is given by parallelism that includes the coordinate one.
      const byParallelism = Object.values(task.slots).some((value) => !Array.isArray(value));
      const byConfiguration = task.kind === 'segment-plane-ratio' || task.kind === 'segment-plane-length'
        || (task.extras ?? []).some((extra) => extra.def.kind === 'cross-plane' || extra.def.kind === 'cross-lines');
      // The volume, surface and kind of a polyhedron on chosen points are read from its vertices' coordinates only.
      const onPolyhedronObject = (task.polyhedra ?? []).length > 0 && Object.values(task.slots).some((value) => Array.isArray(value) && value.some((name) => /^polyhedron-\d+$/.test(name)));
      if (byParallelism) expect(task.methods).toContain('coordinate');
      expect(task.methods?.length).toBeGreaterThanOrEqual(byConfiguration || byParallelism || onPolyhedronObject || SINGLE_METHOD[task.id] !== undefined ? 1 : Math.min(2, KIND_METHODS[task.kind].length));
      expect(task.expected).toBeTruthy();
      expect(task.oracleReason).toBeTruthy();
      expect(task.focus).toBeTruthy();
      expect(libraryStatementText(task)).not.toMatch(/[{}]|undefined|NaN/);
    }
  });
  it('includes genuinely different constructions instead of scale-only duplicates', () => {
    const authored = LIBRARY.filter((task) => task.sourceFamily === 'platform-school');
    const structures = authored.map((task) => JSON.stringify([task.template.id, task.template.params.n ?? null, task.kind, task.slots, task.extras ?? [], task.polyhedra ?? []]));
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
