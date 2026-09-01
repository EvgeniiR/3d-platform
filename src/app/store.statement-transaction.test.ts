import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { faceRefsForDisplay, resolveScene } from '../model/scene';
import type { StatementNode, StatementReference } from './document';
import { DRAFT_HISTORY_LIMIT } from './history';
import { validateDocumentState } from './persist';
import {
  applyDocumentState,
  createInitialState,
  reducer,
  restoreDraftHistory,
  toDocumentState,
  toDraftHistoryRecord,
  type Action,
  type AppState,
} from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function sceneStatementNodes(state: AppState): StatementNode[] {
  if (state.statement.mode !== 'scene') throw new Error('expected a scene-linked statement');
  return state.statement.nodes;
}

function appendPointReference(state: AppState, id: string): Action {
  return {
    type: 'set-scene-statement',
    nodes: [
      ...sceneStatementNodes(state),
      { id, kind: 'reference', reference: { kind: 'point', pointId: state.scene.points[0].id } },
    ],
  };
}

function hasStatementNode(state: AppState, id: string): boolean {
  return sceneStatementNodes(state).some((node) => node.id === id);
}

function provisionalExact(base = createInitialState()): { base: AppState; started: AppState; pointId: string } {
  const drawing = reducer(base, { type: 'set-mode', mode: 'draw' });
  const rawFace = computeFigure(drawing.scene, resolveScene(drawing.scene)).faces[0]?.ids;
  if (!rawFace) throw new Error('expected a face');
  const ids = faceRefsForDisplay(drawing.scene, rawFace);
  const resolved = resolveScene(drawing.scene);
  const corners = ids.map((id) => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error('expected a resolved face corner');
    return vApprox(position);
  });
  const origin = corners[0];
  const legA = corners[1];
  const legB = corners[corners.length - 1];
  const at = [0, 1, 2].map(
    (axis) => origin[axis] + 0.27 * (legA[axis] - origin[axis]) + 0.72 * (legB[axis] - origin[axis]),
  ) as [number, number, number];
  const started = reducer(drawing, {
    type: 'pick-face',
    ids,
    hit: { corners, at },
  });
  const [pointId] = started.pendingSegmentPointIds;
  if (!pointId) throw new Error('expected an auto-created exact endpoint');
  return { base: drawing, started, pointId };
}

function expectNoOrphanExactPoint(state: AppState, pointId: string): void {
  const assertOwnedOrAbsent = (scene: AppState['scene']) => {
    const present = scene.points.some((point) => point.id === pointId);
    if (present) {
      expect(scene.segments.some((segment) => segment.a === pointId || segment.b === pointId)).toBe(true);
    }
  };
  assertOwnedOrAbsent(toDocumentState(state).scene);
  const history = toDraftHistoryRecord(state).history;
  for (const entry of [...history.past, ...history.future]) {
    assertOwnedOrAbsent(entry.scene);
  }
}

function expectSketchPointAbsentFromDurableState(state: AppState, pointId: string): void {
  expect(toDocumentState(state).scene.sketch.points.some((point) => point.id === pointId)).toBe(false);
  const history = toDraftHistoryRecord(state).history;
  for (const entry of [...history.past, ...history.future]) {
    expect(entry.scene.sketch.points.some((point) => point.id === pointId)).toBe(false);
  }
}

describe('statement references inside a pending line transaction', () => {
  it('keeps a provisional exact line usable and gives the reference and completed line separate Undo steps', () => {
    const { base, started, pointId } = provisionalExact();
    const withReference = reducer(started, appendPointReference(started, 'transaction-reference'));

    expect(withReference.pendingSegmentStart).toBe(started.pendingSegmentStart);
    expect(withReference.pendingSegmentPointIds).toEqual([pointId]);
    expect(withReference.scene).toBe(started.scene);
    expect(hasStatementNode(withReference, 'transaction-reference')).toBe(true);
    expect(withReference.revision).toBe(base.revision + 1);
    expect(withReference.history.past).toHaveLength(base.history.past.length + 2);

    const completed = reducer(withReference, {
      type: 'finish-segment-at', x: '7', y: '8', z: '9',
    });
    expect(completed.pendingSegmentStart).toBeNull();
    expect(completed.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(1);
    expect(completed.revision).toBe(base.revision + 2);

    const withoutLine = reducer(completed, { type: 'undo' });
    expect(withoutLine.scene).toEqual(base.scene);
    expect(hasStatementNode(withoutLine, 'transaction-reference')).toBe(true);
    const withoutReference = reducer(withoutLine, { type: 'undo' });
    expect(hasStatementNode(withoutReference, 'transaction-reference')).toBe(false);

    const referenceAgain = reducer(withoutReference, { type: 'redo' });
    expect(hasStatementNode(referenceAgain, 'transaction-reference')).toBe(true);
    const lineAgain = reducer(referenceAgain, { type: 'redo' });
    expect(lineAgain.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(1);
  });

  it('cancels only the provisional exact line and keeps the inserted reference undoable', () => {
    const { base, started, pointId } = provisionalExact();
    const withReference = reducer(started, appendPointReference(started, 'kept-reference'));
    const cancelled = reducer(withReference, { type: 'cancel-segment' });

    expect(cancelled.pendingSegmentStart).toBeNull();
    expect(cancelled.scene).toBe(base.scene);
    expect(hasStatementNode(cancelled, 'kept-reference')).toBe(true);
    expect(cancelled.revision).toBe(withReference.revision);
    expect(cancelled.history.past).toHaveLength(base.history.past.length + 1);
    expectNoOrphanExactPoint(cancelled, pointId);

    const undone = reducer(cancelled, { type: 'undo' });
    expect(hasStatementNode(undone, 'kept-reference')).toBe(false);
    const redone = reducer(undone, { type: 'redo' });
    expect(hasStatementNode(redone, 'kept-reference')).toBe(true);
    expectNoOrphanExactPoint(redone, pointId);
  });

  it('preserves a provisional sketch line while replacing a reference, then cancels without an orphan', () => {
    const base = reducer(createInitialState(), { type: 'set-center-view', view: 'sketch' });
    const started = reducer(base, { type: 'sketch-draw-at', x: 8, y: 9 });
    const [pointId] = started.pendingSketchLinePointIds;
    const target = sceneStatementNodes(started).find(
      (node): node is Extract<StatementNode, { kind: 'reference' }> => node.kind === 'reference',
    );
    if (!pointId || !target) throw new Error('expected a provisional sketch point and a statement reference');
    const replacement: StatementReference = { kind: 'point', pointId: base.scene.points[0].id };

    const replaced = reducer(started, {
      type: 'replace-statement-reference', id: target.id, reference: replacement,
    });
    expect(replaced.pendingSketchLineStart).toBe(started.pendingSketchLineStart);
    expect(replaced.pendingSketchLinePointIds).toEqual([pointId]);
    expect(replaced.scene).toBe(started.scene);
    expect(sceneStatementNodes(replaced).find((node) => node.id === target.id)).toMatchObject({ reference: replacement });

    const cancelled = reducer(replaced, { type: 'cancel-sketch-line' });
    expect(cancelled.scene.sketch).toBe(base.scene.sketch);
    expect(cancelled.pendingSketchLineStart).toBeNull();
    expect(sceneStatementNodes(cancelled).find((node) => node.id === target.id)).toMatchObject({ reference: replacement });
    expectSketchPointAbsentFromDurableState(cancelled, pointId);

    const undone = reducer(cancelled, { type: 'undo' });
    expect(sceneStatementNodes(undone).find((node) => node.id === target.id)).toEqual(target);
    const redone = reducer(undone, { type: 'redo' });
    expect(sceneStatementNodes(redone).find((node) => node.id === target.id)).toMatchObject({ reference: replacement });
    expectSketchPointAbsentFromDurableState(redone, pointId);
  });

  it('keeps both recent edits inside the cap and clears stale Redo when the reference is inserted', () => {
    let capped = createInitialState();
    for (let index = 0; index < DRAFT_HISTORY_LIMIT + 5; index += 1) {
      capped = reducer(capped, { type: 'add-sketch-point', x: index, y: index + 0.25 });
    }
    const oldFuture = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [oldFuture] } };
    const { base, started, pointId } = provisionalExact(capped);
    const withReference = reducer(started, appendPointReference(started, 'capped-reference'));

    expect(withReference.history.past).toHaveLength(DRAFT_HISTORY_LIMIT + 1);
    expect(withReference.history.future).toEqual([]);
    expect(toDraftHistoryRecord(withReference).history.past).toHaveLength(DRAFT_HISTORY_LIMIT);
    expectNoOrphanExactPoint(withReference, pointId);

    const completed = reducer(withReference, {
      type: 'finish-segment-at', x: '11', y: '12', z: '13',
    });
    expect(completed.history.past.length).toBeLessThanOrEqual(DRAFT_HISTORY_LIMIT);
    const withoutLine = reducer(completed, { type: 'undo' });
    expect(hasStatementNode(withoutLine, 'capped-reference')).toBe(true);
    expect(withoutLine.scene).toEqual(base.scene);
    const withoutReference = reducer(withoutLine, { type: 'undo' });
    expect(hasStatementNode(withoutReference, 'capped-reference')).toBe(false);
    expectNoOrphanExactPoint(withoutReference, pointId);
  });

  it('autosaves the reference and matching public history while excluding the provisional endpoint', () => {
    const { base, started, pointId } = provisionalExact();
    const pending = reducer(started, appendPointReference(started, 'autosaved-reference'));

    const rawDocument = JSON.parse(JSON.stringify(toDocumentState(pending)));
    const rawHistory = JSON.parse(JSON.stringify(toDraftHistoryRecord(pending)));
    const document = validateDocumentState(rawDocument);
    expect(document).not.toBeNull();
    expect(document!.scene).toEqual(base.scene);
    expect(document!.revision).toBe(pending.revision);
    expect(document!.statement).toEqual(pending.statement);
    expect(rawHistory.revision).toBe(document!.revision);
    expect(rawHistory.history.past).toHaveLength(base.history.past.length + 1);

    const history = restoreDraftHistory(document!, rawHistory);
    const reopened = {
      ...applyDocumentState(createInitialState(), document!),
      history,
    };
    expect(hasStatementNode(reopened, 'autosaved-reference')).toBe(true);
    expect(reopened.scene.points.some((point) => point.id === pointId)).toBe(false);
    const undone = reducer(reopened, { type: 'undo' });
    expect(hasStatementNode(undone, 'autosaved-reference')).toBe(false);
  });

  it('leaves an existing-endpoint line pending while a reference action is recorded normally', () => {
    const base = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(base, { type: 'pick-point', id: base.scene.points[0].id });
    const withReference = reducer(started, appendPointReference(started, 'existing-endpoint-reference'));

    expect(withReference.pendingSegmentStart).toBe(started.pendingSegmentStart);
    expect(withReference.pendingSegmentPointIds).toEqual([]);
    expect(hasStatementNode(withReference, 'existing-endpoint-reference')).toBe(true);
    expect(withReference.history.past).toHaveLength(base.history.past.length + 1);
  });
});
