import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { readablePayload } from '../test/documentPayload';
import { run } from '../test/storeHarness';
import { solve } from '../solve/solvers';
import { TASK_SPECS, targetDefault, type SlotValue } from '../solve/types';
import { canonicalTaskSlots, legacyTaskSlotSpellings } from '../tasks/taskSlots';
import { buildSolveInput } from './solveInput';
import { canonicalDocument, parseDocument, readDocumentFile } from './persist';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import { MemorySceneRepository } from './memoryRepository';
import { IndexedDbSceneRepository } from './indexedDbRepository';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  restoreWalkthroughProgress,
  solutionProgressCompatibility,
  solutionSourceFingerprint,
} from './solutionProgress';
import type { StoredSolutionProgress } from './solutionProgress';

function sectionTask() {
  const drawn = run(createInitialState(), { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } });
  return run(drawn, { type: 'set-task-from-section', id: drawn.scene.sections[0].id });
}
function currentSolution(state: AppState) {
  const outcome = solve(state.taskKind, { ...buildSolveInput(state), method: state.solutionMethod, scale: state.scale });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}
function progress(state: AppState): StoredSolutionProgress {
  const solution = currentSolution(state);
  return {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(
      { ...state, walkthrough: 'card', revealed: solution.steps.length, hideAnswer: false },
      solution,
    ),
  };
}
function assertRestores(state: AppState) {
  const saved = state.solutionProgress!;
  expect(solutionProgressCompatibility(saved, state)).toBe('ready');
  expect(state).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
  const solution = currentSolution(state);
  const checked = restoreWalkthroughProgress(saved.walkthrough!, solution);
  expect(checked.status).toBe('ready');
  if (checked.status !== 'ready') return;
  const restored = reducer(state, {
    type: 'restore-walkthrough-progress',
    documentId: state.documentId,
    basis: saved.basis,
    proof: saved.walkthrough!.proof,
    reveal: checked.reveal,
  });
  expect(restored).toMatchObject({ solved: true, revealed: solution.steps.length, hideAnswer: false, walkthrough: 'card' });
  expect(restoreWalkthroughProgress(saved.walkthrough!, { ...solution, steps: solution.steps.slice(1) }).status).toBe('stale');
}

describe('section task slot identity at durable boundaries', () => {
  it('normalizes every declared field and limits legacy omissions to optional empty target fields', () => {
    for (const spec of TASK_SPECS) {
      const normalized = canonicalTaskSlots(spec.kind, {});
      expect(Object.keys(normalized)).toEqual(spec.slots.map(({ key }) => key));
      for (const field of spec.slots) {
        const omitted = { ...normalized };
        delete omitted[field.key];
        expect(legacyTaskSlotSpellings(spec.kind, normalized)).toContainEqual(normalized);
        const optional = field.target !== undefined && targetDefault(field) !== null;
        expect(legacyTaskSlotSpellings(spec.kind, normalized).some((slots) => !(field.key in slots))).toBe(optional);
        expect(canonicalTaskSlots(spec.kind, omitted)).toEqual(normalized);
        expect(
          legacyTaskSlotSpellings(spec.kind, { ...normalized, [field.key]: ['actual-object'] }).every(
            (slots) => Array.isArray(slots[field.key]) && (slots[field.key] as string[])[0] === 'actual-object',
          ),
        ).toBe(true);
      }
    }
  });

  it('preserves ordered references and each typed plane form while normalizing empty targets', () => {
    const state = sectionTask();
    const planes: SlotValue[] = [
      ['A', 'B', 'C'],
      { refs: ['A', 'B', 'C', 'C1'], form: 'parallel-line' },
      { refs: ['A', 'B', 'C', 'A1', 'B1'], form: 'parallel-lines' },
      { refs: ['A', 'B', 'C', 'A1'], form: 'parallel-plane' },
    ];
    for (const plane of planes) {
      const absent = { ...state, slots: { plane } };
      const explicit = { ...state, slots: { target: [], plane } };
      expect(solutionSourceFingerprint(absent)).toBe(solutionSourceFingerprint(explicit));
      expect(canonicalTaskSlots('section', absent.slots).plane).toBe(plane);
    }
    expect(new Set(planes.map((plane) => solutionSourceFingerprint({ ...state, slots: { plane } }))).size).toBe(planes.length);
  });

  it.each(['canonical', 'legacy'] as const)(
    'restores %s section-action disclosure after file import and current proof validation',
    async (spelling) => {
      const state = sectionTask();
      expect(state.slots.target).toEqual([]);
      const oldShape = { ...state, slots: { plane: state.slots.plane } };
      // Frozen sq1 identities from the pre-normalization writer for this section action.
      expect(solutionSourceFingerprint(state)).toBe('sq1:bfa1f7dc760b7a1d40df9fd189751210');
      expect(solutionSourceFingerprint(oldShape)).toBe(solutionSourceFingerprint(state));
      const captured = progress(oldShape);
      const saved = toDocumentState({
        ...oldShape,
        solutionProgress: spelling === 'legacy' ? { ...captured, basis: 'sq1:8beeba18d552fa36bf7cd9ece1c099c2' } : captured,
      });
      expect(saved.slots.target).toEqual([]);
      expect(canonicalDocument({ ...saved, slots: oldShape.slots }).slots.target).toEqual([]);
      const imported = await readDocumentFile(new File([JSON.stringify(saved)], 'section.json', { type: 'application/json' }));
      expect(imported.kind).toBe('document');
      if (imported.kind === 'document')
        assertRestores(reducer(createInitialState(), { type: 'apply-document', document: imported.document }));
    },
  );

  it.each(['memory', 'IndexedDB'] as const)('restores section disclosure from draft and named %s records', async (backend) => {
    const state = sectionTask(),
      saved = toDocumentState({ ...state, scene: { ...state.scene, title: 'Section lesson' }, solutionProgress: progress(state) });
    const repository = backend === 'memory' ? new MemorySceneRepository() : new IndexedDbSceneRepository('device', new IDBFactory());
    await repository.saveDraft(saved);
    await repository.saveScene(saved, null);
    for (const record of [await repository.getDraft(), await repository.getScene(saved.documentId)]) {
      const document = readablePayload(record);
      assertRestores(reducer(createInitialState(), { type: 'apply-document', document }));
    }
  });

  it.each(['canonical', 'legacy'] as const)(
    'keeps changed target, ordered plane references, form, kind, scale and source stale for %s',
    (spelling) => {
      const state = sectionTask(),
        captured = progress(state);
      const saved = spelling === 'legacy' ? { ...captured, basis: 'sq1:8beeba18d552fa36bf7cd9ece1c099c2' } : captured;
      const slotChanges: Record<string, SlotValue>[] = [
        { ...state.slots, target: ['figure'] },
        { ...state.slots, target: ['another-body'] },
        { ...state.slots, plane: ['D', 'B', 'A1'] },
        { ...state.slots, plane: ['B', 'D', 'C1'] },
        { ...state.slots, plane: { refs: ['B', 'D', 'A1'], form: 'parallel-plane' } },
        { ...state.slots, undeclared: [] },
      ];
      for (const slots of slotChanges) expect(solutionProgressCompatibility(saved, { ...state, slots })).toBe('stale');
      for (const changed of [
        { ...state, taskKind: 'section-kind' as const },
        { ...state, scale: { kind: 'unit' as const, unit: 'cm' as const } },
        {
          ...state,
          scene: { ...state.scene, points: state.scene.points.map((point, index) => (index ? point : { ...point, name: 'Renamed' })) },
        },
      ])
        expect(solutionProgressCompatibility(saved, changed)).toBe('stale');
      const raw = toDocumentState(state);
      for (const slots of [
        { ...raw.slots, undeclared: [] },
        { ...raw.slots, target: ['missing-body'] },
      ])
        expect(parseDocument({ ...raw, slots }).ok).toBe(false);
    },
  );
});
