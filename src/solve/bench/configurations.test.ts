import { describe, expect, it } from 'vitest';
import { CONFIGURATION_DOMAIN, enumerateConfigurations } from './configurations';
import { loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { coverageManifest } from './coverage';

describe('finite independent configuration enumeration', () => {
  it('enumerates the declared product deterministically with unique task identities and recipes', () => {
    const tasks = enumerateConfigurations();
    const cells = CONFIGURATION_DOMAIN.figures.length * CONFIGURATION_DOMAIN.dimensions.length * CONFIGURATION_DOMAIN.ratios.length;
    expect(tasks).toHaveLength(cells * 19);
    expect(new Set(tasks.map((task) => task.id)).size).toBe(tasks.length);
    expect(coverageManifest(tasks)).toEqual(coverageManifest(enumerateConfigurations()));
    expect(new Set(tasks.map((task) => task.kind))).toEqual(
      new Set([
        'section',
        'section-kind',
        'construct-section',
        'segment-ratio',
        'segment-plane-ratio',
        'lines-position',
        'prove-lines-parallel',
        'prove-lines-skew',
        'prove-lines-perpendicular',
        'prove-line-plane-perpendicular',
        'prove-planes-parallel',
        'distance-point-plane',
        'distance-point-line',
        'triangle-area',
        'solid-volume',
        'solid-surface-area',
        'polyhedron-kind',
        'volume-ratio',
      ]),
    );
  });

  it('assembles one native, non-book configuration per figure through the public loader without solving', () => {
    for (const figure of CONFIGURATION_DOMAIN.figures) {
      const task = enumerateConfigurations({ figures: [figure], dimensions: ['alternative'], ratios: [[1, 2]] })[0];
      const loaded = loadLibraryTask(task);
      expect(loaded, figure).toMatchObject({ ok: true });
      if (!loaded.ok) continue;
      const input = taskSolveInput({
        scene: loaded.loaded.scene,
        taskKind: task.kind,
        slots: loaded.loaded.slots,
        scale: { kind: 'plain' },
        statement: { mode: 'plain', text: '', edited: false },
      });
      expect(input, figure).not.toBeNull();
      expect(input?.polyhedra).toHaveLength(2);
    }
  });

  it('loads every enumerated configuration of every task kind, so a recipe never reaches the sweep as a load error', () => {
    for (const task of enumerateConfigurations({ ratios: [[1, 2]], dimensions: ['baseline'] }))
      expect(loadLibraryTask(task), task.id).toMatchObject({ ok: true });
  });

  it('rejects empty, repeated or undeclared domain selections rather than silently shrinking a sweep', () => {
    for (const selection of [
      { figures: [] },
      { figures: ['sphere'] },
      { figures: ['cube', 'cube'] },
      { ratios: [[1, 3]] },
      {
        ratios: [
          [1, 2],
          [1, 2],
        ],
      },
    ])
      expect(() => enumerateConfigurations(selection as Parameters<typeof enumerateConfigurations>[0])).toThrow();
  });
});
