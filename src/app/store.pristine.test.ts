import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { LIBRARY } from '../tasks/library';
import { activeParams, getTemplate } from '../model/templates';
import { copyDocument } from './document';
import type { DraftHistoryRecord } from './history';
import { isMeaningfulDocument } from './share';
import {
  createInitialState,
  reducer,
  restoredPristineRevision,
  toDocumentState,
  toDraftHistoryRecord,
  type Action,
  type AppState,
} from './store';
import { run } from '../test/storeHarness';

/**
 * A fresh board that has only been looked at is not work; one that has been changed is.
 *
 * Presentation preparation bumps the revision so that autosave keeps it, which is exactly
 * why the revision alone used to call a board «work» after one look at its net. The
 * property is checked over every presentation action and a spread of real edits, in
 * chains, rather than over the one tab switch that first exposed it.
 */

function meaningful(state: AppState): boolean {
  return isMeaningfulDocument(toDocumentState(state), state.pristineRevision);
}

/** Every action in `PRESENTATION_ACTIONS`, each moving its field off the default. */
const LOOKS: readonly Action[] = [
  { type: 'set-presentation', key: 'centerView', value: 'net' },
  { type: 'set-presentation', key: 'centerView', value: 'projection' },
  { type: 'set-presentation', key: 'centerView', value: 'figure' },
  { type: 'set-flag', key: 'grid', value: true },
  { type: 'set-flag', key: 'axes', value: true },
  {
    type: 'set-presentation',
    key: 'flags',
    value: { labels: true, axes: true, grid: true, faces: false, coords: true, dashed: true, unitVectors: false, axisNumbers: true },
  },
  { type: 'set-presentation', key: 'withFigure', value: false },
  { type: 'set-presentation', key: 'sceneMeasures', value: true },
  { type: 'set-presentation', key: 'netLengths', value: true },
  { type: 'set-presentation', key: 'projectionBase', value: { kind: 'vertex', id: 'A' } },
  { type: 'set-presentation', key: 'projectionLengths', value: true },
  { type: 'set-presentation', key: 'projectionHeights', value: true },
  { type: 'set-presentation', key: 'projectionAxes', value: false },
  { type: 'set-presentation', key: 'labelScale', value: 'large' },
  { type: 'set-solution-method', method: 'synthetic' },
];

/** Changes of the content itself: the figure, its points, the task, the statement, the scale. */
function edits(state: AppState): readonly [string, Action][] {
  const a = state.scene.points[0].id;
  const dimension = activeParams(getTemplate(state.templateId)!, state.templateParams).find((parameter) => parameter.kind === 'expr');
  if (!dimension) throw new Error('the initial figure must have an active dimension');
  return [
    ['rename a point', { type: 'rename-point', id: a, name: 'X' }],
    ['resize the figure', { type: 'set-template-param', key: dimension.key, value: '7' }],
    ['choose alternate givens', { type: 'set-template-param', key: 'definition', value: 'face-diagonal' }],
    ['title the scene', { type: 'set-scene-title', title: 'Урок' }],
    ['choose another task', { type: 'set-task-kind', kind: 'distance-point-line' }],
    ['change the scale', { type: 'set-scale', scale: SYMBOL_SCALE }],
    ['drag a vertex', { type: 'drag-start', id: a }],
  ];
}

/** An edit as the workspace issues it: a drag is its three actions, not the first one. */
function applyEdit(state: AppState, action: Action): AppState {
  if (action.type !== 'drag-start') return reducer(state, action);
  return run(state, action, { type: 'drag-move', id: action.id, at: [4, 1, 0] }, { type: 'drag-end' });
}

describe('meaningful work on a fresh board', () => {
  it('starts with textbook drawing flags and preserves the prepared flags when reopening a lesson', () => {
    const fresh = createInitialState();
    expect(fresh.presentation.flags).toEqual({
      labels: true,
      axes: false,
      grid: false,
      faces: true,
      coords: false,
      dashed: true,
      unitVectors: false,
      axisNumbers: false,
    });
    const prepared = run(fresh, { type: 'set-flag', key: 'axes', value: true }, { type: 'set-flag', key: 'grid', value: true });
    const reopened = reducer(createInitialState(), { type: 'apply-document', document: toDocumentState(prepared) });
    expect(reopened.presentation.flags).toEqual(prepared.presentation.flags);
  });

  it('a fresh board is not work, and looking at it in every way keeps it so', () => {
    let state = createInitialState();
    expect(meaningful(state)).toBe(false);
    for (const look of LOOKS) {
      const next = reducer(state, look);
      if (next.revision !== state.revision) {
        // The look is still saved: it changes the revision, so autosave keeps the tab.
        expect(next.revision, look.type).toBe(state.revision + 1);
      }
      state = next;
      expect(state.pristineRevision, look.type).toBe(state.revision);
      expect(meaningful(state), look.type).toBe(false);
    }
    expect(state.revision).toBeGreaterThan(1);
    expect(state.history.past).toHaveLength(0);
  });

  it.each(edits(createInitialState()))('a real edit is work, before or after looking around: %s', (_name, edit) => {
    for (const lookedFirst of [0, 1, LOOKS.length]) {
      const looked = run(createInitialState(), ...LOOKS.slice(0, lookedFirst));
      const edited = applyEdit(looked, edit);
      expect(edited.revision, `after ${lookedFirst} looks`).toBeGreaterThan(looked.revision);
      expect(edited.pristineRevision).toBeNull();
      expect(meaningful(edited), `after ${lookedFirst} looks`).toBe(true);
      // Looking afterwards cannot take the edit's protection away.
      for (const look of LOOKS) expect(meaningful(reducer(edited, look)), look.type).toBe(true);
      expect(meaningful(run(edited, ...LOOKS))).toBe(true);
    }
  });

  it('an edit undone back to the start stays work: the question errs towards keeping it', () => {
    const start = createInitialState();
    const edited = reducer(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'X' });
    const undone = reducer(edited, { type: 'undo' });
    expect(undone.scene.points[0].name).toBe(start.scene.points[0].name);
    expect(meaningful(undone)).toBe(true);
    expect(meaningful(reducer(undone, { type: 'redo' }))).toBe(true);
  });

  it('a drag that puts the vertex back where it was changes nothing', () => {
    const start = reducer(createInitialState(), { type: 'set-presentation', key: 'centerView', value: 'net' });
    const a = start.scene.points[0].id;
    const dragged = run(start, { type: 'drag-start', id: a }, { type: 'drag-end' });
    expect(dragged.revision).toBe(start.revision);
    expect(meaningful(dragged)).toBe(false);
    // Halfway through a gesture the document is still the settled one.
    const moving = run(start, { type: 'drag-start', id: a }, { type: 'drag-move', id: a, at: [4, 1, 0] });
    expect(meaningful(moving)).toBe(false);
  });

  it('“New problem” and an opened fresh document start pristine again', () => {
    const start = createInitialState();
    const worked = run(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'X' }, LOOKS[0]);
    expect(meaningful(worked)).toBe(true);

    const reset = reducer(worked, { type: 'reset-figure' });
    expect(reset.revision).toBe(1);
    expect(reset.pristineRevision).toBe(1);
    expect(meaningful(run(reset, ...LOOKS))).toBe(false);

    const opened = reducer(worked, { type: 'apply-document', document: toDocumentState(createInitialState()) });
    expect(opened.pristineRevision).toBe(1);
    expect(meaningful(run(opened, LOOKS[0], LOOKS[1]))).toBe(false);
  });

  it('a new document opened past its first revision is work unless its companion says otherwise', () => {
    const looked = run(createInitialState(), LOOKS[0], LOOKS[1]);
    const stored = toDocumentState(looked);
    const blank = createInitialState();

    const withoutWord = reducer(blank, { type: 'apply-document', document: stored });
    expect(withoutWord.pristineRevision).toBeNull();
    expect(meaningful(withoutWord)).toBe(true);

    const record = toDraftHistoryRecord(looked);
    expect(record.pristine).toBe(true);
    const pristineRevision = restoredPristineRevision(stored, record);
    expect(pristineRevision).toBe(stored.revision);
    const restored = reducer(blank, { type: 'apply-document', document: stored, pristineRevision });
    expect(meaningful(restored)).toBe(false);
    // And the restored board carries on as any fresh one: a look keeps it, an edit ends it.
    expect(meaningful(reducer(restored, LOOKS[2]))).toBe(false);
    expect(meaningful(reducer(restored, { type: 'set-scene-title', title: 'Урок' }))).toBe(true);

    // A hint that names another revision is no hint.
    const stale = reducer(blank, { type: 'apply-document', document: stored, pristineRevision: stored.revision - 1 });
    expect(meaningful(stale)).toBe(true);
  });

  it('the companion vouches only for the exact revision of the exact document it was written for', () => {
    const looked = run(createInitialState(), LOOKS[0]);
    const stored = toDocumentState(looked);
    const record = toDraftHistoryRecord(looked);
    const cases: [string, DraftHistoryRecord | null, number | null][] = [
      ['matching', record, stored.revision],
      ['missing', null, null],
      ['older revision', { ...record, revision: record.revision - 1 }, null],
      ['other document', { ...record, documentId: 'other' }, null],
      ['written before the field', (({ pristine: _pristine, ...rest }) => rest)(record), null],
      ['written after an edit', toDraftHistoryRecord(reducer(looked, { type: 'set-scene-title', title: 'Урок' })), null],
    ];
    for (const [name, raw, expected] of cases) expect(restoredPristineRevision(stored, raw), name).toBe(expected);
  });

  it('any other origin is work from its first revision, pristine or not', () => {
    const fresh = createInitialState();
    const library = reducer(fresh, { type: 'load-library-task', task: LIBRARY[0] });
    expect(library.pristineRevision).toBe(1);
    expect(meaningful(library)).toBe(true);
    for (const source of ['library', 'import', 'share', 'user', 'recovery'] as const) {
      const document = copyDocument(toDocumentState(fresh), source);
      expect(isMeaningfulDocument(document, document.revision), source).toBe(true);
    }
  });
});
