import { describe, expect, it } from 'vitest';
import { radEq } from '../math/rad';
import { parseExact } from '../math/parse';
import { v3int, vEq, vLenSq, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { addPoint, updateBody, withBody, withSegment, withoutBody, withoutPoint } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { multiObjectActions } from './multiObjectActions';
import { acceptsOperand } from './objectActions';
import { canonicalDocument, parseDocument } from './persist';
import type { SceneObjectSelection } from './selection';
import { constructSphereIntersections } from './sphereIntersections';
import { createInitialState, reducer, toDocumentState } from './store';

function prepare(x1 = '-8', x2 = '8', y = '0') {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: '5' });
  let scene = state.scene;
  for (const [name, x] of [
    ['P', x1],
    ['Q', x2],
  ]) {
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z: '0' } }).scene;
  }
  scene = withSegment(scene, new Set(), 'P', 'Q');
  return { ...state, scene };
}

const intersection = { type: 'intersect-sphere', id: 'body-1', a: 'P', b: 'Q' } as const;

function points(state: ReturnType<typeof prepare>) {
  return state.scene.points.filter((point) => point.def.kind === 'cross-sphere');
}

describe('authored line–sphere intersections', () => {
  it('offers the same construction from either operand and filters the sphere request', () => {
    const prepared = prepare();
    const state = {
      ...prepared,
      scene: withBody(prepared.scene, { kind: 'cone', base: 'P', apex: 'Q', radius: { kind: 'expr', value: '1' } }),
    };
    const sphere = { kind: 'body', id: 'body-1' } as const;
    const cone = { kind: 'body', id: 'body-2' } as const;
    const line: SceneObjectSelection = { kind: 'segment', id: state.scene.segments[0].id, pointIds: ['P', 'Q'] };
    const action = (...selections: SceneObjectSelection[]) =>
      multiObjectActions({ state, faces: [] }, selections).find((item) => item.id === 'intersect-sphere');

    const request = action(line)?.effect;
    expect(request?.kind).toBe('collect');
    if (request?.kind !== 'collect') throw new Error('Expected a sphere request');
    expect(acceptsOperand(request.request, sphere)).toBe(true);
    expect(acceptsOperand(request.request, cone)).toBe(false);
    expect(action(sphere)?.effect.kind).toBe('collect');
    expect(action(cone)).toBeUndefined();
    expect(action(line, sphere)?.effect).toEqual({ kind: 'dispatch', actions: [intersection] });
    expect(action(sphere, line)).toEqual(action(line, sphere));
  });

  it('creates a diameter in one undo step, with stable definitions when repeated or resized', () => {
    const state = prepare();
    const next = reducer(state, intersection);
    const [first, second] = points(next);
    expect([first.def, second.def]).toEqual([
      { kind: 'cross-sphere', bodyId: 'body-1', a: 'P', b: 'Q', branch: 'first' },
      { kind: 'cross-sphere', bodyId: 'body-1', a: 'P', b: 'Q', branch: 'second' },
    ]);
    expect(reducer(next, { ...intersection, a: 'Q', b: 'P' }).scene).toBe(next.scene);
    expect(reducer(next, { type: 'undo' }).scene).toEqual(state.scene);
    for (const radius of [2, 4, 5, 7, 11]) {
      const resized = reducer(next, { type: 'set-template-param', key: 'r', value: String(radius) });
      expect(points(resized)).toEqual([first, second]);
      const resolved = resolveScene(resized.scene);
      const a = resolved.byId.get(first.id)!.position!;
      const b = resolved.byId.get(second.id)!.position!;
      expect(vEq(a, v3int(-radius, 0, 0))).toBe(true);
      expect(vEq(b, v3int(radius, 0, 0))).toBe(true);
      expect(radEq(vLenSq(vSub(b, a)), parseExact(String(4 * radius * radius)))).toBe(true);
    }
  });

  it('keeps each branch on the line when its endpoints move and reverse direction', () => {
    const start = reducer(prepare(), intersection);
    let state = start;
    for (const [id, x] of [
      ['P', '8'],
      ['Q', '-8'],
    ]) {
      state = reducer(state, { type: 'set-point-coord', id, axis: 'y', value: '3' });
      state = reducer(state, { type: 'set-point-coord', id, axis: 'x', value: x });
    }
    const [first, second] = points(state);
    expect(points(state)).toEqual(points(start));
    const resolved = resolveScene(state.scene);
    expect(vEq(resolved.byId.get(first.id)!.position!, v3int(4, 3, 0))).toBe(true);
    expect(vEq(resolved.byId.get(second.id)!.position!, v3int(-4, 3, 0))).toBe(true);
  });

  it('keeps the absent branch unavailable at tangency and restores it when the secant returns', () => {
    const state = prepare('-8', '8', '4');
    const next = reducer(state, intersection);
    const [first, second] = points(next);
    const tangent = reducer(next, { type: 'set-template-param', key: 'r', value: '4' });
    let resolved = resolveScene(tangent.scene);
    expect(vEq(resolved.byId.get(first.id)!.position!, v3int(0, 4, 0))).toBe(true);
    expect(resolved.byId.get(second.id)).toMatchObject({ position: null, error: 'Второй точки пересечения прямой со сферой нет' });
    expect(points(tangent)).toHaveLength(2);
    const miss = reducer(tangent, { type: 'set-template-param', key: 'r', value: '3' });
    resolved = resolveScene(miss.scene);
    expect(resolved.byId.get(first.id)).toMatchObject({ position: null, error: 'Прямая не пересекает сферу' });
    expect(resolved.byId.get(second.id)).toMatchObject({ position: null, error: 'Прямая не пересекает сферу' });
    const restored = reducer(miss, { type: 'set-template-param', key: 'r', value: '5' });
    expect(resolveScene(restored.scene).errors).toEqual([]);

    const atTangent = reducer(prepare('-8', '8', '5'), intersection);
    expect(points(atTangent)).toHaveLength(1);
    expect(atTangent.message?.text).toContain('Точка касания');
    const outside = prepare('-8', '8', '6');
    const result = reducer(outside, intersection);
    expect(result.scene).toBe(outside.scene);
    expect(result.message?.text).toBe('Прямая не пересекает сферу');
  });

  it('updates an authored sphere radius and cascades deletion of either dependency', () => {
    const state = prepare();
    const fresh = withBody(state.scene, { kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '6' } });
    const custom = constructSphereIntersections(fresh, 'body-2', 'P', 'Q');
    if (!custom.ok) throw new Error(custom.reason);
    const updated = updateBody(custom.scene, 'body-2', { radius: { kind: 'expr', value: '7' } });
    const [left, right] = custom.pointIds;
    const resolved = resolveScene(updated);
    expect(vEq(resolved.byId.get(left)!.position!, v3int(-7, 0, 0))).toBe(true);
    expect(vEq(resolved.byId.get(right)!.position!, v3int(7, 0, 0))).toBe(true);
    const dependent = addPoint(updated, { name: 'T', role: 'aux', def: { kind: 'midpoint', a: left, b: 'Q' } });
    for (const after of [withoutBody(dependent.scene, 'body-2'), withoutPoint(dependent.scene, 'P')]) {
      expect(after.points.some((point) => [left, right, dependent.id].includes(point.id))).toBe(false);
    }
    const cyclic = updateBody(custom.scene, 'body-2', { radius: { kind: 'to-point', from: 'O', to: left } });
    const failed = resolveScene(cyclic);
    expect(failed.byId.get(left)).toMatchObject({ position: null });
    expect(failed.byId.get(right)).toMatchObject({ position: null });
    expect(failed.errors.every(({ message }) => !/stack|recursion/i.test(message))).toBe(true);
  });

  it('reuses a line endpoint that defines the radius from the centre', () => {
    const { scene } = prepare('-5', '8');
    const sphere = updateBody(scene, 'body-1', { radius: { kind: 'to-point', from: 'O', to: 'P' } });
    const plan = constructSphereIntersections(sphere, 'body-1', 'P', 'Q');
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan.pointIds).toHaveLength(2);
    expect(plan.pointIds[0]).toBe('P');
    expect(plan.scene.points.length).toBe(sphere.points.length + 1);
  });

  it('keeps unrelated coincidences from creating a partial construction', () => {
    const state = prepare();
    const scene = addPoint(state.scene, { name: 'T', role: 'aux', def: { kind: 'coords', x: '5', y: '0', z: '0' } }).scene;
    const result = reducer({ ...state, scene }, intersection);
    expect(result.scene).toBe(scene);
    expect(result.message?.text).toContain('T, заданная другим способом');
  });

  it('round-trips both directed branches and validates body and line dependencies', () => {
    const next = reducer(prepare(), intersection);
    const document = canonicalDocument(toDocumentState(next));
    const reopened = parseDocument(JSON.parse(JSON.stringify(document)));
    if (!reopened.ok) throw new Error(JSON.stringify(reopened.errors));
    expect(reopened.document.scene).toEqual(document.scene);
    const invalid = [
      { patch: { bodyId: 'missing' }, reason: 'несуществующее тело' },
      { patch: { a: 'missing' }, reason: 'несуществующую точку' },
      { patch: { b: 'P' }, reason: 'различные точки' },
      { patch: { branch: 'third' }, reason: 'неизвестная точка пересечения' },
    ];
    for (const { patch, reason } of invalid) {
      const scene = {
        ...document.scene,
        points: document.scene.points.map((point) =>
          point.def.kind === 'cross-sphere' ? { ...point, def: { ...point.def, ...patch } as PointDef } : point,
        ),
      };
      const result = parseDocument({ ...document, scene });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.some((issue) => issue.message.includes(reason))).toBe(true);
    }
  });

  it('explains the automatic proof boundary when the task names an intersection', () => {
    const next = reducer(prepare(), intersection);
    const point = points(next)[0];
    const input = assembleSolveInput({ scene: next.scene, taskKind: 'segment-length', slots: { segment: ['P', point.id] } });
    expect(input.unresolved?.segment).toContain('зависит от пересечения прямой со сферой');
  });
});
