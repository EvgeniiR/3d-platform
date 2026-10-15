import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { constructCircleIntersections } from './circleIntersections';
import { pointBelongsToCircle } from './circleConstructions';
import { createInitialState, reducer } from './store';

function prepared() {
  const initial = createInitialState();
  const face = computeFigure(initial.scene, resolveScene(initial.scene)).faces[0];
  const state = reducer(initial, { type: 'add-face-circle', kind: 'face-incircle', refs: face.ids });
  return { state, circle: state.scene.circles[0], ids: face.ids };
}

describe('circle intersection authoring', () => {
  it('constructs both secant intersections once regardless of endpoint order', () => {
    const { state, circle, ids } = prepared();
    const result = constructCircleIntersections(state.scene, circle.id, ids[0], ids[2]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.pointIds).toHaveLength(2);
    expect(result.pointIds.every((id) => pointBelongsToCircle(result.scene, circle.id, id))).toBe(true);
    const again = constructCircleIntersections(result.scene, circle.id, ids[2], ids[0]);
    if (!again.ok) throw new Error(again.reason);
    expect(again.scene).toBe(result.scene);
    expect(again.pointIds).toEqual(result.pointIds);
    const next = reducer(state, { type: 'intersect-circle', id: circle.id, a: ids[0], b: ids[2] });
    expect(reducer(next, { type: 'undo' }).scene).toEqual(state.scene);
  });

  it('builds a single tangent and keeps it dependent on its supporting line', () => {
    const { state, circle, ids } = prepared();
    const result = constructCircleIntersections(state.scene, circle.id, ids[0], ids[1]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.pointIds).toHaveLength(1);
    expect(result.scene.points.at(-1)?.def.kind).toBe('cross-circle');
  });

  it('refuses an unrelated coincident point without leaving a partial construction', () => {
    let { state, circle, ids } = prepared();
    state = reducer(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: ids[0], b: ids[1] } });
    const before = state.scene;
    const next = reducer(state, { type: 'intersect-circle', id: circle.id, a: ids[0], b: ids[1] });
    expect(next.scene).toBe(before);
    expect(next.message?.text).toContain('заданная другим способом');
  });

  it('reuses a side tangency regardless of whether contacts or intersections were built first', () => {
    for (const contactsFirst of [true, false]) {
      let { state, circle, ids } = prepared();
      const contacts = { type: 'construct-circle' as const, id: circle.id, construction: 'contacts' as const };
      const tangent = { type: 'intersect-circle' as const, id: circle.id, a: ids[0], b: ids[1] };
      state = reducer(state, contactsFirst ? contacts : tangent);
      const next = reducer(state, contactsFirst ? tangent : contacts);
      expect(next.scene.points.filter((point) => point.role === 'aux')).toHaveLength(5);
      expect(resolveScene(next.scene).points.every((point) => point.position !== null)).toBe(true);
      expect(next.message?.text ?? '').not.toContain('другим способом');
    }
  });

  it('rejects identical endpoint IDs without changing the document', () => {
    const { state, circle, ids } = prepared();
    const next = reducer(state, { type: 'intersect-circle', id: circle.id, a: ids[0], b: ids[0] });
    expect(next.scene).toBe(state.scene);
    expect(next.message?.text).toContain('две разные точки');
  });
});
