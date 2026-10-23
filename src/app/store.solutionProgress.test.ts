import { describe, expect, it } from 'vitest';
import { v3int, vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import type { Solution } from '../solve/types';
import { questionView } from './lessonAdditions';
import { parseDocument } from './persist';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  restoreWalkthroughProgress,
  solutionProgressCompatibility,
  solutionSourceFingerprint,
  solutionSourceScene,
} from './solutionProgress';
import { initialProgress, progressTask } from './solutionProgress.testSupport';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';

const solution: Solution = {
  method: 'synthetic',
  argument: 'school',
  question: 'Find the area',
  answerTex: '2',
  warnings: [],
  cues: [{ kind: 'point', at: v3int(0, 0, 0), color: 'result' }],
  steps: [
    { id: 'base-area', title: 'Base area', lines: ['S=3'], cues: [{ kind: 'point', at: v3int(0, 0, 0), color: 'a' }] },
    {
      id: 'target-area',
      title: 'Target area',
      lines: ['S=2'],
      dependsOn: ['base-area'],
      cues: [{ kind: 'point', at: v3int(0, 0, 0), color: 'result' }],
      view: {
        direction: v3int(0, 0, 1),
        trueShape: true,
        along: 'onto the triangle',
        plane: { through: v3int(0, 0, 0), name: 'triangle', short: 'APQ' },
      },
    },
  ],
};

function prepared(): AppState {
  const state = {
    ...progressTask(),
    solved: true,
    walkthrough: 'card' as const,
    revealed: 2,
    activeStepId: 'target-area',
    stepPlaneId: 'target-area',
    hideAnswer: false,
    presentation: { ...createInitialState().presentation, stepReveal: 'question' as const },
    revealedStage: 'question' as const,
  };
  return reducer(state, {
    type: 'set-solution-progress',
    documentId: state.documentId,
    progress: { ...initialProgress(state), surface: 'walkthrough', walkthrough: captureWalkthroughProgress(state, solution) },
  });
}

function reopen(state: AppState): AppState {
  const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
  if (!parsed.ok) throw new Error('The stored progress must parse');
  return reducer(createInitialState(), { type: 'apply-document', document: parsed.document });
}

function restore(state: AppState): AppState {
  const saved = state.solutionProgress!,
    checked = restoreWalkthroughProgress(saved.walkthrough!, solution);
  if (checked.status !== 'ready') throw new Error('The current proof must match');
  return reducer(state, {
    type: 'restore-walkthrough-progress',
    documentId: state.documentId,
    basis: saved.basis,
    proof: saved.walkthrough!.proof,
    reveal: checked.reveal,
  });
}

function provisionalPoint(state: AppState): AppState {
  const drawing = reducer(state, { type: 'set-mode', mode: 'draw' });
  const geometry = computeFigure(drawing.scene, resolveScene(drawing.scene));
  const face = geometry.faces[0],
    corners = face.positions.map(vApprox);
  const [origin, a] = corners,
    b = corners.at(-1)!;
  const at = origin.map((coordinate, axis) => coordinate + (a[axis] - coordinate) / 4 + (b[axis] - coordinate) / 2) as [
    number,
    number,
    number,
  ];
  return reducer(drawing, { type: 'pick-face', ids: face.ids, hit: { corners, at } });
}

describe('revisioned solution progress', () => {
  it('records meaningful reveal and answer changes without inserting mathematical Undo entries', () => {
    const state = prepared(),
      history = state.history;
    const next = reducer(state, { type: 'reveal-prev', stepIds: solution.steps.map(({ id }) => id) });
    expect(next.revision).toBe(state.revision + 1);
    expect(next.history).toBe(history);
    expect(next.solutionProgress?.walkthrough).toMatchObject({
      revealed: next.revealed,
      stage: next.revealedStage,
      activeStepId: next.activeStepId,
      hideAnswer: next.hideAnswer,
    });
    const hidden = reducer(next, { type: 'toggle-hide-answer' });
    expect(hidden.revision).toBe(next.revision + 1);
    expect(hidden.history).toBe(history);
    expect(toDocumentState(hidden).solutionProgress?.walkthrough?.hideAnswer).toBe(true);
    expect(reducer(hidden, { type: 'set-message', message: 'Notice' }).revision).toBe(hidden.revision);
    const solvedAgain = reducer(hidden, { type: 'solve' });
    expect(solvedAgain.solutionProgress?.walkthrough).toMatchObject({ revealed: 0, stage: 'full', hideAnswer: true });
  });

  it('starts loaded work hidden and restores only the selected matching proof, disclosure and step plane', () => {
    const state = prepared(),
      loaded = reopen(state);
    expect(loaded).toMatchObject({ solved: false, revealed: 0, hideAnswer: true, walkthrough: null, stepPlaneId: null });
    const restored = restore(loaded);
    expect(restored).toMatchObject({
      solved: true,
      revealed: 2,
      revealedStage: 'question',
      hideAnswer: false,
      activeStepId: 'target-area',
      stepPlaneId: 'target-area',
      walkthrough: 'card',
    });
    expect(restored.revision).toBe(loaded.revision);
    expect(restored.history).toBe(loaded.history);
    const stale = reducer(loaded, {
      type: 'restore-walkthrough-progress',
      documentId: loaded.documentId,
      basis: loaded.solutionProgress!.basis,
      proof: 'sp1:00000000000000000000000000000000',
      reveal: { revealed: 2, revealedStage: 'full', activeStepId: 'base-area', stepPlaneId: null, hideAnswer: false, walkthrough: 'card' },
    });
    expect(stale).toBe(loaded);
  });

  it('restores the selected proof in the background without opening a different saved surface', () => {
    for (const surface of [null, 'exploration'] as const) {
      const state = prepared();
      const loaded = reopen({ ...state, solutionProgress: { ...state.solutionProgress!, surface } });
      expect(restore(loaded)).toMatchObject({ solved: true, revealed: 2, hideAnswer: false, walkthrough: null });
    }
  });

  it('rejects late foreign-document intents and invalidates actual source and selected-method changes', () => {
    const state = prepared();
    expect(reducer(state, { type: 'set-solution-progress', documentId: 'a-previous-document', progress: state.solutionProgress })).toBe(
      state,
    );
    const changed = reducer(state, { type: 'set-point-param', id: 'P', key: 't', value: '1/2' });
    expect(changed.solutionProgress).toBeNull();
    const method = reducer(state, { type: 'set-solution-method', method: 'coordinate' });
    expect(method.solutionProgress?.walkthrough).toBeUndefined();
    expect(method.solutionProgress?.exploration).toEqual(state.solutionProgress?.exploration);
    expect(method).toMatchObject({ revealed: 0, hideAnswer: true, stepPlaneId: null });
    const styled = reducer(state, { type: 'set-flag', key: 'grid', value: false });
    expect(styled.solutionProgress).toEqual(state.solutionProgress);
    expect(reducer(state, { type: 'set-scene-title', title: 'Another lesson title' }).solutionProgress).toEqual(state.solutionProgress);
  });

  it('keeps live and durable progress for unrelated annotations outside the walkthrough and after leaving it', () => {
    const preparedState = prepared();
    const state: AppState = {
      ...preparedState,
      walkthrough: null,
      lessonCheckpoint: null,
      solutionProgress: { ...preparedState.solutionProgress!, surface: 'exploration' },
    };
    const drawn = reducer(state, { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    expect(drawn.scene.points.some(({ id }) => id === 'M')).toBe(true);
    expect(drawn.solutionProgress).toBe(state.solutionProgress);
    expect(drawn).toMatchObject({
      solved: true,
      solutionStale: false,
      revealed: 2,
      revealedStage: 'question',
      activeStepId: 'target-area',
      stepPlaneId: 'target-area',
      hideAnswer: false,
    });
    expect(solutionSourceScene(drawn, drawn.solutionProgress!.source).points).toHaveLength(6);
    const loaded = reopen(drawn);
    expect(solutionProgressCompatibility(loaded.solutionProgress, loaded)).toBe('ready');
    expect(restore(loaded)).toMatchObject({ solved: true, revealed: 2, hideAnswer: false, walkthrough: null });

    const entered = reducer(drawn, { type: 'enter-walkthrough', solve: false });
    const annotated = reducer(entered, { type: 'add-derived-point', name: 'N', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const left = reducer(annotated, { type: 'exit-walkthrough' });
    expect(left).toMatchObject({
      solved: true,
      solutionStale: false,
      revealed: 2,
      activeStepId: 'target-area',
      hideAnswer: false,
      walkthrough: null,
    });
    expect(left.solutionProgress?.walkthrough).toMatchObject({ revealed: 2, stage: 'question', hideAnswer: false });
    expect(solutionSourceScene(left, left.solutionProgress!.source).points).toHaveLength(6);
  });

  it('invalidates live and durable progress when a task, statement, vertex or original source reaches changed mathematics', () => {
    const original = prepared();
    const state: AppState = {
      ...original,
      walkthrough: null,
      lessonCheckpoint: null,
      solutionProgress: { ...original.solutionProgress!, surface: 'exploration' },
    };
    const drawn = reducer(state, { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const related = reducer(drawn, { type: 'add-derived-point', name: 'N', def: { kind: 'midpoint', a: 'M', b: 'C' } });
    expect(related.solutionProgress).toBe(state.solutionProgress);
    const linked = reducer(related, { type: 'set-statement-mode', mode: 'scene' });
    expect(linked.solutionProgress).toBe(state.solutionProgress);
    const named = reducer(linked, {
      type: 'set-scene-statement',
      nodes: [{ id: 'named-annotation', kind: 'reference', reference: { kind: 'point', pointId: 'N' } }],
    });
    const reached = solutionSourceScene(named, state.solutionProgress!.source);
    expect(reached.points.map(({ id }) => id)).toEqual(expect.arrayContaining(['M', 'N']));
    const changes = [
      named,
      reducer(drawn, { type: 'slot-add-point', key: 'tri', id: 'M' }),
      reducer(drawn, { type: 'set-point-param', id: 'P', key: 't', value: '1/2' }),
      reducer(drawn, { type: 'add-vertex' }),
    ];
    for (const changed of changes) {
      expect(changed.solutionProgress).toBeNull();
      expect(changed).toMatchObject({ solved: false, solutionStale: true, revealed: 0, activeStepId: null, stepPlaneId: null });
    }
  });

  it('keeps the legacy full-scene question when no valid saved source exists', () => {
    const original = prepared();
    const scopes = [null, { ...original.solutionProgress!, basis: 'sq1:00000000000000000000000000000000' }];
    for (const progress of scopes) {
      const state: AppState = { ...original, walkthrough: null, lessonCheckpoint: null, solutionProgress: progress };
      const changed = reducer(state, { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } });
      expect(changed).toMatchObject({ solved: false, solutionStale: true, revealed: 0, activeStepId: null, stepPlaneId: null });
    }
  });

  it('preserves an unfinished provisional construction during background progress publication and saves its settled origin', () => {
    const state = { ...prepared(), walkthrough: null };
    const started = provisionalPoint(state);
    expect(started.pendingSegmentPointIds).toHaveLength(1);
    expect(started.solutionProgress).toEqual(state.solutionProgress);
    const updated = { ...started.solutionProgress!, surface: null };
    const published = reducer(started, { type: 'set-solution-progress', documentId: started.documentId, progress: updated });
    expect(published.pendingSegmentStart).toBe(started.pendingSegmentStart);
    expect(published.pendingSegmentPointIds).toEqual(started.pendingSegmentPointIds);
    expect(published.scene).toBe(started.scene);
    expect(published.history).toBe(started.history);
    const saved = toDocumentState(published);
    expect(saved.scene.points).toEqual(state.scene.points);
    expect(saved.solutionProgress?.surface).toBeNull();
    const cancelled = reducer(published, { type: 'cancel-segment' });
    expect(cancelled.scene.points).toEqual(state.scene.points);
    expect(cancelled.solutionProgress).toEqual(updated);
  });

  it('retains source scope across saved annotations and uses the reload drawing as the new return baseline', () => {
    const started = prepared();
    const entered = reducer({ ...started, walkthrough: null }, { type: 'enter-walkthrough', solve: false });
    const drawn = reducer(entered, { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    expect(drawn.scene.points.some(({ id }) => id === 'M')).toBe(true);
    expect(drawn.solutionProgress).toEqual(entered.solutionProgress);
    const loaded = reopen(drawn),
      saved = loaded.solutionProgress!;
    expect(solutionSourceScene(loaded, saved.source).points.some(({ id }) => id === 'M')).toBe(false);
    expect(solutionProgressCompatibility(saved, loaded)).toBe('ready');
    const resumed = restore(loaded);
    expect(questionView(resumed).points.some(({ id }) => id === 'M')).toBe(false);
    expect(resumed.lessonCheckpoint?.document.scene.points.some(({ id }) => id === 'M')).toBe(true);
    const annotated = reducer(resumed, { type: 'add-derived-point', name: 'N', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const returned = reducer(annotated, { type: 'return-to-walkthrough-start' });
    expect(returned.scene.points.some(({ id }) => id === 'M')).toBe(true);
    expect(returned.scene.points.some(({ id }) => id === 'N')).toBe(false);
    expect(questionView(returned).points.map(({ id }) => id)).toEqual(captureSolutionSource(started).points);
    expect(solutionSourceFingerprint(returned)).toBe(saved.basis);
  });

  it('acknowledges a delayed named save without overwriting newer live progress', () => {
    const state = prepared(),
      saved = toDocumentState(state);
    const newer = reducer(state, { type: 'toggle-hide-answer' });
    const acknowledged = reducer(newer, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });
    expect(acknowledged.solutionProgress).toEqual(newer.solutionProgress);
    expect(acknowledged.hideAnswer).toBe(true);
    expect(acknowledged.revision).toBeGreaterThan(saved.revision);
  });
});
