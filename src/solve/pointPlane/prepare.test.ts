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
import { auxiliaryId, planeId, stableKey } from '../claim/identity';
import { preparePointPlane, supportsPointPlane } from './prepare';
import { pointPlaneCarriers, type PointPlaneStrategyId } from './strategies';

const ROWS: readonly [string, PointPlaneStrategyId][] = [
  ['cube-distance-point-plane', 'box-corner'],
  ['prism6-distance-plane', 'prism-hexagon-side'],
  ['school-box-distance-diagonal-plane', 'box-diagonal'],
  ['school-box-distance-intercepts', 'box-intercepts'],
  ['school-prism3-oblique-plane-distance', 'prism-triangle-oblique'],
  ['school-prism3-distance-side-face', 'prism-triangle-side'],
  ['school-pyramid4-centre-face-distance', 'pyramid-square-centre'],
  ['school-pyramid4-far-vertex-face-distance', 'pyramid-square-far'],
  ['school-pyramid4-edge-height-ratio', 'pyramid-square-height-share'],
  ['school-pyramid3-vertex-face-distance', 'pyramid-triangle-vertex'],
  ['school-pyramid6-centre-side-face', 'pyramid-hexagon-centre'],
  ['school-tetrahedron-height', 'tetrahedron-height'],
  ['school-tetrahedron-half-edge-height', 'tetrahedron-half-edge'],
];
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
  const prepared = preparePointPlane(input);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(`${prepared.status}: ${prepared.reason}`);
  const plan =
    prepared.plans.find((plan) => plan.argumentPlan === (input.method === 'volume' ? 'volume' : 'geometry')) ?? prepared.plans[0];
  if (!plan) throw new Error('Fixture requires an eligible argument plan');
  return plan;
}

describe('semantic point-plane preparation', () => {
  it.each(ROWS)('selects %s before any proof search', (id, strategy) => {
    for (const method of ['synthetic', 'volume'] as const) {
      const input = { ...bookInput(id), method };
      if (method === 'volume' && strategy === 'tetrahedron-height') {
        const prepared = preparePointPlane(input);
        expect(prepared).toMatchObject({ status: 'ready', strategy: { id: strategy }, plans: [] });
        continue;
      }
      const prepared = ready(input);
      expect(prepared.strategy.id).toBe(strategy);
      expect(prepared.context).toEqual({ chapter: input.chapter ?? 'perpendicularity', method, allowBeyondSyllabus: false });
      const auxiliaries = Object.entries(prepared.snapshot.points).filter(([, point]) => point.origin === 'auxiliary');
      expect(auxiliaries.length).toBeLessThanOrEqual(3);
      for (const [point, record] of auxiliaries) expect(point).toBe(auxiliaryId(record.definition));
      expect(prepared.roles.target).toBe(input.slots.point[0].id);
      expect(prepared.roles.targetPlane).toBe(planeId(input.slots.plane.map((point) => point.id) as [string, string, string]));
      expect(Object.isFrozen(prepared.snapshot.admission!.scene)).toBe(true);
    }
  });

  it('declares independent arguments without changing the public proof context', () => {
    for (const [id, strategy] of ROWS) {
      const input = bookInput(id);
      const task = preparePointPlane(input);
      if (task.status !== 'ready') throw new Error(task.status);
      const expected =
        strategy === 'tetrahedron-height'
          ? ['geometry']
          : strategy.startsWith('box-') && strategy !== 'box-corner'
            ? ['volume']
            : ['geometry', 'volume'];
      expect([...new Set(task.plans.map((plan) => plan.argumentPlan))].sort()).toEqual([...expected].sort());
      expect(new Set(task.plans.map((plan) => plan.recipe?.id ?? plan.argumentPlan)).size).toBe(task.plans.length);
      expect(Object.isFrozen(task)).toBe(true);
      expect(Object.isFrozen(task.context)).toBe(true);
      expect(Object.isFrozen(task.plans)).toBe(true);
      for (const plan of task.plans) {
        expect(Object.isFrozen(plan)).toBe(true);
        expect(Object.isFrozen(plan.snapshot)).toBe(true);
        expect(plan.context).toBe(task.context);
        expect(plan.context.method).toBe('synthetic');
        expect(Object.values(plan.snapshot.points).filter((point) => point.origin === 'auxiliary').length).toBeLessThanOrEqual(3);
      }
      expect(new Set(task.plans.map((plan) => plan.snapshot)).size).toBe(task.plans.length);
    }
  });

  it('exposes the finite native face supporting the box-diagonal right-triangle area', () => {
    for (const method of ['synthetic', 'volume'] as const) {
      const prepared = ready({ ...bookInput('school-box-distance-diagonal-plane'), method });
      const { base, top } = prepared.strategy;
      expect(prepared.argumentPlan).toBe('volume');
      expect(prepared.context.method).toBe(method);
      expect(prepared.snapshot.planes[planeId([base[3], top![3], top![2]])]).toBeDefined();
      expect(prepared.roles.targetPlane).toBe(planeId([base[0], base[3], top![2]]));
      expect(Object.values(prepared.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
    }
  });

  it('registers the exact lateral-base triangle for the oblique prism volume', () => {
    const prepared = ready({ ...bookInput('school-prism3-oblique-plane-distance'), method: 'volume' });
    const { base, top } = prepared.strategy;
    expect(prepared.snapshot.planes[planeId([base[0], top![0], base[1]])]).toBeDefined();
    expect(prepared.snapshot.planes[planeId([top![0], top![1], base[0]])]).toBeUndefined();
  });

  it('shares the triangular lateral-side midpoint with the centre construction', () => {
    const prepared = ready(bookInput('school-pyramid3-vertex-face-distance'));
    const points = Object.values(prepared.snapshot.points).filter((point) => point.origin === 'auxiliary');
    expect(points).toHaveLength(3);
    expect(points.filter((point) => point.definition.kind === 'midpoint')).toHaveLength(1);
    const centre = points.find((point) => point.definition.kind === 'division')!.definition;
    expect(centre.kind).toBe('division');
    if (centre.kind === 'division') expect(prepared.snapshot.points[centre.b].definition.kind).toBe('midpoint');
  });

  it('preserves written carrier order through all six permutations without changing the strategy', () => {
    for (const [id] of ROWS) {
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
        const prepared = ready({ ...input, slots: { ...input.slots, plane: face }, planeNames: [face] });
        expect(prepared.strategy).toEqual(initial.strategy);
        expect(prepared.roles.targetPlane).toBe(initial.roles.targetPlane);
        expect(planeReference(prepared.snapshot.planes[prepared.roles.targetPlane]).refs).toEqual(face.map((point) => point.id));
      }
    }
  });

  it('covers the finite native rotation and reflection orbits in both origin choices', () => {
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
              let point: string;
              if (n === 6) {
                scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'midpoint', a: cycle[0], b: cycle[3] } }).scene;
                point = 'Q';
              } else point = cycle[2];
              const prepared = ready(assembleSolveInput({ scene, slots: { point: [point], plane: ['S', cycle[0], cycle[1]] } }));
              expect(prepared.strategy.id).toBe(
                n === 3 ? 'pyramid-triangle-vertex' : n === 4 ? 'pyramid-square-far' : 'pyramid-hexagon-centre',
              );
              expect(Object.values(prepared.snapshot.points).filter((record) => record.origin === 'auxiliary').length).toBeLessThanOrEqual(
                3,
              );
            }
        }
  });

  it('rejects explicit unmapped pins, unsupported methods, stale caches and changed sources', () => {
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
    const scene = structuredClone(input.scene!);
    const vertex = scene.points.find((point) => point.id === 'A')!;
    if (vertex.def.kind !== 'coords') throw new Error('Native fixture must be fixed');
    vertex.def.x = '123';
    expect(preparePointPlane({ ...input, scene })).toEqual({ status: 'outside-framework', reason: 'template' });
    expect(supportsPointPlane(input)).toBe(true);
  });

  it('admits selected ancestors only and reserves unrelated coincident authored names', () => {
    const input = bookInput('school-pyramid4-far-vertex-face-distance');
    let scene = addPoint(input.scene!, { name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const prepared = ready(assembleSolveInput({ scene, slots: { point: ['C'], plane: ['S', 'A', 'B'] } }));
    expect(prepared.snapshot.points.O).toBeUndefined();
    expect(prepared.snapshot.points.M).toBeUndefined();
    expect(prepared.snapshot.reservedNames).toEqual(expect.arrayContaining(['O', 'M']));
    expect(Object.values(prepared.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(3);
  });

  it('refuses an inadmissible triangular-base centre and retains the exact coordinate answer', () => {
    const base = templateScene('pyramid', { n: '3', a: '6', h: '4' });
    const scene = addPoint(base, { name: 'Q', role: 'aux', def: { kind: 'face-incenter', refs: ['A', 'B', 'C'] } }).scene;
    const input = assembleSolveInput({ scene, slots: { point: ['Q'], plane: ['S', 'A', 'B'] }, taskKind: 'distance-point-plane' });
    expect(preparePointPlane(input)).toEqual({ status: 'outside-framework', reason: 'configuration' });
    for (const method of ['synthetic', 'volume'] as const) {
      const outcome = solve('distance-point-plane', { ...input, method });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.error).toContain(method === 'synthetic' ? 'перпендикуляр' : 'независим');
    }
    const coordinate = solve('distance-point-plane', { ...input, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    // The centre has base-face distance r = sqrt(3); the lateral altitude
    // is sqrt(4² + r²), giving d = 4r / sqrt(19).
    if (coordinate.ok) expect(coordinate.solution.answerTex).toBe(`d = ${lengthAnswer(exactValue(parseExact('4*sqrt(57)/19')))}`);
  });

  it('reuses reverse authored division definitions in the selected closure', () => {
    let scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'A', t: '1/2' } }).scene;
    const prepared = ready(assembleSolveInput({ scene, slots: { point: ['Q'], plane: ['S', 'A', 'B'] } }));
    expect(prepared.strategy.id).toBe('pyramid-square-centre');
    expect(prepared.snapshot.points.Q.origin).toBe('given');
    expect(Object.values(prepared.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(2);
    const figure = prepared.snapshot.figure!;
    // The construction set has its own semantic identity independent of endpoint spelling.
    const carriers = pointPlaneCarriers(
      prepared.strategy,
      figure,
      scene,
      new Set(['Q', 'A', 'C', 'S', 'B']),
      'Q',
      ['S', 'A', 'B'],
      ['S', 'A', 'B'],
      'geometry',
    );
    expect(stableKey(carriers.auxiliaries)).toBe(
      stableKey(Object.fromEntries(Object.entries(prepared.snapshot.points).filter(([, point]) => point.origin === 'auxiliary'))),
    );
  });

  it('recognizes another native triple of the same base or lateral carrier', () => {
    const height = bookInput('school-pyramid4-edge-height-ratio');
    for (const plane of [
      ['A', 'B', 'D'],
      ['A', 'C', 'D'],
      ['B', 'C', 'D'],
    ]) {
      const prepared = ready({
        ...assembleSolveInput({ scene: height.scene!, slots: { point: [height.slots.point[0].id], plane } }),
        method: 'volume',
      });
      expect(prepared.strategy.id).toBe('pyramid-square-height-share');
      const base = prepared.strategy.base;
      expect(prepared.snapshot.planes[planeId([base[0], base[1], base[2]])]).toBeDefined();
    }
    const lateral = bookInput('prism6-distance-plane');
    for (const plane of [
      ['B', 'C', 'B1'],
      ['B', 'B1', 'C1'],
      ['C', 'B1', 'C1'],
    ]) {
      const prepared = ready({ ...assembleSolveInput({ scene: lateral.scene!, slots: { point: ['A'], plane } }), method: 'volume' });
      expect(prepared.strategy.id).toBe('prism-hexagon-side');
      const { base, top } = prepared.strategy;
      expect(prepared.snapshot.planes[planeId([base[1], base[2], top![2]])]).toBeDefined();
    }
  });

  it('uses an external division for the regular hexagon altitude', () => {
    const prepared = ready(bookInput('prism6-distance-plane'));
    const foot = Object.values(prepared.snapshot.points).find((point) => point.origin === 'auxiliary')!;
    expect(foot.definition.kind).toBe('division');
    if (foot.definition.kind === 'division') expect(stableKey(foot.definition.t)).toBe(stableKey(parseExact('-1/2')));
  });
});
