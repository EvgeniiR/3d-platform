import { withTechniques } from '../planning/techniques/registry';
import { withMetricFamilyGoals } from '../planning/metricFamilyGoals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { preparePointLine } from './prepare';
import { pointLineMetric, withPointLineSchemes } from './goals';

afterEach(() => vi.restoreAllMocks());

function bookInput(id: string): SolveInput {
  const task = findLibraryTask(id)!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return { ...assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots }), method: 'synthetic' };
}
function cubeInput(): SolveInput {
  return assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['A1'], line: ['B', 'C'] } });
}
function ready(input: SolveInput) {
  const result = preparePointLine(input);
  expect(result.status).toBe('ready');
  if (result.status !== 'ready') throw new Error(JSON.stringify(result));
  return result;
}

describe('point-line preparation from the original scene', () => {
  it('admits immutable original book sources independently of plan enumeration', () => {
    for (const id of [
      'cube-distance-point-line',
      'school-box-vertex-base-line',
      'school-box-altitude-space-triangle',
      'school-prism3-upper-point-base-edge',
      'school-prism3-point-face-diagonal',
      'school-prism6-triangle-altitude',
      'school-pyramid4-apothem-distance',
    ]) {
      const task = ready(bookInput(id));
      expect(Object.isFrozen(task)).toBe(true);
      expect(Object.isFrozen(task.capability)).toBe(true);
      expect(Object.isFrozen(task.context)).toBe(true);
      expect(task.context.method).toBe('synthetic');
      expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
      expect(Object.isFrozen(task.source)).toBe(true);
      expect(task.ordinary.source).toBe(task.source);
      expect(task.ordinary.context).toBe(task.context);
      expect(task.ordinary.owner).toBe('ordinary.point-line.v1');
      expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
    }
  });

  it('admits authored signed and endpoint shares with their semantic IDs and reverses the target carrier canonically', () => {
    for (const t of ['-2', '0', '1/3', '1', '5/2']) {
      let scene = templateScene('cube', { a: '3/2' });
      scene = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } }).scene;
      const input = assembleSolveInput({ scene, slots: { point: ['P'], line: ['A', 'B'] } });
      const task = ready(input);
      const reverse = ready({ ...input, slots: { ...input.slots, line: [...input.slots.line].reverse() } });
      expect(reverse.question).toEqual(task.question);
      expect(reverse.capability).toEqual(task.capability);
      expect(task.question.point).toBe('P');
      expect(task.source.points.P.origin).toBe('given');
      expect(task.capability.closureKinds).toContain('division');
    }
  });

  it('keeps malformed fields and geometry separate from source, method and route scope', () => {
    const input = cubeInput();
    expect(preparePointLine({ ...input, slots: { ...input.slots, point: [] } })).toEqual({ status: 'invalid-input', reason: 'fields' });
    expect(preparePointLine({ ...input, unresolved: { point: 'missing' } })).toEqual({ status: 'invalid-input', reason: 'fields' });
    expect(preparePointLine({ ...input, slots: { ...input.slots, line: [input.slots.line[0], input.slots.line[0]] } })).toEqual({
      status: 'invalid-input',
      reason: 'geometry',
    });
    expect(preparePointLine({ ...input, method: 'volume' })).toEqual({ status: 'outside-framework', reason: 'method' });
    expect(preparePointLine({ ...input, method: 'coordinate' })).toEqual({ status: 'outside-framework', reason: 'method' });
    expect(preparePointLine({ ...input, route: { kind: 'traces', sections: [] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
    expect(preparePointLine({ ...input, scene: undefined })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    const moved = structuredClone(input.scene!);
    const vertex = moved.points.find((point) => point.id === 'A')!;
    if (vertex.def.kind !== 'coords') throw new Error('Expected a native coordinate definition');
    vertex.def.x = '999';
    expect(preparePointLine({ ...input, scene: moved })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
  });

  it('rejects forged selected positions and broken definitions before capability selection', () => {
    const input = cubeInput();
    expect(
      preparePointLine({
        ...input,
        slots: { ...input.slots, point: [{ ...input.slots.point[0], position: input.slots.line[0].position }] },
      }),
    ).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
    const scene = addPoint(input.scene!, { name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const selected = assembleSolveInput({ scene, slots: { point: ['P'], line: ['B', 'C'] } });
    scene.points.find((point) => point.id === 'P')!.def = { kind: 'midpoint', a: 'P', b: 'B' };
    expect(preparePointLine({ ...selected, scene })).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('admits supported authored feet and refuses invalid definitions', () => {
    const input = cubeInput();
    const scene = addPoint(input.scene!, { name: 'P', role: 'aux', def: { kind: 'foot-line', point: 'A1', a: 'B', b: 'C' } }).scene;
    const selected = assembleSolveInput({ scene, slots: { point: ['P'], line: ['A', 'D'] } });
    expect(ready(selected).source.points.P.definition.kind).toBe('foot-line');
    scene.points.find((point) => point.id === 'P')!.def = { kind: 'foot-line', point: 'A1', a: 'B', b: 'B' };
    expect(preparePointLine({ ...selected, scene })).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('admits only the requested closure while reserving all authored names and isolating scene mutation', () => {
    const input = cubeInput();
    const scene = addPoint(input.scene!, { name: 'H', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D' } }).scene;
    const task = ready({ ...input, scene });
    expect(task.source.points.H).toBeUndefined();
    expect(task.source.reservedNames).toContain('H');
    scene.points.find((point) => point.id === 'A1')!.name = 'Changed after preparation';
    expect(task.source.points.A1.name).toBe('A1');
  });

  it('keeps technique proposals from authorizing source eligibility or method policy', () => {
    const unavailable = {
      ...pointLineMetric,
      *roles() {
        throw Error('No legacy role planner');
      },
    };
    const admitted = withTechniques([], () =>
      withMetricFamilyGoals(false, () => withPointLineSchemes([unavailable], () => ready(cubeInput()))),
    );
    expect(FIGURE_AUTHORITY.validate(admitted.source)).toBe(true);
    const wrongMethod = { ...pointLineMetric, argument: 'volume' as const };
    const independent = withTechniques([], () =>
      withMetricFamilyGoals(false, () => withPointLineSchemes([wrongMethod], () => ready(cubeInput()))),
    );
    expect(independent.ordinary).toEqual(admitted.ordinary);
  });
});
