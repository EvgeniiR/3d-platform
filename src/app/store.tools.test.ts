import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { validateDocumentState } from './persist';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';
import { run } from '../test/storeHarness';

/** A cube face and the coordinates of its vertices — what the scene hands over on a click. */
function firstFace(state: AppState): { ids: string[]; corners: [number, number, number][] } {
  const raw = faceIdsOf(state)[0];
  if (!raw) throw new Error('у куба должны быть грани');
  const face = faceRefsForDisplay(state.scene, raw);
  const resolved = resolveScene(state.scene);
  const corners = face.map((id) => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error('вершина грани не вычислилась');
    return vApprox(position);
  });
  return { ids: face, corners };
}

/** The figure's faces are derived from the vertices — the scene no longer holds them. */
function faceIdsOf(state: AppState): string[][] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => face.ids);
}

/** A click on a face at the given point (in world coordinates). */
function clickFace(state: AppState, at: [number, number, number]): Action {
  const { ids, corners } = firstFace(state);
  return { type: 'pick-face', ids, hit: { corners, at } };
}

/** The same place, but through the “Place a point here” menu item. */
function placeOnFace(state: AppState, at: [number, number, number]): Action {
  const { ids, corners } = firstFace(state);
  return { type: 'place-point-at', hit: { kind: 'face', ids, corners, at } };
}

/** The middle of a face — convenient to click on in tests. */
function faceCentre(state: AppState): [number, number, number] {
  const { corners } = firstFace(state);
  const sum = corners.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]] as [number, number, number]);
  return [sum[0] / corners.length, sum[1] / corners.length, sum[2] / corners.length];
}

/** A point on a face that is clearly far from the vertices, the edge midpoints and the centre. */
function faceQuarterSpot(state: AppState): [number, number, number] {
  const { corners } = firstFace(state);
  const origin = corners[0];
  const legA = corners[1];
  const legB = corners[corners.length - 1];
  const u = 0.27;
  const v = 0.72;
  return [0, 1, 2].map((axis) => origin[axis] + u * (legA[axis] - origin[axis]) + v * (legB[axis] - origin[axis])) as [
    number,
    number,
    number,
  ];
}

describe('drawing by clicks', () => {
  it('in drawing mode joins two vertices with a segment', () => {
    const initial = createInitialState();
    const [a, , c] = initial.scene.points;
    const state = run(initial, { type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: a.id }, { type: 'pick-point', id: c.id });
    const drawn = state.scene.segments.filter((s) => s.kind === 'drawn');
    expect(drawn).toHaveLength(1);
    expect([drawn[0].a, drawn[0].b].sort()).toEqual([a.id, c.id].sort());
    expect(state.pendingSegmentStart).toBeNull();
  });
});

describe('points by clicking a face', () => {
  it('at the middle of a face places its centre', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(initial, clickFace(initial, faceCentre(initial)));
    const added = state.scene.points.filter((p) => p.role === 'aux');
    expect(added).toHaveLength(1);
    expect(added[0].def.kind).toBe('face-center');
    expect(resolveScene(state.scene).errors).toEqual([]);
  });

  it('away from the nodes places a point on the face with quarter parameters', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    const added = state.scene.points.filter((p) => p.role === 'aux');
    expect(added).toHaveLength(1);
    expect(added[0].def).toMatchObject({ kind: 'on-face', u: '1/4', v: '3/4' });
    expect(resolveScene(state.scene).errors).toEqual([]);
  });

  it('without snapping keeps the click position as it is', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' }, { type: 'set-face-snap', value: false });
    const state = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    expect(state.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '0.27', v: '0.72' });
  });

  it('a repeated click on the same place does not make duplicates', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const at = faceCentre(initial);
    const state = run(initial, clickFace(initial, at), clickFace(initial, at));
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(1);
    expect(state.message?.text).toContain('уже есть точка');
  });

  it('a click near a vertex yields the vertex itself, not a new point', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const { corners } = firstFace(initial);
    const state = reducer(initial, clickFace(initial, corners[0]));
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(0);
    expect(state.message?.text).toContain('уже есть точка');
  });

  it('in segment mode a click on a face starts a segment', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    expect(started.pendingSegmentStart).not.toBeNull();
    expect(started.scene.segments.filter((s) => s.kind === 'drawn')).toHaveLength(0);

    const finished = reducer(started, { type: 'finish-segment-at', x: '0', y: '0', z: '6' });
    const drawn = finished.scene.segments.filter((s) => s.kind === 'drawn');
    expect(drawn).toHaveLength(1);
    expect(finished.pendingSegmentStart).toBeNull();

    const ends = [drawn[0].a, drawn[0].b];
    expect(ends).toContain(started.pendingSegmentStart);
    expect(finished.scene.points.filter((point) => ends.includes(point.id)).map((point) => point.origin)).toEqual(['segment', 'segment']);
    const other = finished.scene.points.find((p) => p.id === ends.find((id) => id !== started.pendingSegmentStart));
    expect(other?.def).toEqual({ kind: 'coords', x: '0', y: '0', z: '6' });
    expect(resolveScene(finished.scene).errors).toEqual([]);

    const saved = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(finished))));
    expect(saved?.scene.points.filter((point) => ends.includes(point.id)).map((point) => point.origin)).toEqual(['segment', 'segment']);

    const cleared = reducer(finished, { type: 'remove-drawn-segments' });
    expect(cleared.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(0);
    expect(cleared.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
    expect(cleared.message?.text).toContain('вместе с ним: точки');

    // Bulk clearing is one domain action and is undone as a whole.
    const restored = reducer(cleared, { type: 'undo' });
    expect(restored.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(1);
    expect(restored.scene.points.filter((point) => point.role === 'aux')).toHaveLength(2);
  });

  it('clearing segments keeps points that were placed beforehand or are in use', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const placed = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    const auxiliary = placed.scene.points.find((point) => point.role === 'aux');
    expect(auxiliary).toBeDefined();

    const drawn = run(
      placed,
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-point', id: auxiliary!.id },
      { type: 'pick-point', id: placed.scene.points[0].id },
    );
    expect(drawn.scene.points.find((point) => point.id === auxiliary!.id)?.origin).toBeUndefined();

    const cleared = reducer(drawn, { type: 'remove-drawn-segments' });
    expect(cleared.scene.points.some((point) => point.id === auxiliary!.id)).toBe(true);
  });

  it('an end by coordinates without a started segment does nothing', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const state = reducer(initial, { type: 'finish-segment-at', x: '0', y: '0', z: '6' });
    expect(state).toBe(initial);
  });

  it('in point-placing mode the task statement is not filled', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(initial, { type: 'pick-point', id: initial.scene.points[0].id });
    expect(state.slots.l1).toEqual([]);
  });

  it('editing u and v moves the point along the face', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const placed = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    const point = placed.scene.points.at(-1)!;
    const moved = reducer(placed, { type: 'set-point-param', id: point.id, key: 'u', value: '1/2' });
    expect(moved.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/2', v: '3/4' });
    expect(resolveScene(moved.scene).errors).toEqual([]);
  });
});

describe('points are not doubled at one place', () => {
  /** A point placed at a face's centre by a click with snapping is the «centre ABCD». */
  function withCentre(): AppState {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    return reducer(placed, clickFace(placed, faceCentre(placed)));
  }

  it('a click at the same place with snapping off does not make a second point', () => {
    const state = withCentre();
    expect(state.scene.points).toHaveLength(9);

    // Without snapping the record is different — «on the face, u = 1/2, v = 1/2» — but the place is the same.
    const again = run(state, { type: 'set-face-snap', value: false }, clickFace(state, faceCentre(state)));
    expect(again.scene.points).toHaveLength(9);
    expect(again.message?.text).toContain('уже есть');
  });

  it('a point by coordinates is not added over an existing one', () => {
    const state = withCentre();
    const centre = faceCentre(state);
    const again = reducer(state, {
      type: 'add-derived-point',
      def: { kind: 'coords', x: String(centre[0]), y: String(centre[1]), z: String(centre[2]) },
    });
    expect(again.scene.points).toHaveLength(9);
    expect(again.message?.text).toContain('уже есть');
  });

  it('a segment to an occupied place leads to the existing point', () => {
    const state = withCentre();
    const centre = faceCentre(state);
    const drawn = run(
      state,
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-point', id: state.scene.points[0].id },
      { type: 'finish-segment-at', x: String(centre[0]), y: String(centre[1]), z: String(centre[2]) },
    );
    expect(drawn.scene.points).toHaveLength(9);
    expect(drawn.scene.segments.filter((s) => s.kind === 'drawn')).toHaveLength(1);
  });
});

describe('a point on an edge', () => {
  /** A place at a quarter of the face's first edge — near the edge but not at a vertex. */
  function quarterOfEdge(state: AppState): [number, number, number] {
    const { corners } = firstFace(state);
    const [from, to] = corners;
    return [0, 1, 2].map((axis) => from[axis] + 0.25 * (to[axis] - from[axis])) as [number, number, number];
  }

  it('a click near an edge adds a point dividing it', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(placed, clickFace(placed, quarterOfEdge(placed)));
    const point = state.scene.points.at(-1)!;
    expect(point.def).toMatchObject({ kind: 'ratio', m: '1', n: '3' });

    const { ids } = firstFace(placed);
    expect(point.def).toMatchObject({ a: ids[0], b: ids[1] });
  });

  it('the ratio is edited in the panel and moves the point', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const withPoint = reducer(placed, clickFace(placed, quarterOfEdge(placed)));
    const id = withPoint.scene.points.at(-1)!.id;
    const before = vApprox(resolveScene(withPoint.scene).byId.get(id)!.position!);

    const changed = reducer(withPoint, { type: 'set-point-param', id, key: 'm', value: '3' });
    expect(changed.scene.points.at(-1)!.def).toMatchObject({ kind: 'ratio', m: '3', n: '3' });
    const after = vApprox(resolveScene(changed.scene).byId.get(id)!.position!);
    expect(after).not.toEqual(before);
  });

  it('a foreign parameter is not changed on a point', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const withPoint = reducer(placed, clickFace(placed, quarterOfEdge(placed)));
    const id = withPoint.scene.points.at(-1)!.id;
    // A point on an edge has no u — the action must pass it by.
    expect(reducer(withPoint, { type: 'set-point-param', id, key: 'u', value: '1/2' })).toBe(withPoint);
  });
});

describe('a point at the place of a context-menu click', () => {
  it('places the same point as a click with a tool, without touching the tool', () => {
    const select = createInitialState();
    expect(select.mode).toBe('select');
    const at = faceQuarterSpot(select);
    const here = reducer(select, placeOnFace(select, at));
    // The tool stayed as it was: the teacher was in «Выбрать» and stayed there.
    expect(here.mode).toBe('select');

    const byTool = reducer(run(select, { type: 'set-mode', mode: 'points' }), clickFace(select, at));
    expect(here.scene.points.at(-1)!.def).toEqual(byTool.scene.points.at(-1)!.def);
    expect(here.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/4', v: '3/4' });
  });

  it('at the middle of a face gives its centre, and without snapping the click place itself', () => {
    const state = createInitialState();
    const centred = reducer(state, placeOnFace(state, faceCentre(state)));
    expect(centred.scene.points.at(-1)!.def.kind).toBe('face-center');

    const free = reducer(run(state, { type: 'set-face-snap', value: false }), placeOnFace(state, faceQuarterSpot(state)));
    expect(free.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '0.27', v: '0.72' });
  });

  it('is undone in one step, and at an occupied place names the owner', () => {
    const state = createInitialState();
    const at = faceCentre(state);
    const placed = reducer(state, placeOnFace(state, at));
    expect(placed.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
    expect(reducer(placed, { type: 'undo' }).scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);

    const again = reducer(placed, placeOnFace(placed, at));
    expect(again.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
    expect(again.message?.text).toContain('уже есть точка');
  });

  it('works the same on a line and on the surface of a round body', () => {
    const state = createInitialState();
    const { ids, corners } = firstFace(state);
    const middle = [0, 1, 2].map((axis) => (corners[0][axis] + corners[1][axis]) / 2) as [number, number, number];
    const onEdge = reducer(state, {
      type: 'place-point-at',
      hit: { kind: 'line', pointIds: [ids[0], ids[1]], at: middle },
    });
    expect(onEdge.scene.points.at(-1)!.def).toMatchObject({ kind: 'midpoint', a: ids[0], b: ids[1] });
    expect(onEdge.mode).toBe('select');

    const ball = run(createInitialState(), { type: 'set-template', id: 'sphere' });
    const body = ball.scene.bodies[0];
    const north = resolveScene(ball.scene).byId.get(body.kind === 'sphere' ? body.center : '')?.position;
    if (!north) throw new Error('у шара должен быть центр');
    const top = vApprox(north);
    const onBody = reducer(ball, {
      type: 'place-point-at',
      hit: { kind: 'body', id: body.id, at: [top[0], top[1], top[2] + 10] },
    });
    expect(onBody.scene.points.at(-1)!.def).toMatchObject({ kind: 'sphere-angle', bodyId: body.id, latitude: '90' });
    expect(onBody.mode).toBe('select');
  });
});
