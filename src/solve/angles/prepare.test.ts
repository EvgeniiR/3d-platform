import { describe, expect, it } from 'vitest';
import { radFromInt } from '../../math/rad';
import { vAdd, v3 } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { SolveInput } from '../types';
import { FIGURE_AUTHORITY, checkedFigureSource } from '../rules/figureSources';
import { figureVertices } from '../claim/sectionTruth';
import { templateScene } from '../../test/scenes';
import { stableKey } from '../claim/identity';
import { prepareAngle, prepareAngleSource } from './prepare';
import type { AngleKind } from './types';

function book(id: string): { kind: AngleKind; input: SolveInput } {
  const task = findLibraryTask(id)!;
  const result = loadLibraryTask(task);
  if (!result.ok) throw Error(result.error);
  const input = assembleSolveInput({
    ...result.loaded,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: result.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
  return { kind: task.kind as AngleKind, input: { ...input, method: 'synthetic' } };
}

describe('angle preparation admission boundary', () => {
  it('keeps authenticated source admission independent of theorem discovery', () => {
    const input = {
      ...assembleSolveInput({
        scene: templateScene('pyramid', { n: '4', a: '6', h: '4' }),
        taskKind: 'angle-planes',
        slots: { plane1: ['S', 'A', 'B'], plane2: ['A', 'B', 'C'] },
      }),
      method: 'synthetic' as const,
    };
    const source = prepareAngleSource('angle-planes', input);
    if (source.status !== 'ready') throw Error(source.reason);
    const prepared = prepareAngle('angle-planes', input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const snapshot = prepared.incremental!.source;
    expect(snapshot.admission?.lifecycle).toBe('definition-arena-v1');
    expect(stableKey(snapshot.admission)).toBe(stableKey(source.base.admission));
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    for (const [point, record] of Object.entries(source.base.points)) expect(snapshot.points[point]).toEqual(record);
  });
  it.each(['cube-midpoint-angle', 'school-box-diagonal-base', 'cube-planes-angle', 'school-octahedron-obtuse-dihedral'])(
    'prepares %s from immutable original source and keeps target plane spelling',
    (id) => {
      const { kind, input } = book(id);
      const before = structuredClone(input.scene);
      const prepared = prepareAngle(kind, input);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      expect(prepared.context).toEqual({ chapter: input.chapter, method: 'synthetic', allowBeyondSyllabus: false });
      expect(prepared.incremental?.source).toBeDefined();
      expect(Object.isFrozen(prepared)).toBe(true);
      for (const snapshot of [prepared.incremental!.source]) {
        expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
        expect(snapshot.admission!.scene).toEqual(before);
        expect(Object.isFrozen(snapshot.admission!.scene)).toBe(true);
        for (const field of ['plane', 'plane1', 'plane2']) {
          if (!input.slots[field]) continue;
          const points = input.slots[field].map((point) => point.id);
          expect(Object.values(snapshot.planes).some((plane) => 'triple' in plane && plane.displayOrder?.join() === points.join())).toBe(
            true,
          );
        }
      }
      expect(input.scene).toEqual(before);
    },
  );
  it('rejects absent source, mismatched selected positions and an unmapped route before search', () => {
    const { kind, input } = book('cube-midpoint-angle');
    expect(prepareAngle(kind, { ...input, scene: undefined })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    const corrupted = structuredClone(input.scene!);
    const native = corrupted.points.find((point) => point.id === input.slots.l1[0].id)!;
    if (native.def.kind !== 'coords') throw Error('Expected native source point');
    native.def.x = '100';
    expect(prepareAngle(kind, { ...input, scene: corrupted })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    const selected = input.slots.l1[0];
    expect(
      prepareAngle(kind, {
        ...input,
        slots: {
          ...input.slots,
          l1: [{ ...selected, position: vAdd(selected.position, v3(radFromInt(1), radFromInt(0), radFromInt(0))) }, input.slots.l1[1]],
        },
      }),
    ).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
    expect(prepareAngle(kind, { ...input, route: { kind: 'traces', sections: [] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
  });
  it('keeps nontriple plane forms outside capability before checking their reduced point field', () => {
    const { kind, input } = book('school-box-diagonal-base');
    expect(
      prepareAngle(kind, {
        ...input,
        planes: { plane: 'unsupported plane form' },
        slots: { ...input.slots, plane: input.slots.plane.slice(0, 1) },
      }),
    ).toEqual({ status: 'outside-framework', reason: 'plane-form' });
  });
  it('refuses a selected coordinate-authored auxiliary even when its position is correct', () => {
    const { kind, input } = book('cube-midpoint-angle');
    const scene = structuredClone(input.scene!);
    const selected = input.slots.l1[1];
    const point = scene.points.find((point) => point.id === selected.id)!;
    point.def = { kind: 'coords', x: '4', y: '4', z: '2' };
    expect(prepareAngle(kind, { ...input, scene })).toEqual({ status: 'outside-framework', reason: 'closure' });
  });
});

it.each([
  ['parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'A' }],
  ['general-prism', { a: '5', b: '10', angle: '60', h: '4', foot: 'A' }],
  ['parallelogram-pyramid', { a: '6', b: '4', angle: '60', h: '6', foot: 'center' }],
  ['general-tetrahedron', { a: '6', b: '4', angle: '90', h: '9', foot: 'A' }],
] as const)('admits %s angle data through the same checked figure provider', (template, params) => {
  const scene = templateScene(template, params);
  const source = checkedFigureSource(scene);
  if (!source) throw Error('Missing authenticated general source');
  const vertices = figureVertices(source);
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: vertices.slice(0, 2), l2: vertices.slice(1, 3) } }),
    method: 'synthetic' as const,
  };
  const prepared = prepareAngle('angle-lines', input);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(FIGURE_AUTHORITY.validate(prepared.incremental!.source)).toBe(true);
  expect(prepared.incremental!.source.figure?.kind).toBe(source.kind);
});
