/**
 * The taskbook preview's drawing input, swept over the whole catalogue rather than one
 * hand-picked task — the same reason the solver sweep exists (`libraryCorpus.testSupport.ts`).
 */
import { describe, expect, it } from 'vitest';
import { project } from '../geometry/project';
import { radFromInt } from '../math/rad';
import { v3, V3_ZERO } from '../math/vec3';
import { LIBRARY, loadLibraryTask } from './library';
import { libraryProjectionInput } from './libraryFigure';

const DIRECTION = v3(radFromInt(-4), radFromInt(-5), radFromInt(-2));

describe('a taskbook entry\'s drawing input', () => {
  it('draws something, with no warning and no section, for every catalogue task', () => {
    for (const task of LIBRARY) {
      const loaded = loadLibraryTask(task);
      expect(loaded.ok, task.id).toBe(true);
      if (!loaded.ok) continue;
      const input = libraryProjectionInput(loaded.loaded.scene);
      // A preview must not disclose an answer: `loadLibraryTask` never adds a section, and
      // this input must not invent one either.
      expect(input.sections, task.id).toEqual([]);
      const projection = project(input, { kind: 'direction', direction: DIRECTION, through: V3_ZERO });
      expect(projection.warning, task.id).toBeNull();
      expect(projection.edges.length + projection.bodies.length, task.id).toBeGreaterThan(0);
    }
  });
});
