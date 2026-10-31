import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

/**
 * A step names the points of the steps it depends on. A point introduced by a step that comes earlier in the print order
 * but is no ancestor of the later step is not available to it; listing it as used made the renderer reject a checked
 * support, and the search then published and discarded such supports (cube-line-plane spent 7 s of its first proof on them).
 */
describe('semantic publication offers a step only the points of its ancestors', () => {
  it.each(['cube-line-plane', 'school-pyramid8-volume', 'school-prism3-oblique-plane-distance'])(
    '%s is presented without a renderer rejection for a point introduced outside its ancestry',
    (id) => {
      const task = LIBRARY.find((entry) => entry.id === id)!;
      const loaded = loadLibraryTask(task);
      if (!loaded.ok) throw Error(loaded.error);
      const { scene, slots, statement } = loaded.loaded;
      const input = taskSolveInput({
        scale: { kind: 'plain' },
        scene,
        taskKind: task.kind,
        slots,
        statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: id } },
      })!;
      const Native = globalThis.Error;
      let rejections = 0;
      class Counting extends Native {
        constructor(message?: string) {
          super(message);
          if (message?.includes('point use lacks an introduction dependency')) rejections++;
        }
      }
      globalThis.Error = Counting as ErrorConstructor;
      try {
        expect(solve(task.kind, { ...input, method: 'synthetic', scale: null }).ok).toBe(true);
      } finally {
        globalThis.Error = Native;
      }
      expect(rejections).toBe(0);
    },
    120_000,
  );
});
