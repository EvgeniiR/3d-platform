import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { displayName } from '../math/format';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { statementReferencesFigure } from '../tasks/statement';
import { createInitialState, describeLoss, isLossless, rebuildLoss, reducer, type Action, type AppState } from './store';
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

describe('the figure and its points', () => {
  it('starts with a ready cube and the first task', () => {
    const state = createInitialState();
    expect(state.scene.points).toHaveLength(8);
    expect(state.taskKind).toBe('angle-lines');
    // A neutral start: a slot is activated by an explicit user choice, not at once (UX-22).
    expect(state.activeSlot).toBeNull();
    expect(state.templateError).toBeNull();
  });

  it('rebuilds the figure from the template parameters without a separate button', () => {
    const state = run(
      createInitialState(),
      { type: 'set-template', id: 'prism' },
      { type: 'set-template-param', key: 'n', value: '6' },
      { type: 'set-template-param', key: 'a', value: '2' },
    );
    expect(state.templateError).toBeNull();
    expect(state.scene.points).toHaveLength(12);
    expect(resolveScene(state.scene).errors).toEqual([]);
  });

  it('reports an error in the parameters and does not break the scene', () => {
    const state = run(createInitialState(), { type: 'set-template-param', key: 'a', value: 'abc' });
    expect(state.templateError).not.toBeNull();
    expect(state.scene.points).toHaveLength(8);
    // The value stays in the field: it is being completed, not lost on the first typo.
    expect(state.templateParams.a).toBe('abc');
  });

  it('deleting a vertex removes the dependent points, segments and references in the statement', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const withMidpoint = reducer(initial, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: a.id, b: b.id },
      name: 'M',
    });
    const midpoint = withMidpoint.scene.points.find((p) => p.name === 'M');
    expect(midpoint).toBeDefined();

    const selected = run(
      withMidpoint,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: midpoint!.id },
    );
    expect(selected.slots.l1).toHaveLength(2);

    const removed = reducer(selected, { type: 'remove-point', id: a.id });
    expect(removed.scene.points.find((p) => p.name === 'M')).toBeUndefined();
    expect(removed.scene.segments.some((s) => s.a === a.id || s.b === a.id)).toBe(false);
    expect(removed.slots.l1).toEqual([]);
  });

  it('does not allow duplicate point names', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const state = reducer(initial, { type: 'rename-point', id: b.id, name: a.name });
    expect(state.message?.text).toContain('занято');
    expect(state.scene.points.find((p) => p.id === b.id)?.name).toBe(b.name);
  });

  it('a point by coordinates does not touch the faces and does not become a vertex', () => {
    const initial = createInitialState();
    const state = reducer(initial, {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '2', y: '-1', z: '3/2' },
    });
    expect(faceIdsOf(state)).toEqual(faceIdsOf(initial));
    expect(state.scene.points.filter((p) => p.role === 'vertex')).toHaveLength(8);
    const added = state.scene.points.at(-1)!;
    expect(added.role).toBe('aux');
    expect(resolveScene(state.scene).errors).toEqual([]);
  });
});

describe('dragging points', () => {
  /** A cube vertex and its current position. */
  function vertex(state: AppState, name: string) {
    const point = state.scene.points.find((p) => p.name === name);
    if (!point) throw new Error(`нет вершины ${name}`);
    const position = resolveScene(state.scene).byId.get(point.id)?.position;
    if (!position) throw new Error(`вершина ${name} не вычислилась`);
    return { id: point.id, at: vApprox(position) };
  }

  function coordsOf(state: AppState, name: string): Record<string, string> {
    const def = state.scene.points.find((p) => p.name === name)?.def;
    if (!def || def.kind !== 'coords') throw new Error(`у ${name} нет координат`);
    return { x: def.x, y: def.y, z: def.z };
  }

  it('drags a vertex and records the coordinates at grid nodes', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const a = vertex(start, 'A');
    const state = run(
      start,
      { type: 'drag-start', id: a.id },
      { type: 'drag-move', id: a.id, at: [a.at[0] + 1.26, a.at[1] - 0.1, a.at[2]] },
      { type: 'drag-end' },
    );
    expect(coordsOf(state, 'A')).toEqual({ x: '3/2', y: '0', z: '0' });
    expect(state.dragging).toBe(false);
  });

  it('a point on a face stays a point on the face when dragged', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const withPoint = reducer(placed, clickFace(placed, faceQuarterSpot(placed)));
    const point = withPoint.scene.points.at(-1)!;

    const state = run(
      withPoint,
      { type: 'set-mode', mode: 'move' },
      { type: 'drag-start', id: point.id },
      { type: 'drag-move', id: point.id, at: faceCentre(withPoint) },
      { type: 'drag-end' },
    );
    expect(state.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/2', v: '1/2' });
  });

  it('does not let a point out past the edge of a face', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const withPoint = reducer(placed, clickFace(placed, faceQuarterSpot(placed)));
    const point = withPoint.scene.points.at(-1)!;
    const far = faceCentre(withPoint).map((c) => c + 100) as [number, number, number];

    const state = run(withPoint, { type: 'drag-start', id: point.id }, { type: 'drag-move', id: point.id, at: far });
    expect(state.scene.points.at(-1)!.def).toEqual(point.def);
  });

  it('a segment midpoint cannot be moved with the mouse', () => {
    const start = createInitialState();
    const withMid = run(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: start.scene.points[0].id, b: start.scene.points[1].id },
    });
    const mid = withMid.scene.points.at(-1)!;
    const moved = run(withMid, { type: 'drag-start', id: mid.id }, { type: 'drag-move', id: mid.id, at: [9, 9, 9] });
    expect(moved.scene.points.at(-1)!.def).toEqual(mid.def);
  });

  it('rejects exact moves outside their matching transaction, including late RAF frames', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    const move: Action = { type: 'drag-move', id: point.id, at: [4, 0, 0] };
    expect(reducer(start, move)).toBe(start);

    const started = reducer(start, { type: 'drag-start', id: point.id });
    expect(reducer(started, { ...move, id: start.scene.points[1].id })).toBe(started);
    expect(reducer(started, { type: 'sketch-drag-end' })).toBe(started);

    const ended = reducer(reducer(started, move), { type: 'drag-end' });
    expect(reducer(ended, move)).toBe(ended);

    const cancelled = reducer(started, { type: 'drag-cancel' });
    expect(reducer(cancelled, move)).toBe(cancelled);
  });

  it('keeps an exact-coordinate warning visible during an active drag', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    const started = reducer(start, { type: 'drag-start', id: point.id });
    const warned = reducer(started, {
      type: 'set-message',
      message: 'Точка больше не задаётся точными координатами',
    });
    expect(warned.message?.text).toContain('точными координатами');
    expect(warned.history).toBe(started.history);
    expect(warned.revision).toBe(started.revision);
    expect(reducer(warned, { type: 'drag-end' }).message).toEqual(warned.message);
  });
});

describe('what a deleted or moved vertex takes along', () => {
  it('deleting a vertex names what went with it', () => {
    const start = createInitialState();
    const face = faceIdsOf(start)[0];
    const withMid = run(start, { type: 'add-derived-point', def: { kind: 'midpoint', a: face[0], b: face[1] } });
    const removed = reducer(withMid, { type: 'remove-point', id: face[0] });
    expect(removed.message?.text).toContain('вместе с ней: точка');
  });

  it('moving a vertex keeps the figure whole, and undo puts it back', () => {
    const start = createInitialState();
    expect(faceIdsOf(start)).toHaveLength(6);

    const vertex = start.scene.points.find((point) => point.name === 'B');
    const moved = run(
      start,
      { type: 'drag-start', id: vertex!.id },
      { type: 'drag-move', id: vertex!.id, at: [5, 1, 1] },
      { type: 'drag-end' },
    );
    // Previously a vertex shift made a face non-planar, and the figure lost all its faces at once.
    const geometry = computeFigure(moved.scene, resolveScene(moved.scene));
    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.faces.length).toBeGreaterThan(0);

    expect(reducer(moved, { type: 'undo' }).scene).toEqual(start.scene);
  });
});

describe('rebuilding the figure', () => {
  /** A cube with a point on a face, a drawn segment and a filled statement. */
  function withWork(): AppState {
    const start = createInitialState();
    const placed = run(start, { type: 'set-mode', mode: 'points' });
    const withPoint = reducer(placed, clickFace(placed, faceQuarterSpot(placed)));
    const [a, , c] = withPoint.scene.points;
    return run(
      withPoint,
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: c.id },
      { type: 'set-mode', mode: 'select' },
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: c.id },
    );
  }

  it('changing the size keeps points, segments and the statement', () => {
    const before = withWork();
    const pointDef = before.scene.points.at(-1)!.def;
    expect(before.slots.l1).toHaveLength(2);

    const after = reducer(before, { type: 'set-template-param', key: 'a', value: '6' });

    // The extra point is the same both by definition and by name.
    expect(after.scene.points.at(-1)!.def).toEqual(pointDef);
    expect(after.scene.segments.filter((s) => s.kind === 'drawn')).toHaveLength(1);
    expect(after.slots.l1).toEqual(before.slots.l1);
    expect(after.message).toBeNull();

    // And the vertices moved: the edge count became six.
    const resolved = resolveScene(after.scene);
    const b = after.scene.points.find((p) => p.name === 'B')!;
    expect(vApprox(resolved.byId.get(b.id)!.position!)).toEqual([6, 0, 0]);
  });

  it('a name given to a vertex by hand survives a rebuild', () => {
    const start = createInitialState();
    const renamed = run(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'A0' });
    const after = reducer(renamed, { type: 'set-template-param', key: 'a', value: '5' });
    expect(after.scene.points[0].name).toBe('A0');
  });

  it('changing the template starts from a clean sheet and says how much was removed', () => {
    const after = reducer(withWork(), { type: 'set-template', id: 'prism' });

    expect(after.scene.points.filter((p) => p.role === 'aux')).toHaveLength(0);
    expect(after.scene.segments.filter((s) => s.kind === 'drawn')).toHaveLength(0);
    expect(after.slots.l1).toEqual([]);
    expect(after.message?.text).toContain('Удалено');
    // The way back is on the screen, not behind a keyboard shortcut a board does not have.
    expect(after.message?.text).not.toContain('Ctrl+Z');
    expect(after.message?.undo).toBe(true);
  });

  it('a loss is warned about in advance — the number of base sides shows what will disappear', () => {
    const prism = run(withWork(), { type: 'set-template', id: 'prism' }, { type: 'set-mode', mode: 'points' });
    const withPoint = reducer(prism, clickFace(prism, faceQuarterSpot(prism)));

    // A size breaks nothing — no question is asked.
    expect(isLossless(rebuildLoss(withPoint, 'prism', { ...withPoint.templateParams, a: '3' }))).toBe(true);

    // But the number of base sides changes the figure itself.
    const loss = rebuildLoss(withPoint, 'prism', { ...withPoint.templateParams, n: '6' });
    expect(loss).toMatchObject({ taskFields: 0, figureReference: false });
    expect(loss?.scene.points).toHaveLength(1);
    expect(describeLoss(loss!)).toBe('точка ' + displayName(withPoint.scene.points.at(-1)!.name));
  });

  it('on an untouched document switching to “Empty scene” passes silently — the default statement is rebuilt, not lost', () => {
    // Regression: the very first document a teacher opens already has a default,
    // never-edited statement naming the figure («Дан куб ABCDA1B1C1D1, ...»). Removing
    // the figure regenerates that statement from scratch (see `rebuild`) rather than
    // stripping anything the teacher wrote — there is nothing to warn about, and
    // `set-template('empty')` must not stop to ask on the very first click.
    const fresh = createInitialState();
    expect(fresh.statement).toMatchObject({ mode: 'scene', edited: false });
    expect(statementReferencesFigure(fresh.statement)).toBe(true);

    const loss = rebuildLoss(fresh, 'empty', {});
    expect(loss?.figureReference).toBe(false);
    expect(isLossless(loss)).toBe(true);

    const emptied = reducer(fresh, { type: 'set-template', id: 'empty' });
    expect(emptied.message?.text ?? '').not.toContain('упоминание фигуры');

    // Contrast: once the teacher has actually written the statement themselves, the same
    // action on the same figure-less target genuinely does lose something and must ask.
    const written = reducer(fresh, {
      type: 'set-scene-statement',
      nodes: fresh.statement.mode === 'scene' ? fresh.statement.nodes : [],
    });
    expect(written.statement.edited).toBe(true);
    const writtenLoss = rebuildLoss(written, 'empty', {});
    expect(writtenLoss?.figureReference).toBe(true);
    expect(isLossless(writtenLoss)).toBe(false);
  });

  it('“New problem” clears everything even with the same number of vertices', () => {
    const before = withWork();
    const after = reducer(before, { type: 'reset-figure' });

    expect(after.scene.points.filter((p) => p.role === 'aux')).toHaveLength(0);
    expect(after.scene.segments.filter((s) => s.kind === 'drawn')).toHaveLength(0);
    expect(after.slots.l1).toEqual([]);
    expect(after.statement).toMatchObject({ mode: 'scene', edited: false });
  });

  it('a rebuild is undone in one step', () => {
    const before = withWork();
    const after = reducer(before, { type: 'set-template-param', key: 'a', value: '6' });
    expect(reducer(after, { type: 'undo' }).scene).toBe(before.scene);
  });

  it('typing a size character by character is undone in one step', () => {
    const before = createInitialState();
    const typed = run(
      before,
      { type: 'set-template-param', key: 'a', value: '1' },
      { type: 'set-template-param', key: 'a', value: '12' },
      { type: 'set-template-param', key: 'a', value: '12/' },
      { type: 'set-template-param', key: 'a', value: '12/5' },
    );
    // The intermediate «12/» is not readable, and the figure waited it out.
    expect(typed.scene.points).toHaveLength(8);
    expect(reducer(typed, { type: 'undo' }).scene).toBe(before.scene);
  });

  it('editing coordinates by hand is rolled back by returning to the template', () => {
    const start = createInitialState();
    const moved = run(start, { type: 'set-point-coord', id: start.scene.points[1].id, axis: 'x', value: '9' });
    expect(moved.figureEdited).toBe(true);

    const after = reducer(moved, { type: 'restore-template' });
    const b = after.scene.points.find((p) => p.name === 'B')!;
    expect(vApprox(resolveScene(after.scene).byId.get(b.id)!.position!)).toEqual([4, 0, 0]);
    expect(after.figureEdited).toBe(false);
  });
});

describe('the figure-edited warning', () => {
  it('is never raised for a template that builds no vertices', () => {
    for (const id of ['empty', 'cylinder', 'cone', 'sphere']) {
      const start = reducer(createInitialState(), { type: 'set-template', id });
      const added = reducer(start, { type: 'add-vertex' });
      expect(added.scene.points.length).toBeGreaterThan(start.scene.points.length);
      expect(added.figureEdited).toBe(false);
    }
  });

  it('still marks a template that builds vertices once one is moved', () => {
    const start = createInitialState();
    const moved = reducer(start, { type: 'set-point-coord', id: start.scene.points[1].id, axis: 'x', value: '9' });
    expect(moved.figureEdited).toBe(true);
    expect(reducer(start, { type: 'add-vertex' }).figureEdited).toBe(true);
  });
});

describe('choosing the coordinate-system entry', () => {
  it('turns on the axes, the grid, the coordinates and the labels, and leaves the other switches as they were', () => {
    const start = run(
      createInitialState(),
      { type: 'set-flag', key: 'axes', value: false },
      { type: 'set-flag', key: 'faces', value: false },
    );
    expect(start.presentation.flags).toMatchObject({ axes: false, grid: false });
    const next = run(start, { type: 'set-template', id: 'coordinate-system' });
    expect(next.templateId).toBe('coordinate-system');
    expect(next.presentation.flags).toMatchObject({ axes: true, grid: true, coords: true, labels: true, faces: false });
    expect(next.scene.points).toEqual([]);
  });

  it('is preparation: Undo brings the figure back and leaves the view switches', () => {
    const cube = createInitialState();
    const next = run(cube, { type: 'set-template', id: 'coordinate-system' });
    const undone = run(next, { type: 'undo' });
    expect(undone.templateId).toBe(cube.templateId);
    expect(undone.scene.points).toHaveLength(cube.scene.points.length);
    expect(undone.presentation.flags).toMatchObject({ axes: true, grid: true, coords: true });
  });

  it('does not touch the view for an entry that has no opening switches', () => {
    const start = run(createInitialState(), { type: 'set-flag', key: 'axes', value: false });
    const next = run(start, { type: 'set-template', id: 'tetrahedron' });
    expect(next.presentation).toBe(start.presentation);
  });

  it('turns the axes and the grid on for the empty scene and leaves the coordinate labels alone', () => {
    const next = run(createInitialState(), { type: 'set-template', id: 'empty' });
    expect(next.presentation.flags).toMatchObject({ axes: true, grid: true, coords: false });
  });
});
