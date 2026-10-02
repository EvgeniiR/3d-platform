import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import { SKETCH_PRESETS } from '../model/sketchPresets';
import {
  createInitialState,
  reducer,
  toDocumentState,
  toDraftHistoryRecord,
  type Action,
  type AppState,
} from './store';
import { parseDocument } from './persist';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function addPoint(state: AppState, x: number, y: number): AppState {
  return reducer(state, { type: 'add-sketch-point', x, y });
}

describe('sketch: placing and naming points', () => {
  it('stores the coordinate exactly as given, with no implicit rounding of its own', () => {
    // Grid rounding moved to `SketchPanel`'s own snap preview (`ui/sketchSnap.ts`,
    // gated by `state.sketchGridSnap`) so it can be turned off — see that module's unit
    // tests for the grid-quantisation property itself. The reducer's own job now is only
    // to store whatever coordinate it was handed, unrounded, across a grid of inputs that
    // are deliberately off the half-unit grid.
    const start = createInitialState();
    for (let x = -3; x <= 3; x += 0.3) {
      for (let y = -3; y <= 3; y += 0.3) {
        const state = addPoint(start, x, y);
        const point = state.scene.sketch.points.at(-1)!;
        expect(point.x).toBeCloseTo(x, 9);
        expect(point.y).toBeCloseTo(y, 9);
      }
    }
  });

  it('refuses a literal duplicate coordinate, naming the point already there — same message the exact scene gives', () => {
    const withA = addPoint(createInitialState(), 2, -1.5);
    const a = withA.scene.sketch.points[0];
    const again = addPoint(withA, 2, -1.5);
    expect(again.scene.sketch.points).toHaveLength(1);
    expect(again.message?.text).toBe(`Здесь уже есть точка ${a.name}`);
    // A different spot still gets a genuinely new point.
    const b = addPoint(withA, 3, -1.5);
    expect(b.scene.sketch.points).toHaveLength(2);
  });

  it('names points in their own namespace, starting at A regardless of the figure', () => {
    const start = createInitialState();
    // The figure already has vertices named A..H (a cube); the sketch starts over.
    expect(start.scene.points.some((point) => point.name === 'A')).toBe(true);
    const state = addPoint(start, 0, 0);
    expect(state.scene.sketch.points.at(-1)!.name).toBe('A');
  });

  it('assigns a fresh id and the next free letter on every add, in sequence', () => {
    let state = createInitialState();
    const seen = new Set<string>();
    for (let i = 0; i < 10; i += 1) {
      state = addPoint(state, i, -i);
      const point = state.scene.sketch.points.at(-1)!;
      expect(seen.has(point.id)).toBe(false);
      seen.add(point.id);
    }
    expect(state.scene.sketch.points.map((p) => p.name)).toEqual(
      'ABCDEFGHKL'.split(''),
    );
  });
});

describe('sketch: renaming and deleting a point', () => {
  it('renames only the targeted point, and refuses a name already taken', () => {
    const withTwo = run(createInitialState(), { type: 'add-sketch-point', x: 0, y: 0 }, { type: 'add-sketch-point', x: 1, y: 1 });
    const [a, b] = withTwo.scene.sketch.points;
    const renamed = reducer(withTwo, { type: 'rename-sketch-point', id: a.id, name: 'M' });
    expect(renamed.scene.sketch.points.find((p) => p.id === a.id)?.name).toBe('M');
    expect(renamed.scene.sketch.points.find((p) => p.id === b.id)?.name).toBe('B');

    const clash = reducer(renamed, { type: 'rename-sketch-point', id: b.id, name: 'M' });
    expect(clash.scene.sketch.points.find((p) => p.id === b.id)?.name).toBe('B');
    expect(clash.message?.text).toContain('занято');
  });

  it('deleting a point cascades to every line naming it, and only those', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 1, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
    );
    const [a, b, c] = state.scene.sketch.points;
    state = run(
      state,
      { type: 'sketch-draw-point', id: a.id },
      { type: 'sketch-draw-point', id: b.id },
      { type: 'sketch-draw-point', id: c.id },
    );
    expect(state.scene.sketch.lines).toHaveLength(2);

    const afterDelete = reducer(state, { type: 'remove-sketch-point', id: b.id });
    expect(afterDelete.scene.sketch.points.map((p) => p.id)).toEqual([a.id, c.id]);
    expect(afterDelete.scene.sketch.lines).toHaveLength(0);
    expect(afterDelete.message?.undo).toBe(true);
  });
});

describe('sketch: drawing a line with the "draw" tool', () => {
  it('continues from the second point; tapping that endpoint again finishes the polyline', () => {
    const withPoints = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 3, y: 0 },
    );
    const [a, b] = withPoints.scene.sketch.points;

    const started = reducer(withPoints, { type: 'sketch-draw-point', id: a.id });
    expect(started.pendingSketchLineStart).toBe(a.id);

    const cancelled = reducer(started, { type: 'sketch-draw-point', id: a.id });
    expect(cancelled.pendingSketchLineStart).toBeNull();
    expect(cancelled.scene.sketch.lines).toHaveLength(0);

    const joined = run(withPoints, { type: 'sketch-draw-point', id: a.id }, { type: 'sketch-draw-point', id: b.id });
    expect(joined.scene.sketch.lines).toHaveLength(1);
    expect(joined.pendingSketchLineStart).toBe(b.id);
    const line = joined.scene.sketch.lines[0];
    expect([line.a, line.b].sort()).toEqual([a.id, b.id].sort());

    const finished = reducer(joined, { type: 'sketch-draw-point', id: b.id });
    expect(finished.pendingSketchLineStart).toBeNull();
    expect(finished.scene.sketch.lines).toEqual(joined.scene.sketch.lines);
  });

  it('a tap on empty space creates a point and continues the line — same act as an existing point', () => {
    const withPoint = addPoint(createInitialState(), 0, 0);
    const a = withPoint.scene.sketch.points[0];
    const started = reducer(withPoint, { type: 'sketch-draw-point', id: a.id });
    const finished = reducer(started, { type: 'sketch-draw-at', x: 4, y: 4 });
    expect(finished.scene.sketch.points).toHaveLength(2);
    expect(finished.scene.sketch.lines).toHaveLength(1);
  });

  it('builds a three-segment polyline without reselecting each previous endpoint', () => {
    const withPoints = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 2 },
      { type: 'add-sketch-point', x: 0, y: 2 },
    );
    const [a, b, c, d] = withPoints.scene.sketch.points.map((point) => point.id);
    const drawn = run(
      withPoints,
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'sketch-draw-point', id: c },
      { type: 'sketch-draw-point', id: d },
    );
    expect(drawn.scene.sketch.lines).toHaveLength(3);
    expect(drawn.pendingSketchLineStart).toBe(d);
  });

  it('switching tool cancels an unfinished line and removes the point drawn only for it', () => {
    // `sketch-draw-at` on empty space, with nothing pending, both creates a point and
    // starts the line there — the exact counterpart of `pendingSegmentPointIds` on the
    // scene's draw tool. Switching tool before a second tap must undo the creation.
    const started = reducer(createInitialState(), { type: 'sketch-draw-at', x: 3, y: 3 });
    expect(started.scene.sketch.points).toHaveLength(1);
    expect(started.pendingSketchLineStart).toBe(started.scene.sketch.points[0].id);

    const switched = reducer(started, { type: 'set-mode', mode: 'select' });
    expect(switched.pendingSketchLineStart).toBeNull();
    expect(switched.scene.sketch.points).toHaveLength(0);
  });

  it('switching tool never removes a point that already existed before the line started', () => {
    const withPoint = addPoint(createInitialState(), 0, 0);
    const a = withPoint.scene.sketch.points[0];
    const started = reducer(withPoint, { type: 'sketch-draw-point', id: a.id });
    expect(started.pendingSketchLineStart).toBe(a.id);

    const switched = reducer(started, { type: 'set-mode', mode: 'select' });
    expect(switched.pendingSketchLineStart).toBeNull();
    expect(switched.scene.sketch.points).toHaveLength(1);
  });

  it('treats a lone auto endpoint as transient across cancel, view/tool switch and Undo', () => {
    const start = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const revision = start.revision;
    const history = start.history;
    const started = reducer(start, { type: 'sketch-draw-at', x: 1, y: 2 });
    expect(started.pendingSketchLinePointIds).toHaveLength(1);
    expect(started.revision).toBe(revision);
    expect(started.history.past).toHaveLength(history.past.length + 1);

    for (const action of [
      { type: 'cancel-sketch-line' as const },
      { type: 'set-mode' as const, mode: 'select' as const },
      { type: 'undo' as const },
    ]) {
      const cancelled = reducer(started, action);
      expect(cancelled.scene.sketch.points).toEqual([]);
      expect(cancelled.pendingSketchLineStart).toBeNull();
      expect(cancelled.history).toEqual(history);
      expect(cancelled.revision).toBe(revision);
      expect(reducer(cancelled, { type: 'undo' })).toBe(cancelled);
    }

    const switched = reducer(started, { type: 'set-center-view', view: 'figure' });
    expect(switched.scene.sketch.points).toEqual([]);
    expect(switched.pendingSketchLineStart).toBeNull();
    expect(switched.history).toEqual(history);
    expect(switched.revision).toBe(revision + 1);
  });

  it('keeps an unfinished line through every switch that only says how the next point lands', () => {
    // The bug: a switch standing over the drawing — «Привязка к сетке», «К опорным
    // направлениям», the line type — settled the construction transaction, which deleted the
    // provisional first endpoint and dropped the whole polyline. None of them touches the
    // scene or the history, so none of them has any business ending a construction.
    const start = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const begun = reducer(start, { type: 'sketch-draw-at', x: 8, y: 9 });
    const first = begun.pendingSketchLineStart;
    expect(first).not.toBeNull();

    for (const action of [
      { type: 'set-sketch-grid-snap' as const, value: false },
      { type: 'set-sketch-anchor-snap' as const, value: false },
      { type: 'set-face-snap' as const, value: false },
      { type: 'set-sketch-draw-kind' as const, kind: 'ray' as const },
    ]) {
      const toggled = reducer(begun, action);
      expect(toggled.pendingSketchLineStart, action.type).toBe(first);
      expect(toggled.scene.sketch.points, action.type).toHaveLength(1);
      expect(toggled.history, action.type).toEqual(begun.history);
      // …and the switch itself still did what it was pressed for.
      expect(reducer(toggled, { type: 'sketch-draw-at', x: 12, y: 9 }).scene.sketch.lines).toHaveLength(1);
    }

    const kind = reducer(begun, { type: 'set-sketch-draw-kind', kind: 'ray' });
    expect(reducer(kind, { type: 'sketch-draw-at', x: 12, y: 9 }).scene.sketch.lines[0].kind).toBe('ray');
  });

  it('opens the sketch with the hand, and never takes a chosen tool away on a save', () => {
    // The tool is stored neither in the document nor in `PresentationState`, so every load
    // and every opened task starts from the default of whichever page opens: the sketch
    // opens with «Обзор».
    const fresh = createInitialState();
    expect(fresh.mode).toBe('select'); // the workspace opens on «Фигура»

    const onSketch = reducer(fresh, { type: 'set-center-view', view: 'sketch' });
    const document = toDocumentState(onSketch);
    expect(document.presentation.centerView).toBe('sketch');

    const building = reducer(fresh, { type: 'set-mode', mode: 'points' });
    const reopened = reducer(building, { type: 'apply-document', document });
    expect(reopened.mode).toBe('pan');

    // …while on the 3D figure the default is the old one.
    const figureDocument = toDocumentState(fresh);
    expect(reducer(reopened, { type: 'apply-document', document: figureDocument }).mode).toBe('select');

    // Acknowledging a save preserves the current document and the chosen tool.
    const working = reducer(reopened, { type: 'set-mode', mode: 'draw' });
    const saved = reducer(working, {
      type: 'apply-saved',
      document: toDocumentState(working),
      base: working.revision,
      sourceDocumentId: working.documentId,
    });
    expect(saved.mode).toBe('draw');
  });

  it('keeps a tool that was chosen by hand when the view changes, and hands the page default over', () => {
    const start = reducer(createInitialState(), { type: 'set-mode', mode: 'points' });
    const onSketch = reducer(start, { type: 'set-center-view', view: 'sketch' });
    expect(onSketch.mode).toBe('points');

    // The sketch has no «Перенести точку» — the page default takes its place.
    const moving = reducer(createInitialState(), { type: 'set-mode', mode: 'move' });
    expect(reducer(moving, { type: 'set-center-view', view: 'sketch' }).mode).toBe('pan');

    // The default travels with the drawing: nobody chose «Выбрать» on the figure, that is
    // simply what it opened with, so the sketch opens with its own hand…
    const fresh = createInitialState();
    expect(fresh.mode).toBe('select');
    const opened = reducer(fresh, { type: 'set-center-view', view: 'sketch' });
    expect(opened.mode).toBe('pan');

    // …and the other way round. The round trip sketch → figure → sketch comes back on the
    // hand rather than on «Выбрать»: the hand used to be replaced on the figure, and the
    // «Выбрать» that came back was valid on the sketch and so stayed for good.
    const onFigure = reducer(opened, { type: 'set-center-view', view: 'figure' });
    expect(onFigure.mode).toBe('select');
    expect(reducer(onFigure, { type: 'set-center-view', view: 'sketch' }).mode).toBe('pan');

    // A tool picked by hand survives the round trip.
    const chosen = reducer(opened, { type: 'set-mode', mode: 'draw' });
    const roundTrip = reducer(reducer(chosen, { type: 'set-center-view', view: 'figure' }), { type: 'set-center-view', view: 'sketch' });
    expect(roundTrip.mode).toBe('draw');
  });

  it('keeps an unfinished line through “Pan” and continues it on the way back', () => {
    const start = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const begun = run(start, { type: 'set-mode', mode: 'draw' }, { type: 'sketch-draw-at', x: 8, y: 9 });
    const first = begun.pendingSketchLineStart;
    expect(first).not.toBeNull();

    // «Обзор» builds nothing — it stands exactly where the held Space bar used to, and that
    // never touched a polyline.
    const panning = reducer(begun, { type: 'set-mode', mode: 'pan' });
    expect(panning.mode).toBe('pan');
    expect(panning.pendingSketchLineStart).toBe(first);
    expect(panning.scene.sketch.points).toHaveLength(1);

    const back = reducer(panning, { type: 'set-mode', mode: 'draw' });
    expect(back.pendingSketchLineStart).toBe(first);
    expect(reducer(back, { type: 'sketch-draw-at', x: 12, y: 9 }).scene.sketch.lines).toHaveLength(1);

    // Leaving «Обзор» for another occupation is an ordinary tool change, and the
    // construction is cancelled along with the point created only for it.
    const elsewhere = reducer(panning, { type: 'set-mode', mode: 'select' });
    expect(elsewhere.pendingSketchLineStart).toBeNull();
    expect(elsewhere.scene.sketch.points).toEqual([]);
    expect(elsewhere.history).toEqual(start.history);
  });

  it('settles a provisional endpoint before a task edit and keeps its Undo/Redo free of orphans', () => {
    const start = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const begun = reducer(start, { type: 'sketch-draw-at', x: 8, y: 9 });
    const tasked = reducer(begun, { type: 'set-task-kind', kind: 'triangle-area' });
    expect(tasked.scene.sketch.points).toEqual([]);
    expect(tasked.pendingSketchLineStart).toBeNull();
    expect(tasked.taskKind).toBe('triangle-area');
    expect(tasked.history.past).toHaveLength(start.history.past.length + 1);

    const undone = reducer(tasked, { type: 'undo' });
    expect(undone.taskKind).toBe(start.taskKind);
    expect(undone.scene.sketch.points).toEqual([]);
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.taskKind).toBe('triangle-area');
    expect(redone.scene.sketch.points).toEqual([]);
  });

  it('serializes provisional sketch construction and an active sketch drag from settled origins', () => {
    const start = createInitialState();
    const begun = reducer(start, { type: 'sketch-draw-at', x: 8, y: 9 });
    expect(toDocumentState(begun).scene.sketch).toEqual(start.scene.sketch);
    expect(toDraftHistoryRecord(begun).history).toEqual(toDraftHistoryRecord(start).history);

    const withPoint = reducer(start, { type: 'add-sketch-point', x: 1, y: 2 });
    const point = withPoint.scene.sketch.points[0];
    const moved = run(
      withPoint,
      { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } },
      { type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: 4, dy: -3 },
    );
    expect(moved.scene.sketch.points[0]).toMatchObject({ x: 5, y: -1 });
    expect(toDocumentState(moved).scene.sketch).toEqual(withPoint.scene.sketch);
    expect(toDraftHistoryRecord(moved).history).toEqual(toDraftHistoryRecord(withPoint).history);
  });

  it('commits the first auto-ended sketch line as one revision and one Undo step', () => {
    const start = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const begun = reducer(start, { type: 'sketch-draw-at', x: 0, y: 0 });
    const finished = reducer(begun, { type: 'sketch-draw-at', x: 3, y: 0 });
    expect(finished.scene.sketch.lines).toHaveLength(1);
    expect(finished.revision).toBe(start.revision + 1);
    expect(finished.history.past).toHaveLength(start.history.past.length + 1);
    const undone = reducer(finished, { type: 'undo' });
    expect(undone.scene.sketch.points).toEqual([]);
    expect(undone.scene.sketch.lines).toEqual([]);
  });
});

describe('sketch: line properties are assigned on the selected line', () => {
  function lineState(): { state: AppState; id: string } {
    const joined = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
    );
    const [a, b] = joined.scene.sketch.points;
    const withLine = run(
      joined,
      { type: 'sketch-draw-point', id: a.id },
      { type: 'sketch-draw-point', id: b.id },
    );
    return { state: withLine, id: withLine.scene.sketch.lines[0].id };
  }

  it('dashed is assigned, not flipped, so a repeated choice is not a change', () => {
    const { state, id } = lineState();
    const dashed = reducer(state, { type: 'set-sketch-line-dashed', id, value: true });
    const again = reducer(dashed, { type: 'set-sketch-line-dashed', id, value: true });
    const solid = reducer(again, { type: 'set-sketch-line-dashed', id, value: false });
    expect(dashed.scene.sketch.lines.find((l) => l.id === id)?.dashed).toBe(true);
    // The inspector's control is a radio group: pressing the option already chosen must
    // leave the document — and therefore the Undo history — exactly where it was.
    expect(again.scene).toBe(dashed.scene);
    expect(solid.scene.sketch.lines.find((l) => l.id === id)?.dashed).toBe(false);
  });

  it('equal marks accept 0..3 and parallel marks 0..2, each assigned directly', () => {
    const { state, id } = lineState();
    for (const value of [1, 2, 3, 0] as const) {
      const next = reducer(state, { type: 'set-sketch-line-equal-marks', id, value });
      expect(next.scene.sketch.lines.find((l) => l.id === id)?.equalMarks).toBe(value);
    }
    for (const value of [1, 2, 0] as const) {
      const next = reducer(state, { type: 'set-sketch-line-parallel-marks', id, value });
      expect(next.scene.sketch.lines.find((l) => l.id === id)?.parallelMarks).toBe(value);
    }
  });

  it('deleting the line leaves its deliberately placed endpoints untouched', () => {
    // `lineState` joins two points placed with «Поставить точку» — neither is a
    // by-product of the line, so both must survive it, and the message must not claim
    // any point went with it.
    const { state, id } = lineState();
    const pointCount = state.scene.sketch.points.length;
    const after = reducer(state, { type: 'remove-sketch-line', id });
    expect(after.scene.sketch.lines).toHaveLength(0);
    expect(after.scene.sketch.points).toHaveLength(pointCount);
    expect(after.message?.text).toBe('Линия наброска удалена');
    expect(after.message?.undo).toBe(true);
  });

  it('keeps the next sketch line kind sticky without revising the document', () => {
    const initial = createInitialState();
    const selected = reducer(initial, { type: 'set-sketch-draw-kind', kind: 'vector' });
    expect(selected.sketchDrawKind).toBe('vector');
    expect(selected.revision).toBe(initial.revision);
    expect(selected.history).toEqual(initial.history);

    const withPoints = run(
      selected,
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 1, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
    );
    const [a, b, c] = withPoints.scene.sketch.points;
    const drawn = run(
      withPoints,
      { type: 'sketch-draw-point', id: a.id },
      { type: 'sketch-draw-point', id: b.id },
      { type: 'sketch-draw-point', id: c.id },
    );
    expect(drawn.scene.sketch.lines.map((line) => line.kind)).toEqual(['vector', 'vector']);
    expect(drawn.sketchDrawKind).toBe('vector');
  });

  it('reverses a directed line in one undoable action', () => {
    const { state, id } = lineState();
    const directed = reducer(state, { type: 'set-sketch-line-kind', id, kind: 'ray' });
    const before = directed.scene.sketch.lines[0];
    const reversed = reducer(directed, { type: 'reverse-sketch-line', id });
    expect(reversed.scene.sketch.lines[0]).toMatchObject({ a: before.b, b: before.a });
    expect(reducer(reversed, { type: 'undo' }).scene.sketch.lines[0]).toMatchObject({ a: before.a, b: before.b });
  });

  it('reports line kind/reverse collisions without revising or adding history', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
    );
    const [a, b] = state.scene.sketch.points.map((point) => point.id);
    state = run(
      state,
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'cancel-sketch-line' },
      { type: 'set-sketch-draw-kind', kind: 'ray' },
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'cancel-sketch-line' },
      { type: 'sketch-draw-point', id: b },
      { type: 'sketch-draw-point', id: a },
      { type: 'cancel-sketch-line' },
    );
    const segment = state.scene.sketch.lines.find((line) => (line.kind ?? 'segment') === 'segment')!;
    const forward = state.scene.sketch.lines.find((line) => line.kind === 'ray' && line.a === a)!;
    const history = state.history;
    const revision = state.revision;
    const scene = state.scene;

    const kindCollision = reducer(state, { type: 'set-sketch-line-kind', id: segment.id, kind: 'ray' });
    expect(kindCollision.message?.text).toBe('Такая линия уже существует');
    expect(kindCollision.scene).toBe(scene);
    expect(kindCollision.history).toBe(history);
    expect(kindCollision.revision).toBe(revision);

    const reverseCollision = reducer(state, { type: 'reverse-sketch-line', id: forward.id });
    expect(reverseCollision.message?.text).toBe('Такая линия уже существует');
    expect(reverseCollision.scene).toBe(scene);
    expect(reverseCollision.history).toBe(history);
    expect(reverseCollision.revision).toBe(revision);
    expect(reducer(state, { type: 'set-sketch-line-kind', id: segment.id, kind: 'segment' })).toBe(state);
    expect(reducer(state, { type: 'reverse-sketch-line', id: segment.id })).toBe(state);
  });
});

describe('sketch: deleting a line removes only the endpoints it created for itself', () => {
  /** Draws a line by tapping empty canvas twice — both ends are the draw tool's own by-product. */
  function drawByTapping(state: AppState, ends: [[number, number], [number, number]]): AppState {
    return run(
      state,
      { type: 'sketch-draw-at', x: ends[0][0], y: ends[0][1] },
      { type: 'sketch-draw-at', x: ends[1][0], y: ends[1][1] },
    );
  }

  it('both taps on empty canvas: the line and both its points disappear together', () => {
    const drawn = drawByTapping(createInitialState(), [[0, 0], [3, 0]]);
    expect(drawn.scene.sketch.points).toHaveLength(2);
    expect(drawn.scene.sketch.lines).toHaveLength(1);
    expect(drawn.scene.sketch.points.every((p) => p.origin === 'line')).toBe(true);

    const line = drawn.scene.sketch.lines[0];
    const after = reducer(drawn, { type: 'remove-sketch-line', id: line.id });
    expect(after.scene.sketch.lines).toHaveLength(0);
    expect(after.scene.sketch.points).toHaveLength(0);
    expect(after.message?.text).toBe('Линия наброска удалена; вместе с ней 2 точки');
    expect(after.message?.undo).toBe(true);

    // One undo step restores the line and both its points, not one step per object.
    const undone = reducer(after, { type: 'undo' });
    expect(undone.scene.sketch).toEqual(drawn.scene.sketch);
  });

  it('one tap on an existing, deliberately placed point: only the tapped-empty end goes', () => {
    const placed = addPoint(createInitialState(), 0, 0);
    const a = placed.scene.sketch.points[0];
    const drawn = run(
      placed,
      { type: 'sketch-draw-point', id: a.id },
      { type: 'sketch-draw-at', x: 3, y: 3 },
    );
    expect(drawn.scene.sketch.points).toHaveLength(2);
    const b = drawn.scene.sketch.points.find((p) => p.id !== a.id)!;
    expect(a.origin).toBeUndefined();
    expect(b.origin).toBe('line');

    const line = drawn.scene.sketch.lines[0];
    const after = reducer(drawn, { type: 'remove-sketch-line', id: line.id });
    expect(after.scene.sketch.points.map((p) => p.id)).toEqual([a.id]);
    expect(after.message?.text).toBe('Линия наброска удалена; вместе с ней 1 точка');
  });

  it('a point shared by two drawn lines survives deleting one of them, and goes with the other', () => {
    // A (deliberate) — B (implicit, drawn tapping empty canvas) — C (implicit, same): B
    // is the shared point, born from the first line and reused by the second.
    const placed = addPoint(createInitialState(), 0, 0);
    const a = placed.scene.sketch.points[0];
    const withFirstLine = run(
      placed,
      { type: 'sketch-draw-point', id: a.id },
      { type: 'sketch-draw-at', x: 2, y: 0 },
    );
    const b = withFirstLine.scene.sketch.points.find((p) => p.id !== a.id)!;
    const withSecondLine = run(
      withFirstLine,
      { type: 'sketch-draw-at', x: 4, y: 0 },
    );
    const c = withSecondLine.scene.sketch.points.find((p) => p.id !== a.id && p.id !== b.id)!;
    expect(withSecondLine.scene.sketch.lines).toHaveLength(2);
    const [lineAB, lineBC] = withSecondLine.scene.sketch.lines;

    // Deleting A–B first: A was placed on purpose and B is still named by B–C, so both survive.
    const afterFirst = reducer(withSecondLine, { type: 'remove-sketch-line', id: lineAB.id });
    expect(afterFirst.scene.sketch.points.map((p) => p.id).sort()).toEqual([a.id, b.id, c.id].sort());
    expect(afterFirst.message?.text).toBe('Линия наброска удалена');

    // Deleting B–C next: nothing names B or C any more (B's other line is already gone),
    // so both — implicit endpoints of this now-last line — go with it. A stays: it was
    // placed on purpose and never was this line's own endpoint.
    const afterSecond = reducer(afterFirst, { type: 'remove-sketch-line', id: lineBC.id });
    expect(afterSecond.scene.sketch.points.map((p) => p.id)).toEqual([a.id]);
    expect(afterSecond.message?.text).toBe('Линия наброска удалена; вместе с ней 2 точки');
  });

  it('keeps angle endpoints and round-trips after deleting the line that created them', () => {
    let state = run(
      createInitialState(),
      { type: 'sketch-draw-at', x: 0, y: 0 },
      { type: 'sketch-draw-at', x: 3, y: 0 },
      { type: 'cancel-sketch-line' },
      { type: 'add-sketch-point', x: 0, y: 2 },
    );
    const [a, b, c] = state.scene.sketch.points.map((point) => point.id);
    state = run(
      state,
      { type: 'sketch-angle-pick', id: a },
      { type: 'sketch-angle-pick', id: b },
      { type: 'sketch-angle-pick', id: c },
    );
    const lineId = state.scene.sketch.lines[0].id;

    const after = reducer(state, { type: 'remove-sketch-line', id: lineId });

    expect(after.scene.sketch.points.map((point) => point.id)).toEqual([a, b, c]);
    expect(after.scene.sketch.angles).toHaveLength(1);
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(after))));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.scene.sketch).toEqual(after.scene.sketch);
  });

  it('says so when three taps name a corner that is already marked', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 3, y: 0 },
      { type: 'add-sketch-point', x: 0, y: 2 },
    );
    const [a, b, c] = state.scene.sketch.points.map((point) => point.id);
    const picks: Action[] = [
      { type: 'sketch-angle-pick', id: b },
      { type: 'sketch-angle-pick', id: a },
      { type: 'sketch-angle-pick', id: c },
    ];
    state = run(state, ...picks);
    expect(state.scene.sketch.angles).toHaveLength(1);
    expect(state.message).toBeNull();

    // ∠ABC and ∠CBA are the same corner, so the second attempt has nothing to create.
    // It must not therefore look like three taps that did nothing at all.
    const again = run(state, ...picks.slice(0, 2), { type: 'sketch-angle-pick', id: c });
    expect(again.scene.sketch.angles).toHaveLength(1);
    expect(again.pendingSketchAnglePointIds).toEqual([]);
    expect(again.message?.text).toContain('уже отмечен');
  });
});

describe('sketch: blobs and labels', () => {
  it('adds, relabels and removes a blob independently of others', () => {
    const path: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const withTwo = run(
      createInitialState(),
      { type: 'add-sketch-blob', path },
      { type: 'add-sketch-blob', path },
    );
    const [first, second] = withTwo.scene.sketch.blobs;
    // A plane is born named, the way a sketch point is born «A»: the textbook always
    // says «плоскость α», never «this unlabelled cloud».
    expect([first.label, second.label]).toEqual(['α', 'β']);

    const relabelled = reducer(withTwo, { type: 'relabel-sketch-blob', id: first.id, label: 'γ' });
    expect(relabelled.scene.sketch.blobs.find((b) => b.id === first.id)?.label).toBe('γ');
    expect(relabelled.scene.sketch.blobs.find((b) => b.id === second.id)?.label).toBe('β');

    const removed = reducer(relabelled, { type: 'remove-sketch-blob', id: first.id });
    expect(removed.scene.sketch.blobs.map((b) => b.id)).toEqual([second.id]);
  });

  it('names each new plane with the first Greek letter nothing else is using', () => {
    const path: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    // Enumerated rather than sampled: the defect would live in which letter is free, so
    // every prefix of the alphabet is grown, and then a gap is opened at each position in
    // turn and the freed letter must be the one the next plane takes.
    for (let count = 1; count <= 6; count += 1) {
      let state = createInitialState();
      for (let i = 0; i < count; i += 1) state = reducer(state, { type: 'add-sketch-blob', path });
      expect(state.scene.sketch.blobs.map((b) => b.label)).toEqual(['α', 'β', 'γ', 'δ', 'ε', 'σ'].slice(0, count));

      for (let gap = 0; gap < count; gap += 1) {
        const freed = state.scene.sketch.blobs[gap];
        const withGap = reducer(state, { type: 'remove-sketch-blob', id: freed.id });
        const refilled = reducer(withGap, { type: 'add-sketch-blob', path });
        expect(refilled.scene.sketch.blobs.at(-1)?.label).toBe(freed.label);
      }
    }
  });

  it('adds, edits and removes a label independently of others', () => {
    const withTwo = run(
      createInitialState(),
      { type: 'add-sketch-label', x: 0, y: 0 },
      { type: 'add-sketch-label', x: 1, y: 1 },
    );
    const [first, second] = withTwo.scene.sketch.labels;
    const edited = reducer(withTwo, { type: 'edit-sketch-label', id: first.id, text: 'AB ∥ CD' });
    expect(edited.scene.sketch.labels.find((l) => l.id === first.id)?.text).toBe('AB ∥ CD');
    expect(edited.scene.sketch.labels.find((l) => l.id === second.id)?.text).toBe('');

    const removed = reducer(edited, { type: 'remove-sketch-label', id: first.id });
    expect(removed.scene.sketch.labels.map((l) => l.id)).toEqual([second.id]);
  });
});

describe('sketch: inserting a ready-made preset', () => {
  it('fills an empty sketch with every preset, each in one undo step', () => {
    for (const preset of SKETCH_PRESETS) {
      const start = createInitialState();
      expect(start.scene.sketch.points).toHaveLength(0);
      const historyBefore = start.history.past.length;

      const inserted = reducer(start, { type: 'insert-sketch-preset', id: preset.id });
      expect(inserted.scene.sketch.points.length).toBeGreaterThan(0);
      expect(inserted.history.past).toHaveLength(historyBefore + 1);

      const undone = reducer(inserted, { type: 'undo' });
      expect(undone.scene.sketch).toEqual(start.scene.sketch);
    }
  });

  it('replaces existing sketch content rather than merging into it', () => {
    const withPoint = reducer(createInitialState(), { type: 'add-sketch-point', x: 0, y: 0 });
    const preset = SKETCH_PRESETS[0];
    const inserted = reducer(withPoint, { type: 'insert-sketch-preset', id: preset.id });
    // The hand-placed point is gone: the sketch is exactly the preset's own content.
    expect(inserted.scene.sketch).toEqual(preset.build());
  });

  it('does nothing for an unknown preset id', () => {
    const start = createInitialState();
    const after = reducer(start, { type: 'insert-sketch-preset', id: 'not-a-real-preset' });
    expect(after).toBe(start);
  });

  it('never invalidates an already computed solution, like every other sketch edit', () => {
    const solved = reducer(createInitialState(), { type: 'solve' });
    const inserted = reducer(solved, { type: 'insert-sketch-preset', id: SKETCH_PRESETS[0].id });
    expect(inserted.solved).toBe(true);
    expect(inserted.taskKind).toBe(solved.taskKind);
    expect(inserted.slots).toBe(solved.slots);
  });
});

describe('sketch: clearing (“Clear the sketch”)', () => {
  it('empties every drawn point, line, blob and label in one undo step', () => {
    const drawn = reducer(
      reducer(
        reducer(createInitialState(), { type: 'insert-sketch-preset', id: SKETCH_PRESETS[0].id }),
        { type: 'add-sketch-blob', path: [[0, 0], [1, 0], [1, 1], [0, 1]] },
      ),
      { type: 'add-sketch-label', x: 2, y: 2 },
    );
    expect(drawn.scene.sketch.points.length).toBeGreaterThan(0);
    expect(drawn.scene.sketch.blobs.length).toBeGreaterThan(0);
    expect(drawn.scene.sketch.labels.length).toBeGreaterThan(0);
    const historyBefore = drawn.history.past.length;

    const cleared = reducer(drawn, { type: 'clear-sketch' });
    expect(cleared.scene.sketch).toEqual(emptySketch());
    expect(cleared.history.past).toHaveLength(historyBefore + 1);

    const undone = reducer(cleared, { type: 'undo' });
    expect(undone.scene.sketch).toEqual(drawn.scene.sketch);
  });

  it('does nothing to an already-empty sketch', () => {
    const start = createInitialState();
    expect(start.scene.sketch.points).toHaveLength(0);
    const after = reducer(start, { type: 'clear-sketch' });
    expect(after).toBe(start);
  });

  it('never invalidates an already computed solution, like every other sketch edit', () => {
    const solved = reducer(
      reducer(createInitialState(), { type: 'add-sketch-point', x: 0, y: 0 }),
      { type: 'solve' },
    );
    const cleared = reducer(solved, { type: 'clear-sketch' });
    expect(cleared.solved).toBe(true);
    expect(cleared.taskKind).toBe(solved.taskKind);
    expect(cleared.slots).toBe(solved.slots);
  });
});

describe('sketch: dragging is one undo step per gesture', () => {
  it('a whole point drag — begin, several moves, end — undoes in one step', () => {
    const withPoint = addPoint(createInitialState(), 0, 0);
    const point = withPoint.scene.sketch.points[0];
    const before = withPoint.scene;

    let state = reducer(withPoint, { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } });
    for (const step of [0.5, 0.5, 0.5, 0.5]) {
      state = reducer(state, { type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: step, dy: 0 });
    }
    state = reducer(state, { type: 'sketch-drag-end' });

    expect(state.scene.sketch.points[0].x).toBeCloseTo(2, 9);
    // One step for placing the point, one more for the whole drag gesture — not one per move.
    expect(state.history.past).toHaveLength(2);
    expect(reducer(state, { type: 'undo' }).scene).toBe(before);
  });

  it('an aborted drag returns the point and leaves no undo step of its own', () => {
    const withPoint = addPoint(createInitialState(), 0, 0);
    const point = withPoint.scene.sketch.points[0];
    const before = withPoint.scene;
    const historyBeforeDrag = withPoint.history.past.length;

    let state = reducer(withPoint, { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } });
    state = reducer(state, { type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: 3, dy: 0 });
    expect(state.scene).not.toBe(before);

    state = reducer(state, { type: 'sketch-drag-cancel' });
    expect(state.scene).toBe(before);
    expect(state.dragging).toBe(false);
    expect(state.history.past).toHaveLength(historyBeforeDrag);
  });

  it('dragging away and exactly back creates neither a revision nor an undo step', () => {
    const withPoint = addPoint(createInitialState(), 0, 0);
    const point = withPoint.scene.sketch.points[0];
    const historyLength = withPoint.history.past.length;
    const revision = withPoint.revision;
    const after = run(
      withPoint,
      { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } },
      { type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: 4, dy: -2 },
      { type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: -4, dy: 2 },
      { type: 'sketch-drag-end' },
    );
    expect(after.scene).toBe(withPoint.scene);
    expect(after.history.past).toHaveLength(historyLength);
    expect(after.revision).toBe(revision);
  });

  it('ignores move and end actions outside a started drag transaction', () => {
    const withPoint = addPoint(createInitialState(), 0, 0);
    const point = withPoint.scene.sketch.points[0];
    expect(reducer(withPoint, {
      type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: 1, dy: 1,
    })).toBe(withPoint);
    expect(reducer(withPoint, { type: 'sketch-drag-end' })).toBe(withPoint);
  });

  it('rejects mismatched targets and late sketch frames after end or cancel', () => {
    const withPoints = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
    );
    const [first, second] = withPoints.scene.sketch.points;
    const started = reducer(withPoints, { type: 'sketch-drag-start', target: { kind: 'point', id: first.id } });
    const wrongMove: Action = {
      type: 'sketch-drag-move', target: { kind: 'point', id: second.id }, dx: 1, dy: 0,
    };
    expect(reducer(started, wrongMove)).toBe(started);
    expect(reducer(started, { type: 'drag-end' })).toBe(started);

    const move: Action = {
      type: 'sketch-drag-move', target: { kind: 'point', id: first.id }, dx: 1, dy: 0,
    };
    const ended = reducer(reducer(started, move), { type: 'sketch-drag-end' });
    expect(reducer(ended, move)).toBe(ended);
    const cancelled = reducer(started, { type: 'sketch-drag-cancel' });
    expect(reducer(cancelled, move)).toBe(cancelled);
  });

  it('preserves the oldest history and redo for cancelled and net-zero drags at the cap', () => {
    let capped = createInitialState();
    for (let index = 0; index < 35; index += 1) {
      capped = reducer(capped, { type: 'add-sketch-point', x: index, y: index });
    }
    const future = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [future] } };
    const history = capped.history;
    const point = capped.scene.sketch.points[0];
    const started = reducer(capped, { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } });
    expect(started.history.past).toHaveLength(31);
    expect(reducer(started, { type: 'sketch-drag-cancel' }).history).toEqual(history);
    expect(reducer(started, { type: 'sketch-drag-end' }).history).toEqual(history);
  });

  it('ignores keyboard nudge inside a pointer transaction, so cancel and Undo share one origin', () => {
    const withPoint = reducer(createInitialState(), { type: 'add-sketch-point', x: 0, y: 0 });
    const point = withPoint.scene.sketch.points[0];
    const started = reducer(withPoint, { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } });
    const moved = reducer(started, {
      type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: 2, dy: 0,
    });
    const nudged = reducer(moved, {
      type: 'nudge-sketch-objects', refs: [{ kind: 'point', id: point.id }], dx: 1, dy: 0,
    });
    expect(nudged).toBe(moved);
    expect(nudged.history.past).toHaveLength(withPoint.history.past.length + 1);

    const cancelled = reducer(nudged, { type: 'sketch-drag-cancel' });
    expect(cancelled.scene.sketch.points[0].x).toBe(0);
    expect(cancelled.history).toEqual(withPoint.history);

    const ended = reducer(moved, { type: 'sketch-drag-end' });
    expect(ended.scene.sketch.points[0].x).toBe(2);
    expect(reducer(ended, { type: 'undo' }).scene.sketch.points[0].x).toBe(0);
  });

  it('dragging a label and a blob both work the same way', () => {
    const withLabel = run(createInitialState(), { type: 'add-sketch-label', x: 0, y: 0 });
    const label = withLabel.scene.sketch.labels[0];
    const draggedLabel = run(
      withLabel,
      { type: 'sketch-drag-start', target: { kind: 'label', id: label.id } },
      { type: 'sketch-drag-move', target: { kind: 'label', id: label.id }, dx: 2, dy: -1 },
      { type: 'sketch-drag-end' },
    );
    expect(draggedLabel.scene.sketch.labels[0]).toMatchObject({ x: 2, y: -1 });

    const path: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const withBlob = run(createInitialState(), { type: 'add-sketch-blob', path });
    const blob = withBlob.scene.sketch.blobs[0];
    const draggedBlob = run(
      withBlob,
      { type: 'sketch-drag-start', target: { kind: 'blob', id: blob.id } },
      { type: 'sketch-drag-move', target: { kind: 'blob', id: blob.id }, dx: 1, dy: 1 },
      { type: 'sketch-drag-end' },
    );
    expect(draggedBlob.scene.sketch.blobs[0].path).toEqual(path.map(([x, y]): [number, number] => [x + 1, y + 1]));
  });
});

describe('sketch: isolation from the task and the solver', () => {
  it('sketch edits never touch task kind, slots, statement or the solved flag', () => {
    const start = createInitialState();
    const solved = reducer(start, { type: 'solve' });
    const withSketch = run(
      solved,
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-label', x: 1, y: 1 },
      { type: 'add-sketch-blob', path: [[0, 0], [1, 0], [1, 1]] },
    );
    expect(withSketch.taskKind).toBe(solved.taskKind);
    expect(withSketch.slots).toBe(solved.slots);
    expect(withSketch.statement).toBe(solved.statement);
    expect(withSketch.solved).toBe(true);
  });

  it('dragging a sketch point also leaves a computed solution alone', () => {
    const start = createInitialState();
    const withPoint = addPoint(start, 0, 0);
    const solved = reducer(withPoint, { type: 'solve' });
    const point = solved.scene.sketch.points[0];

    const dragged = run(
      solved,
      { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } },
      { type: 'sketch-drag-move', target: { kind: 'point', id: point.id }, dx: 2, dy: 2 },
      { type: 'sketch-drag-end' },
    );
    expect(dragged.solved).toBe(true);
    expect(dragged.revealed).toBe(solved.revealed);
  });

  it('keeps a solution when switching tools finishes a drawn polyline', () => {
    const solved = reducer(createInitialState(), { type: 'solve' });
    const drawn = run(
      solved,
      { type: 'sketch-draw-at', x: 0, y: 0 },
      { type: 'sketch-draw-at', x: 3, y: 0 },
    );
    expect(drawn.solved).toBe(true);
    const switched = reducer(drawn, { type: 'set-mode', mode: 'select' });
    expect(switched.pendingSketchLineStart).toBeNull();
    expect(switched.solved).toBe(true);
    expect(switched.solutionStale).toBe(false);
  });

  it('does not revise or add history for an active segmented value or an idle finish', () => {
    const withPoints = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
    );
    const [a, b] = withPoints.scene.sketch.points.map((point) => point.id);
    const withLine = run(withPoints, { type: 'sketch-draw-point', id: a }, { type: 'sketch-draw-point', id: b });
    const finished = reducer(withLine, { type: 'cancel-sketch-line' });
    const lineId = finished.scene.sketch.lines[0].id;
    const sameKind = reducer(finished, { type: 'set-sketch-line-kind', id: lineId, kind: 'segment' });
    expect(sameKind).toBe(finished);
    expect(reducer(sameKind, { type: 'cancel-sketch-line' })).toBe(sameKind);
  });

  it('does not revise or add history for stale-only group move and delete refs', () => {
    const state = reducer(createInitialState(), { type: 'add-sketch-point', x: 0, y: 0 });
    const stale = [{ kind: 'point' as const, id: 'gone' }, { kind: 'line' as const, id: 'gone' }];
    const moved = reducer(state, { type: 'nudge-sketch-objects', refs: stale, dx: 1, dy: 0 });
    expect(moved).toBe(state);
    expect(reducer(state, { type: 'remove-sketch-objects', refs: stale })).toBe(state);
  });

  it('keeps identity for the stale-id sketch action matrix', () => {
    const state = createInitialState();
    const staleActions: Action[] = [
      { type: 'rename-sketch-point', id: 'gone', name: 'Q' },
      { type: 'set-sketch-line-dashed', id: 'gone', value: true },
      { type: 'set-sketch-line-equal-marks', id: 'gone', value: 2 },
      { type: 'set-sketch-line-parallel-marks', id: 'gone', value: 1 },
      { type: 'set-sketch-line-occluded-by-list', id: 'gone', blobIds: ['also-gone'] },
      { type: 'relabel-sketch-blob', id: 'gone', label: 'β' },
      { type: 'set-sketch-blob-geometry', id: 'gone', geometry: { width: 2, height: 2, rotation: 0 } },
      { type: 'edit-sketch-label', id: 'gone', text: 'x' },
      { type: 'set-sketch-stroke-dashed', id: 'gone', value: true },
      { type: 'set-sketch-circle-style', id: 'gone', style: 'dashed' },
      { type: 'set-sketch-circle-geometry', id: 'gone', geometry: { cx: 0, cy: 0, rx: 2, ry: 2, rotation: 0 } },
      { type: 'set-sketch-angle-square', id: 'gone', value: true },
      { type: 'set-sketch-angle-arcs', id: 'gone', value: 2 },
    ];
    for (const action of staleActions) expect(reducer(state, action)).toBe(state);
  });

  it('rejects every non-finite or too-short sketch primitive without revision, history or reload loss', () => {
    const state = createInitialState();
    const invalid: Action[] = [
      { type: 'add-sketch-point', x: Number.NaN, y: 0 },
      { type: 'add-sketch-point', x: 0, y: Number.POSITIVE_INFINITY },
      { type: 'sketch-draw-at', x: Number.NEGATIVE_INFINITY, y: 0 },
      { type: 'add-sketch-blob', path: [] },
      { type: 'add-sketch-blob', path: [[0, 0], [1, 0]] },
      { type: 'add-sketch-blob', path: [[0, 0], [1, 0], [Number.NaN, 1]] },
      { type: 'add-sketch-label', x: Number.POSITIVE_INFINITY, y: 0 },
      { type: 'add-sketch-stroke', path: [[0, 0]] },
      { type: 'add-sketch-stroke', path: [[0, 0], [1, Number.NEGATIVE_INFINITY]] },
      { type: 'add-sketch-circle', cx: Number.NaN, cy: 0, rx: 1, ry: 1 },
      { type: 'add-sketch-circle', cx: 0, cy: 0, rx: Number.POSITIVE_INFINITY, ry: 1 },
      { type: 'add-sketch-circle', cx: 0, cy: 0, rx: 0.01, ry: 1 },
    ];

    for (const action of invalid) {
      const next = reducer(state, action);
      expect(next).toBe(state);
      expect(next.revision).toBe(state.revision);
      expect(next.history).toBe(state.history);
      expect(parseDocument(JSON.parse(JSON.stringify(toDocumentState(next)))).ok).toBe(true);
    }
  });

  it('rejects malformed sketch enum and mark-count actions without persistence loss', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 4, y: 0 },
      { type: 'add-sketch-point', x: 1, y: 3 },
    );
    const [a, b, c] = state.scene.sketch.points.map((point) => point.id);
    state = run(
      state,
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'cancel-sketch-line' },
      { type: 'add-sketch-circle', cx: 2, cy: 1, rx: 1, ry: 0.5 },
      { type: 'sketch-angle-pick', id: a },
      { type: 'sketch-angle-pick', id: b },
      { type: 'sketch-angle-pick', id: c },
      { type: 'add-sketch-area', pointIds: [a, b, c] },
    );
    const line = state.scene.sketch.lines[0];
    const circle = state.scene.sketch.circles[0];
    const angle = state.scene.sketch.angles[0];
    const area = state.scene.sketch.areas[0];
    const invalid = [
      { type: 'set-sketch-line-kind', id: line.id, kind: 'arc' },
      { type: 'set-sketch-draw-kind', kind: 'arc' },
      { type: 'set-sketch-line-dashed', id: line.id, value: 'yes' },
      { type: 'set-sketch-line-equal-marks', id: line.id, value: 99 },
      { type: 'set-sketch-line-parallel-marks', id: line.id, value: 99 },
      { type: 'set-sketch-line-perpendicular-to', id: line.id, value: { blobId: 'irrelevant', at: 'middle' } },
      { type: 'set-sketch-circle-style', id: circle.id, style: 'hidden' },
      { type: 'set-sketch-angle-square', id: angle.id, value: 'yes' },
      { type: 'set-sketch-angle-arcs', id: angle.id, value: 99 },
      { type: 'set-sketch-area-style', id: area.id, style: 'dots' },
      { type: 'add-sketch-area', pointIds: [a, b, c], style: 'dots' },
    ] as unknown as Action[];

    for (const action of invalid) {
      const next = reducer(state, action);
      expect(next, action.type).toBe(state);
      expect(next.revision, action.type).toBe(state.revision);
      expect(next.history, action.type).toBe(state.history);
      const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(next))));
      expect(parsed.ok, action.type).toBe(true);
      if (!parsed.ok) throw new Error(parsed.errors.map((issue) => issue.message).join('\n'));
      expect(parsed.document.scene.sketch, action.type).toEqual(state.scene.sketch);
    }
  });

  it('rejects forged sketch kinds and mixed stale object groups atomically and losslessly', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 4, y: 0 },
      { type: 'add-sketch-point', x: 1, y: 3 },
      { type: 'add-sketch-blob', path: [[-1, -1], [5, -1], [5, 2], [-1, 2]] },
      { type: 'add-sketch-label', x: 5, y: 5 },
      { type: 'add-sketch-stroke', path: [[0, 0], [1, 1]] },
      { type: 'add-sketch-circle', cx: 2, cy: 2, rx: 2, ry: 1 },
    );
    const [a, b, c] = state.scene.sketch.points.map((point) => point.id);
    state = run(
      state,
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'cancel-sketch-line' },
      { type: 'sketch-angle-pick', id: b },
      { type: 'sketch-angle-pick', id: a },
      { type: 'sketch-angle-pick', id: c },
      { type: 'add-sketch-area', pointIds: [a, b, c] },
    );
    const angle = state.scene.sketch.angles[0];
    const area = state.scene.sketch.areas[0];
    if (!angle || !area) throw new Error('the sketch runtime fixture must be populated');

    const live = { kind: 'point', id: a } as const;
    const mixedBogus = [live, { kind: 'polygon', id: a }];
    const mixedStale = [live, { kind: 'point', id: 'gone' }];
    const groupActions = [mixedBogus, mixedStale].flatMap((refs) => [
      { type: 'duplicate-sketch-objects', refs },
      { type: 'nudge-sketch-objects', refs, dx: 1, dy: 1 },
      { type: 'remove-sketch-objects', refs },
      { type: 'sketch-drag-start', target: { kind: 'objects', refs } },
    ]);
    const invalid = [
      { type: 'set-sketch-accent', kind: 'polygon', id: a, value: true },
      { type: 'set-sketch-accent', kind: 'point', id: a, value: 'yes' },
      { type: 'set-sketch-label-offset', kind: 'caption', id: angle.id, offset: [1, 1], axis: 'both' },
      { type: 'set-sketch-label-offset', kind: 'angle', id: angle.id, offset: [1, 1], axis: 'diagonal' },
      { type: 'set-sketch-label-hidden', kind: 'caption', id: angle.id, value: true },
      { type: 'set-sketch-label-hidden', kind: 'angle', id: angle.id, value: 'yes' },
      { type: 'sketch-drag-start', target: { kind: 'area', id: area.id } },
      { type: 'sketch-drag-start', target: { kind: 'polygon', id: a } },
      ...groupActions,
    ] as unknown as Action[];
    const document = toDocumentState(state);

    const expectRuntimeNoop = (origin: AppState, action: Action): void => {
      let next: AppState | undefined;
      expect(() => { next = reducer(origin, action); }, action.type).not.toThrow();
      expect(next, action.type).toBe(origin);
      expect(next?.revision, action.type).toBe(origin.revision);
      expect(next?.history, action.type).toBe(origin.history);
      const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(next!))));
      expect(parsed.ok, action.type).toBe(true);
      if (!parsed.ok) throw new Error(parsed.errors.map((issue) => issue.message).join('\n'));
      expect(parsed.document, action.type).toEqual(toDocumentState(origin));
    };

    for (const action of invalid) expectRuntimeNoop(state, action);
    expect(toDocumentState(state)).toEqual(document);

    const started = reducer(state, { type: 'sketch-drag-start', target: { kind: 'objects', refs: [live] } });
    expect(started).not.toBe(state);
    expectRuntimeNoop(started, {
      type: 'sketch-drag-move', target: { kind: 'objects', refs: mixedBogus }, dx: 1, dy: 1,
    } as unknown as Action);
    expectRuntimeNoop(started, {
      type: 'sketch-drag-move', target: { kind: 'objects', refs: mixedStale }, dx: 1, dy: 1,
    } as unknown as Action);
  });

  it('rejects non-finite nudge and active drag deltas without contaminating the transaction', () => {
    const withPoint = reducer(createInitialState(), { type: 'add-sketch-point', x: 0, y: 0 });
    const point = withPoint.scene.sketch.points[0];
    expect(reducer(withPoint, {
      type: 'nudge-sketch-objects',
      refs: [{ kind: 'point', id: point.id }],
      dx: Number.POSITIVE_INFINITY,
      dy: 0,
    })).toBe(withPoint);

    const started = reducer(withPoint, { type: 'sketch-drag-start', target: { kind: 'point', id: point.id } });
    const invalidMove = reducer(started, {
      type: 'sketch-drag-move',
      target: { kind: 'point', id: point.id },
      dx: Number.NaN,
      dy: 1,
    });
    expect(invalidMove).toBe(started);
    expect(reducer(invalidMove, { type: 'sketch-drag-cancel' })).toBeTruthy();
    expect(toDocumentState(invalidMove).scene.sketch).toEqual(withPoint.scene.sketch);
  });

  it('rejects point drag and group nudge atomically when they would cross an area boundary', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 0 },
      { type: 'add-sketch-point', x: 2, y: 2 },
      { type: 'add-sketch-point', x: 0, y: 2 },
    );
    const [a, b, c, d] = state.scene.sketch.points.map((point) => point.id);
    state = reducer(state, { type: 'add-sketch-area', pointIds: [a, b, c, d] });
    const beforeScene = state.scene;
    const beforeHistory = state.history;
    const beforeRevision = state.revision;

    const nudged = reducer(state, {
      type: 'nudge-sketch-objects', refs: [{ kind: 'point', id: b }], dx: -1, dy: 3,
    });
    expect(nudged.scene).toBe(beforeScene);
    expect(nudged.history).toBe(beforeHistory);
    expect(nudged.revision).toBe(beforeRevision);
    expect(nudged.message?.text).toContain('точки области должны идти подряд по границе');

    const started = reducer(state, { type: 'sketch-drag-start', target: { kind: 'point', id: b } });
    const rejected = reducer(started, {
      type: 'sketch-drag-move', target: { kind: 'point', id: b }, dx: -1, dy: 3,
    });
    expect(rejected.scene).toBe(beforeScene);
    expect(rejected.message?.text).toContain('граница пересекает сама себя');
    const ended = reducer(rejected, { type: 'sketch-drag-end' });
    expect(ended.scene).toBe(beforeScene);
    expect(ended.history).toEqual(beforeHistory);
    expect(ended.revision).toBe(beforeRevision);
  });

  it('keeps capped history intact when a provisional sketch endpoint is cancelled', () => {
    let capped = createInitialState();
    for (let index = 0; index < 35; index += 1) {
      capped = reducer(capped, { type: 'add-sketch-point', x: index, y: index });
    }
    const future = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [future] } };
    const history = capped.history;
    const scene = capped.scene;
    const started = reducer(capped, { type: 'sketch-draw-at', x: 100, y: 100 });
    expect(started.history.past).toHaveLength(31);
    const cancelled = reducer(started, { type: 'cancel-sketch-line' });
    expect(cancelled.scene).toBe(scene);
    expect(cancelled.history).toEqual(history);
  });

  it('every sketch action still counts as an ordinary undoable document edit', () => {
    const start = createInitialState();
    const before = start.revision;
    const state = addPoint(start, 0, 0);
    expect(state.revision).toBe(before + 1);
    expect(state.history.past).toHaveLength(1);
  });

  it('keeps a computed solution for every newer sketch property, relation and group action', () => {
    let fixture = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 4, y: 0 },
      { type: 'add-sketch-point', x: 4, y: 3 },
      { type: 'add-sketch-blob', path: [[-1, -1], [5, -1], [5, 2], [-1, 2]] },
      { type: 'add-sketch-label', x: 5, y: 5 },
      { type: 'add-sketch-stroke', path: [[0, 0], [1, 1]] },
      { type: 'add-sketch-circle', cx: 2, cy: 2, rx: 2, ry: 1 },
    );
    const [a, b, c] = fixture.scene.sketch.points.map((point) => point.id);
    fixture = run(
      fixture,
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'cancel-sketch-line' },
      { type: 'sketch-angle-pick', id: b },
      { type: 'sketch-angle-pick', id: a },
      { type: 'sketch-angle-pick', id: c },
    );
    fixture = reducer(fixture, { type: 'solve' });
    const line = fixture.scene.sketch.lines[0];
    const blob = fixture.scene.sketch.blobs[0];
    const circle = fixture.scene.sketch.circles[0];
    const angle = fixture.scene.sketch.angles[0];
    const cases: Action[] = [
      { type: 'caption-sketch-line', id: line.id, caption: 'h' },
      { type: 'set-sketch-line-kind', id: line.id, kind: 'ray' },
      { type: 'set-sketch-line-dashed', id: line.id, value: true },
      { type: 'set-sketch-line-equal-marks', id: line.id, value: 2 },
      { type: 'set-sketch-line-parallel-marks', id: line.id, value: 1 },
      { type: 'set-sketch-line-occluded-by-list', id: line.id, blobIds: [blob.id] },
      { type: 'set-sketch-line-perpendicular-to', id: line.id, value: { blobId: blob.id, at: 'a' } },
      { type: 'set-sketch-blob-geometry', id: blob.id, geometry: { width: 7, height: 4, rotation: 15 } },
      { type: 'set-sketch-circle-style', id: circle.id, style: 'far-dashed' },
      { type: 'sketch-circle-transform-move', id: circle.id, geometry: { cx: 2, cy: 2, rx: 3, ry: 1, rotation: 20 } },
      { type: 'set-sketch-angle-square', id: angle.id, value: true },
      { type: 'set-sketch-angle-arcs', id: angle.id, value: 3 },
      { type: 'set-sketch-accent', kind: 'line', id: line.id, value: true },
      { type: 'duplicate-sketch-objects', refs: [{ kind: 'line', id: line.id }] },
      { type: 'remove-sketch-objects', refs: [{ kind: 'label', id: fixture.scene.sketch.labels[0].id }] },
    ];
    for (const action of cases) {
      const after = reducer(fixture, action);
      expect(after.solved, action.type).toBe(true);
      expect(after.solutionStale, action.type).toBe(false);
    }
  });
});

describe('sketch: the pencil, the circle and the angle mark', () => {
  it('keeps a traced stroke as handed over, and refuses one that is not a path', () => {
    const path: [number, number][] = [[0, 0], [1, 2], [3, 1]];
    const drawn = reducer(createInitialState(), { type: 'add-sketch-stroke', path });
    expect(drawn.scene.sketch.strokes[0].path).toEqual(path);
    const nothing = reducer(createInitialState(), { type: 'add-sketch-stroke', path: [[1, 1]] });
    expect(nothing.scene.sketch.strokes).toEqual([]);
  });

  it('turns a pencil stroke into a curved leader in one undoable edit', () => {
    const drawn = reducer(createInitialState(), { type: 'add-sketch-stroke', path: [[0, 0], [1, 2], [3, 1]] });
    const id = drawn.scene.sketch.strokes[0].id;
    const leader = reducer(drawn, { type: 'set-sketch-stroke-arrow', id, value: true });
    expect(leader.scene.sketch.strokes[0].arrow).toBe(true);
    expect(reducer(leader, { type: 'undo' }).scene.sketch.strokes[0].arrow).toBeUndefined();
  });

  it('creates a filled section from selected points and changes it to hatch', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 4, y: 0 },
      { type: 'add-sketch-point', x: 1, y: 3 },
    );
    const ids = state.scene.sketch.points.map((point) => point.id);
    state = reducer(state, { type: 'add-sketch-area', pointIds: ids });
    expect(state.scene.sketch.areas[0]).toMatchObject({ points: ids, style: 'fill' });
    const hatched = reducer(state, { type: 'set-sketch-area-style', id: state.scene.sketch.areas[0].id, style: 'hatch' });
    expect(hatched.scene.sketch.areas[0].style).toBe('hatch');
    expect(reducer(hatched, { type: 'undo' }).scene.sketch.areas[0].style).toBe('fill');
  });

  it('explains why a zero-area or crossing region was not created without adding history', () => {
    let state = run(
      createInitialState(),
      { type: 'add-sketch-point', x: 0, y: 0 },
      { type: 'add-sketch-point', x: 4, y: 0 },
      { type: 'add-sketch-point', x: 0, y: 4 },
      { type: 'add-sketch-point', x: 4, y: 4 },
    );
    const ids = state.scene.sketch.points.map((point) => point.id);
    const revision = state.revision;
    const past = state.history.past.length;
    const crossing = reducer(state, { type: 'add-sketch-area', pointIds: [ids[0], ids[1], ids[2], ids[3]] });
    expect(crossing.scene.sketch.areas).toEqual([]);
    expect(crossing.message?.text).toContain('пересекает сама себя');
    expect(crossing.revision).toBe(revision);
    expect(crossing.history.past).toHaveLength(past);

    state = reducer(state, { type: 'add-sketch-point', x: 2, y: 1e-12 });
    const almost = state.scene.sketch.points.at(-1)!;
    const flat = reducer(state, { type: 'add-sketch-area', pointIds: [ids[0], ids[1], almost.id] });
    expect(flat.scene.sketch.areas).toEqual([]);
    expect(flat.message?.text).toContain('почти на одной линии');
  });

  it('refuses a circle too small to see instead of leaving one behind', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'add-sketch-circle', cx: 0, cy: 0, rx: 0.001, ry: 0.001 })
      .scene.sketch.circles).toEqual([]);
    expect(reducer(start, { type: 'add-sketch-circle', cx: 0, cy: 0, rx: 2, ry: 1 })
      .scene.sketch.circles).toHaveLength(1);
  });

  it('marks an angle on the third tap, and says which tap comes next before that', () => {
    let state = createInitialState();
    state = addPoint(state, 0, 0);
    state = addPoint(state, 4, 0);
    state = addPoint(state, 4, 3);
    const [a, b, c] = state.scene.sketch.points.map((point) => point.id);

    state = reducer(state, { type: 'sketch-angle-pick', id: b });
    expect(state.pendingSketchAnglePointIds).toEqual([b]);
    expect(state.message?.text).toContain('Вершина');
    expect(state.scene.sketch.angles).toEqual([]);

    state = reducer(state, { type: 'sketch-angle-pick', id: a });
    expect(state.pendingSketchAnglePointIds).toEqual([b, a]);
    expect(state.scene.sketch.angles).toEqual([]);

    state = reducer(state, { type: 'sketch-angle-pick', id: c });
    expect(state.pendingSketchAnglePointIds).toEqual([]);
    expect(state.scene.sketch.angles).toHaveLength(1);
    expect(state.scene.sketch.angles[0]).toMatchObject({ vertex: b, a, b: c });
  });

  it('takes a tap back when it lands on a point already picked', () => {
    let state = addPoint(addPoint(createInitialState(), 0, 0), 4, 0);
    const [a, b] = state.scene.sketch.points.map((point) => point.id);
    state = run(state, { type: 'sketch-angle-pick', id: b }, { type: 'sketch-angle-pick', id: a });
    state = reducer(state, { type: 'sketch-angle-pick', id: b });
    expect(state.pendingSketchAnglePointIds).toEqual([a]);
  });

  it('ignores a tap on a point that is not in the sketch at all', () => {
    const state = reducer(createInitialState(), { type: 'sketch-angle-pick', id: 'sk-p-99' });
    expect(state.pendingSketchAnglePointIds).toEqual([]);
  });

  it('drops a half-picked angle when the tool changes, leaving nothing behind', () => {
    let state = addPoint(createInitialState(), 0, 0);
    const [a] = state.scene.sketch.points.map((point) => point.id);
    state = reducer(state, { type: 'sketch-angle-pick', id: a });
    expect(state.pendingSketchAnglePointIds).toEqual([a]);
    state = reducer(state, { type: 'set-mode', mode: 'select' });
    expect(state.pendingSketchAnglePointIds).toEqual([]);
    expect(state.scene.sketch.points).toHaveLength(1);
    expect(state.scene.sketch.angles).toEqual([]);
  });
});

describe('sketch: dragging the objects that move as a whole', () => {
  it('slides a stroke and a circle by the gesture’s own offset', () => {
    let state = reducer(createInitialState(), { type: 'add-sketch-stroke', path: [[0, 0], [2, 1]] });
    state = reducer(state, { type: 'add-sketch-circle', cx: 1, cy: 1, rx: 2, ry: 2 });
    const strokeId = state.scene.sketch.strokes[0].id;
    const circleId = state.scene.sketch.circles[0].id;

    state = run(
      state,
      { type: 'sketch-drag-start', target: { kind: 'stroke', id: strokeId } },
      { type: 'sketch-drag-move', target: { kind: 'stroke', id: strokeId }, dx: 1, dy: -2 },
      { type: 'sketch-drag-end' },
      { type: 'sketch-drag-start', target: { kind: 'circle', id: circleId } },
      { type: 'sketch-drag-move', target: { kind: 'circle', id: circleId }, dx: -3, dy: 0.5 },
      { type: 'sketch-drag-end' },
    );
    expect(state.scene.sketch.strokes[0].path).toEqual([[1, -2], [3, -1]]);
    expect(state.scene.sketch.circles[0]).toMatchObject({ cx: -2, cy: 1.5, rx: 2, ry: 2 });
  });

  it('ignores a drag aimed at something that is no longer there', () => {
    const state = reducer(createInitialState(), {
      type: 'sketch-drag-move', target: { kind: 'stroke', id: 'gone' }, dx: 1, dy: 1,
    });
    expect(state.scene.sketch).toEqual(emptySketch());
  });
});

describe('sketch: “Highlight with color”', () => {
  it('marks the object it names and nothing else, and clears back to the document it started as', () => {
    let state = addPoint(addPoint(createInitialState(), 0, 0), 3, 0);
    const [a, b] = state.scene.sketch.points.map((point) => point.id);
    const before = state.scene.sketch;

    state = reducer(state, { type: 'set-sketch-accent', kind: 'point', id: a, value: true });
    expect(state.scene.sketch.points[0].accent).toBe(true);
    expect(state.scene.sketch.points[1].accent).toBeUndefined();
    expect(b).toBeTruthy();

    state = reducer(state, { type: 'set-sketch-accent', kind: 'point', id: a, value: false });
    expect(state.scene.sketch).toEqual(before);
  });
});

describe('sketch: “Add midpoint”', () => {
  /** Two points and the line between them, with their ids. */
  function joined(ax: number, ay: number, bx: number, by: number): { state: AppState; lineId: string } {
    let state = addPoint(addPoint(createInitialState(), ax, ay), bx, by);
    const [a, b] = state.scene.sketch.points.map((point) => point.id);
    state = run(state, { type: 'sketch-draw-point', id: a }, { type: 'sketch-draw-point', id: b });
    return { state, lineId: state.scene.sketch.lines[0].id };
  }

  it('places an ordinary named point exactly halfway along the line', () => {
    const { state, lineId } = joined(-3, 1, 5, -4);
    const after = reducer(state, { type: 'add-sketch-midpoint', id: lineId });
    expect(after.scene.sketch.points).toHaveLength(3);
    const placed = after.scene.sketch.points[2];
    expect([placed.x, placed.y]).toEqual([1, -1.5]);
    // Placed deliberately, not as a side end of the line: deleting the line will not touch it.
    expect(placed.origin).toBeUndefined();
    expect(placed.name).toBe('C');
    expect(after.message?.text).toContain(placed.name);
  });

  it('survives the line it was taken from, and stays where it was put when an end moves', () => {
    const { state, lineId } = joined(0, 0, 4, 0);
    const withMiddle = reducer(state, { type: 'add-sketch-midpoint', id: lineId });
    const [a] = withMiddle.scene.sketch.points.map((point) => point.id);

    // The sketch stores no links: the midpoint is an ordinary point, placed once.
    const moved = run(
      withMiddle,
      { type: 'sketch-drag-start', target: { kind: 'point', id: a } },
      { type: 'sketch-drag-move', target: { kind: 'point', id: a }, dx: -4, dy: 0 },
      { type: 'sketch-drag-end' },
    );
    expect(moved.scene.sketch.points[2]).toMatchObject({ x: 2, y: 0 });

    const withoutLine = reducer(withMiddle, { type: 'remove-sketch-line', id: lineId });
    expect(withoutLine.scene.sketch.points.map((point) => point.name)).toContain('C');
  });

  it('refuses a second point on top of one already standing there, in the same words as a tap does', () => {
    const { state, lineId } = joined(0, 0, 4, 0);
    const once = reducer(state, { type: 'add-sketch-midpoint', id: lineId });
    const twice = reducer(once, { type: 'add-sketch-midpoint', id: lineId });
    expect(twice.scene.sketch.points).toHaveLength(3);
    expect(twice.message?.text).toBe('Здесь уже есть точка C');
  });

  it('does nothing for a line that is not there', () => {
    const { state } = joined(0, 0, 4, 0);
    const settled = reducer(state, { type: 'cancel-sketch-line' });
    expect(reducer(settled, { type: 'add-sketch-midpoint', id: 'sk-l-99' })).toBe(settled);
  });
});

describe('sketch: keyboard and numeric editing', () => {
  it('nudges a selected construction as one undoable group action', () => {
    let state = addPoint(addPoint(createInitialState(), 0, 0), 3, 0);
    const [a, b] = state.scene.sketch.points.map((point) => point.id);
    state = run(state, { type: 'sketch-draw-point', id: a }, { type: 'sketch-draw-point', id: b });
    const lineId = state.scene.sketch.lines[0].id;
    const moved = reducer(state, {
      type: 'nudge-sketch-objects', refs: [{ kind: 'line', id: lineId }], dx: 0.5, dy: -1,
    });
    expect(moved.scene.sketch.points.map((point) => [point.x, point.y])).toEqual([[0.5, -1], [3.5, -1]]);
    expect(reducer(moved, { type: 'undo' }).scene.sketch).toEqual(state.scene.sketch);
  });

  it('does not coalesce opposite nudges into an empty Undo step', () => {
    const state = addPoint(createInitialState(), 0, 0);
    const point = state.scene.sketch.points[0];
    const right = reducer(state, {
      type: 'nudge-sketch-objects', refs: [{ kind: 'point', id: point.id }], dx: 0.5, dy: 0,
    });
    const backAtOrigin = reducer(right, {
      type: 'nudge-sketch-objects', refs: [{ kind: 'point', id: point.id }], dx: -0.5, dy: 0,
    });
    expect(backAtOrigin.scene.sketch.points[0].x).toBe(0);

    // Undo must expose the preceding rightward step, not consume a history entry that
    // leaves the document at the same coordinates.
    expect(reducer(backAtOrigin, { type: 'undo' }).scene.sketch.points[0].x).toBe(0.5);
  });

  it('keeps spaces and coalesces a complete line caption and angle label into one Undo each', () => {
    let lineState = addPoint(addPoint(createInitialState(), 0, 0), 3, 0);
    const [a, b] = lineState.scene.sketch.points.map((point) => point.id);
    lineState = run(
      lineState,
      { type: 'sketch-draw-point', id: a },
      { type: 'sketch-draw-point', id: b },
      { type: 'cancel-sketch-line' },
    );
    const lineId = lineState.scene.sketch.lines[0].id;
    const lineHistory = lineState.history.past.length;
    const captioned = run(
      lineState,
      { type: 'caption-sketch-line', id: lineId, caption: '5' },
      { type: 'caption-sketch-line', id: lineId, caption: '5 ' },
      { type: 'caption-sketch-line', id: lineId, caption: '5 с' },
      { type: 'caption-sketch-line', id: lineId, caption: '5 см' },
    );
    expect(captioned.scene.sketch.lines[0].caption).toBe('5 см');
    expect(captioned.history.past).toHaveLength(lineHistory + 1);
    expect(reducer(captioned, { type: 'undo' }).scene.sketch.lines[0].caption).toBeUndefined();

    let angleState = addPoint(addPoint(addPoint(createInitialState(), 0, 0), 2, 0), 0, 2);
    const [vertex, sideA, sideB] = angleState.scene.sketch.points.map((point) => point.id);
    angleState = run(
      angleState,
      { type: 'sketch-angle-pick', id: vertex },
      { type: 'sketch-angle-pick', id: sideA },
      { type: 'sketch-angle-pick', id: sideB },
    );
    const angleId = angleState.scene.sketch.angles[0].id;
    const angleHistory = angleState.history.past.length;
    const labelled = run(
      angleState,
      { type: 'relabel-sketch-angle', id: angleId, label: 'α' },
      { type: 'relabel-sketch-angle', id: angleId, label: 'α ' },
      { type: 'relabel-sketch-angle', id: angleId, label: 'α + β' },
    );
    expect(labelled.scene.sketch.angles[0].label).toBe('α + β');
    expect(labelled.history.past).toHaveLength(angleHistory + 1);
    expect(reducer(labelled, { type: 'undo' }).scene.sketch.angles[0].label).toBe('');
  });

  it('edits ellipse and plane geometry numerically and refuses invalid values', () => {
    let state = reducer(createInitialState(), { type: 'add-sketch-circle', cx: 1, cy: 2, rx: 2, ry: 1 });
    const circleId = state.scene.sketch.circles[0].id;
    state = reducer(state, {
      type: 'set-sketch-circle-geometry', id: circleId,
      geometry: { cx: 1, cy: 2, rx: 3, ry: 1.5, rotation: 30 },
    });
    expect(state.scene.sketch.circles[0]).toMatchObject({ rx: 3, ry: 1.5, rotation: 30 });
    expect(reducer(state, {
      type: 'set-sketch-circle-geometry', id: circleId,
      geometry: { cx: 1, cy: 2, rx: 0, ry: 1.5, rotation: 30 },
    })).toBe(state);

    state = reducer(state, { type: 'add-sketch-blob', path: [[0, 0], [2, 0], [2, 1], [0, 1]] });
    const blobId = state.scene.sketch.blobs[0].id;
    const reshaped = reducer(state, {
      type: 'set-sketch-blob-geometry', id: blobId,
      geometry: { width: 4, height: 2, rotation: 45 },
    });
    expect(reshaped.scene.sketch.blobs[0].rotation).toBe(45);
  });

  it('coalesces numeric geometry only for the same explicit field session', () => {
    let state = reducer(createInitialState(), { type: 'add-sketch-circle', cx: 0, cy: 0, rx: 2, ry: 1 });
    const id = state.scene.sketch.circles[0].id;
    const history = state.history.past.length;
    state = reducer(state, {
      type: 'set-sketch-circle-geometry', id, editKey: 'rx:session-1',
      geometry: { cx: 0, cy: 0, rx: 2.5, ry: 1, rotation: 0 },
    });
    state = reducer(state, {
      type: 'set-sketch-circle-geometry', id, editKey: 'rx:session-1',
      geometry: { cx: 0, cy: 0, rx: 3, ry: 1, rotation: 0 },
    });
    expect(state.history.past).toHaveLength(history + 1);

    state = reducer(state, {
      type: 'set-sketch-circle-geometry', id, editKey: 'ry:session-1',
      geometry: { cx: 0, cy: 0, rx: 3, ry: 1.5, rotation: 0 },
    });
    expect(state.history.past).toHaveLength(history + 2);
    state = reducer(state, {
      type: 'set-sketch-circle-geometry', id, editKey: 'rx:session-2',
      geometry: { cx: 0, cy: 0, rx: 4, ry: 1.5, rotation: 0 },
    });
    expect(state.history.past).toHaveLength(history + 3);

    const unkeyed = reducer(state, {
      type: 'set-sketch-circle-geometry', id,
      geometry: { cx: 1, cy: 0, rx: 4, ry: 1.5, rotation: 0 },
    });
    expect(unkeyed.history.past).toHaveLength(history + 4);
  });

  it('commits a canvas-picked plane set in one history step', () => {
    let state = addPoint(addPoint(createInitialState(), 0, 0), 3, 0);
    const [a, b] = state.scene.sketch.points.map((point) => point.id);
    state = run(state, { type: 'sketch-draw-point', id: a }, { type: 'sketch-draw-point', id: b });
    state = reducer(state, { type: 'add-sketch-blob', path: [[0, 0], [1, 0], [1, 1]] });
    state = reducer(state, { type: 'add-sketch-blob', path: [[2, 0], [3, 0], [3, 1]] });
    const before = state;
    const lineId = state.scene.sketch.lines[0].id;
    const blobIds = state.scene.sketch.blobs.map((blob) => blob.id);
    const assigned = reducer(state, { type: 'set-sketch-line-occluded-by-list', id: lineId, blobIds });
    expect(assigned.scene.sketch.lines[0].occludedBy).toEqual(blobIds);
    expect(reducer(assigned, { type: 'undo' }).scene.sketch).toEqual(before.scene.sketch);
  });
});