import { describe, expect, it } from 'vitest';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { inputIdentity } from '../bench/comparisonExport';
import type { SolutionMethod } from '../types';
import { EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import { stableKey } from './identity';

// The declared development denominator, not the successful native profile calibrations.
const rows = [
  {
    task: 'school-box-diagonal-section',
    method: 'synthetic',
    input: '12999510789023ba',
    kind: 'section',
    template: 'box',
    slots: { plane: ['A', 'C', 'A1'] },
    extras: [],
  },
  {
    task: 'school-prism6-short-diagonal-section',
    method: 'synthetic',
    input: 'f2c2849ccb2672f0',
    kind: 'section',
    template: 'prism',
    slots: { plane: ['A', 'C', 'A1'] },
    extras: [],
  },
  {
    task: 'cube-section-hexagon',
    method: 'synthetic',
    input: '4b6b9b8913b2a9d5',
    kind: 'section',
    template: 'cube',
    slots: { plane: ['M', 'N', 'K'] },
    extras: ['M', 'N', 'K'],
  },
  {
    task: 'cube-midpoint-angle',
    method: 'synthetic',
    input: 'f575d9921f6a9fe6',
    kind: 'angle-lines',
    template: 'cube',
    slots: { l1: ['A', 'M'], l2: ['B', 'B1'] },
    extras: ['M'],
  },
  {
    task: 'cube-distance-point-plane',
    method: 'volume',
    input: '97a6b49229b5af74',
    kind: 'distance-point-plane',
    template: 'cube',
    slots: { point: ['A'], plane: ['B', 'D', 'C1'] },
    extras: [],
  },
  {
    task: 'cube-distance-skew',
    method: 'synthetic',
    input: '19eaee1d1e28f10d',
    kind: 'distance-skew-lines',
    template: 'cube',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
    extras: [],
  },
] as const satisfies readonly {
  task: string;
  method: SolutionMethod;
  input: string;
  kind: string;
  template: string;
  slots: Readonly<Record<string, readonly string[]>>;
  extras: readonly string[];
}[];

describe('original development inputs for the finite episode admission census', () => {
  it.each(rows)('retains the authored $task / $method request', (row) => {
    const task = findLibraryTask(row.task);
    expect(task).toBeDefined();
    if (!task) throw Error(`Missing original development task: ${row.task}`);
    const authored = stableKey(task);
    expect(inputIdentity(task)).toBe(row.input);
    expect(task.kind).toBe(row.kind);
    expect(task.template.id).toBe(row.template);
    expect(task.slots).toEqual(row.slots);
    expect(task.extras?.map(({ name }) => name) ?? []).toEqual(row.extras);
    expect(task.methods).toContain(row.method);

    const result = loadLibraryTask(task);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.loaded.slots).toEqual(row.slots);
    expect(result.loaded.route).toBeUndefined();
    expect(result.loaded.method).toBe(task.method);
    for (const extra of task.extras ?? [])
      expect(result.loaded.scene.points.find(({ name }) => name === extra.name)?.def).toEqual(extra.def);
    expect(stableKey(task)).toBe(authored);
  });

  it('keeps the six selected methods distinct from library defaults and profile calibrations', () => {
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map(({ task, method }) => `${task}/${method}`)).size).toBe(6);
    expect(findLibraryTask('cube-section-hexagon')?.method).toBe('traces');
    expect(rows.find(({ task }) => task === 'cube-section-hexagon')?.method).toBe('synthetic');
    expect(findLibraryTask('cube-distance-point-plane')?.method).toBe('synthetic');
    expect(rows.find(({ task }) => task === 'cube-distance-point-plane')?.method).toBe('volume');
    expect(EXPLANATION_PROFILE_SPEC.compositions).toEqual(['box-pythagoras', 'six-edge-tetrahedron-perpendicular-distance']);
    expect(EXPLANATION_PROFILE_SPEC.totality).toBe('not-claimed');
    // Loading an input proves no certificate admission. Existing external exports are audited
    // separately; a proof hash, printed answer or structural graph cannot stand in for replay.
  });
});
