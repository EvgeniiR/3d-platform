import { describe, expect, it } from 'vitest';
import { routeKey, type RouteCode } from '../solve/routes';
import { solve } from '../solve/solvers';
import { answerKey, type Solution } from '../solve/types';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';

/** §8, example 4: the diagonal BD₁ against the plane A₁DC₁ — six routes, the default through a section. */
const TASK = LIBRARY.find((task) => task.id === 'supplement1-box-plane-a1dc1')!;

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/** The solution the workspace would draw for the state: the library input plus the state's route. */
function explain(state: AppState, task: LibraryTask = TASK): Solution {
  const outcome = solve(task.kind, { ...libraryInput(task).input, method: state.solutionMethod, route: state.solutionRoute });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}

function opened(task: LibraryTask = TASK): AppState {
  return run(createInitialState(), { type: 'load-library-task', task }, { type: 'solve' });
}

function projectionRoute(state: AppState): RouteCode {
  const found = explain(state).routes?.find((option) => option.code.kind === 'projection');
  if (!found) throw new Error('no projection route');
  return found.code;
}

describe('the chosen solution route', () => {
  it('is absent by default and follows the default route', () => {
    const state = opened();
    expect(state.solutionRoute).toBeUndefined();
    expect(toDocumentState(state)).not.toHaveProperty('solutionRoute');
    const solution = explain(state);
    expect(solution.routes && solution.routes.length).toBeGreaterThanOrEqual(2);
    expect(routeKey(solution.route!)).toBe(routeKey(solution.routes![0].code));
  });

  it('switches to a projection route and shows its steps with the same answer', () => {
    const state = opened();
    const code = projectionRoute(state);
    const changed = run(state, { type: 'set-solution-route', route: code });
    const before = explain(state);
    const after = explain(changed);
    expect(changed.solutionRoute).toEqual(code);
    expect(after.route).toEqual(code);
    expect(after.routeFallback).toBeUndefined();
    expect(answerKey(after)).toBe(answerKey(before));
    expect(after.steps.map((step) => step.title)).not.toEqual(before.steps.map((step) => step.title));
  });

  it('resets the step reveal like a method change, keeps the question and bumps the revision', () => {
    let state = opened();
    state = run(state, { type: 'reveal-all', stepIds: ['given', 'answer'] }, { type: 'toggle-hide-answer' });
    const changed = reducer(state, { type: 'set-solution-route', route: projectionRoute(state) });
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
    const chosen = run(state, { type: 'set-solution-route', route: projectionRoute(state) });
    expect(run(chosen, { type: 'set-solution-route', route: null }).solutionRoute).toBeUndefined();
    expect(run(chosen, { type: 'set-solution-method', method: 'coordinate' }).solutionRoute).toBeUndefined();
  });

  it('keeps the code through an edit of the task data', () => {
    const state = opened();
    const chosen = run(state, { type: 'set-solution-route', route: projectionRoute(state) });
    const edited = reducer(chosen, { type: 'set-scale', scale: chosen.scale });
    expect(edited.solutionRoute).toEqual(chosen.solutionRoute);
  });

  it('round-trips through the document without importing reveal state', () => {
    const state = opened();
    const code = projectionRoute(state);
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
    expect(explain(reopened).route).toEqual(code);
  });

  it('round-trips every route the task lists, `via` of a plane route included', () => {
    const state = opened(LIBRARY.find((task) => task.id === 'supplement1-box-plane-cm-b1d')!);
    const routes = explain(state, LIBRARY.find((task) => task.id === 'supplement1-box-plane-cm-b1d')).routes!;
    expect(routes.some((option) => option.code.kind === 'plane' && option.code.via)).toBe(true);
    for (const { code } of routes) {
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
    ['a projection line of three points', () => ({ kind: 'projection', points: ['A', 'B', 'C'], along: ['A', 'B', 'C'] }), 'solutionRoute.along'],
    ['a parallel-plane line of one point', () => ({ kind: 'parallel-plane', along: ['A'] }), 'solutionRoute.along'],
    ['a via that is not a list of lists', () => ({ kind: 'plane', points: ['A', 'B', 'C'], via: ['A'] }), 'solutionRoute.via[0]'],
    ['traces sections with a missing point', () => ({ kind: 'traces', sections: [['A', 'B', 'ghost']] }), 'solutionRoute.sections[0]'],
  ])('refuses %s with an error at its path', (_name, route, path) => {
    const state = opened();
    const parsed = parseDocument({ ...toDocumentState(state), solutionRoute: route(state) });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.map((error) => error.path)).toContain(path);
  });

  it('falls back to the default, marked, when the code no longer fits — and keeps the code', () => {
    const state = opened();
    const stale: RouteCode = { kind: 'plane', points: ['A', 'B', 'C', 'D'] };
    const chosen = run(state, { type: 'set-solution-route', route: stale });
    const solution = explain(chosen);
    expect(solution.routeFallback).toBe(true);
    expect(routeKey(solution.route!)).toBe(routeKey(solution.routes![0].code));
    expect(chosen.solutionRoute).toEqual(stale);
  });
});

describe('a task-book route pin', () => {
  const PINNED: LibraryTask = { ...TASK, id: 'pinned-test', route: { kind: 'projection', points: ['A', 'A1', 'D1', 'D'], along: ['A1', 'C1'] } };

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
    const pinnedSolution = explain(state, PINNED);
    expect(pinnedSolution.route?.kind).toBe('projection');
    expect(run(state, { type: 'load-library-task', task: TASK }).solutionRoute).toBeUndefined();
  });
});
