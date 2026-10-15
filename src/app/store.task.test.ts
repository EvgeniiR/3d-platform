import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { LIBRARY } from '../tasks/library';
import { statementText } from '../tasks/statement';
import { parseDocument } from './persist';
import { type SceneObjectSelection } from './selection';
import { createInitialState, reducer, applyDocumentState, toDocumentState, type Action, type AppState } from './store';
import { slotIds } from '../solve/types';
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

describe('task fields by clicks', () => {
  it('fills slots by clicks and moves on to the next object by itself', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const state = run(initial, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: a.id }, { type: 'pick-point', id: b.id });
    expect(state.slots.l1).toEqual([a.id, b.id]);
    expect(state.activeSlot).toBe('l2');

    const next = reducer(state, { type: 'pick-point', id: c.id });
    expect(next.slots.l2).toEqual([c.id]);
  });

  it('a repeated click on a point removes it from the slot', () => {
    const initial = createInitialState();
    const [a] = initial.scene.points;
    const state = run(initial, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: a.id }, { type: 'pick-point', id: a.id });
    expect(state.slots.l1).toEqual([]);
  });

  it('a slot works as a queue: the third point pushes out the first', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const state = run(
      initial,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: c.id },
    );
    expect(state.slots.l1).toEqual([b.id, c.id]);
  });

  it('a click on an edge defines the whole line', () => {
    const initial = run(createInitialState(), { type: 'set-active-slot', key: 'l1' });
    const [a, b] = initial.scene.points;
    const state = reducer(initial, { type: 'pick-segment', ids: [a.id, b.id] });
    expect(state.slots.l1).toEqual([a.id, b.id]);
    expect(state.activeSlot).toBe('l2');
  });

  it('a click on a face fills the plane with three points', () => {
    const initial = run(createInitialState(), { type: 'set-task-kind', kind: 'plane-equation' });
    const state = reducer(initial, clickFace(initial, faceCentre(initial)));
    expect(state.slots.plane).toEqual(firstFace(initial).ids.slice(0, 3));
  });

  it('changing the task type clears the statement and the solution', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const state = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'solve' },
      { type: 'set-task-kind', kind: 'triangle-area' },
    );
    expect(state.solved).toBe(false);
    expect(state.slots.tri).toEqual([]);
  });
});

describe('task creation from a selected pair', () => {
  it('fills canonical line slots and rebuilds the linked statement in one undoable action', () => {
    const start = createInitialState();
    const byName = new Map(start.scene.points.map((point) => [point.name, point.id]));
    const selections: SceneObjectSelection[] = [
      {
        kind: 'edge',
        key: canonicalEdgeKey(byName.get('B')!, byName.get('A')!),
        pointIds: [byName.get('B')!, byName.get('A')!],
      },
      {
        kind: 'edge',
        key: canonicalEdgeKey(byName.get('D')!, byName.get('C')!),
        pointIds: [byName.get('D')!, byName.get('C')!],
      },
    ];
    const prepared = reducer(start, { type: 'set-task-from-selection', selections });
    expect(prepared.taskKind).toBe('angle-lines');
    expect(prepared.slots).toEqual({
      l1: [byName.get('A'), byName.get('B')],
      l2: [byName.get('C'), byName.get('D')],
    });
    expect(prepared.activeSlot).toBeNull();
    expect(prepared.statement).toMatchObject({ mode: 'scene', edited: false });
    expect(prepared.revision).toBe(start.revision + 1);
    const undone = reducer(prepared, { type: 'undo' });
    expect(undone.slots).toEqual(start.slots);
    expect(undone.statement).toEqual(start.statement);
  });

  it('accepts either point-face order and fills the existing distance task fields', () => {
    const start = createInitialState();
    const face = computeFigure(start.scene, resolveScene(start.scene)).faces[0];
    const point: SceneObjectSelection = { kind: 'point', id: start.scene.points[0].id };
    const plane: SceneObjectSelection = { kind: 'face', ids: [...face.ids].reverse() };
    const direct = reducer(start, { type: 'set-task-from-selection', selections: [point, plane] });
    const reversed = reducer(start, { type: 'set-task-from-selection', selections: [plane, point] });
    expect(direct.taskKind).toBe('distance-point-plane');
    expect(direct.slots).toEqual(reversed.slots);
    expect(direct.slots.point).toEqual([point.id]);
    // Three points, not the face's four: that is what the plane field holds, and a fourth
    // made the saved lesson unreadable on the next load.
    expect(direct.slots.plane).toEqual(faceRefsForDisplay(start.scene, face.ids).slice(0, 3));
  });

  it('derives line endpoints from live entities instead of trusting selection payloads', () => {
    const start = createInitialState();
    const face = faceIdsOf(start)[0];
    const drawn = reducer(start, { type: 'add-segment', a: face[0], b: face[2] });
    const segment = drawn.scene.segments.at(-1)!;
    const selections: SceneObjectSelection[] = [
      { kind: 'segment', id: segment.id, pointIds: ['missing-a', 'missing-b'] },
      {
        kind: 'edge',
        key: canonicalEdgeKey(face[0], face[1]),
        pointIds: ['other-missing-a', 'other-missing-b'],
      },
    ];
    const prepared = reducer(drawn, { type: 'set-task-from-selection', selections });
    const live = new Set(prepared.scene.points.map((point) => point.id));
    expect(
      Object.values(prepared.slots)
        .flatMap(slotIds)
        .every((id) => live.has(id)),
    ).toBe(true);
    expect(parseDocument(JSON.parse(JSON.stringify(toDocumentState(prepared)))).ok).toBe(true);
  });
});

describe('a click on a face in the task statement', () => {
  it('fills the plane slot', () => {
    const start = run(createInitialState(), { type: 'set-task-kind', kind: 'angle-planes' });
    const state = reducer(start, clickFace(start, faceCentre(start)));
    expect(state.slots.plane1).toHaveLength(3);
  });

  it('does not fill the triangle-vertices slot and says so', () => {
    const start = run(createInitialState(), { type: 'set-task-kind', kind: 'triangle-area' });
    const state = reducer(start, clickFace(start, faceCentre(start)));
    expect(state.slots.tri).toHaveLength(0);
    expect(state.message?.text).toContain('точки');
  });

  it('a plane field takes the face vertices with no click point at all', () => {
    const start = run(createInitialState(), { type: 'set-task-kind', kind: 'angle-planes' });
    const { ids } = firstFace(start);
    const withHit = reducer(start, clickFace(start, faceCentre(start)));
    const without = reducer(start, { type: 'pick-face', ids });
    expect(without.slots.plane1).toEqual(withHit.slots.plane1);
    expect(without.activeSlot).toBe(withHit.activeSlot);
  });
});

describe('a statement field takes only what suits it', () => {
  it('a point does not land in a field of solids', () => {
    // The only solid of the scene fills that field by itself; free it to watch a click.
    const start = run(
      createInitialState(),
      { type: 'set-template', id: 'cylinder' },
      { type: 'set-task-kind', kind: 'solid-volume' },
      { type: 'set-slot-target', key: 'body', value: '' },
      { type: 'set-active-slot', key: 'body' },
    );
    const point = start.scene.points[0];
    expect(reducer(start, { type: 'pick-point', id: point.id }).slots.body).toEqual([]);
  });

  it('a line does not land in a field of one point', () => {
    const start = run(
      createInitialState(),
      { type: 'set-task-kind', kind: 'distance-point-line' },
      { type: 'set-active-slot', key: 'point' },
    );
    const [a, b] = start.scene.points;
    expect(reducer(start, { type: 'pick-segment', ids: [a.id, b.id] }).slots.point).toEqual([]);
  });
});

describe('safe choosing of task data', () => {
  it('clears the active field after the whole task is filled and ignores a stray click', () => {
    const start = createInitialState();
    const [a, b, c, d] = start.scene.points;
    const filled = run(
      start,
      { type: 'slot-add-point', key: 'l1', id: a.id },
      { type: 'slot-add-point', key: 'l1', id: b.id },
      { type: 'slot-add-point', key: 'l2', id: c.id },
      { type: 'slot-add-point', key: 'l2', id: d.id },
    );
    expect(filled.activeSlot).toBeNull();

    const clicked = reducer(filled, { type: 'pick-point', id: a.id });
    expect(clicked.slots).toBe(filled.slots);
  });

  it('restarts one field atomically and undoes this with one action', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const filled = run(start, { type: 'slot-add-point', key: 'l1', id: a.id }, { type: 'slot-add-point', key: 'l1', id: b.id });
    const restarted = reducer(filled, { type: 'restart-slot', key: 'l1' });
    expect(restarted.slots.l1).toEqual([]);
    expect(restarted.activeSlot).toBe('l1');

    const undone = reducer(restarted, { type: 'undo' });
    expect(undone.slots.l1).toEqual([a.id, b.id]);
    // Undo returned the data, but the field stayed what the user chose: jumping to the next
    // unfilled one switched on a wait for data that nobody asked for.
    expect(undone.activeSlot).toBe('l1');
  });

  it('changes only workspace focus when already-empty slots are restarted or cleared', () => {
    const start = reducer(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const restart = reducer(start, { type: 'restart-slot', key: 'l1' });
    expect(restart).not.toBe(start);
    expect(restart.activeSlot).toBe('l1');
    expect(restart.mode).toBe('select');
    expect(restart.slots).toBe(start.slots);
    expect(restart.revision).toBe(start.revision);
    expect(restart.history).toBe(start.history);
    expect(reducer(restart, { type: 'restart-slot', key: 'l1' })).toBe(restart);

    const onSecondSlot = { ...start, activeSlot: 'l2', mode: 'points' as const };
    const cleared = reducer(onSecondSlot, { type: 'clear-slots' });
    expect(cleared.activeSlot).toBe('l1');
    expect(cleared.mode).toBe('select');
    expect(cleared.slots).toBe(onSecondSlot.slots);
    expect(cleared.revision).toBe(onSecondSlot.revision);
    expect(cleared.history).toBe(onSecondSlot.history);
    expect(reducer(cleared, { type: 'clear-slots' })).toBe(cleared);
  });

  it('arms Select after removing, restarting or clearing task data from a construction tool', () => {
    const start = createInitialState();
    const [a, b, c, d] = start.scene.points;
    const filled = run(
      start,
      { type: 'slot-add-point', key: 'l1', id: a.id },
      { type: 'slot-add-point', key: 'l1', id: b.id },
      { type: 'slot-add-point', key: 'l2', id: c.id },
      { type: 'slot-add-point', key: 'l2', id: d.id },
    );

    const removed = reducer({ ...filled, mode: 'draw' }, { type: 'slot-remove-point', key: 'l1', index: 1 });
    expect(removed.mode).toBe('select');
    expect(removed.activeSlot).toBe('l1');
    const refilled = reducer(removed, { type: 'pick-point', id: c.id });
    expect(refilled.slots.l1).toEqual([a.id, c.id]);
    expect(refilled.pendingSegmentStart).toBeNull();

    const restarted = reducer({ ...filled, mode: 'points' }, { type: 'restart-slot', key: 'l1' });
    expect(restarted.mode).toBe('select');
    expect(restarted.activeSlot).toBe('l1');
    const pickedAfterRestart = reducer(restarted, { type: 'pick-point', id: c.id });
    expect(pickedAfterRestart.slots.l1).toEqual([c.id]);
    expect(pickedAfterRestart.scene).toBe(restarted.scene);

    const cleared = reducer({ ...filled, mode: 'draw' }, { type: 'clear-slots' });
    expect(cleared.mode).toBe('select');
    expect(cleared.activeSlot).toBe('l1');
    const pickedAfterClear = reducer(cleared, { type: 'pick-point', id: a.id });
    expect(pickedAfterClear.slots.l1).toEqual([a.id]);
    expect(pickedAfterClear.pendingSegmentStart).toBeNull();
  });

  it('keeps task capture and construction tools mutually exclusive in both directions', () => {
    const start = createInitialState();
    const armed = reducer(start, { type: 'set-active-slot', key: 'l1' });
    expect(armed.activeSlot).toBe('l1');
    expect(armed.mode).toBe('select');

    for (const mode of ['draw', 'points', 'move'] as const) {
      const switched = reducer(armed, { type: 'set-mode', mode });
      expect(switched.mode).toBe(mode);
      expect(switched.activeSlot).toBeNull();
    }

    const drawing = reducer(start, { type: 'set-mode', mode: 'draw' });
    const changedTask = reducer(drawing, { type: 'set-task-kind', kind: 'distance-point-line' });
    expect(changedTask.activeSlot).toBe('point');
    expect(changedTask.mode).toBe('select');
  });

  it('reload, a new task and editing the sizes do not switch on choosing task data', () => {
    // Choosing a task type is an explicit action, and it switches on the first slot.
    const chosen = reducer(createInitialState(), { type: 'set-task-kind', kind: 'angle-lines' });
    expect(chosen.activeSlot).not.toBeNull();

    // But opening a document does not: both a page reload and «Новая задача» come here.
    const reopened = applyDocumentState(chosen, toDocumentState(chosen));
    expect(reopened.activeSlot).toBeNull();

    // Editing the figure's sizes is not setting a task either.
    const resized = reducer(chosen, { type: 'set-template-param', key: 'a', value: '6' });
    expect(resized.activeSlot).toBeNull();
  });

  it('the only body in the scene is substituted into the task by itself', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) throw new Error(built.error);
    const start = { ...createInitialState(), scene: built.scene };
    const volume = reducer(start, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(volume.slots.body).toEqual([built.scene.bodies[0].id]);
    const section = reducer(start, { type: 'set-task-kind', kind: 'section' });
    expect(section.slots.target).toEqual([built.scene.bodies[0].id]);
  });

  it('reselects the sole round body after replacing its template', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'cylinder' }, { type: 'set-task-kind', kind: 'solid-volume' });

    for (const [templateId, bodyWord] of [
      ['cylinder', 'цилиндр'],
      ['cone', 'конус'],
      ['sphere', 'шар'],
    ] as const) {
      if (state.templateId !== templateId) state = reducer(state, { type: 'set-template', id: templateId });
      const body = state.scene.bodies[0];
      expect(body).toBeDefined();
      expect(state.taskKind).toBe('solid-volume');
      expect(state.slots.body).toEqual([body.id]);
      expect(state.activeSlot).toBeNull();
      expect(statementText(state)).toContain(bodyWord);
      expect(statementText(state)).not.toContain('тело не выбрано');
    }

    const section = reducer(state, { type: 'set-task-kind', kind: 'section' });
    const rebuiltSection = reducer(section, { type: 'set-template', id: 'cone' });
    expect(rebuiltSection.slots.target).toEqual([rebuiltSection.scene.bodies[0].id]);
    expect(rebuiltSection.slots.plane).toEqual([]);
    expect(rebuiltSection.activeSlot).toBeNull();
  });

  it('does not guess a figure-or-body target or choose between several bodies', () => {
    const state = createInitialState();
    const [base, top] = state.scene.points.map((point) => point.id);
    const polyhedronAndBody = reducer(state, {
      type: 'add-body',
      body: { kind: 'cylinder', base, top, radius: { kind: 'expr', value: '2' } },
    });
    expect(reducer(polyhedronAndBody, { type: 'set-task-kind', kind: 'section' }).slots.target).toEqual([]);

    const twoBodies = reducer(polyhedronAndBody, {
      type: 'add-body',
      body: { kind: 'cone', base, apex: top, radius: { kind: 'expr', value: '3' } },
    });
    expect(reducer(twoBodies, { type: 'set-task-kind', kind: 'solid-volume' }).slots.body).toEqual([]);
  });

  it('undo does not switch on waiting for task data', () => {
    // Ctrl+Z in the middle of a walkthrough returns the work and does not put the board in a mode
    // in which the next click on the drawing goes into the statement instead of selecting.
    const start = createInitialState();
    const nameToId = new Map(start.scene.points.map((point) => [point.name, point.id]));
    const built = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: nameToId.get('A') as string, b: nameToId.get('B') as string },
    });
    expect(built.activeSlot).toBeNull();
    expect(reducer(built, { type: 'undo' }).activeSlot).toBeNull();
  });

  it('choosing task data also switches on selection mode', () => {
    // Otherwise a switched-on construction tool keeps taking the clicks for itself.
    const drawing = reducer(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const armed = reducer(drawing, { type: 'set-active-slot', key: 'l1' });
    expect(armed.mode).toBe('select');
    // Stopping the choosing does not touch the tool: the user did not change it.
    expect(reducer(armed, { type: 'set-active-slot', key: null }).mode).toBe('select');
  });

  it('a ready task from the taskbook opens without a hidden active field', () => {
    const loaded = reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] });
    expect(loaded.activeSlot).toBeNull();
  });
});
