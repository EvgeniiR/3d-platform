import { describe, expect, it } from 'vitest';
import { routeKey, type RouteCode } from '../solve/routes';
import { solve } from '../solve/solvers';
import { type Solution } from '../solve/types';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from './store';
import { run } from '../test/storeHarness';

/** A supported checked proof; saved projection pins remain preparation even when unsupported. */
const TASK = LIBRARY.find((task) => task.id === 'cube-midpoint-angle')!;
const SAVED_PROJECTION: RouteCode = { kind: 'projection', points: ['A', 'A1', 'D1', 'D'], along: ['A1', 'C1'] };

/** The solution the workspace would draw for the state: the library input plus the state's route. */
function explain(state: AppState, task: LibraryTask = TASK): Solution {
  const outcome = solve(task.kind, { ...libraryInput(task).input, method: state.solutionMethod, route: state.solutionRoute });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}

function opened(task: LibraryTask = TASK): AppState {
  return run(createInitialState(), { type: 'load-library-task', task }, { type: 'solve' });
}

describe('the chosen solution route', () => {
  it('is absent by default and allows the checked default proof', () => {
    const state = opened();
    expect(state.solutionRoute).toBeUndefined();
    expect(toDocumentState(state)).not.toHaveProperty('solutionRoute');
    const solution = explain(state);
    expect(solution.method).toBe('synthetic');
    const outcome = solve(TASK.kind, { ...libraryInput(TASK).input, method: state.solutionMethod });
    expect(outcome.ok && outcome.diagnostics?.kind).toBe('semantic-proof');
  });

  it('keeps an unsupported projection pin and refuses instead of silently using the default proof', () => {
    const state = opened();
    const changed = run(state, { type: 'set-solution-route', route: SAVED_PROJECTION });
    expect(explain(state).steps.length).toBeGreaterThan(0);
    expect(changed.solutionRoute).toEqual(SAVED_PROJECTION);
    const outcome = solve(TASK.kind, { ...libraryInput(TASK).input, method: changed.solutionMethod, route: changed.solutionRoute });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw Error('An unsupported saved route must not be replaced');
    expect(outcome.error).toContain('Сохранённое построение не даёт здесь полного вывода');
    expect(outcome).not.toHaveProperty('solution');
  });

  it('resets the step reveal like a method change, keeps the question and bumps the revision', () => {
    let state = opened();
    state = run(state, { type: 'reveal-all', stepIds: ['given', 'answer'] }, { type: 'toggle-hide-answer' });
    const changed = reducer(state, { type: 'set-solution-route', route: SAVED_PROJECTION });
    expect(changed.revealed).toBe(0);
    expect(changed.activeStepId).toBeNull();
    expect(changed.hideAnswer).toBe(true);
    expect(changed.solved).toBe(true);
    expect(changed.scene).toBe(state.scene);
    expect(changed.history).toBe(state.history);
    expect(changed.revision).toBe(state.revision + 1);
    expect(reducer(changed, { type: 'set-solution-route', route: changed.solutionRoute! })).toBe(changed);
  });

  it('returns to the default with null, and a method change clears it', () => {
    const state = opened();
    const chosen = run(state, { type: 'set-solution-route', route: SAVED_PROJECTION });
    expect(run(chosen, { type: 'set-solution-route', route: null }).solutionRoute).toBeUndefined();
    expect(run(chosen, { type: 'set-solution-method', method: 'coordinate' }).solutionRoute).toBeUndefined();
  });

  it('keeps the code through an edit of the task data', () => {
    const state = opened();
    const chosen = run(state, { type: 'set-solution-route', route: SAVED_PROJECTION });
    const edited = reducer(chosen, { type: 'set-scale', scale: chosen.scale });
    expect(edited.solutionRoute).toEqual(chosen.solutionRoute);
  });

  it('round-trips through the document without importing reveal state', () => {
    const state = opened();
    const code = SAVED_PROJECTION;
    const chosen = run(state, { type: 'set-solution-route', route: code }, { type: 'reveal-all', stepIds: ['given'] });
    const document = toDocumentState(chosen);
    expect(document.solutionRoute).toEqual(code);
    const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.solutionRoute).toEqual(code);
    const reopened = applyDocumentState(createInitialState(), parsed.document);
    expect(reopened.solutionRoute).toEqual(code);
    expect(reopened.revealed).toBe(0);
    const outcome = solve(TASK.kind, { ...libraryInput(TASK).input, method: reopened.solutionMethod, route: reopened.solutionRoute });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw Error('Reload must not discard the saved pin');
    expect(outcome.error).toContain('Сохранённое построение не даёт здесь полного вывода');
  });

  it('round-trips every route code, including the intermediate carriers of a plane route', () => {
    const state = opened();
    const routes: RouteCode[] = [
      SAVED_PROJECTION,
      { kind: 'plane', points: ['A', 'B', 'C'], via: [['A', 'B', 'C1', 'D1']] },
      { kind: 'parallel-plane', along: ['A', 'A1'] },
      { kind: 'traces', sections: [['A', 'B', 'C1', 'D1']] },
    ];
    for (const code of routes) {
      const document = toDocumentState({ ...state, solutionRoute: code });
      const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
      expect(parsed.ok, routeKey(code)).toBe(true);
      if (parsed.ok) expect(parsed.document.solutionRoute).toEqual(code);
    }
  });

  it.each<[string, (state: AppState) => unknown, string]>([
    ['an unknown kind', () => ({ kind: 'magic' }), 'solutionRoute.kind'],
    ['a non-object', () => 'plane', 'solutionRoute'],
    ['a point that is not in the scene', () => ({ kind: 'plane', points: ['A', 'B', 'nowhere'] }), 'solutionRoute.points'],
    [
      'a projection line of three points',
      () => ({ kind: 'projection', points: ['A', 'B', 'C'], along: ['A', 'B', 'C'] }),
      'solutionRoute.along',
    ],
    ['a parallel-plane line of one point', () => ({ kind: 'parallel-plane', along: ['A'] }), 'solutionRoute.along'],
    ['a via that is not a list of lists', () => ({ kind: 'plane', points: ['A', 'B', 'C'], via: ['A'] }), 'solutionRoute.via[0]'],
    ['traces sections with a missing point', () => ({ kind: 'traces', sections: [['A', 'B', 'ghost']] }), 'solutionRoute.sections[0]'],
  ])('refuses %s with an error at its path', (_name, route, path) => {
    const state = opened();
    const parsed = parseDocument({ ...toDocumentState(state), solutionRoute: route(state) });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.map((error) => error.path)).toContain(path);
  });

  it('refuses a code that no longer fits while keeping the saved preparation', () => {
    const state = opened();
    const stale: RouteCode = { kind: 'plane', points: ['A', 'B', 'C', 'D'] };
    const chosen = run(state, { type: 'set-solution-route', route: stale });
    const outcome = solve(TASK.kind, { ...libraryInput(TASK).input, method: chosen.solutionMethod, route: chosen.solutionRoute });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw Error('A stale saved route must refuse');
    expect(outcome.error).toContain('Сохранённое построение не даёт здесь полного вывода');
    expect(chosen.solutionRoute).toEqual(stale);
  });
});

describe('a task-book route pin', () => {
  const PINNED: LibraryTask = {
    ...LIBRARY.find((task) => task.id === 'supplement1-box-plane-a1dc1')!,
    id: 'pinned-test',
    // The pin is a projection of the geometric argument: the fixture opens on that method, which the entry itself no longer does.
    method: 'synthetic',
    route: { kind: 'projection', points: ['A', 'A1', 'D1', 'D'], along: ['A1', 'C1'] },
  };

  it('maps the names of the entry to point ids when it loads', () => {
    const loaded = loadLibraryTask(PINNED);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.loaded.route).toEqual({ kind: 'projection', points: ['A', 'A1', 'D1', 'D'], along: ['A1', 'C1'] });
  });

  it('refuses a pin that names a point the figure does not have', () => {
    const loaded = loadLibraryTask({ ...PINNED, route: { kind: 'plane', points: ['A', 'B', 'Q'] } });
    expect(loaded.ok).toBe(false);
  });

  it('is applied when the task opens and dropped by the next task', () => {
    const state = run(createInitialState(), { type: 'load-library-task', task: PINNED });
    expect(state.solutionRoute).toEqual(PINNED.route);
    const outcome = solve(PINNED.kind, { ...libraryInput(PINNED).input, method: state.solutionMethod, route: state.solutionRoute });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw Error('The unsupported catalogue pin must not be discarded');
    expect(outcome.error).toContain('сохранённому построению');
    expect(run(state, { type: 'load-library-task', task: TASK }).solutionRoute).toBeUndefined();
  });
});
