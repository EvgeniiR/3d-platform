import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE } from '../math/dimension';
import { vApprox } from '../math/vec3';
import { displayName } from '../math/format';
import { computeFigure } from '../model/figure';
import { addPoint, canonicalEdgeKey, faceRefsForDisplay, findPointByDefinition, resolveScene, sceneFromTemplate } from '../model/scene';
import type { PointDef } from '../model/types';
import { LIBRARY } from '../tasks/library';
import { statementReferencesFigure, statementText } from '../tasks/statement';
import { parseDocument, validateDocumentState } from './persist';
import { liveSelection, type SceneObjectSelection } from './selection';
import {
  createInitialState,
  describeLoss,
  isLossless,
  rebuildLoss,
  reducer,
  restoreDraftHistory,
  applyDocumentState,
  toDocumentState,
  toDraftHistoryRecord,
  type Action,
  type AppState,
} from './store';
import { slotIds } from '../solve/types';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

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
  return [0, 1, 2].map(
    (axis) => origin[axis] + u * (legA[axis] - origin[axis]) + v * (legB[axis] - origin[axis]),
  ) as [number, number, number];
}

describe('board state', () => {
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

  it('fills slots by clicks and moves on to the next object by itself', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const state = run(
      initial,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
    );
    expect(state.slots.l1).toEqual([a.id, b.id]);
    expect(state.activeSlot).toBe('l2');

    const next = reducer(state, { type: 'pick-point', id: c.id });
    expect(next.slots.l2).toEqual([c.id]);
  });

  it('a repeated click on a point removes it from the slot', () => {
    const initial = createInitialState();
    const [a] = initial.scene.points;
    const state = run(
      initial,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: a.id },
    );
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

  it('in drawing mode joins two vertices with a segment', () => {
    const initial = createInitialState();
    const [a, , c] = initial.scene.points;
    const state = run(
      initial,
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: c.id },
    );
    const drawn = state.scene.segments.filter((s) => s.kind === 'drawn');
    expect(drawn).toHaveLength(1);
    expect([drawn[0].a, drawn[0].b].sort()).toEqual([a.id, c.id].sort());
    expect(state.pendingSegmentStart).toBeNull();
  });

  it('drawing an edge again does not turn it into a construction', () => {
    const initial = createInitialState();
    const face = faceIdsOf(initial)[0];
    const state = reducer(initial, { type: 'add-segment', a: face[0], b: face[1] });
    expect(state.scene).toBe(initial.scene);
    expect(state.scene.segments).toHaveLength(0);
  });

  it('the reducer protects a topological edge even from a direct destructive action', () => {
    const initial = createInitialState();
    const [a, b] = faceIdsOf(initial)[0];
    const withLegacyEdge: AppState = {
      ...initial,
      scene: { ...initial.scene, segments: [{ id: 'topology', a, b, kind: 'edge' }] },
    };
    const state = reducer(withLegacyEdge, { type: 'remove-segment', id: 'topology' });
    expect(state.scene.segments).toHaveLength(1);
    expect(state.message?.text).toContain('не может быть удалено');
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

  it('loads a task from the taskbook together with its statement', () => {
    const task = LIBRARY.find((t) => t.id === 'cube-section-hexagon');
    expect(task).toBeDefined();
    const state = reducer(createInitialState(), { type: 'load-library-task', task: task! });
    expect(state.statement).toMatchObject({ mode: 'scene', edited: false });
    expect(state.taskKind).toBe('section');
    expect(state.slots.plane).toHaveLength(3);
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(3);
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

  /**
   * The projection onto a line is one construction, and the platform has to know it as one.
   *
   * The two ends of a line reach a definition in whatever order the surface that asked held
   * them, and the line does not have one: the foot of the perpendicular onto CA is the foot
   * onto AC. While the comparison read that order literally, the platform did not recognize
   * the point it had built itself — nothing could offer to remove it, and asking for it again
   * answered with someone else's point standing in the way.
   */
  it('recognizes the projection it has already built, whichever way the line was read', () => {
    const initial = createInitialState();
    const id = (name: string) => initial.scene.points.find((point) => point.name === name)!.id;
    const def: PointDef = { kind: 'foot-line', point: id('D1'), a: id('A'), b: id('C') };
    const swapped: PointDef = { kind: 'foot-line', point: id('D1'), a: id('C'), b: id('A') };
    const built = reducer(initial, { type: 'add-derived-point', def });
    const foot = built.scene.points.filter((point) => point.role === 'aux');
    expect(foot).toHaveLength(1);

    // The construction, asked for by the other end of the same line, is this very point.
    expect(findPointByDefinition(built.scene, swapped)?.id).toBe(foot[0].id);
    const again = reducer(built, { type: 'add-derived-point', def: swapped });
    expect(again.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
    expect(again.message?.text).toContain(displayName(foot[0].name));
  });

  /**
   * The refusal says whose point is in the way.
   *
   * Asked for a construction it has already made, the platform is standing in its own way,
   * and now it says so — it used to answer “Point N is already here” and talk about its own
   * work as if a stranger had left it there. That sentence is kept for what it really means:
   * a point built some other way that happens to occupy the place. The two are told apart by
   * `sameDefinition`, not by position — the centre of a square face stands exactly where the
   * midpoint of its diagonal does, and is a different construction all the same.
   */
  it('tells its own construction apart from another point standing in the place', () => {
    const initial = createInitialState();
    const id = (name: string) => initial.scene.points.find((point) => point.name === name)!.id;
    const projection: PointDef = { kind: 'foot-line', point: id('D1'), a: id('A'), b: id('C') };
    const built = reducer(initial, { type: 'add-derived-point', def: projection });
    const foot = built.scene.points.filter((point) => point.role === 'aux')[0];

    const again = reducer(built, {
      type: 'add-derived-point',
      def: { ...projection, a: id('C'), b: id('A') },
    });
    expect(again.message?.text).toBe(`Эта точка уже построена: ${displayName(foot.name)}`);

    const middle = reducer(initial, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: id('A'), b: id('C') },
    });
    const centrePoint = middle.scene.points.filter((point) => point.role === 'aux')[0];
    const centre = reducer(middle, {
      type: 'add-derived-point',
      def: {
        kind: 'face-center',
        refs: [id('A'), id('B'), id('C'), id('D')],
        definition: 'parallelogram-diagonals',
      },
    });
    expect(centre.message?.text).toBe(`Здесь уже есть точка ${displayName(centrePoint.name)}`);
  });

  /**
   * Identity is a question about a definition, not a rewrite of the document. A file written
   * before the two writings were recognized as one holds both of them, and opening it gives
   * back both points with their names: a lesson does not lose a letter it was drawn with.
   */
  it('keeps both points of a document that spelled one projection two ways', () => {
    const initial = createInitialState();
    const id = (name: string) => initial.scene.points.find((point) => point.name === name)!.id;
    const first = addPoint(initial.scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'foot-line', point: id('D1'), a: id('A'), b: id('C') },
    });
    const second = addPoint(first.scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'foot-line', point: id('D1'), a: id('C'), b: id('A') },
    });
    const state: AppState = { ...initial, scene: second.scene };
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(state))));
    expect(parsed).not.toBeNull();

    const restored = reducer(createInitialState(), { type: 'apply-document', document: parsed! });
    expect(restored.scene.points.filter((point) => point.role === 'aux').map((point) => point.name))
      .toEqual(['M', 'N']);
    expect(resolveScene(restored.scene).errors).toEqual([]);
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

  it('the unit of length recomputes the solution instead of destroying it', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
      { type: 'reveal-next', stepIds: ['coords', 'direction-vectors'] },
    );
    expect(solved.solved).toBe(true);
    expect(solved.revealed).toBe(1);
    expect(solved.activeStepId).toBe('coords');

    const scaled = reducer(solved, { type: 'set-scale', scale: SYMBOL_SCALE });
    expect(scaled.scale).toEqual(SYMBOL_SCALE);
    expect(scaled.solved).toBe(true);
    expect(scaled.solutionStale).toBe(false);
    expect(scaled.revealed).toBe(1);
    expect(scaled.activeStepId).toBe('coords');
    expect(scaled.hideAnswer).toBe(solved.hideAnswer);
    // A document edit: the revision grows, and there is exactly one undo step.
    expect(scaled.revision).toBe(solved.revision + 1);
    expect(scaled.history.past).toHaveLength(solved.history.past.length + 1);

    // Undo restores the previous units and does not blank the solution: the task is the same one.
    const undone = reducer(scaled, { type: 'undo' });
    expect(undone.scale).toEqual(PLAIN_SCALE);
    expect(undone.solved).toBe(true);
    expect(undone.revealed).toBe(1);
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
    expect(Object.values(prepared.slots).flatMap(slotIds).every((id) => live.has(id))).toBe(true);
    expect(parseDocument(JSON.parse(JSON.stringify(toDocumentState(prepared)))).ok).toBe(true);
  });
});

describe('the intersection of a selected pair of lines', () => {
  /**
   * The trace-method gesture: the line AQ meets the line of edge A₁B₁ beyond the end of
   * both, so one press continues both lines and builds the point — and Ctrl+Z takes back
   * all three changes at once, because one press is one construction.
   */
  function traceState(): { state: AppState; selections: SceneObjectSelection[] } {
    const byName = new Map(createInitialState().scene.points.map((point) => [point.name, point.id]));
    const withQ = run(createInitialState(), {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '17/5', y: '0', z: '2' },
      name: 'Q',
    });
    const q = withQ.scene.points.find((point) => point.name === 'Q')!.id;
    const state = run(withQ, { type: 'add-segment', a: byName.get('A')!, b: q });
    const segment = state.scene.segments.at(-1)!;
    return {
      state,
      selections: [
        {
          kind: 'edge',
          key: canonicalEdgeKey(byName.get('A1')!, byName.get('B1')!),
          pointIds: [byName.get('A1')!, byName.get('B1')!],
        },
        { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] },
      ],
    };
  }

  it('continues both lines and builds the point in one undoable step', () => {
    const { state, selections } = traceState();
    const built = reducer(state, { type: 'intersect-lines', selections });

    expect(built.scene.points).toHaveLength(state.scene.points.length + 1);
    const point = built.scene.points.at(-1)!;
    expect(point.def).toMatchObject({ kind: 'cross-lines' });
    expect(vApprox(resolveScene(built.scene).byId.get(point.id)!.position!)).toEqual([34 / 5, 0, 4]);
    expect(built.scene.edgeStyles).toEqual([{ key: (selections[0] as { key: string }).key, extend: true }]);
    expect(built.scene.segments.at(-1)!.extend).toBe(true);
    expect(built.message?.text).toContain('Прямые продолжены');

    expect(built.history.past).toHaveLength(state.history.past.length + 1);
    expect(reducer(built, { type: 'undo' }).scene).toBe(state.scene);
    // The document written after it is the ordinary one: nothing here needs a new format.
    expect(parseDocument(JSON.parse(JSON.stringify(toDocumentState(built)))).ok).toBe(true);
  });

  it('answers the second press without building a twin', () => {
    const { state, selections } = traceState();
    const built = reducer(state, { type: 'intersect-lines', selections });
    const again = reducer(built, { type: 'intersect-lines', selections });
    expect(again.scene).toBe(built.scene);
    expect(again.message?.text).toMatch(/^Эта точка уже построена/);
  });

  /**
   * The store asks for a line's crossings by the canonical pair of ends, because an edge
   * has no segment id — so «Поставить точку здесь» on the dashed continuation of an edge
   * lands on the crossing that is drawn there instead of on the nearest quarter.
   */
  it('takes an edge continuation click to the crossing, found by the line key', () => {
    const { state } = traceState();
    const byName = new Map(state.scene.points.map((point) => [point.name, point.id]));
    const placed = reducer(state, {
      type: 'place-point-at',
      hit: { kind: 'line', pointIds: [byName.get('A1')!, byName.get('B1')!], at: [6.9, 0, 4] },
    });
    const point = placed.scene.points.at(-1)!;
    expect(point.def).toMatchObject({ kind: 'cross-lines' });
    expect(vApprox(resolveScene(placed.scene).byId.get(point.id)!.position!)).toEqual([34 / 5, 0, 4]);
  });

  /**
   * A hidden line is off the drawing and therefore off every hit test (D-055, D-073), and
   * a crossing candidate is a hit test: a click on a visible line must not be pulled to its
   * crossing with an invisible one. The task outranks the decluttering, though — a line the
   * statement or a task field names is drawn whatever its flag says, and keeps its
   * crossings with it. One question, `hiddenObjects`, answers both.
   */
  it('drops the crossings of a hidden line and keeps those of one the task names', () => {
    const start = createInitialState();
    const byName = new Map(start.scene.points.map((point) => [point.name, point.id]));
    const drawn = run(
      start,
      { type: 'add-segment', a: byName.get('A')!, b: byName.get('B1')! },
      { type: 'add-segment', a: byName.get('B')!, b: byName.get('A1')! },
    );
    const diagonal = drawn.scene.segments.find((segment) => segment.a === byName.get('A')!)!;
    const crossing = drawn.scene.segments.find((segment) => segment.a === byName.get('B')!)!;
    // The centre of the face ABB₁A₁, where the two diagonals cross.
    const hit = { kind: 'line' as const, pointIds: [diagonal.a, diagonal.b] as [string, string], at: [2, 0, 2] as [number, number, number] };

    expect(reducer(drawn, { type: 'place-point-at', hit }).scene.points.at(-1)!.def)
      .toMatchObject({ kind: 'cross-lines' });

    // With the second diagonal off the drawing the same click means the middle of the one
    // line that is drawn — the same place, but not a crossing with something invisible.
    const hidden = run(drawn, { type: 'set-object-hidden', object: { kind: 'segment', id: crossing.id }, hidden: true });
    expect(reducer(hidden, { type: 'place-point-at', hit }).scene.points.at(-1)!.def)
      .toMatchObject({ kind: 'midpoint' });

    // The hidden line put into the task is drawn again, and so is its crossing.
    const asked = run(hidden, { type: 'set-task-from-selection', selections: [
      { kind: 'segment', id: crossing.id, pointIds: [crossing.a, crossing.b] },
      { kind: 'edge', key: canonicalEdgeKey(byName.get('A')!, byName.get('B')!), pointIds: [byName.get('A')!, byName.get('B')!] },
    ] });
    expect(reducer(asked, { type: 'place-point-at', hit }).scene.points.at(-1)!.def)
      .toMatchObject({ kind: 'cross-lines' });
  });

  it('says why a pair that cannot meet builds nothing', () => {
    const byName = new Map(createInitialState().scene.points.map((point) => [point.name, point.id]));
    const state = createInitialState();
    const skew: SceneObjectSelection[] = [
      {
        kind: 'edge',
        key: canonicalEdgeKey(byName.get('A')!, byName.get('B')!),
        pointIds: [byName.get('A')!, byName.get('B')!],
      },
      {
        kind: 'edge',
        key: canonicalEdgeKey(byName.get('C')!, byName.get('C1')!),
        pointIds: [byName.get('C')!, byName.get('C1')!],
      },
    ];
    const refused = reducer(state, { type: 'intersect-lines', selections: skew });
    expect(refused.scene).toBe(state.scene);
    expect(refused.message?.text).toBe('Пересечения нет: прямые скрещиваются и не пересекаются');
  });

  it('ignores a pair whose object is no longer on the drawing', () => {
    const { state, selections } = traceState();
    const stale: SceneObjectSelection[] = [selections[0], { kind: 'segment', id: 'gone', pointIds: ['gone-a', 'gone-b'] }];
    expect(reducer(state, { type: 'intersect-lines', selections: stale })).toBe(state);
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
    const initial = run(
      createInitialState(),
      { type: 'set-mode', mode: 'points' },
      { type: 'set-face-snap', value: false },
    );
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
    expect(
      finished.scene.points.filter((point) => ends.includes(point.id)).map((point) => point.origin),
    ).toEqual(['segment', 'segment']);
    const other = finished.scene.points.find((p) => p.id === ends.find((id) => id !== started.pendingSegmentStart));
    expect(other?.def).toEqual({ kind: 'coords', x: '0', y: '0', z: '6' });
    expect(resolveScene(finished.scene).errors).toEqual([]);

    const saved = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(finished))));
    expect(saved?.scene.points.filter((point) => ends.includes(point.id)).map((point) => point.origin))
      .toEqual(['segment', 'segment']);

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

describe('saving and restoring', () => {
  it('survives the «save — read» round trip', () => {
    const loaded = run(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] });
    const state = reducer(loaded, { type: 'set-scale', scale: SYMBOL_SCALE });
    const saved = toDocumentState(state);
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(saved)));
    expect(parsed).not.toBeNull();
    const restored = reducer(createInitialState(), { type: 'apply-document', document: parsed! });
    expect(restored.scene.points).toHaveLength(state.scene.points.length);
    expect(restored.taskKind).toBe(state.taskKind);
    expect(restored.slots.l1).toEqual(state.slots.l1);
    expect(restored.scale).toEqual(SYMBOL_SCALE);
    expect(resolveScene(restored.scene).errors).toEqual([]);
  });

  it('keeps on screen an edit typed while saving was in progress', () => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title: 'Урок о кубе' });
    // Saving started from this version, and while it ran the title was typed further.
    const saving = toDocumentState(state);
    const edited = reducer(state, { type: 'set-scene-title', title: 'Урок о кубе — правка' });
    expect(edited.revision).not.toBe(state.revision);

    // Saving adds one to its revision exactly as an edit does — the number on screen must
    // end up greater than both, or it will coincide with the saved one.
    const savedRevision = state.revision + 1;
    const after = reducer(edited, {
      type: 'apply-saved',
      document: { ...saving, revision: savedRevision },
      base: state.revision,
      sourceDocumentId: state.documentId,
    });
    expect(after.scene.title).toBe('Урок о кубе — правка');
    expect(after.revision).toBeGreaterThan(savedRevision);
    // The edit history stays too: there is still something to undo of what was typed.
    expect(after.history.past.length).toBe(edited.history.past.length);
  });

  it('accepts the saved version when nothing was typed since the write began', () => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title: 'Урок о кубе' });
    const saved = { ...toDocumentState(state), revision: state.revision + 1 };
    const after = reducer(state, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });
    expect(after.revision).toBe(saved.revision);
    expect(after.scene.title).toBe('Урок о кубе');
  });

  it('does not create a new revision merely by acknowledging the current saved one', () => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title: 'Saved lesson' });
    const saved = toDocumentState(state);
    const after = reducer(state, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });

    expect(after.revision).toBe(saved.revision);
    expect(after.history).toBe(state.history);
  });

  it('saves and returns points on faces', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(placed, clickFace(placed, faceQuarterSpot(placed)));
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(state))));
    expect(parsed).not.toBeNull();

    const restored = reducer(createInitialState(), { type: 'apply-document', document: parsed! });
    expect(restored.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/4', v: '3/4' });
    expect(resolveScene(restored.scene).errors).toEqual([]);
  });

  it('serializes a stale provisional exact endpoint as its settled origin', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    expect(started.scene.points.length).toBe(start.scene.points.length + 1);

    // This is the state an already scheduled autosave closure may still hold after the
    // UI cancels the construction. Neither half of local persistence may keep the point.
    expect(toDocumentState(started).scene).toEqual(start.scene);
    expect(toDraftHistoryRecord(started).history).toEqual(start.history);
  });

  it('serializes an active exact drag from its pre-gesture origin', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    const moved = run(
      start,
      { type: 'drag-start', id: point.id },
      { type: 'drag-move', id: point.id, at: [4, 0, 0] },
    );
    expect(moved.scene).not.toBe(start.scene);

    expect(toDocumentState(moved).scene).toEqual(start.scene);
    expect(toDraftHistoryRecord(moved).history).toEqual(start.history);
  });

  it('rejects garbage instead of a saved task', () => {
    expect(validateDocumentState(null)).toBeNull();
    expect(validateDocumentState({ scene: { points: 'нет' } })).toBeNull();
    expect(validateDocumentState({ scene: { points: [{ id: 1 }], segments: [] } })).toBeNull();
  });

  it('explicitly rejects the earlier JSON and a v2 document', () => {
    expect(validateDocumentState({ version: 1, scene: createInitialState().scene })).toBeNull();
    expect(validateDocumentState({ ...toDocumentState(createInitialState()), version: 2 })).toBeNull();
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

describe('undoing an action', () => {
  it('undoes and redoes a coordinate edit', () => {
    const start = createInitialState();
    const id = start.scene.points[0].id;
    const before = start.scene;

    const edited = run(start, { type: 'set-point-coord', id, axis: 'x', value: '7' });
    const undone = reducer(edited, { type: 'undo' });
    expect(undone.scene).toBe(before);

    const redone = reducer(undone, { type: 'redo' });
    expect(redone.scene).toBe(edited.scene);
  });

  it('a whole drag is undone in one step', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const point = start.scene.points[0];
    const before = start.scene;

    let state = reducer(start, { type: 'drag-start', id: point.id });
    for (const dx of [1, 2, 3, 4]) {
      state = reducer(state, { type: 'drag-move', id: point.id, at: [dx, 0, 0] });
    }
    state = reducer(state, { type: 'drag-end' });

    expect(state.history.past).toHaveLength(1);
    expect(reducer(state, { type: 'undo' }).scene).toBe(before);
  });

  it('an interrupted gesture returns the point and leaves no undo step', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const point = start.scene.points[0];
    const before = start.scene;

    let state = reducer(start, { type: 'drag-start', id: point.id });
    for (const dx of [1, 2, 3]) {
      state = reducer(state, { type: 'drag-move', id: point.id, at: [dx, 0, 0] });
    }
    expect(state.scene).not.toBe(before);

    state = reducer(state, { type: 'drag-cancel' });
    expect(state.scene).toBe(before);
    expect(state.dragging).toBe(false);
    expect(state.history.past).toHaveLength(0);
  });

  it('a drag without displacement leaves no trace in the history', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const point = start.scene.points[0];
    const state = run(start, { type: 'drag-start', id: point.id }, { type: 'drag-end' });
    expect(state.history.past).toHaveLength(0);
  });

  it('character-by-character typing in one field is one step, different fields are different steps', () => {
    const start = createInitialState();
    const id = start.scene.points[0].id;
    const typed = run(
      start,
      { type: 'set-point-coord', id, axis: 'x', value: '1' },
      { type: 'set-point-coord', id, axis: 'x', value: '12' },
      { type: 'set-point-coord', id, axis: 'x', value: '123' },
    );
    expect(typed.history.past).toHaveLength(1);

    const twoFields = run(typed, { type: 'set-point-coord', id, axis: 'y', value: '5' });
    expect(twoFields.history.past).toHaveLength(2);
  });

  it('choosing task data belongs to the coherent history, while a temporary mode does not', () => {
    const start = createInitialState();
    const state = run(
      start,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: start.scene.points[0].id },
      { type: 'pick-point', id: start.scene.points[1].id },
      { type: 'set-mode', mode: 'move' },
    );
    expect(state.history.past).toHaveLength(2);
    const undone = reducer(state, { type: 'undo' });
    expect(undone.slots.l1).toEqual([start.scene.points[0].id]);
  });

  it('the history depth is limited', () => {
    let state: AppState = createInitialState();
    const id = state.scene.points[0].id;
    for (let i = 0; i < 40; i += 1) {
      state = reducer(state, { type: 'rename-point', id, name: `V${i}` });
      state = reducer(state, { type: 'add-vertex' });
    }
    expect(state.history.past.length).toBeLessThanOrEqual(30);
  });

  it('does not evict the oldest history entry for a cancelled or net-zero drag at the cap', () => {
    let capped = createInitialState();
    for (let index = 0; index < 35; index += 1) capped = reducer(capped, { type: 'add-vertex' });
    expect(capped.history.past).toHaveLength(30);
    const future = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [future] } };
    const history = capped.history;
    const point = capped.scene.points[0];

    const started = reducer(capped, { type: 'drag-start', id: point.id });
    expect(started.history.past).toHaveLength(31);
    expect(reducer(started, { type: 'drag-cancel' }).history).toEqual(history);
    expect(reducer(started, { type: 'drag-end' }).history).toEqual(history);
  });

  it('an opened task starts the history afresh', () => {
    const start = createInitialState();
    const edited = run(start, { type: 'set-point-coord', id: start.scene.points[0].id, axis: 'x', value: '7' });
    expect(edited.history.past).toHaveLength(1);

    const loaded = reducer(edited, { type: 'load-library-task', task: LIBRARY[0] });
    expect(loaded.history.past).toHaveLength(0);
    expect(reducer(loaded, { type: 'undo' })).toBe(loaded);
  });

  it('restores the bounded local undo stack only beside the matching draft revision', () => {
    const start = createInitialState();
    const edited = reducer(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'X' });
    const document = toDocumentState(edited);
    const record = toDraftHistoryRecord(edited);
    const restored = reducer(createInitialState(), {
      type: 'apply-document',
      document,
      history: restoreDraftHistory(document, record),
    });

    expect(restored.history.past).toHaveLength(1);
    expect(reducer(restored, { type: 'undo' }).scene.points[0].name).toBe(start.scene.points[0].name);
    expect(restoreDraftHistory({ ...document, revision: document.revision + 1 }, record).past).toEqual([]);
  });

  it('keeps both restored history stacks bounded while Undo and Redo alternate', () => {
    const start = createInitialState();
    const edited = reducer(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'X' });
    const document = toDocumentState(edited);
    const origin = toDraftHistoryRecord(edited).history.past[0];
    const restored = restoreDraftHistory(document, {
      version: 1,
      documentId: document.documentId,
      revision: document.revision,
      history: {
        past: Array.from({ length: 30 }, () => origin),
        future: Array.from({ length: 30 }, () => origin),
      },
    });
    let state: AppState = { ...edited, history: restored };

    expect(reducer(state, { type: 'undo' }).history.future).toHaveLength(30);
    expect(reducer(state, { type: 'redo' }).history.past).toHaveLength(30);
    for (let index = 0; index < 20; index += 1) {
      state = reducer(state, { type: index % 2 === 0 ? 'undo' : 'redo' });
      expect(state.history.past.length).toBeLessThanOrEqual(30);
      expect(state.history.future.length).toBeLessThanOrEqual(30);
    }
  });

  it('preserves solution progress through restored presentation history with cloned slots', () => {
    const start = createInitialState();
    const titled = reducer(start, { type: 'set-scene-title', title: 'Для показа' });
    const document = toDocumentState(titled);
    const serializedRecord = JSON.parse(JSON.stringify(toDraftHistoryRecord(titled)));
    const restored = reducer(createInitialState(), {
      type: 'apply-document',
      document,
      history: restoreDraftHistory(document, serializedRecord),
    });
    const prepared: AppState = {
      ...restored,
      solved: true,
      solutionStale: false,
      revealed: 2,
      activeStepId: 'prepared-step',
    };

    const undone = reducer(prepared, { type: 'undo' });
    expect(undone).toMatchObject({ solved: true, solutionStale: false, revealed: 2, activeStepId: 'prepared-step' });
    const redone = reducer(undone, { type: 'redo' });
    expect(redone).toMatchObject({ solved: true, solutionStale: false, revealed: 2, activeStepId: 'prepared-step' });
  });

  it('undo also restores the slots lost together with a point', () => {
    const start = createInitialState();
    const chosen = run(
      start,
      { type: 'pick-point', id: start.scene.points[0].id },
      { type: 'pick-point', id: start.scene.points[1].id },
    );
    const removed = reducer(chosen, { type: 'remove-point', id: start.scene.points[0].id });
    expect(removed.slots.l1).not.toContain(start.scene.points[0].id);

    const undone = reducer(removed, { type: 'undo' });
    expect(undone.slots.l1).toEqual(chosen.slots.l1);
    expect(undone.scene.points).toHaveLength(8);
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
    const again = run(
      state,
      { type: 'set-face-snap', value: false },
      clickFace(state, faceCentre(state)),
    );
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

describe('circles of a face', () => {
  function withCircle(): AppState {
    const start = createInitialState();
    return reducer(start, { type: 'add-face-circle', kind: 'face-incircle', refs: faceIdsOf(start)[0] });
  }

  it('builds the circle and its centre in one step of history', () => {
    const state = withCircle();
    expect(state.scene.circles).toHaveLength(1);
    expect(state.scene.points.filter((point) => point.def.kind === 'face-incenter')).toHaveLength(1);

    // One step: undo removes both things at once.
    const undone = reducer(state, { type: 'undo' });
    expect(undone.scene.circles).toHaveLength(0);
    expect(undone.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
  });

  it('does not build the same circle twice', () => {
    const state = withCircle();
    const again = reducer(state, {
      type: 'add-face-circle',
      kind: 'face-incircle',
      // The same circle on the same face, only the vertices are listed from another corner.
      refs: [...faceIdsOf(state)[0]].reverse(),
    });
    expect(again.scene.circles).toHaveLength(1);
    expect(again.message?.text).toContain('уже построена');
  });

  it('lets the centre outlive the circle it came from', () => {
    const state = withCircle();
    const removed = reducer(state, { type: 'remove-circle', id: state.scene.circles[0].id });
    expect(removed.scene.circles).toHaveLength(0);
    expect(removed.scene.points.filter((point) => point.def.kind === 'face-incenter')).toHaveLength(1);
  });

  it('drops a circle whose face lost a vertex', () => {
    const state = withCircle();
    const face = state.scene.circles[0].refs;
    const cut = reducer(state, { type: 'remove-point', id: face[0] });
    expect(cut.scene.circles).toHaveLength(0);
  });

  it('carries circles and their style through the document', () => {
    const state = reducer(withCircle(), {
      type: 'set-circle-color',
      id: 'c:in:A|B|C|D',
      color: 'red',
    });
    const document = toDocumentState(state);
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(document)));
    expect(parsed?.scene.circles).toEqual(state.scene.circles);
  });
});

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
    const legacyState = (u: string, v: string): {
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
          type: 'set-object-hidden', object: { kind: 'point', id: point.id }, hidden: true,
        }),
        pointId: point.id,
        bodyId,
        at: vApprox(position),
      };
    };

    // A chart point between angle rungs must not create an invisible proximity target.
    const nearby = legacyState('1/4', '1/4');
    const afterNearby = reducer(nearby.state, {
      type: 'place-point-at', hit: { kind: 'body', id: nearby.bodyId, at: nearby.at },
    });
    expect(afterNearby.scene.points).toHaveLength(nearby.state.scene.points.length + 1);
    expect(afterNearby.scene.points.at(-1)?.def.kind).toBe('sphere-angle');

    // Nor may the ordinary exact-twin fallback resurrect a hidden chart record at a rung.
    const exact = legacyState('0', '0');
    const afterExact = reducer(exact.state, {
      type: 'place-point-at', hit: { kind: 'body', id: exact.bodyId, at: exact.at },
    });
    expect(afterExact.scene.points).toHaveLength(exact.state.scene.points.length + 1);
    expect(afterExact.scene.points.at(-1)?.def).toMatchObject({
      kind: 'sphere-angle', latitude: '90', longitude: '0',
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
      type: 'set-object-hidden', object: { kind: 'point', id: legacy.id }, hidden: true,
    });
    const inTask = run(
      hidden,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: center.id },
      { type: 'pick-point', id: legacy.id },
    );
    expect(Object.values(inTask.slots).flat()).toContain(legacy.id);

    const again = reducer(inTask, {
      type: 'place-point-at', hit: { kind: 'body', id: bodyId, at: vApprox(position) },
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
      type: 'set-point-param', id: point.id, key: 't', value: '1/2',
    });
    expect(edited.scene.points.at(-1)?.def).toMatchObject({ kind: 'side-angle', t: '1/2' });

    const moved = run(
      edited,
      { type: 'drag-start', id: point.id },
      { type: 'drag-move', id: point.id, at: [-1, Math.sqrt(3), 10 / 3] },
      { type: 'drag-end' },
    );
    expect(moved.scene.points.at(-1)?.def)
      .toMatchObject({ kind: 'side-angle', angle: '30', t: '2/3' });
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
      type: 'set-slot-target', key: 'body', value: bodyId,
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
        points: state.scene.points.map((point) => point.id === base ? { ...point, origin: 'segment' } : point),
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

describe('details that used to go unmentioned', () => {
  it('deleting a vertex names what went with it', () => {
    const start = createInitialState();
    const face = faceIdsOf(start)[0];
    const withMid = run(start, { type: 'add-derived-point', def: { kind: 'midpoint', a: face[0], b: face[1] } });
    const removed = reducer(withMid, { type: 'remove-point', id: face[0] });
    expect(removed.message?.text).toContain('вместе с ней: точка');
  });

  it('a started segment can be cancelled', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, { type: 'pick-point', id: start.scene.points[0].id });
    expect(started.pendingSegmentStart).not.toBeNull();

    const cancelled = reducer(started, { type: 'cancel-segment' });
    expect(cancelled.pendingSegmentStart).toBeNull();
    expect(cancelled.scene.segments).toEqual(start.scene.segments);
  });

  it('cancelling a started segment removes the point it created', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    expect(started.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);

    const cancelled = reducer(started, { type: 'cancel-segment' });
    expect(cancelled.pendingSegmentStart).toBeNull();
    expect(cancelled.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
  });

  it('treats an auto-created first endpoint as a transient transaction across cancel, view switch and Undo', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const revision = start.revision;
    const history = start.history;
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    expect(started.pendingSegmentPointIds).toHaveLength(1);
    expect(started.revision).toBe(revision);
    expect(started.history.past).toHaveLength(history.past.length + 1);

    for (const action of [
      { type: 'cancel-segment' as const },
      { type: 'set-center-view' as const, view: 'figure' as const },
      { type: 'undo' as const },
    ]) {
      const cancelled = reducer(started, action);
      expect(cancelled.pendingSegmentStart).toBeNull();
      expect(cancelled.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
      expect(cancelled.history).toEqual(history);
      expect(cancelled.revision).toBe(revision);
      expect(reducer(cancelled, { type: 'undo' })).toBe(cancelled);
    }

    const switched = reducer(started, { type: 'set-center-view', view: 'sketch' });
    expect(switched.centerView).toBe('sketch');
    expect(switched.pendingSegmentStart).toBeNull();
    expect(switched.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
    expect(switched.history).toEqual(history);
    expect(switched.revision).toBe(revision + 1);
  });

  it('keeps capped history and redo when a provisional exact endpoint is cancelled', () => {
    let capped = createInitialState();
    for (let index = 0; index < 35; index += 1) {
      capped = reducer(capped, { type: 'add-sketch-point', x: index, y: index });
    }
    capped = reducer(capped, { type: 'set-mode', mode: 'draw' });
    const future = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [future] } };
    const history = capped.history;
    const scene = capped.scene;
    const started = reducer(capped, clickFace(capped, faceQuarterSpot(capped)));
    expect(started.history.past).toHaveLength(31);
    const cancelled = reducer(started, { type: 'cancel-segment' });
    expect(cancelled.scene).toBe(scene);
    expect(cancelled.history).toEqual(history);
  });

  function cappedProvisionalExact(): { base: AppState; started: AppState } {
    let base = createInitialState();
    for (let index = 0; index < 35; index += 1) {
      base = reducer(base, { type: 'add-sketch-point', x: index, y: index });
    }
    base = reducer(base, { type: 'set-mode', mode: 'draw' });
    base = {
      ...base,
      history: { past: base.history.past, future: [base.history.past[0]] },
    };
    return { base, started: reducer(base, clickFace(base, faceQuarterSpot(base))) };
  }

  function expectNoProvisionalExact(state: AppState): void {
    expect(state.pendingSegmentStart).toBeNull();
    expect(state.pendingSegmentPointIds).toEqual([]);
    expect(state.scene.points.some((point) => point.role === 'aux')).toBe(false);
    for (const entry of [...state.history.past, ...state.history.future]) {
      expect(entry.scene.points.some((point) => point.role === 'aux')).toBe(false);
    }
  }

  it('settles a capped provisional endpoint before a mode-only action without touching history or redo', () => {
    const { base, started } = cappedProvisionalExact();
    expect(started.history.past).toHaveLength(31);

    const switched = reducer(started, { type: 'set-mode', mode: 'select' });
    expectNoProvisionalExact(switched);
    expect(switched.history).toEqual(base.history);
    const redone = reducer(switched, { type: 'redo' });
    expectNoProvisionalExact(redone);
    expect(redone.history.past.length).toBeLessThanOrEqual(30);
  });

  it('keeps an unfinished endpoint through a transaction-neutral status timer update', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    const notified = reducer(started, { type: 'set-message', message: null });
    expect(notified.pendingSegmentStart).toBe(started.pendingSegmentStart);
    expect(notified.pendingSegmentPointIds).toEqual(started.pendingSegmentPointIds);
    expect(notified.scene).toBe(started.scene);
    expect(notified.history).toBe(started.history);
  });

  it('settles a capped provisional endpoint before a task action and keeps Undo/Redo orphan-free', () => {
    const { base, started } = cappedProvisionalExact();
    const tasked = reducer(started, { type: 'set-task-kind', kind: 'triangle-area' });
    expect(tasked.taskKind).toBe('triangle-area');
    expect(tasked.history.past).toHaveLength(30);
    expect(tasked.history.future).toEqual([]);
    expectNoProvisionalExact(tasked);

    const undone = reducer(tasked, { type: 'undo' });
    expect(undone.taskKind).toBe(base.taskKind);
    expectNoProvisionalExact(undone);
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.taskKind).toBe('triangle-area');
    expectNoProvisionalExact(redone);
  });

  it('settles a capped provisional endpoint before a slot action and records only that edit', () => {
    const { base, started } = cappedProvisionalExact();
    const vertexId = base.scene.points[0].id;
    const slotted = reducer(started, { type: 'slot-add-point', key: 'l1', id: vertexId });
    expect(slotted.slots.l1).toEqual([vertexId]);
    expect(slotted.history.past).toHaveLength(30);
    expect(slotted.history.future).toEqual([]);
    expectNoProvisionalExact(slotted);

    const undone = reducer(slotted, { type: 'undo' });
    expect(undone.slots.l1).toEqual(base.slots.l1);
    expectNoProvisionalExact(undone);
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.slots.l1).toEqual([vertexId]);
    expectNoProvisionalExact(redone);
  });

  it('commits a provisional exact endpoint and segment as one revision and one Undo step', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    const finished = reducer(started, { type: 'finish-segment-at', x: '0', y: '0', z: '6' });
    expect(finished.revision).toBe(start.revision + 1);
    expect(finished.history.past).toHaveLength(start.history.past.length + 1);
    const undone = reducer(finished, { type: 'undo' });
    expect(undone.scene.points.filter((point) => point.role === 'aux')).toEqual([]);
    expect(undone.scene.segments.filter((segment) => segment.kind === 'drawn')).toEqual([]);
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

describe('segment styling', () => {
  /** A cube plus the drawn diagonal AC₁ — the styling is edited on it. */
  function withDiagonal() {
    const start = createInitialState();
    const nameToId = new Map(start.scene.points.map((p) => [p.name, p.id]));
    const state = reducer(start, {
      type: 'add-segment',
      a: nameToId.get('A') as string,
      b: nameToId.get('C1') as string,
    });
    const segment = state.scene.segments[state.scene.segments.length - 1];
    return { state, id: segment.id };
  }

  const find = (state: AppState, id: string) =>
    state.scene.segments.find((s) => s.id === id) as NonNullable<
      ReturnType<typeof state.scene.segments.find>
    >;

  it('colour, boldness and arrow are set independently', () => {
    const { state, id } = withDiagonal();
    expect(find(state, id).color).toBeUndefined();

    const red = reducer(state, { type: 'set-segment-color', id, color: 'red' });
    expect(find(red, id).color).toBe('red');

    const bold = reducer(red, { type: 'toggle-segment-bold', id });
    expect(find(bold, id).bold).toBe(true);
    // Styling accumulates rather than replacing each other.
    expect(find(bold, id).color).toBe('red');

    const vector = reducer(bold, { type: 'toggle-segment-arrow', id });
    expect(find(vector, id).arrow).toBe(true);
    expect(find(vector, id).bold).toBe(true);
    expect(find(vector, id).color).toBe('red');
  });

  it('a vector removes the line extension: its end is an arrow', () => {
    const { state, id } = withDiagonal();
    const extended = reducer(state, { type: 'toggle-segment-extend', id });
    expect(find(extended, id).extend).toBe(true);

    const vector = reducer(extended, { type: 'toggle-segment-arrow', id });
    expect(find(vector, id).arrow).toBe(true);
    expect(find(vector, id).extend).toBe(false);
  });

  it('a line extension removes the arrow, and the direction can be reversed', () => {
    const { state, id } = withDiagonal();
    const vector = reducer(state, { type: 'toggle-segment-arrow', id });
    const extended = reducer(vector, { type: 'toggle-segment-extend', id });
    expect(find(extended, id).extend).toBe(true);
    expect(find(extended, id).arrow).toBe(false);

    const before = find(extended, id);
    const reversed = reducer(extended, { type: 'reverse-segment', id });
    expect(find(reversed, id).a).toBe(before.b);
    expect(find(reversed, id).b).toBe(before.a);
  });

  it('the selection lives outside the document: deleting a segment cancels it by itself', () => {
    const { state, id } = withDiagonal();
    const selection: SceneObjectSelection = {
      kind: 'segment',
      id,
      pointIds: [state.scene.segments[state.scene.segments.length - 1].a, state.scene.segments[state.scene.segments.length - 1].b],
    };
    const faces = () => computeFigure(state.scene, resolveScene(state.scene)).faces;
    expect(liveSelection(selection, state.scene, faces())).toBe(selection);

    const removed = reducer(state, { type: 'remove-segment', id });
    expect(liveSelection(selection, removed.scene, faces())).toBeNull();
  });

  it('styling is undone step by step', () => {
    const { state, id } = withDiagonal();
    const red = reducer(state, { type: 'set-segment-color', id, color: 'red' });
    const bold = reducer(red, { type: 'toggle-segment-bold', id });

    const back = reducer(bold, { type: 'undo' });
    expect(find(back, id).bold).toBeFalsy();
    expect(find(back, id).color).toBe('red');

    const further = reducer(back, { type: 'undo' });
    expect(find(further, id).color).toBeUndefined();
  });

  it('styling survives saving and reading', () => {
    const { state, id } = withDiagonal();
    const styled = reducer(reducer(state, { type: 'set-segment-color', id, color: 'green' }), {
      type: 'toggle-segment-arrow',
      id,
    });

    const saved = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(styled))));
    const segment = saved?.scene.segments.find((s) => s.id === id);
    expect(segment?.color).toBe('green');
    expect(segment?.arrow).toBe(true);
    expect(segment?.bold).toBeUndefined();
  });

  // Previously an unfamiliar colour was silently dropped for the sake of forward compatibility.
  // The document version is now checked separately and strictly, so such a colour can only come
  // from an author's mistake — and it is reported, not hidden.
  it('an unfamiliar colour name is an error that points to the place', () => {
    const { state, id } = withDiagonal();
    const raw = JSON.parse(JSON.stringify(toDocumentState(state)));
    const broken = raw.scene.segments.find((s: { id: string }) => s.id === id);
    broken.color = 'ультрамарин';

    const parsed = parseDocument(raw);
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.errors[0].path).toContain('color');
  });
});

describe('topology edge styling', () => {
  it('stores color and weight by canonical edge key and undoes them independently', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);

    const red = reducer(start, { type: 'set-edge-color', key, color: 'red' });
    const bold = reducer(red, { type: 'toggle-edge-bold', key });
    expect(bold.scene.edgeStyles).toContainEqual({ key, color: 'red', bold: true });

    const back = reducer(bold, { type: 'undo' });
    expect(back.scene.edgeStyles).toContainEqual({ key, color: 'red' });
  });

  /**
   * The edge gains the other half of the line vocabulary in the same record: a dashed
   * continuation past both vertices, and an arrow at a named end. The two exclude each
   * other for the reason a drawn line's do — a vector ends at its arrowhead.
   */
  it('continues an edge and takes the continuation back, without touching the figure', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);

    const extended = reducer(start, { type: 'toggle-edge-extend', key });
    expect(extended.scene.edgeStyles).toContainEqual({ key, extend: true });
    // The hull still owns the line: no second segment appears over the edge (D-030).
    expect(extended.scene.segments).toEqual(start.scene.segments);

    const back = reducer(extended, { type: 'toggle-edge-extend', key });
    expect(back.scene.edgeStyles.find((style) => style.key === key)?.extend).toBeUndefined();
  });

  it('points an edge at one of its own ends and turns it round', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);

    const towards = reducer(start, { type: 'set-edge-arrow', key, to: b.id });
    expect(towards.scene.edgeStyles).toContainEqual({ key, arrowTo: b.id });

    const back = reducer(towards, { type: 'set-edge-arrow', key, to: a.id });
    expect(back.scene.edgeStyles).toContainEqual({ key, arrowTo: a.id });

    const none = reducer(back, { type: 'set-edge-arrow', key, to: null });
    expect(none.scene.edgeStyles.find((style) => style.key === key)?.arrowTo).toBeUndefined();
  });

  it('refuses an arrow that stands on neither end of the edge', () => {
    const start = createInitialState();
    const [a, b, c] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);
    expect(reducer(start, { type: 'set-edge-arrow', key, to: c.id })).toBe(start);
  });

  it('keeps an edge vector and its continuation mutually exclusive', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);
    const style = (state: AppState) => state.scene.edgeStyles.find((candidate) => candidate.key === key);

    const extended = reducer(start, { type: 'toggle-edge-extend', key });
    const vector = reducer(extended, { type: 'set-edge-arrow', key, to: b.id });
    expect(style(vector)?.arrowTo).toBe(b.id);
    expect(style(vector)?.extend).toBeUndefined();

    const continued = reducer(vector, { type: 'toggle-edge-extend', key });
    expect(style(continued)?.extend).toBe(true);
    expect(style(continued)?.arrowTo).toBeUndefined();
  });

  it('keeps identity for stale segment and nonexistent topology-edge styling actions', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'toggle-segment-extend', id: 'gone' })).toBe(start);
    expect(reducer(start, { type: 'set-edge-color', key: 'ghost|edge', color: 'red' })).toBe(start);
    expect(reducer(start, { type: 'toggle-edge-bold', key: 'ghost|edge' })).toBe(start);
    expect(reducer(start, { type: 'toggle-edge-extend', key: 'ghost|edge' })).toBe(start);
    expect(reducer(start, { type: 'set-edge-arrow', key: 'ghost|edge', to: null })).toBe(start);

    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);
    const red = reducer(start, { type: 'set-edge-color', key, color: 'red' });
    expect(reducer(red, { type: 'set-edge-color', key, color: 'red' })).toBe(red);
  });
});

describe('exact action liveness and idempotence', () => {
  function expectIdentityNoop(state: AppState, action: Action): void {
    const revision = state.revision;
    const history = state.history;
    const next = reducer(state, action);
    expect(next).toBe(state);
    expect(next.revision).toBe(revision);
    expect(next.history).toBe(history);
    expect(validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(next))))).not.toBeNull();
  }

  it('rejects stale point references before they can enter creators or task slots', () => {
    const start = createInitialState();
    const selecting = reducer(start, { type: 'set-active-slot', key: 'l1' });
    expectIdentityNoop(selecting, { type: 'slot-add-point', key: 'l1', id: 'gone' });
    expectIdentityNoop(start, { type: 'add-segment', a: start.scene.points[0].id, b: 'gone' });
    expectIdentityNoop(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: start.scene.points[0].id, b: 'gone' },
    });
    expectIdentityNoop(start, {
      type: 'add-face-circle',
      kind: 'face-incircle',
      refs: [start.scene.points[0].id, start.scene.points[1].id, 'gone'],
    });
    expectIdentityNoop(start, {
      type: 'add-body',
      body: { kind: 'sphere', center: 'gone', radius: { kind: 'expr', value: '1' } },
    });
    expectIdentityNoop(start, {
      type: 'add-body',
      body: {
        kind: 'sphere', center: start.scene.points[0].id,
        radius: { kind: 'face-incircle', refs: [] },
      },
    } as unknown as Action);
    expectIdentityNoop(start, {
      type: 'add-derived-point', name: '   ',
      def: { kind: 'coords', x: '99', y: '98', z: '97' },
    });
    expectIdentityNoop(start, {
      type: 'add-derived-point', name: ` ${start.scene.points[0].name} `,
      def: { kind: 'coords', x: '99', y: '98', z: '97' },
    });
  });

  it('keeps same-value fields and duplicate exact creators as strict identity no-ops', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    if (point.def.kind !== 'coords') throw new Error('template vertex must use coordinates');
    expectIdentityNoop(start, {
      type: 'set-point-coord', id: point.id, axis: 'x', value: point.def.x,
    });
    expectIdentityNoop(start, { type: 'rename-point', id: point.id, name: point.name });
    expectIdentityNoop(start, { type: 'rename-point', id: 'gone', name: 'X' });

    const [parameter, parameterValue] = Object.entries(start.templateParams)[0];
    expectIdentityNoop(start, {
      type: 'set-template-param', key: parameter, value: parameterValue,
    });

    const plain = reducer(start, { type: 'set-statement-mode', mode: 'plain' });
    if (plain.statement.mode !== 'plain') throw new Error('statement must be plain');
    expectIdentityNoop(plain, { type: 'set-plain-statement', text: plain.statement.text });

    const ratio = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'ratio', a: start.scene.points[0].id, b: start.scene.points[1].id, m: '1', n: '3' },
    });
    const ratioPoint = ratio.scene.points.at(-1);
    if (ratioPoint?.def.kind !== 'ratio') throw new Error('ratio point must be added');
    expectIdentityNoop(ratio, {
      type: 'set-point-param', id: ratioPoint.id, key: 'm', value: ratioPoint.def.m,
    });

    const face = faceIdsOf(start)[0];
    const drawn = reducer(start, { type: 'add-segment', a: face[0], b: face[2] });
    expectIdentityNoop(drawn, { type: 'add-segment', a: face[2], b: face[0] });
  });

  it('rejects stale target ids and out-of-range slot edits without cloning state', () => {
    const task = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    expectIdentityNoop(task, { type: 'set-slot-target', key: 'body', value: 'gone' });
    expectIdentityNoop(task, { type: 'slot-remove-point', key: 'body', index: 0 });
    expectIdentityNoop(task, { type: 'set-active-slot', key: 'gone' });
  });

  it('rejects forged exact circle kinds and every malformed scene color losslessly', () => {
    let state = createInitialState();
    const face = faceIdsOf(state)[0];
    state = run(
      state,
      { type: 'add-segment', a: face[0], b: face[2] },
      { type: 'add-face-circle', kind: 'face-incircle', refs: face },
      {
        type: 'add-body',
        body: { kind: 'sphere', center: face[0], radius: { kind: 'expr', value: '1' } },
      },
    );
    const segment = state.scene.segments.find((candidate) => candidate.kind === 'drawn');
    const circle = state.scene.circles[0];
    const body = state.scene.bodies[0];
    if (!segment || !circle || !body) throw new Error('the exact runtime fixture must be populated');
    const edgeKey = canonicalEdgeKey(face[0], face[1]);
    const invalid = [
      { type: 'add-face-circle', kind: 'ellipse', refs: face },
      { type: 'set-body-color', id: body.id, color: 'ultraviolet' },
      { type: 'set-circle-color', id: circle.id, color: 'ultraviolet' },
      { type: 'set-segment-color', id: segment.id, color: 'ultraviolet' },
      { type: 'set-edge-color', key: edgeKey, color: 'ultraviolet' },
    ] as unknown as Action[];
    const document = toDocumentState(state);

    for (const action of invalid) {
      let next: AppState | undefined;
      expect(() => { next = reducer(state, action); }, action.type).not.toThrow();
      expect(next, action.type).toBe(state);
      expect(next?.revision, action.type).toBe(state.revision);
      expect(next?.history, action.type).toBe(state.history);
      const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(next!))));
      expect(parsed.ok, action.type).toBe(true);
      if (!parsed.ok) throw new Error(parsed.errors.map((issue) => issue.message).join('\n'));
      expect(parsed.document, action.type).toEqual(document);
    }
  });

  it('rejects stale and non-finite pick actions before they can create persisted references', () => {
    const start = createInitialState();
    const selecting = reducer(start, { type: 'set-active-slot', key: 'l1' });
    expectIdentityNoop(selecting, { type: 'pick-point', id: 'gone' });
    expectIdentityNoop(selecting, { type: 'pick-segment', ids: [start.scene.points[0].id, 'gone'] });
    expectIdentityNoop(selecting, { type: 'pick-face', ids: [start.scene.points[0].id, 'gone', start.scene.points[1].id] });

    const drawing = reducer(start, { type: 'set-mode', mode: 'draw' });
    expectIdentityNoop(drawing, { type: 'pick-point', id: 'gone' });
    const face = firstFace(drawing);
    expectIdentityNoop(drawing, {
      type: 'pick-face',
      ids: face.ids,
      hit: { corners: face.corners, at: [Number.NaN, 0, 0] },
    });
    expectIdentityNoop(drawing, {
      type: 'pick-segment',
      ids: [drawing.scene.points[0].id, drawing.scene.points[1].id],
      at: [0, Number.POSITIVE_INFINITY, 0],
    });
    expectIdentityNoop(drawing, {
      type: 'place-point-at',
      hit: { kind: 'line', pointIds: [drawing.scene.points[0].id, drawing.scene.points[1].id], at: [0, 0, Number.NaN] },
    });
  });

  it('requires a finite pointer hit for body-surface placement', () => {
    const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const bodyId = sphere.scene.bodies[0].id;
    const placing = reducer(sphere, { type: 'set-mode', mode: 'points' });
    const def = { kind: 'on-body' as const, bodyId, surface: 'sphere' as const, chart: 'positive' as const, u: '0', v: '0' };
    expectIdentityNoop(placing, { type: 'pick-body-surface', def });
    expectIdentityNoop(placing, { type: 'pick-body-surface', def, at: [0, Number.NaN, 0] });
  });

  it('rejects malformed statement nodes while preserving intentional stale-reference warnings', () => {
    const start = createInitialState();
    expectIdentityNoop(start, { type: 'set-scene-statement', nodes: [] });
    expectIdentityNoop(start, {
      type: 'set-scene-statement',
      nodes: [{ id: 'bad-face', kind: 'reference', reference: { kind: 'face', refs: ['only-one'] } }],
    });

    const stale = reducer(start, {
      type: 'set-scene-statement',
      nodes: [{ id: 'stale-point', kind: 'reference', reference: { kind: 'point', pointId: 'gone' } }],
    });
    expect(stale).not.toBe(start);
    expect(validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(stale))))).not.toBeNull();
  });

  it('rejects a non-finite exact drag frame without changing its active origin', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    const dragging = reducer(start, { type: 'drag-start', id: point.id });
    expect(reducer(dragging, {
      type: 'drag-move', id: point.id, at: [Number.POSITIVE_INFINITY, 0, 0],
    })).toBe(dragging);
    expect(toDocumentState(dragging).scene).toEqual(start.scene);
  });
});

describe('mathematical question projection', () => {
  function revealSolution(state: AppState): AppState {
    return run(
      state,
      { type: 'solve' },
      { type: 'reveal-next', stepIds: ['coords', 'direction-vectors'] },
    );
  }

  function expectSolutionProgress(state: AppState): void {
    expect(state.solved).toBe(true);
    expect(state.solutionStale).toBe(false);
    expect(state.revealed).toBe(1);
    expect(state.activeStepId).toBe('coords');
  }

  it('preserves a revealed solution through every exact-scene presentation edit and Undo/Redo', () => {
    let fixture = createInitialState();
    const byName = new Map(fixture.scene.points.map((point) => [point.name, point.id]));
    fixture = reducer(fixture, {
      type: 'add-segment', a: byName.get('A')!, b: byName.get('C1')!,
    });
    fixture = reducer(fixture, { type: 'add-face-circle', kind: 'face-incircle', refs: firstFace(fixture).ids });
    const segmentId = fixture.scene.segments.find((segment) => segment.kind === 'drawn')!.id;
    const circleId = fixture.scene.circles[0].id;
    const edgeKey = canonicalEdgeKey(byName.get('A')!, byName.get('B')!);
    const solved = revealSolution(fixture);

    const edits: Action[] = [
      { type: 'set-scene-title', title: 'Presentation title' },
      { type: 'set-segment-color', id: segmentId, color: 'red' },
      { type: 'toggle-segment-bold', id: segmentId },
      { type: 'toggle-segment-arrow', id: segmentId },
      { type: 'toggle-segment-extend', id: segmentId },
      { type: 'set-edge-color', key: edgeKey, color: 'green' },
      { type: 'toggle-edge-bold', key: edgeKey },
      { type: 'set-circle-color', id: circleId, color: 'blue' },
      { type: 'toggle-circle-bold', id: circleId },
      { type: 'set-object-hidden', object: { kind: 'segment', id: segmentId }, hidden: true },
      { type: 'add-sketch-point', x: 1, y: 2 },
    ];

    for (const action of edits) {
      const edited = reducer(solved, action);
      expect(edited, action.type).not.toBe(solved);
      expectSolutionProgress(edited);

      const undone = reducer(edited, { type: 'undo' });
      expectSolutionProgress(undone);
      const redone = reducer(undone, { type: 'redo' });
      expectSolutionProgress(redone);
    }
  });

  it('preserves solution progress for round-solid styling but invalidates a mathematical definition edit', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const solvedCylinder = revealSolution(cylinder);
    for (const action of [
      { type: 'set-body-color' as const, id: bodyId, color: 'red' as const },
      { type: 'toggle-body-bold' as const, id: bodyId },
    ]) {
      const styled = reducer(solvedCylinder, action);
      expectSolutionProgress(styled);
      expectSolutionProgress(reducer(styled, { type: 'undo' }));
    }

    const cube = revealSolution(createInitialState());
    const vertex = cube.scene.points[0];
    const changed = reducer(cube, { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '9' });
    expect(changed.solved).toBe(false);
    expect(changed.solutionStale).toBe(true);
    expect(changed.revealed).toBe(0);
    expect(changed.activeStepId).toBeNull();
  });

  it('does not revise idempotent presentation setters', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'set-center-view', view: start.centerView })).toBe(start);
    expect(reducer(start, { type: 'set-flags', flags: start.flags })).toBe(start);

    const cylinder = reducer(start, { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const red = reducer(cylinder, { type: 'set-body-color', id: bodyId, color: 'red' });
    expect(reducer(red, { type: 'set-body-color', id: bodyId, color: 'red' })).toBe(red);
    expect(reducer(red, { type: 'set-body-color', id: 'missing', color: 'blue' })).toBe(red);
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
    const filled = run(
      start,
      { type: 'slot-add-point', key: 'l1', id: a.id },
      { type: 'slot-add-point', key: 'l1', id: b.id },
    );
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
    let state = run(
      createInitialState(),
      { type: 'set-template', id: 'cylinder' },
      { type: 'set-task-kind', kind: 'solid-volume' },
    );

    for (const [templateId, bodyWord] of [['cylinder', 'цилиндр'], ['cone', 'конус'], ['sphere', 'шар']] as const) {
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

describe('the central column view', () => {
  it('by default the figure is shown and both drawing modes are on', () => {
    const start = createInitialState();
    expect(start.centerView).toBe('figure');
    expect(start.withFigure).toBe(true);
    expect(start.flags.dashed).toBe(true);

    const net = reducer(start, { type: 'set-center-view', view: 'net' });
    expect(net.centerView).toBe('net');
    // The view is not work: the scene is the same, and it does not enter the undo history.
    expect(net.scene).toBe(start.scene);
    expect(net.history).toBe(start.history);
  });

  it('«the figure beside» survives switching the drawing', () => {
    const start = createInitialState();
    expect(start.withFigure).toBe(true);

    const net = reducer(start, { type: 'set-center-view', view: 'net' });
    const hidden = reducer(net, { type: 'set-with-figure', value: false });
    expect(hidden.withFigure).toBe(false);
    const beside = reducer(hidden, { type: 'set-with-figure', value: true });
    expect(beside.withFigure).toBe(true);

    // The main reason the two axes are kept apart: switching from the net to a projection does not blank the scene.
    const projection = reducer(beside, { type: 'set-center-view', view: 'projection' });
    expect(projection.centerView).toBe('projection');
    expect(projection.withFigure).toBe(true);
  });

  it('choosing a drawing carries no hidden memory', () => {
    // The same transition gives the same state whatever path it was reached by:
    // «Рядом» used to show now the net, now the projection, and that could not be predicted.
    const start = createInitialState();
    const viaNet = reducer(reducer(start, { type: 'set-center-view', view: 'net' }), {
      type: 'set-center-view',
      view: 'projection',
    });
    const direct = reducer(start, { type: 'set-center-view', view: 'projection' });
    expect(viaNet.centerView).toBe(direct.centerView);
    expect(viaNet.withFigure).toBe(direct.withFigure);
  });

  it('edge-length labels on the net are on and can be switched off', () => {
    const start = createInitialState();
    expect(start.netLengths).toBe(true);
    expect(reducer(start, { type: 'set-net-lengths', value: false }).netLengths).toBe(false);
  });

  it('the scene writes no size of the selected object until the switch is turned on', () => {
    const start = createInitialState();
    expect(start.sceneMeasures).toBe(false);
    expect(reducer(start, { type: 'set-scene-measures', value: true }).sceneMeasures).toBe(true);
  });

  it('the drawing starts at the ordinary size and is enlarged in steps', () => {
    const start = createInitialState();
    expect(start.labelScale).toBe('normal');
    expect(reducer(start, { type: 'set-label-scale', scale: 'large' }).labelScale).toBe('large');
    // Repeating the same step is not work: the state stays the same object.
    expect(reducer(start, { type: 'set-label-scale', scale: 'normal' })).toBe(start);
  });

  it('the 3D scene starts in perspective; the projection is set and a repeat is no work', () => {
    const start = createInitialState();
    expect(start.projection).toBe('perspective');
    expect(reducer(start, { type: 'set-projection', projection: 'parallel' }).projection).toBe('parallel');
    expect(reducer(start, { type: 'set-projection', projection: 'perspective' })).toBe(start);
  });
});

describe('focus of the sketch and the figure in a pair', () => {
  it('by default goes to the sketch and changes by an explicit switch, with no repeated work on the same value', () => {
    const start = createInitialState();
    expect(start.sketchFocus).toBe('sketch');

    const sketch = reducer(start, { type: 'set-center-view', view: 'sketch' });
    const onFigure = reducer(sketch, { type: 'set-sketch-focus', focus: 'figure' });
    expect(onFigure.sketchFocus).toBe('figure');
    expect(reducer(onFigure, { type: 'set-sketch-focus', focus: 'figure' })).toBe(onFigure);

    const backOnSketch = reducer(onFigure, { type: 'set-sketch-focus', focus: 'sketch' });
    expect(backOnSketch.sketchFocus).toBe('sketch');
  });

  it('switching the focus drops a tool that does not exist on the other page — like changing the tab', () => {
    const sketch = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const pencil = reducer(sketch, { type: 'set-mode', mode: 'pencil' });
    const onFigure = reducer(pencil, { type: 'set-sketch-focus', focus: 'figure' });
    expect(onFigure.mode).toBe('select');

    const moved = reducer(onFigure, { type: 'set-mode', mode: 'move' });
    const backOnSketch = reducer(moved, { type: 'set-sketch-focus', focus: 'sketch' });
    expect(backOnSketch.mode).toBe('pan');
  });

  it('switching the focus cancels an unfinished sketch line, like changing the tab', () => {
    const sketch = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const drawing = reducer(sketch, { type: 'set-mode', mode: 'draw' });
    const started = reducer(drawing, { type: 'sketch-draw-at', x: 3, y: 3 });
    expect(started.pendingSketchLineStart).not.toBeNull();

    // «Построить отрезок» is a tool shared with the figure and stays chosen — only a sketch
    // line abandoned midway must not outlive leaving its page.
    const onFigure = reducer(started, { type: 'set-sketch-focus', focus: 'figure' });
    expect(onFigure.mode).toBe('draw');
    expect(onFigure.pendingSketchLineStart).toBeNull();
  });

  it('leaving the “Sketch” tab and switching the pair off give the focus back to the sketch', () => {
    const sketch = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const onFigure = reducer(sketch, { type: 'set-sketch-focus', focus: 'figure' });

    const figureTab = reducer(onFigure, { type: 'set-center-view', view: 'figure' });
    expect(figureTab.sketchFocus).toBe('sketch');

    const moved = reducer(onFigure, { type: 'set-mode', mode: 'move' });
    const unpaired = reducer(moved, { type: 'set-with-figure', value: false });
    expect(unpaired.sketchFocus).toBe('sketch');
    // «Перенести» does not exist on the sketch — the same rule as for changing the tab.
    expect(unpaired.mode).toBe('pan');
  });

  it('working state: survives neither saving the document nor undo', () => {
    const sketch = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const onFigure = reducer(sketch, { type: 'set-sketch-focus', focus: 'figure' });

    // Like the active tool, the column choice goes neither into the document nor into the revision.
    expect(onFigure.revision).toBe(sketch.revision);
    expect(onFigure.history).toBe(sketch.history);

    const reopened = applyDocumentState(onFigure, toDocumentState(onFigure));
    expect(reopened.sketchFocus).toBe('sketch');
  });
});

describe('showing preparation', () => {
  it('is saved together with the task and restored whole', () => {
    const start = createInitialState();
    const prepared = run(
      start,
      { type: 'set-center-view', view: 'projection' },
      { type: 'set-with-figure', value: false },
      { type: 'set-projection-base', base: { kind: 'vertex', id: start.scene.points[0].id } },
      { type: 'set-flag', key: 'grid', value: false },
      { type: 'set-flag', key: 'coords', value: true },
      { type: 'set-net-lengths', value: false },
      { type: 'set-scene-measures', value: true },
      { type: 'set-projection-heights', value: false },
      { type: 'set-label-scale', scale: 'huge' },
      { type: 'set-projection', projection: 'parallel' },
    );

    const document = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(prepared))));
    expect(document).not.toBeNull();
    const restored = applyDocumentState(createInitialState(), document!);

    expect(restored.centerView).toBe('projection');
    expect(restored.withFigure).toBe(false);
    expect(restored.projectionBase).toEqual({ kind: 'vertex', id: start.scene.points[0].id });
    expect(restored.flags).toEqual(prepared.flags);
    expect(restored.netLengths).toBe(false);
    expect(restored.sceneMeasures).toBe(true);
    expect(restored.projectionHeights).toBe(false);
    expect(restored.labelScale).toBe('huge');
    expect(restored.projection).toBe('parallel');
    expect(restored.hideAnswer).toBe(true);
  });

  it('changes the revision, but not the undo history and not the solution', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
    );

    const flagged = reducer(solved, { type: 'set-flag', key: 'grid', value: false });
    expect(flagged.flags.grid).toBe(false);
    // Autosave must notice it…
    expect(flagged.revision).toBe(solved.revision + 1);
    // …while undo must not: switching the grid does not mean solving the task differently.
    expect(flagged.history).toBe(solved.history);
    expect(flagged.solved).toBe(true);
    expect(flagged.solutionStale).toBe(false);
  });

  it('the projection is a presentation action: it bumps the revision, leaves history and the solution', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
    );
    const switched = reducer(solved, { type: 'set-projection', projection: 'parallel' });
    expect(switched.revision).toBe(solved.revision + 1);
    expect(switched.history).toBe(solved.history);
    expect(switched.solved).toBe(true);
    expect(switched.solutionStale).toBe(false);
  });

  it('a styling preset is applied as one saved action without an undo step', () => {
    const start = createInitialState();
    const flags = {
      labels: true,
      coords: false,
      dashed: true,
      faces: false,
      axes: false,
      grid: false,
    };
    const prepared = reducer(start, { type: 'set-flags', flags });

    expect(prepared.flags).toEqual(flags);
    expect(prepared.revision).toBe(start.revision + 1);
    expect(prepared.history).toBe(start.history);
  });

  it('every new computation hides the previously opened answer again', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
    );
    const open = reducer(solved, { type: 'toggle-hide-answer' });
    expect(open.hideAnswer).toBe(false);
    const recalculated = reducer(open, { type: 'solve' });
    expect(recalculated.solved).toBe(true);
    expect(recalculated.hideAnswer).toBe(true);
    // Revealing belongs to the current showing and does not change the saved document.
    expect(recalculated.revision).toBe(open.revision);
  });

  it('the taskbook oracle does not get into AppState and the document', () => {
    const task = LIBRARY.find((entry) => entry.expected !== undefined)!;
    const loaded = reducer(createInitialState(), { type: 'load-library-task', task });
    expect(loaded).not.toHaveProperty('expected');
    expect(toDocumentState(loaded)).not.toHaveProperty('expected');
    expect(toDocumentState(loaded).presentation).not.toHaveProperty('answerHidden');
  });

  it('opening a document resets the temporary revealing of the answer', () => {
    const initial = createInitialState();
    const open = reducer(initial, { type: 'toggle-hide-answer' });
    expect(open.hideAnswer).toBe(false);
    const restored = applyDocumentState(open, toDocumentState(initial));
    expect(restored.hideAnswer).toBe(true);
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

    const free = reducer(
      run(state, { type: 'set-face-snap', value: false }),
      placeOnFace(state, faceQuarterSpot(state)),
    );
    expect(free.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '0.27', v: '0.72' });
  });

  it('is undone in one step, and at an occupied place names the owner', () => {
    const state = createInitialState();
    const at = faceCentre(state);
    const placed = reducer(state, placeOnFace(state, at));
    expect(placed.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
    expect(reducer(placed, { type: 'undo' }).scene.points.filter((point) => point.role === 'aux'))
      .toHaveLength(0);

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

describe('the way back stands beside the loss', () => {
  /** A face diagonal: a segment that can be deleted, unlike an edge. */
  function withDrawnSegment(): { state: AppState; id: string } {
    const start = createInitialState();
    const face = faceIdsOf(start)[0];
    const state = reducer(start, { type: 'add-segment', a: face[0], b: face[2] });
    return { state, id: state.scene.segments[0].id };
  }

  it('names the deleted segment and offers it back', () => {
    const { state, id } = withDrawnSegment();
    const removed = reducer(state, { type: 'remove-segment', id });
    expect(removed.scene.segments).toHaveLength(0);
    expect(removed.message?.text).toContain('Отрезок');
    expect(removed.message?.undo).toBe(true);

    // One step: what the line spoke about is exactly what comes back.
    expect(reducer(removed, { type: 'undo' }).scene.segments).toHaveLength(1);
  });

  it('calls a deleted point by its kind: a vertex is a vertex', () => {
    const start = createInitialState();
    const vertex = faceIdsOf(start)[0][0];
    const removed = reducer(start, { type: 'remove-point', id: vertex });
    expect(removed.message?.text).toMatch(/^Вершина \S+ удалена/);
    expect(removed.message?.undo).toBe(true);

    const aux = reducer(start, {
      type: 'add-derived-point',
      name: 'M',
      def: { kind: 'coords', x: '1', y: '1', z: '1' },
    });
    const gone = reducer(aux, { type: 'remove-point', id: aux.scene.points.find((p) => p.name === 'M')!.id });
    expect(gone.message?.text).toBe('Точка M удалена');
  });

  it('a deleted circle and a deleted solid name themselves too', () => {
    const start = createInitialState();
    const withCircle = reducer(start, {
      type: 'add-face-circle',
      kind: 'face-incircle',
      refs: faceIdsOf(start)[0],
    });
    const noCircle = reducer(withCircle, { type: 'remove-circle', id: withCircle.scene.circles[0].id });
    expect(noCircle.message?.text).toContain('окружность');
    expect(noCircle.message?.text).toContain('удалена');
    expect(noCircle.message?.undo).toBe(true);

    const axis = run(
      start,
      { type: 'add-derived-point', name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '0' } },
      { type: 'add-derived-point', name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '6' } },
      { type: 'add-body', body: { kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'expr', value: '2' } } },
    );
    const noBody = reducer(axis, { type: 'remove-body', id: axis.scene.bodies[0].id });
    expect(noBody.message?.text).toContain('Конус удалён');
    expect(noBody.message?.undo).toBe(true);
  });

  it('a refusal does not pretend to be undoable', () => {
    const start = createInitialState();
    const again = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: faceIdsOf(start)[0][0], b: faceIdsOf(start)[0][1] },
    });
    const twin = reducer(again, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: faceIdsOf(start)[0][0], b: faceIdsOf(start)[0][1] },
    });
    expect(twin.message?.undo).toBeUndefined();
  });

  it('removing an object that is not there reports no loss', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'remove-point', id: 'нет-такой' })).toBe(start);
    expect(reducer(start, { type: 'remove-circle', id: 'нет-такой' })).toBe(start);
    expect(reducer(start, { type: 'remove-body', id: 'нет-такой' })).toBe(start);
  });

  it('keeps the line out of the document and out of undo history', () => {
    const { state, id } = withDrawnSegment();
    const removed = reducer(state, { type: 'remove-segment', id });
    const document = toDocumentState(removed);
    expect(JSON.stringify(document)).not.toContain('удалён');
    // An undo snapshot holds mathematics, not the line under the drawing.
    expect(removed.history.past.at(-1)).not.toHaveProperty('message');
  });
});
/**
 * A finished construction hands the drawing over to what it built.
 *
 * Until it did, the teacher who named three vertices went on looking at those three
 * vertices while the section stood unselected, and the list recomputed for the operands
 * answered the finished press «Такое сечение уже построено» — the words of a refusal at
 * the moment of success (D-093). The reducer names the object; the workspace reads the
 * name and moves the selection (see `AppState.created`).
 */
describe('what a construction hands back', () => {
  const nameId = (state: AppState, name: string): string =>
    state.scene.points.find((point) => point.name === name)!.id;

  it('names the section it built, and says so as a success', () => {
    const start = createInitialState();
    const plane: [string, string, string] = [nameId(start, 'A'), nameId(start, 'B'), nameId(start, 'C1')];
    const built = reducer(start, { type: 'add-section', plane: { refs: plane } });
    expect(built.created).toEqual({ kind: 'section', id: built.scene.sections[0].id });
    expect(built.message?.text).toBe('Сечение ABC₁ построено');
    expect(built.message?.undo).toBe(true);
  });

  it('names the point a construction over several objects built', () => {
    const start = createInitialState();
    const def: PointDef = { kind: 'midpoint', a: nameId(start, 'A'), b: nameId(start, 'B') };
    const built = reducer(start, { type: 'add-derived-point', def, reveal: true });
    const point = built.scene.points.at(-1)!;
    expect(built.created).toEqual({ kind: 'point', id: point.id });
    expect(built.message?.text).toContain(displayName(point.name));
  });

  /**
   * The same action as a toggle on a face hands nothing over.
   *
   * «Добавить центр грани» becomes «Убрать центр грани» on the very button that was
   * pressed, so moving the column to the new point would take the teacher away from the
   * object they are working on and from the rest of its list.
   */
  it('hands nothing over when the press is a toggle on the object itself', () => {
    const start = createInitialState();
    const def: PointDef = { kind: 'midpoint', a: nameId(start, 'A'), b: nameId(start, 'B') };
    const built = reducer(start, { type: 'add-derived-point', def });
    expect(built.scene.points).toHaveLength(start.scene.points.length + 1);
    expect(built.created).toBeNull();
  });

  /**
   * A round solid's axial and transverse cuts are toggles on the body too, but a section is
   * not a point: its column holds «Параллельный перенос», its letters and its task, and the
   * body's «Убрать …» stays one selection away.
   */
  it('names the section a round solid\'s own press built', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    for (const type of ['add-axial-section', 'add-transverse-section'] as const) {
      const built = reducer(cylinder, { type, bodyId });
      expect(built.created).toEqual({ kind: 'section', id: built.scene.sections[0].id });
      expect(built.message?.undo).toBe(true);
      // Asked again, it is refused over its own work and hands nothing new over.
      const again = reducer({ ...built, created: null }, { type, bodyId });
      expect(again.created).toBeNull();
    }
  });

  it('names the point two lines already meet at, with nothing left to build', () => {
    const start = createInitialState();
    const q = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '17/5', y: '0', z: '2' },
      name: 'Q',
    });
    const withSegment = reducer(q, {
      type: 'add-segment',
      a: nameId(q, 'A'),
      b: nameId(q, 'Q'),
    });
    const segment = withSegment.scene.segments.at(-1)!;
    const selections: SceneObjectSelection[] = [
      {
        kind: 'edge',
        key: canonicalEdgeKey(nameId(withSegment, 'A1'), nameId(withSegment, 'B1')),
        pointIds: [nameId(withSegment, 'A1'), nameId(withSegment, 'B1')],
      },
      { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] },
    ];
    const built = reducer(withSegment, { type: 'intersect-lines', selections });
    const again = reducer(built, { type: 'intersect-lines', selections });
    // The second press builds nothing, and the answer to «где же она» is the point itself.
    expect(again.scene).toBe(built.scene);
    expect(again.created).toEqual({ kind: 'point', id: built.scene.points.at(-1)!.id });
  });

  it('is workspace memory: no document carries it, and undo does not disturb it', () => {
    const start = createInitialState();
    const plane: [string, string, string] = [nameId(start, 'A'), nameId(start, 'B'), nameId(start, 'C1')];
    const built = reducer(start, { type: 'add-section', plane: { refs: plane } });
    expect(toDocumentState(built)).not.toHaveProperty('created');
    expect(reducer(built, { type: 'undo' }).created).toEqual(built.created);
    expect(createInitialState().created).toBeNull();
  });
});

describe('a document whose scene has no template', () => {
  it('names the empty template, not the figure that was open before it', () => {
    const task = LIBRARY.find((entry) => entry.vertices)!;
    const cubeBoard = createInitialState();
    expect(cubeBoard.templateId).toBe('cube');
    const opened = reducer(cubeBoard, { type: 'load-library-task', task });
    const reopened = reducer(cubeBoard, { type: 'apply-document', document: toDocumentState(opened) });
    expect(reopened.scene.template).toBeNull();
    expect(reopened.templateId).toBe('empty');
    expect(reopened.templateParams).toEqual({});
  });
});
