import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { stableKey } from '../claim/identity';
import { observeSolve } from '../observation';
import {
  createSolutionExploration,
  probeSolutionExploration,
  type ApqMathAction,
  type ExplorationNextChoice,
  type ExplorationRequest,
  type ExplorationResult,
  type ExplorationView,
  type SolutionExploration,
} from './index';

function request(): ExplorationRequest {
  const scene = templateScene('tetrahedron', { a: '6' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '2/3' } },
  );
  return {
    kind: 'triangle-area',
    input: { ...assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'P', 'Q'] } }), method: 'synthetic' },
    constraints: { method: 'synthetic' },
  };
}
function value<T>(result: ExplorationResult<T>): T {
  if (!result.ok) throw Error(result.reason);
  return result.value;
}
function create(input = request()) {
  const admitted = createSolutionExploration(input);
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  return admitted.session;
}
function ready(input = request()) {
  const session = create(input),
    view = value(session.advance(4));
  expect(view.status).toBe('ready');
  expect(view.continuation.witnesses).toBe(3);
  return { session, view };
}
function pick(
  session: SolutionExploration,
  view: ExplorationView,
  kind: ApqMathAction['kind'],
  choiceKind?: ExplorationNextChoice['kind'],
) {
  const choice = view.choices.find((choice) => choice.action.kind === kind && (!choiceKind || choice.kind === choiceKind));
  if (!choice) throw Error(`No ${kind}/${choiceKind} at ${view.openGoals.map((g) => stableKey(g.quantity))}`);
  return value(session.choose(view.state, choice.ref));
}
function area(view: ExplorationView, ids: readonly string[]) {
  return view.openGoals.find(
    (goal) => goal.quantity.kind === 'triangle-area' && [...goal.quantity.triangle].sort().join() === [...ids].sort().join(),
  )!;
}
afterEach(() => setAppLocale('ru'));

describe('guided original-proof exploration', () => {
  it('bounds path history independently of lifetime states and completes an already committed path at its exact event boundary', () => {
    const baseline = ready(),
      completed = value(baseline.session.complete(baseline.view.state)),
      count = completed.automatic.length;
    expect(count).toBeGreaterThan(1);
    const exact = ready({ ...request(), options: { limits: { history: count } } }),
      first = completed.automatic[0],
      choice = exact.view.choices.find((candidate) => stableKey(candidate.action) === stableKey(first.action));
    if (!choice) throw Error('The fresh real argument has no matching initial mathematical choice');
    const committed = value(exact.session.choose(exact.view.state, choice.ref)),
      exactCompleted = value(exact.session.complete(committed.state)),
      exactView = value(exact.session.view(exactCompleted.state));
    expect(exactView.history).toHaveLength(count);
    expect(exactCompleted.solution.answerTex).toBe(completed.solution.answerTex);
    expect(exactView.accounting.limits.states).toBe(baseline.view.accounting.limits.states);
    for (const limits of [{ history: count - 1 }, { history: 0 }, { states: 1 }]) {
      const tight = ready({ ...request(), options: { limits } }),
        before = tight.view;
      const result =
        'history' in limits && limits.history === count - 1
          ? tight.session.complete(before.state)
          : tight.session.choose(before.state, before.choices[0].ref);
      expect(result).toEqual({ ok: false, reason: 'capacity' });
      const after = value(tight.session.view());
      expect(after.state).toBe(before.state);
      expect(after.history).toEqual(before.history);
      expect(after.accounting.states).toBe(before.accounting.states);
    }
  });

  it('starts source-only, admits three real continuations and offers two mathematical root methods', () => {
    const session = create();
    const initial = value(session.view());
    expect(initial.status).toBe('pending');
    expect(initial.proven).toEqual([]);
    expect(initial.choices).toEqual([]);
    const view = value(session.advance(4));
    expect(view.continuation.witnesses).toBe(3);
    expect(view.givens).toHaveLength(8);
    expect(view.proven).toEqual([]);
    expect(view.choices.map((choice) => choice.action.kind).sort()).toEqual(['common-height-area', 'heron-area']);
    const serialized = JSON.stringify(view.choices);
    expect(serialized).not.toContain('value');
    expect(serialized).not.toContain('2\\\\sqrt');
    expect(view.capabilities.optimality).toBe('not-claimed');
    expect(view.capabilities.generativeContinuation).toBe('unsupported');
  });

  it('chooses an intermediate host method, performs a chained derivation, then undoes it for the alternative', () => {
    let { session, view } = ready();
    view = pick(session, view, 'common-height-area', 'choose-method');
    expect(view.proven).toHaveLength(0);
    expect(view.continuation.witnesses).toBe(2);
    const rootChoiceState = view.state;
    view = pick(session, view, 'common-height-area', 'choose-method');
    const nestedState = view.state;
    expect(view.choices.map((c) => c.action.kind).sort()).toEqual(['equilateral-area', 'heron-area']);
    expect(area(view, ['A', 'B', 'C']).status).toBe('choose-method');
    const wrongRootHeron = view.choices.find((c) => c.action.kind === 'heron-area')!;
    expect(wrongRootHeron.action).toMatchObject({ triangle: ['A', 'B', 'C'] });
    view = pick(session, view, 'heron-area', 'choose-method');
    expect(view.proven).toHaveLength(0);
    view = pick(session, view, 'heron-area', 'perform');
    expect(view.proven.map((f) => f.tex).join()).toContain('9');
    expect(area(view, ['A', 'B', 'Q']).status).toBe('ready');
    view = pick(session, view, 'common-height-area', 'perform');
    expect(area(view, ['A', 'P', 'Q']).status).toBe('ready');
    view = pick(session, view, 'common-height-area', 'perform');
    expect(view.status).toBe('complete');
    expect(view.proven).toHaveLength(3);
    const published = value(session.complete(view.state));
    expect(auditPublishedSolution(published.solution, published.evidence).gaps).toEqual([]);
    expect(published.evidence.proof.applications.some((app) => app.rule === 'area.heron')).toBe(true);
    const rootApp = published.evidence.proof.applications.find((app) => app.id === published.evidence.proof.root.app)!;
    expect(rootApp.rule).toBe('area.edge-scale');
    const old = view;
    view = value(session.backtrack(view.state, nestedState));
    expect(view.proven).toHaveLength(0);
    expect(view.continuation.witnesses).toBe(2);
    view = pick(session, view, 'equilateral-area', 'choose-method');
    view = pick(session, view, 'equilateral-area', 'perform');
    expect(value(session.complete(view.state)).evidence.proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
    expect(old.proven).toHaveLength(3);
    expect(value(session.view(rootChoiceState)).proven).toHaveLength(0);
  });

  it('keeps AP/AQ/BQ/PQ as actual staged requirements and cannot offer Heron before lengths', () => {
    let { session, view } = ready();
    view = pick(session, view, 'heron-area', 'choose-method');
    expect(view.continuation.witnesses).toBe(1);
    expect(view.choices.some((c) => c.kind === 'perform' && c.action.kind === 'heron-area')).toBe(false);
    const goal = view.openGoals.find((g) => g.quantity.kind === 'segment-length' && [...g.quantity.segment].sort().join() === 'P,Q')!;
    view = value(session.view(view.state, goal.ref));
    view = pick(session, view, 'cosine-length', 'choose-method');
    const bq = view.openGoals.find((g) => g.quantity.kind === 'segment-length' && [...g.quantity.segment].sort().join() === 'B,Q');
    expect(bq).toBeDefined();
    const pq = view.openGoals.find((g) => g.ref === goal.ref)!;
    expect(pq.status).toBe('waiting-premises');
    const before = view;
    const completed = value(session.complete(view.state));
    expect(completed.automatic.some((e) => e.kind === 'perform' && e.action.kind === 'cosine-length')).toBe(true);
    expect(value(session.view(completed.state)).status).toBe('complete');
    expect(before.proven).toHaveLength(0);
    expect(before.openGoals.some((g) => g.status === 'waiting-premises')).toBe(true);
    const root = completed.evidence.proof.applications.find((a) => a.id === completed.evidence.proof.root.app)!;
    expect(root.rule).toBe('area.heron');
    expect(auditPublishedSolution(completed.solution, completed.evidence).gaps).toEqual([]);
  });

  it('auto-finishes through individually legal current goal choices and leaves old states unchanged', () => {
    const { session, view } = ready();
    const completed = value(session.complete(view.state));
    const full = value(session.view(completed.state));
    expect(full.history).toEqual(completed.automatic);
    expect(full.history.every((e) => e.automatic)).toBe(true);
    expect(view.proven).toHaveLength(0);
    expect(view.history).toHaveLength(0);
    const other = ready();
    let current = other.view;
    for (const intent of full.history) {
      const goal = current.openGoals.find((g) => stableKey(g.quantity) === stableKey(intent.target));
      expect(goal).toBeDefined();
      current = value(other.session.view(current.state, goal!.ref));
      const choice = current.choices.find((c) => c.kind === intent.kind && stableKey(c.action) === stableKey(intent.action))!;
      expect(choice).toBeDefined();
      current = value(other.session.choose(current.state, choice.ref));
    }
    expect(current.status).toBe('complete');
  });

  it('rejects forged, cross-session and stale handles and forbids an unrelated backtrack', () => {
    const first = ready(),
      second = ready();
    const choice = first.view.choices[0];
    expect(first.session.choose(first.view.state, second.view.choices[0].ref)).toEqual({ ok: false, reason: 'foreign-handle' });
    expect(first.session.choose(first.view.state, JSON.parse(JSON.stringify(choice.ref)))).toEqual({ ok: false, reason: 'foreign-handle' });
    const next = value(first.session.choose(first.view.state, choice.ref));
    expect(first.session.choose(next.state, choice.ref)).toEqual({ ok: false, reason: 'stale-choice' });
    const back = value(first.session.backtrack(next.state, first.view.state));
    expect(first.session.choose(back.state, choice.ref)).toEqual({ ok: false, reason: 'stale-choice' });
    const alternative = value(first.session.choose(back.state, back.choices[1].ref));
    expect(first.session.backtrack(alternative.state, next.state)).toEqual({ ok: false, reason: 'not-an-ancestor' });
  });

  it('invalidates source, descriptor, context and locale replacements before executing caller accessors', () => {
    for (const mutate of [
      (r: ExplorationRequest) => {
        r.input.scene!.points[0].name = 'Changed';
      },
      (r: ExplorationRequest) => {
        r.input.curriculum = { chapters: ['parallelism'], provenance: 'explicit' };
      },
      (r: ExplorationRequest) => {
        Object.defineProperty(r, 'input', { value: { ...r.input } });
      },
    ]) {
      const input = request(),
        session = create(input);
      mutate(input);
      expect(session.advance()).toEqual({ ok: false, reason: 'binding-changed' });
    }
    const input = request(),
      session = create(input);
    let calls = 0;
    Object.defineProperty(input.constraints, 'method', {
      get: () => {
        calls++;
        return 'synthetic';
      },
    });
    expect(session.advance()).toEqual({ ok: false, reason: 'binding-changed' });
    expect(calls).toBe(0);
    const localized = create();
    setAppLocale('en');
    expect(localized.advance()).toEqual({ ok: false, reason: 'binding-changed' });
    setAppLocale('ru');
    expect(localized.advance()).toEqual({ ok: false, reason: 'binding-changed' });
  });

  it('reauthenticates after observation callbacks before publication, witness issuance or history changes', () => {
    for (const mode of ['source', 'locale', 'advance'] as const) {
      const input = request(),
        session = create(input);
      const before = mode === 'advance' ? value(session.view()) : value(session.advance(4));
      let inside = false,
        changed = false,
        ticks = 0;
      const result = observeSolve(
        () => {
          inside = true;
          return mode === 'advance' ? session.advance(4) : session.complete(before.state);
        },
        () => {
          if (inside && !changed) {
            changed = true;
            if (mode === 'locale') setAppLocale('en');
            else input.input.scene!.points[0].name = 'Changed during original replay';
          }
          return ++ticks;
        },
      ).value;
      expect(changed).toBe(true);
      expect(result).toEqual({ ok: false, reason: 'binding-changed' });
      expect(before.history).toHaveLength(0);
      expect(before.proven).toHaveLength(0);
      setAppLocale('ru');
      expect(session.view()).toEqual({ ok: false, reason: 'binding-changed' });
    }
  });

  it('rejects reentrant job operations and honors cancellation before issuing a completion', () => {
    const { session, view } = ready();
    let inside = false,
      attempted = false,
      reentrant: unknown;
    const result = observeSolve(
      () => {
        inside = true;
        return session.complete(view.state);
      },
      () => {
        if (inside && !attempted) {
          attempted = true;
          reentrant = session.complete(view.state);
          session.cancel();
        }
        return 0;
      },
    ).value;
    expect(reentrant).toEqual({ ok: false, reason: 'unsupported-operation' });
    expect(result).toEqual({ ok: false, reason: 'cancelled' });
    expect(view.history).toHaveLength(0);
    expect(view.proven).toHaveLength(0);
  });

  it('keeps limited acquisition inconclusive and cancellation terminal, without inventing a dead end', () => {
    const input = { ...request(), options: { limits: { jobs: 0 } } };
    const session = create(input),
      view = value(session.view());
    expect(view.status).toBe('inconclusive');
    expect(view.continuation.witnesses).toBe(0);
    expect(session.complete(view.state)).toEqual({ ok: false, reason: 'no-continuation' });
    const pending = create();
    const state = value(pending.view()).state;
    expect(pending.complete(state)).toEqual({ ok: false, reason: 'pending' });
    pending.cancel();
    expect(pending.advance()).toEqual({ ok: false, reason: 'cancelled' });
  });

  it('enforces the declared profile, exact input names and supported hard method without fallback', () => {
    const input = request();
    expect(probeSolutionExploration(input)).toEqual({ supported: true });
    expect(createSolutionExploration({ ...input, constraints: { method: 'coordinate' } })).toEqual({
      status: 'unsupported',
      reason: 'method',
    });
    expect(createSolutionExploration({ ...input, kind: 'section' })).toEqual({ status: 'unsupported', reason: 'task' });
    input.input.slots.tri[0].name = 'False caption';
    const session = create(input),
      view = value(session.advance(4));
    expect(view.status).toBe('inconclusive');
    expect(view.continuation.stops).toContain('source-point-frame');
  });

  it('replays and publishes the constrained root method in either locale and the ordinary unit scale', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const input = request();
      input.input.scale = { kind: 'unit', unit: 'cm' };
      const { session, view } = ready(input);
      const direct = pick(session, view, 'heron-area', 'choose-method');
      const result = value(session.complete(direct.state));
      expect(result.solution.method).toBe('synthetic');
      expect(result.solution.answerTex).toContain('2');
      expect(result.solution.answerTex).toContain(locale === 'ru' ? 'см' : 'cm');
      expect(auditPublishedSolution(result.solution, result.evidence).gaps).toEqual([]);
    }
  });
});
