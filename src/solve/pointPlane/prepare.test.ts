import { FIGURE_AUTHORITY, selectedDefinitionClosure } from '../rules/figureSources';
import { figureDefinitionArena } from '../rules/figureDefinitionArena';
import { planeReference } from '../claim/planes';
import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { exactValue, lengthAnswer } from '../../math/format';
import { addPoint } from '../../model/sceneObjects';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { templateScene } from '../../test/scenes';
import type { SolveInput } from '../types';
import { planeId } from '../claim/identity';
import { pointPlaneRules } from '../rules/pointPlaneRegistry';
import { pointPlaneArgument } from './argument';
import { preparePointPlane, supportsPointPlane } from './prepare';

const ROWS = [
  'cube-distance-point-plane',
  'prism6-distance-plane',
  'school-box-distance-diagonal-plane',
  'school-box-distance-intercepts',
  'school-prism3-oblique-plane-distance',
  'school-prism3-distance-side-face',
  'school-pyramid4-centre-face-distance',
  'school-pyramid4-far-vertex-face-distance',
  'school-pyramid4-edge-height-ratio',
  'school-pyramid3-vertex-face-distance',
  'school-pyramid6-centre-side-face',
  'school-tetrahedron-height',
  'school-tetrahedron-half-edge-height',
] as const;
function bookInput(id: string): SolveInput {
  const task = findLibraryTask(id)!;
  const result = loadLibraryTask(task);
  if (!result.ok) throw new Error(result.error);
  return {
    ...assembleSolveInput({
      scene: result.loaded.scene,
      slots: result.loaded.slots,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: result.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method: 'synthetic',
  };
}
function ready(input: SolveInput) {
  const task = preparePointPlane(input);
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw new Error(`${task.status}: ${task.reason}`);
  return task;
}

describe('semantic point-plane source preparation', () => {
  it.each(ROWS)('admits the original source for %s before theorem or construction search', (id) => {
    for (const method of ['synthetic', 'volume'] as const) {
      const input = { ...bookInput(id), method },
        task = ready(input);
      expect(task.context).toEqual({ chapter: input.chapter ?? 'perpendicularity', method, allowBeyondSyllabus: false });
      expect(task.ordinary.owner).toBe('ordinary.point-plane.v1');
      expect(task.ordinary.source).toBe(task.source);
      expect(task.ordinary.context).toBe(task.context);
      expect(task.question.point).toBe(input.slots.point[0].id);
      expect(task.question.plane).toBe(planeId(input.slots.plane.map((point) => point.id) as [string, string, string]));
      expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
      expect(Object.isFrozen(task.source.admission!.scene)).toBe(true);
      expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
      expect(Object.isFrozen(task)).toBe(true);
      expect(Object.isFrozen(task.context)).toBe(true);
    }
  });
  it.each(['synthetic', 'volume'] as const)('uses the ordinary %s registry for a midpoint of a hexagonal base diagonal', (method) => {
    const task = ready({ ...bookInput('school-pyramid6-centre-side-face'), method });
    expect(pointPlaneArgument(task).rules).toBe(pointPlaneRules(method));
  });
  it('preserves selected definition ancestry and a separately eligible immutable definition arena', () => {
    const input = bookInput('school-pyramid4-far-vertex-face-distance');
    let scene = addPoint(input.scene!, { name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const task = ready(assembleSolveInput({ scene, slots: { point: ['C'], plane: ['S', 'A', 'B'] } }));
    const selected = selectedDefinitionClosure(scene, task.selected)!;
    expect(task.source.points.O).toBeUndefined();
    expect(task.source.points.M).toBeUndefined();
    expect(task.source.reservedNames).toEqual(expect.arrayContaining(['O', 'M']));
    expect(figureDefinitionArena(task.source).entries.M).toBeDefined();
    expect(selected.has('M')).toBe(false);
    expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
  });
  it('preserves written carrier order through every permutation without changing the mathematical target', () => {
    for (const id of ROWS) {
      const input = bookInput(id),
        initial = ready(input);
      for (const order of [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ]) {
        const face = order.map((i) => input.slots.plane[i]);
        const task = ready({ ...input, slots: { ...input.slots, plane: face }, planeNames: [face] });
        expect(task.question).toEqual(initial.question);
        expect(planeReference(task.source.planes[task.question.plane]).refs).toEqual(face.map((point) => point.id));
      }
    }
  });
  it('admits native rotations, reflections and exact unequal dimensions independently of native recipes', () => {
    for (const origin of ['center', 'vertex'])
      for (const [a, h] of [
        ['1/3', '7'],
        ['6', '6'],
        ['9', '1/4'],
      ])
        for (const n of [3, 4, 6]) {
          const base = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n);
          for (let start = 0; start < n; start++)
            for (const direction of [1, -1]) {
              const cycle = base.map((_, i) => base[(start + direction * i + n) % n]);
              let scene = templateScene('pyramid', { n: String(n), a, h, origin });
              let point = cycle[2];
              if (n === 6) {
                scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'midpoint', a: cycle[0], b: cycle[3] } }).scene;
                point = 'Q';
              }
              const task = ready(assembleSolveInput({ scene, slots: { point: [point], plane: ['S', cycle[0], cycle[1]] } }));
              expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
            }
        }
  });
  it('rejects unmapped pins, unsupported methods, stale positions and changed original sources', () => {
    const input = bookInput('school-pyramid4-far-vertex-face-distance');
    expect(preparePointPlane({ ...input, route: { kind: 'plane', points: ['S', 'A', 'B'] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
    expect(preparePointPlane({ ...input, method: 'coordinate' })).toEqual({ status: 'outside-framework', reason: 'method' });
    const wrong = { ...input.slots.point[0], position: input.slots.plane[0].position };
    expect(preparePointPlane({ ...input, slots: { ...input.slots, point: [wrong] } })).toEqual({
      status: 'invalid-input',
      reason: 'point-mismatch',
    });
    const scene = structuredClone(input.scene!),
      vertex = scene.points.find((point) => point.id === 'A')!;
    if (vertex.def.kind !== 'coords') throw Error('Native fixture must be fixed');
    vertex.def.x = '123';
    expect(preparePointPlane({ ...input, scene })).toEqual({ status: 'outside-framework', reason: 'template' });
    expect(supportsPointPlane(input)).toBe(true);
  });
  it('admits reverse authored divisions without constructing replacement point identities', () => {
    let scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'A', t: '1/2' } }).scene;
    const task = ready(assembleSolveInput({ scene, slots: { point: ['Q'], plane: ['S', 'A', 'B'] } }));
    expect(task.source.points.Q).toMatchObject({ origin: 'given', definition: { kind: 'division', a: 'C', b: 'A', t: parseExact('1/2') } });
    expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
  });
  it('keeps specialized exact coordinate answers independent of synthetic source admission', () => {
    const base = templateScene('pyramid', { n: '3', a: '6', h: '4' });
    const scene = addPoint(base, { name: 'Q', role: 'aux', def: { kind: 'face-incenter', refs: ['A', 'B', 'C'] } }).scene;
    const input = assembleSolveInput({ scene, slots: { point: ['Q'], plane: ['S', 'A', 'B'] }, taskKind: 'distance-point-plane' });
    const coordinate = solve('distance-point-plane', { ...input, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    if (coordinate.ok) expect(coordinate.solution.answerTex).toBe(`d = ${lengthAnswer(exactValue(parseExact('4*sqrt(57)/19')))}`);
  });
});
