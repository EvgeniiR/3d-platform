import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from '../app/store';
import { LIBRARY } from './library';
import { libraryInput } from './libraryCorpus.testSupport';
import { assembleSolveInput } from './taskSolveInput';

const entry = (id: string) => {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(id);
  return task;
};
const open = (id: string) => reducer(createInitialState(), { type: 'load-library-task', task: entry(id) });

afterEach(() => setAppLocale('ru'));

describe('task curriculum context', () => {
  it.each([
    ['school-box-distance-diagonal-plane', 'volumes'],
    ['school-box-distance-intercepts', 'volumes'],
    ['school-prism3-oblique-plane-distance', 'volumes'],
    ['school-pyramid4-far-vertex-face-distance', 'volumes'],
    ['school-prism3-distance-side-face', 'perpendicularity'],
    ['school-pyramid4-centre-face-distance', 'perpendicularity'],
    ['cube-distance-point-plane', 'perpendicularity'],
  ])('assembles the structured topic of %s consistently for the board and task sweeps', (id, chapter) => {
    expect(assembleSolveInput(open(id)).chapter).toBe(chapter);
    expect(libraryInput(entry(id)).input.chapter).toBe(chapter);
  });

  it.each(['ru', 'en'] as const)('retains the curriculum source through save and reload in %s', (locale) => {
    const state = open('school-box-distance-diagonal-plane');
    const stored = toDocumentState(state);
    expect(stored).not.toHaveProperty('chapter');
    setAppLocale(locale);
    const parsed = parseDocument(JSON.parse(JSON.stringify(stored)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('The saved task did not reopen');
    const reopened = applyDocumentState(createInitialState(), parsed.document);
    expect(assembleSolveInput(reopened).chapter).toBe('volumes');
  });

  it('uses the ad hoc chapter after the teacher changes the mathematical question', () => {
    const state = open('school-box-distance-diagonal-plane');
    const armed = reducer(state, { type: 'set-active-slot', key: 'point' });
    const cleared = reducer(armed, { type: 'restart-slot', key: 'point' });
    const changed = reducer(cleared, { type: 'slot-add-point', key: 'point', id: 'C' });
    expect(changed.statement).toMatchObject({ generator: { kind: 'scene' } });
    expect(assembleSolveInput(changed).chapter).toBe('perpendicularity');
    expect(assembleSolveInput(reducer(changed, { type: 'undo' })).chapter).toBe('volumes');
  });

  it('does not infer a chapter from prose or an unavailable library identity', () => {
    const state = open('school-box-distance-diagonal-plane');
    expect(assembleSolveInput({ ...state, statement: { mode: 'plain', text: 'volumes', edited: true } }).chapter).toBe('perpendicularity');
    expect(
      assembleSolveInput({
        ...state,
        statement: { mode: 'scene', nodes: [], edited: false, generator: { kind: 'library', taskId: 'unknown' } },
      }).chapter,
    ).toBe('perpendicularity');
  });
});
