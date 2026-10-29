import { readablePayload } from '../test/documentPayload';
import { describe, expect, it } from 'vitest';
import { solve } from '../solve/solvers';
import { solveParts } from '../tasks/taskSolveInput';
import { CLOUD_PAYLOAD_MAX_BYTES, utf8ByteSize } from './cloudLimits';
import { heavySupportedDocument } from './cloudLimits.testSupport';
import { MemorySceneRepository } from './memoryRepository';
import { parseDocument } from './persist';
import { buildSolveInput } from './solveInput';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  restoreWalkthroughProgress,
  SOLUTION_PROGRESS_LIMITS,
  solutionSourceFingerprint,
  validateSolutionProgressCapture,
  type StoredSolutionProgress,
} from './solutionProgress';
import { initialProgress, progressTask } from './solutionProgress.testSupport';
import { nativeIntent, nativeProgress, nativeProgressState } from './solutionProgress.native.testSupport';
import type { StoredNativeExplorationProgress } from './solutionProgressTypes';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from './store';

function heavyState(suffix = ''): AppState {
  const raw = { ...heavySupportedDocument(suffix), revision: 1 };
  expect(utf8ByteSize(JSON.stringify(raw))).toBeLessThan(CLOUD_PAYLOAD_MAX_BYTES);
  const parsed = parseDocument(raw);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  expect(parsed.document.scene.points).toHaveLength(40);
  expect(parsed.document.scene.segments).toHaveLength(780);
  return applyDocumentState(createInitialState(), parsed.document);
}

function emptyOrdinaryProgress(state: AppState): StoredSolutionProgress {
  return {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    walkthrough: {
      selection: { kind: 'ordinary' },
      proof: 'sp1:00000000000000000000000000000000',
      stepIds: [],
      revealed: 0,
      stage: 'full',
      activeStepId: null,
      stepPlaneId: null,
      hideAnswer: true,
      view: 'card',
    },
  };
}

describe('solution progress capture capacity', () => {
  it('persists an actual ordinary solution over the supported 40-vertex, 780-segment document', async () => {
    const state = heavyState(),
      parts = solveParts(state.scene);
    expect(parts.geometry.analysis.status).toBe('valid');
    const outcome = solve(state.taskKind, { ...buildSolveInput(state, parts), method: state.solutionMethod });
    if (!outcome.ok) throw new Error(outcome.error);
    const shown: AppState = {
      ...state,
      solved: true,
      walkthrough: 'card',
      revealed: outcome.solution.steps.length,
      activeStepId: outcome.solution.steps[0]?.id ?? null,
      hideAnswer: false,
    };
    const proposed: StoredSolutionProgress = {
      ...emptyOrdinaryProgress(shown),
      walkthrough: captureWalkthroughProgress(shown, outcome.solution, { kind: 'ordinary' }, outcome.diagnostics),
    };
    expect(proposed.source.segments).toHaveLength(780);
    expect(utf8ByteSize(JSON.stringify(proposed))).toBeLessThan(SOLUTION_PROGRESS_LIMITS.bytes);
    const captured = validateSolutionProgressCapture(proposed, shown);
    expect(captured.status).toBe('ready');
    if (captured.status !== 'ready') return;
    const recorded = reducer(shown, { type: 'set-solution-progress', documentId: shown.documentId, progress: captured.progress });
    expect(recorded.solutionProgress?.source.segments).toHaveLength(780);
    const repository = new MemorySceneRepository();
    const saved = toDocumentState(recorded);
    await repository.saveDraft(saved);
    expect(readablePayload(await repository.getDraft()).solutionProgress).toEqual(captured.progress);
    const parsed = parseDocument(JSON.parse(JSON.stringify(saved)));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.warnings).toEqual([]);
    const loaded = applyDocumentState(createInitialState(), parsed.document);
    const fresh = solve(loaded.taskKind, { ...buildSolveInput(loaded), method: loaded.solutionMethod });
    if (!fresh.ok) throw new Error(fresh.error);
    const restored = restoreWalkthroughProgress(loaded.solutionProgress!.walkthrough!, fresh.solution, fresh.diagnostics);
    expect(restored.status).toBe('ready');
    if (restored.status === 'ready') expect(restored.reveal).toMatchObject({ revealed: outcome.solution.steps.length, hideAnswer: false });
  });

  it.each([
    { label: 'long ASCII identifiers', suffix: '1'.repeat(96) },
    { label: 'multibyte identifiers', suffix: 'β'.repeat(25) },
  ])('explicitly refuses genuinely over-budget progress in a valid document with $label', ({ label, suffix }) => {
    const state = heavyState(suffix),
      progress = emptyOrdinaryProgress(state);
    expect(progress.source.segments).toHaveLength(780);
    const json = JSON.stringify(progress);
    expect(utf8ByteSize(json)).toBeGreaterThan(SOLUTION_PROGRESS_LIMITS.bytes);
    if (label === 'multibyte identifiers') expect(json.length).toBeLessThan(SOLUTION_PROGRESS_LIMITS.bytes);
    expect(validateSolutionProgressCapture(progress, state)).toEqual({ status: 'refused', reason: 'capacity' });
    // The UI consumes the refusal; the store rejects the same record without claiming a new durable revision.
    expect(reducer(state, { type: 'set-solution-progress', documentId: state.documentId, progress })).toBe(state);
    const parsed = parseDocument({ ...toDocumentState(state), solutionProgress: progress });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.document.solutionProgress).toBeUndefined();
      expect(parsed.warnings.map(({ path }) => path)).toEqual(['solutionProgress']);
    }
  });

  it('refuses a combined native selection and independent history atomically while retaining the previous durable pair', () => {
    const longId = 'Θ'.repeat(240),
      original = nativeProgressState(),
      state: AppState = {
        ...original,
        scene: {
          ...original.scene,
          points: original.scene.points.map((point) => (point.id === 'A' ? { ...point, id: longId } : point)),
        },
        slots: { ...original.slots, plane: [longId, 'C', 'A1'] },
      },
      intent = (method: 'rectangle' | 'fan'): StoredNativeExplorationProgress =>
        JSON.parse(JSON.stringify(nativeIntent(method)).replaceAll('"A"', JSON.stringify(longId))),
      selected = intent('rectangle'),
      active = intent('fan'),
      previous = { ...nativeProgress(state), exploration: selected },
      ordinary = emptyOrdinaryProgress(state).walkthrough;
    if (!ordinary) throw Error('The walkthrough fixture has no disclosure record');
    let combined: StoredSolutionProgress | undefined;
    for (let count = 1; count <= SOLUTION_PROGRESS_LIMITS.history; count++) {
      const selectedOnly: StoredSolutionProgress = {
          ...previous,
          surface: 'walkthrough',
          exploration: undefined,
          walkthrough: {
            ...ordinary,
            selection: { kind: 'exploration', exploration: { ...selected, history: Array(count).fill(selected.history[0]) } },
          },
        },
        activeOnly: StoredSolutionProgress = {
          ...previous,
          exploration: { ...active, history: Array(count).fill(active.history[0]) },
        },
        candidate: StoredSolutionProgress = { ...activeOnly, walkthrough: selectedOnly.walkthrough };
      if (utf8ByteSize(JSON.stringify(candidate)) <= SOLUTION_PROGRESS_LIMITS.bytes) continue;
      expect(validateSolutionProgressCapture(selectedOnly, state).status).toBe('ready');
      expect(validateSolutionProgressCapture(activeOnly, state).status).toBe('ready');
      combined = candidate;
      break;
    }
    if (!combined) throw Error('The two individually storable histories did not cross the combined UTF8 boundary');
    expect(combined.exploration!.history.length).toBeLessThanOrEqual(SOLUTION_PROGRESS_LIMITS.history);
    expect(validateSolutionProgressCapture(previous, state).status).toBe('ready');
    const before = JSON.stringify(combined),
      durable = { ...state, solutionProgress: previous };
    expect(validateSolutionProgressCapture(combined, durable)).toEqual({ status: 'refused', reason: 'capacity' });
    expect(reducer(durable, { type: 'set-solution-progress', documentId: durable.documentId, progress: combined })).toBe(durable);
    expect(durable.solutionProgress).toBe(previous);
    expect(JSON.stringify(combined)).toBe(before);
  });

  it('distinguishes allocation capacity, malformed intent and changed source without a second UI policy', () => {
    const state = progressTask(),
      progress = initialProgress(state);
    const oversized = {
      ...progress,
      source: {
        ...progress.source,
        segments: Array.from({ length: SOLUTION_PROGRESS_LIMITS.sourceObjects + 1 }, (_, index) => `segment-${index}`),
      },
    };
    expect(validateSolutionProgressCapture(oversized, state)).toEqual({ status: 'refused', reason: 'capacity' });
    const malformed = { ...progress, source: { ...progress.source, points: ['A', 'A'] } };
    expect(validateSolutionProgressCapture(malformed, state)).toEqual({ status: 'refused', reason: 'invalid' });
    expect(validateSolutionProgressCapture({ ...progress, basis: 'sq1:00000000000000000000000000000000' }, state)).toEqual({
      status: 'refused',
      reason: 'stale',
    });
    expect(validateSolutionProgressCapture(progress, state).status).toBe('ready');
  });
});
