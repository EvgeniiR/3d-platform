import { describe, expect, it } from 'vitest';
import { radEq, radSign } from '../math/rad';
import { vApprox, vDot, vLenSq, vSub } from '../math/vec3';
import { resolveCircles } from '../model/circles';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint, emptyScene, updatePoint, withCircle } from '../model/sceneObjects';
import { constructCircle, faceCircleOffer, faceCircleSupport, pointBelongsToCircle } from './circleConstructions';
import { createInitialState, reducer } from './store';
import { objectActions } from './objectActions';

function prepared(kind: 'face-incircle' | 'face-circumcircle' = 'face-incircle') {
  const initial = createInitialState();
  const face = computeFigure(initial.scene, resolveScene(initial.scene)).faces[0];
  return reducer(initial, { type: 'add-face-circle', kind, refs: face.ids });
}

describe('teacher circle constructions', () => {
  it('builds exact tangencies and perpendicular radii on every face in one undo step', () => {
    const initial = createInitialState();
    for (const face of computeFigure(initial.scene, resolveScene(initial.scene)).faces) {
      const state = reducer(initial, { type: 'add-face-circle', kind: 'face-incircle', refs: face.ids });
      const id = state.scene.circles[0].id;
      const next = reducer(state, { type: 'construct-circle', id, construction: 'radii' });
      const resolved = resolveScene(next.scene);
      const circle = resolveCircles(next.scene, resolved)[0].geometry!;
      const contacts = next.scene.points.filter((point) => point.def.kind === 'foot-line');
      expect(contacts).toHaveLength(4);
      for (const contact of contacts) {
        if (contact.def.kind !== 'foot-line' || contact.def.axis !== undefined) throw new Error('Expected tangency definition');
        const point = resolved.byId.get(contact.id)!.position!;
        const side = vSub(resolved.byId.get(contact.def.b)!.position!, resolved.byId.get(contact.def.a)!.position!);
        expect(radEq(vLenSq(vSub(point, circle.center)), circle.radiusSq)).toBe(true);
        expect(radSign(vDot(vSub(point, circle.center), side))).toBe(0);
      }
      expect(next.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(4);
      expect(reducer(next, { type: 'construct-circle', id, construction: 'radii' }).scene).toBe(next.scene);
      expect(reducer(next, { type: 'undo' }).scene).toEqual(state.scene);
    }
  });

  it('shares an asserted common centre for both circles in either construction order', () => {
    for (const first of ['face-incircle', 'face-circumcircle'] as const) {
      let state = prepared(first);
      const initialCenter = state.scene.points.find((point) => point.role === 'aux')!;
      const circle = state.scene.circles[0];
      if (circle.kind !== first) throw new Error('Expected a face circle');
      const { refs } = circle;
      state = reducer(state, { type: 'add-face-circle', kind: first === 'face-incircle' ? 'face-circumcircle' : 'face-incircle', refs });
      const center = state.scene.points.find((point) => point.id === initialCenter.id)!;
      expect(center.def.kind).toBe('face-common-circle-center');
      expect(center.name).toBe(initialCenter.name);
      expect(state.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
      for (const circle of state.scene.circles) {
        const next = reducer(state, { type: 'construct-circle', id: circle.id, construction: 'radii' });
        expect(next.message).toBeNull();
        state = next;
      }
      expect(state.scene.points.filter((point) => point.def.kind === 'foot-line')).toHaveLength(4);
      expect(state.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(8);
      expect(resolveScene(state.scene).points.every((point) => point.position !== null)).toBe(true);
    }
  });

  it('refuses radii when a former common centre is no longer valid', () => {
    let state = prepared();
    const incircle = state.scene.circles[0];
    if (incircle.kind !== 'face-incircle') throw new Error('Expected a face incircle');
    state = reducer(state, { type: 'add-face-circle', kind: 'face-circumcircle', refs: incircle.refs });
    let scene = state.scene;
    for (const point of scene.points) {
      if (point.role === 'vertex' && point.def.kind === 'coords' && point.def.x === '4') {
        scene = updatePoint(scene, point.id, { def: { ...point.def, x: '6' } });
      }
    }
    const circle = scene.circles.find((item) => item.kind === 'face-circumcircle')!;
    const result = constructCircle(scene, circle.id, 'radii');
    expect(result.ok).toBe(false);
    expect(scene.segments).toEqual(state.scene.segments);
  });

  it('identifies an existing opposite vertex without a duplicate or a misleading refusal', () => {
    const state = prepared('face-circumcircle');
    const circle = state.scene.circles[0];
    if (circle.kind !== 'face-circumcircle') throw new Error('Expected a face circumcircle');
    const outcome = constructCircle(state.scene, circle.id, 'antipode', circle.refs[0]);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('Expected already-existing point notice');
    expect(outcome.reason).toContain('Диаметрально противоположная точка уже есть');
  });

  it('refuses an occupied contact atomically instead of reusing a midpoint', () => {
    let scene = emptyScene();
    const ids: string[] = [];
    for (const [name, x, y, z] of [
      ['A', '0', '0', '0'],
      ['B', '4', '0', '0'],
      ['C', '0', '4', '0'],
      ['S', '0', '0', '5'],
    ]) {
      const added = addPoint(scene, { name, role: 'vertex', def: { kind: 'coords', x, y, z } });
      scene = added.scene;
      ids.push(added.id);
    }
    const midpoint = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: ids[1], b: ids[2] } });
    scene = withCircle(midpoint.scene, 'face-incircle', ids.slice(0, 3));
    const result = constructCircle(scene, scene.circles[0].id, 'contacts');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected occupied-point refusal');
    expect(result.reason).toContain('M');
    expect(scene.points).toHaveLength(5);
    const clean = { ...scene, points: scene.points.filter((point) => point.id !== midpoint.id) };
    const contacts = constructCircle(clean, clean.circles[0].id, 'contacts');
    if (!contacts.ok) throw new Error(contacts.reason);
    const contact = contacts.scene.points.find(
      (point) => point.def.kind === 'foot-line' && point.def.a === ids[1] && point.def.b === ids[2],
    )!;
    const edited = updatePoint(contacts.scene, ids[1], { def: { kind: 'coords', x: '6', y: '0', z: '0' } });
    expect(pointBelongsToCircle(edited, edited.circles[0].id, contact.id)).toBe(true);
  });

  it('builds radii and antipodes for a chosen circle point and refuses off-circle points', () => {
    let state = prepared('face-circumcircle');
    const id = state.scene.circles[0].id;
    state = reducer(state, { type: 'add-derived-point', def: { kind: 'on-circle', circleId: id, chart: 'positive', u: '1/2' } });
    const point = state.scene.points.at(-1)!;
    const radius = constructCircle(state.scene, id, 'radius', point.id);
    if (!radius.ok) throw new Error(radius.reason);
    expect(radius.scene.segments).toHaveLength(state.scene.segments.length + 1);
    const antipode = constructCircle(radius.scene, id, 'antipode', point.id);
    if (!antipode.ok) throw new Error(antipode.reason);
    expect(pointBelongsToCircle(antipode.scene, id, antipode.scene.points.at(-1)!.id)).toBe(true);
    const center = state.scene.points.find((item) => item.def.kind === 'face-circumcenter')!;
    expect(constructCircle(state.scene, id, 'radius', center.id).ok).toBe(false);
  });

  it('keeps segment endpoints transactional when both clicks land on a circle', () => {
    let state = prepared();
    const id = state.scene.circles[0].id;
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    const baseline = state.scene;
    const circle = resolveCircles(state.scene, resolveScene(state.scene))[0].geometry!;
    const c = vApprox(circle.center);
    const face = computeFigure(state.scene, resolveScene(state.scene)).faces[0];
    const corners = face.positions.map(vApprox);
    const hits = [corners[0], corners[2]].map((p) => p.map((v, axis) => c[axis] + v - c[axis]) as [number, number, number]);
    state = reducer(state, { type: 'pick-circle', id, at: hits[0] });
    expect(state.pendingSegmentStart).not.toBeNull();
    state = reducer(state, { type: 'pick-circle', id, at: hits[1] });
    expect(state.pendingSegmentStart).toBeNull();
    expect(state.scene.segments).toHaveLength(baseline.segments.length + 1);
    expect(reducer(state, { type: 'undo' }).scene).toEqual(baseline);
  });

  it('confirms removing a centre that supports contact points and radii', () => {
    let state = prepared();
    const circle = state.scene.circles[0];
    state = reducer(state, { type: 'construct-circle', id: circle.id, construction: 'radii' });
    const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
    const action = objectActions({ state, faces }, { kind: 'circle', id: circle.id }).find((item) => item.id === 'circle-centre');
    expect(action?.confirm?.consequence).toContain('точк');
    expect(action?.confirm?.consequence).toContain('отрез');
  });

  it('requests cascade confirmation through both circle and face actions', () => {
    let state = prepared();
    const circle = state.scene.circles[0];
    state = reducer(state, { type: 'add-derived-point', def: { kind: 'on-circle', circleId: circle.id, chart: 'positive', u: '1/2' } });
    const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
    const context = { state, faces };
    const direct = objectActions(context, { kind: 'circle', id: circle.id }).find((action) => action.id === 'remove-circle');
    if (circle.kind !== 'face-incircle') throw new Error('Expected a face incircle');
    const fromFace = objectActions(context, { kind: 'face', ids: circle.refs }).find((action) => action.id === 'face-incircle');
    expect(direct?.confirm?.consequence).toContain('точк');
    expect(fromFace?.confirm).toEqual(direct?.confirm);
    const removed = reducer(state, { type: 'remove-circle', id: circle.id });
    expect(removed.scene.points.some((point) => point.def.kind === 'on-circle')).toBe(false);
    expect(reducer(removed, { type: 'undo' }).scene).toEqual(state.scene);
  });
});

describe('what a face offers for a circle', () => {
  it('says whether the circle exists on the face and whether it is already built, from the one rule', () => {
    const initial = createInitialState();
    const faces = computeFigure(initial.scene, resolveScene(initial.scene)).faces;
    for (const kind of ['face-incircle', 'face-circumcircle'] as const) {
      for (const face of faces) {
        const before = faceCircleOffer(initial.scene, kind, face.ids, face.positions);
        expect(before.existing).toBeUndefined();
        expect(before.support).toEqual(faceCircleSupport(kind, face.positions));
        if (!before.support.supported) continue;
        const built = reducer(initial, { type: 'add-face-circle', kind, refs: face.ids });
        // The face's list is walked in the other direction: a circle does not depend on where it starts.
        const reversed = faceCircleOffer(built.scene, kind, [...face.ids].reverse(), face.positions);
        expect(reversed.existing?.id).toBe(built.scene.circles[0].id);
      }
    }
  });
});
