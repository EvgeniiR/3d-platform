import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { validateDocumentState } from './persist';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import { run } from '../test/storeHarness';

describe('round solids', () => {
  /** The axis of a future body: two points above the centre of the cube's bottom face. */
  function withAxis(): { state: AppState; base: string; top: string } {
    const first = reducer(createInitialState(), {
      type: 'add-derived-point',
      name: 'O',
      def: { kind: 'coords', x: '2', y: '2', z: '0' },
    });
    const second = reducer(first, {
      type: 'add-derived-point',
      name: 'S',
      def: { kind: 'coords', x: '2', y: '2', z: '6' },
    });
    return { state: second, base: 'O', top: 'S' };
  }

  it('adds a solid and refuses the very same one twice', () => {
    const { state, base, top } = withAxis();
    const added = reducer(state, {
      type: 'add-body',
      body: { kind: 'cone', base, apex: top, radius: { kind: 'expr', value: '2' } },
    });
    expect(added.scene.bodies).toHaveLength(1);

    const again = reducer(added, {
      type: 'add-body',
      body: { kind: 'cone', base, apex: top, radius: { kind: 'expr', value: '2' } },
    });
    expect(again.scene.bodies).toHaveLength(1);
    expect(again.message?.text).toContain('уже построено');

    // Another radius on the same axis is another body, not the same one.
    const wider = reducer(added, {
      type: 'add-body',
      body: { kind: 'cone', base, apex: top, radius: { kind: 'expr', value: '3' } },
    });
    expect(wider.scene.bodies).toHaveLength(2);
  });

  it('drops a solid when the point its axis stands on is removed', () => {
    const { state, base, top } = withAxis();
    const added = reducer(state, {
      type: 'add-body',
      body: { kind: 'cylinder', base, top, radius: { kind: 'expr', value: '2' } },
    });
    const cut = reducer(added, { type: 'remove-point', id: base });
    expect(cut.scene.bodies).toHaveLength(0);
  });

  it('carries solids through the document', () => {
    const { state, base, top } = withAxis();
    const added = reducer(state, {
      type: 'add-body',
      body: { kind: 'sphere', center: base, radius: { kind: 'to-point', from: base, to: top } },
    });
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(added))));
    expect(parsed?.scene.bodies).toEqual(added.scene.bodies);
  });

  it('keeps a surface point and body identity when a template is resized', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const placing = reducer(cylinder, { type: 'set-mode', mode: 'points' });
    const placed = reducer(placing, {
      type: 'add-derived-point',
      def: { kind: 'on-body', bodyId, surface: 'side', chart: 'positive', u: '0', v: '0', t: '1/2' },
    });
    const point = placed.scene.points.find((item) => item.def.kind === 'on-body');
    expect(point).toBeDefined();

    const resized = reducer(placed, { type: 'set-template-param', key: 'r', value: '3' });
    expect(resized.scene.bodies[0].id).toBe(bodyId);
    expect(resized.scene.points.some((item) => item.id === point?.id)).toBe(true);
    const at = point ? resolveScene(resized.scene).byId.get(point.id)?.position : null;
    expect(at ? vApprox(at) : null).toEqual([0, 3, 2.5]);
  });

  it('reuses a legacy chart point instead of placing a nearby angle point', () => {
    // Lessons created before the angle ladder keep chart nodes between its rungs. A click
    // on such a point must reuse it instead of dropping a near-overlapping twin.
    const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const bodyId = sphere.scene.bodies[0].id;
    const legacy = reducer(reducer(sphere, { type: 'set-mode', mode: 'points' }), {
      type: 'add-derived-point',
      def: { kind: 'on-body', bodyId, surface: 'sphere', chart: 'positive', u: '1/4', v: '1/4' },
    });
    const point = legacy.scene.points.at(-1)!;
    const at = vApprox(resolveScene(legacy.scene).byId.get(point.id)!.position!);

    const again = reducer(legacy, { type: 'place-point-at', hit: { kind: 'body', id: bodyId, at } });
    expect(again.scene.points).toHaveLength(legacy.scene.points.length);
    expect(again.message?.text).toContain(`уже есть точка ${point.name}`);

    // A click away from that point still creates its own snapped angle definition.
    const elsewhere = reducer(legacy, {
      type: 'place-point-at',
      hit: { kind: 'body', id: bodyId, at: [at[0], -at[1], -at[2]] },
    });
    expect(elsewhere.scene.points.at(-1)!.def.kind).toBe('sphere-angle');
    expect(elsewhere.scene.points).toHaveLength(legacy.scene.points.length + 1);
  });

  it('does not let a truly hidden legacy surface point intercept pointer placement', () => {
    const legacyState = (
      u: string,
      v: string,
    ): {
      state: AppState;
      pointId: string;
      bodyId: string;
      at: [number, number, number];
    } => {
      const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
      const bodyId = sphere.scene.bodies[0].id;
      const placed = reducer(reducer(sphere, { type: 'set-mode', mode: 'points' }), {
        type: 'add-derived-point',
        def: { kind: 'on-body', bodyId, surface: 'sphere', chart: 'positive', u, v },
      });
      const point = placed.scene.points.at(-1)!;
      const position = resolveScene(placed.scene).byId.get(point.id)?.position;
      if (!position) throw new Error('The legacy point did not resolve');
      return {
        state: reducer(placed, {
          type: 'set-object-hidden',
          object: { kind: 'point', id: point.id },
          hidden: true,
        }),
        pointId: point.id,
        bodyId,
        at: vApprox(position),
      };
    };

    // A chart point between angle rungs must not create an invisible proximity target.
    const nearby = legacyState('1/4', '1/4');
    const afterNearby = reducer(nearby.state, {
      type: 'place-point-at',
      hit: { kind: 'body', id: nearby.bodyId, at: nearby.at },
    });
    expect(afterNearby.scene.points).toHaveLength(nearby.state.scene.points.length + 1);
    expect(afterNearby.scene.points.at(-1)?.def.kind).toBe('sphere-angle');

    // Nor may the ordinary exact-twin fallback resurrect a hidden chart record at a rung.
    const exact = legacyState('0', '0');
    const afterExact = reducer(exact.state, {
      type: 'place-point-at',
      hit: { kind: 'body', id: exact.bodyId, at: exact.at },
    });
    expect(afterExact.scene.points).toHaveLength(exact.state.scene.points.length + 1);
    expect(afterExact.scene.points.at(-1)?.def).toMatchObject({
      kind: 'sphere-angle',
      latitude: '90',
      longitude: '0',
    });
  });

  it('lets a task-forced-visible legacy surface point win proximity placement', () => {
    const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const bodyId = sphere.scene.bodies[0].id;
    const placed = reducer(reducer(sphere, { type: 'set-mode', mode: 'points' }), {
      type: 'add-derived-point',
      def: { kind: 'on-body', bodyId, surface: 'sphere', chart: 'positive', u: '1/4', v: '1/4' },
    });
    const legacy = placed.scene.points.at(-1)!;
    const position = resolveScene(placed.scene).byId.get(legacy.id)?.position;
    const center = placed.scene.points.find((point) => point.id !== legacy.id);
    if (!position || !center) throw new Error('The sphere task fixture did not resolve');
    const hidden = reducer(placed, {
      type: 'set-object-hidden',
      object: { kind: 'point', id: legacy.id },
      hidden: true,
    });
    const inTask = run(
      hidden,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: center.id },
      { type: 'pick-point', id: legacy.id },
    );
    expect(Object.values(inTask.slots).flat()).toContain(legacy.id);

    const again = reducer(inTask, {
      type: 'place-point-at',
      hit: { kind: 'body', id: bodyId, at: vApprox(position) },
    });
    expect(again.scene.points).toHaveLength(inTask.scene.points.length);
    expect(again.message?.text).toContain(`уже есть точка ${legacy.name}`);
  });

  it('edits and drags named surface parameters through the solid resolver', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const placed = reducer(cylinder, {
      type: 'add-derived-point',
      def: { kind: 'side-angle', bodyId, angle: '0', t: '1/3' },
    });
    const point = placed.scene.points.at(-1)!;

    const edited = reducer(placed, {
      type: 'set-point-param',
      id: point.id,
      key: 't',
      value: '1/2',
    });
    expect(edited.scene.points.at(-1)?.def).toMatchObject({ kind: 'side-angle', t: '1/2' });

    const moved = run(
      edited,
      { type: 'drag-start', id: point.id },
      { type: 'drag-move', id: point.id, at: [-1, Math.sqrt(3), 10 / 3] },
      { type: 'drag-end' },
    );
    expect(moved.scene.points.at(-1)?.def).toMatchObject({ kind: 'side-angle', angle: '30', t: '2/3' });
  });

  it('builds a cylinder axial section as an object, in one undoable action', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const built = reducer(cylinder, { type: 'add-axial-section', bodyId });

    // The cut is the object now, not a set of loose lines (D-092): the plane is the axis
    // and one point of the base circle, and nothing is drawn until the letters are asked
    // for. Only the rim point is new — the two ends of the axis are the body's own.
    expect(built.scene.sections).toHaveLength(1);
    expect(built.scene.sections[0].target).toBe(bodyId);
    expect(built.scene.points.filter((point) => point.def.kind === 'rim-angle')).toHaveLength(1);
    expect(built.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(0);
    expect(reducer(built, { type: 'undo' }).scene).toBe(cylinder.scene);

    // Asked twice, it is the same section and not a second one.
    expect(reducer(built, { type: 'add-axial-section', bodyId }).scene.sections).toHaveLength(1);
  });

  it('gives that axial section the four letters the old command used to give', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const built = reducer(cylinder, { type: 'add-axial-section', bodyId });
    const lettered = reducer(built, { type: 'add-section-parts', id: built.scene.sections[0].id });

    // A rectangle: four corners on the two rims, four drawn sides, one undo step.
    expect(lettered.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(4);
    expect(reducer(lettered, { type: 'undo' }).scene).toBe(built.scene);

    // And removing the object leaves them standing, saying so: they are ordinary points
    // and lines now, and the press that takes them back is the section's own.
    const removed = reducer(lettered, { type: 'remove-section', id: built.scene.sections[0].id });
    expect(removed.scene.sections).toHaveLength(0);
    expect(removed.message?.text).toContain('вершины и стороны остались');
  });

  it('builds an exact transverse section as an object, in one undoable action', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const built = reducer(cylinder, { type: 'add-transverse-section', bodyId });

    expect(built.scene.sections).toHaveLength(1);
    expect(built.scene.sections[0].target).toBe(bodyId);
    expect(built.scene.points.filter((point) => point.def.kind === 'on-body')).toHaveLength(3);
    // The press no longer replaces the teacher's task: it draws, and the object's own
    // «Найти площадь этого сечения» is what states the problem.
    expect(built.taskKind).toBe(cylinder.taskKind);
    expect(reducer(built, { type: 'undo' }).scene).toBe(cylinder.scene);

    const asked = reducer(built, { type: 'set-task-from-section', id: built.scene.sections[0].id });
    expect(asked.taskKind).toBe('section');
    expect(asked.slots.target).toEqual([bodyId]);
    expect(asked.slots.plane).toHaveLength(3);
  });

  it('does not choose an arbitrary axial section for a sphere', () => {
    const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const after = reducer(sphere, { type: 'add-axial-section', bodyId: sphere.scene.bodies[0].id });

    expect(after.scene.sections).toHaveLength(0);
    expect(after.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(0);
    expect(after.message?.text).toContain('нет единственной оси');
  });

  it('removes surface points and task targets with their body', () => {
    const { state, base, top } = withAxis();
    const added = reducer(state, {
      type: 'add-body',
      body: { kind: 'cylinder', base, top, radius: { kind: 'expr', value: '2' } },
    });
    const bodyId = added.scene.bodies[0].id;
    const withPoint = reducer(reducer(added, { type: 'set-mode', mode: 'points' }), {
      type: 'add-derived-point',
      def: { kind: 'on-body', bodyId, surface: 'side', chart: 'positive', u: '0', v: '0', t: '1/2' },
    });
    const tasked = reducer(reducer(withPoint, { type: 'set-task-kind', kind: 'solid-volume' }), {
      type: 'set-slot-target',
      key: 'body',
      value: bodyId,
    });
    const removed = reducer(tasked, { type: 'remove-body', id: bodyId });
    expect(removed.scene.points.some((item) => item.def.kind === 'on-body')).toBe(false);
    expect(removed.slots.body).toEqual([]);
  });

  it('keeps a segment-owned point while a round solid depends on it', () => {
    const { state, base, top } = withAxis();
    const endpoint = state.scene.points.find((point) => point.id === base);
    if (!endpoint) throw new Error('missing body anchor');
    const segmentId = 'owned-anchor-segment';
    const prepared: AppState = {
      ...state,
      scene: {
        ...state.scene,
        points: state.scene.points.map((point) => (point.id === base ? { ...point, origin: 'segment' } : point)),
        segments: [...state.scene.segments, { id: segmentId, a: base, b: top, kind: 'drawn' }],
      },
    };
    const withBody = reducer(prepared, {
      type: 'add-body',
      body: { kind: 'sphere', center: base, radius: { kind: 'expr', value: '2' } },
    });
    const removed = reducer(withBody, { type: 'remove-segment', id: segmentId });
    expect(removed.scene.points.some((point) => point.id === base)).toBe(true);
    expect(removed.scene.bodies).toHaveLength(1);
  });
});

describe('a body that takes its radius from another body', () => {
  function withCylinderAndCone(): { state: AppState; base: string; top: string; cylinder: string; cone: string } {
    const first = reducer(createInitialState(), { type: 'add-derived-point', name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '0' } });
    const second = reducer(first, { type: 'add-derived-point', name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '4' } });
    const cylinder = reducer(second, {
      type: 'add-body',
      body: { kind: 'cylinder', base: 'O', top: 'S', radius: { kind: 'expr', value: '2' } },
    });
    const cylinderId = cylinder.scene.bodies[0].id;
    const cone = reducer(cylinder, {
      type: 'add-body',
      body: { kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'body-radius', bodyId: cylinderId } },
    });
    return { state: cone, base: 'O', top: 'S', cylinder: cylinderId, cone: cone.scene.bodies[1].id };
  }

  it('is removed with the body it follows, and the removal says so', () => {
    const { state, cylinder } = withCylinderAndCone();
    const removed = reducer(state, { type: 'remove-body', id: cylinder });
    expect(removed.scene.bodies).toHaveLength(0);
    expect(removed.message?.text).toContain('вместе с ним');
    expect(removed.message?.text).toContain('конус');
  });

  it('is removed together with an axis point of the body it follows', () => {
    const { state, base } = withCylinderAndCone();
    expect(reducer(state, { type: 'remove-point', id: base }).scene.bodies).toHaveLength(0);
  });

  it('refuses a body that follows a body no longer in the scene', () => {
    const { state } = withCylinderAndCone();
    const added = reducer(state, {
      type: 'add-body',
      body: { kind: 'sphere', center: 'O', radius: { kind: 'body-radius', bodyId: 'body-9' } },
    });
    expect(added.scene.bodies).toHaveLength(2);
  });

  it('keeps its radius when the cylinder template is resized', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const [axisBase, axisTop] = cylinder.scene.points.map((point) => point.id);
    const host = cylinder.scene.bodies[0].id;
    const state = reducer(cylinder, {
      type: 'add-body',
      body: { kind: 'cone', base: axisBase, apex: axisTop, radius: { kind: 'body-radius', bodyId: host } },
    });
    expect(state.scene.bodies).toHaveLength(2);
    const resized = run(reducer(state, { type: 'set-template-param', key: 'r', value: '2' }), {
      type: 'set-template-param',
      key: 'r',
      value: '3',
    });
    const resolved = resolveBodies(resized.scene, resolveScene(resized.scene));
    expect(resolved).toHaveLength(2);
    expect(resolved.map((body) => radToNumber(body.geometry?.radiusSq ?? { terms: [] }))).toEqual([9, 9]);
  });
});
