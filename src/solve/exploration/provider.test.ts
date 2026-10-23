/** The shared lifecycle is tested with original APQ proof authority; no native admission is fabricated. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { immutable, stableKey } from '../claim/identity';
import { createApqProvider } from './apqProvider';
import { createGuidedSession, guidedContinuationControl } from './session';
import type { ApqMathAction, ApqQuantity } from './apqProjection';
import type { ExplorationMacro, ExplorationProjection, ExplorationProvider, ExplorationWitness } from './model';
import type { ExplorationLanguage, ExplorationResult, ExplorationView } from './types';

function originalProvider() {
  const scene = templateScene('tetrahedron', { a: '6' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '2/3' } },
  );
  const provider = createApqProvider({
    kind: 'triangle-area',
    input: { ...assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'P', 'Q'] } }), method: 'synthetic' },
    constraints: { method: 'synthetic' },
  });
  for (let i = 0; i < 4 && provider.status === 'pending'; i++) provider.advance();
  expect(provider.witnesses).toHaveLength(3);
  return provider;
}
const value = <T>(result: ExplorationResult<T>): T => {
  if (!result.ok) throw Error(result.reason);
  return result.value;
};
afterEach(() => setAppLocale('ru'));

/** A closed test vocabulary wraps the same checked geometry, so accidental APQ switches are detectable. */
interface TestLanguage extends ExplorationLanguage {
  readonly profile: 'checked-provider-contract-test';
  readonly actions: 'checked-provider-actions-test';
  readonly goal: { readonly kind: 'test-goal'; readonly quantity: ApqQuantity };
  readonly action: { readonly kind: 'test-action'; readonly theorem: ApqMathAction };
}
function wrappedProvider() {
  const original = originalProvider();
  const originals = new WeakMap<ExplorationMacro<TestLanguage>, ExplorationMacro>();
  const witnesses: ExplorationWitness<TestLanguage>[] = original.witnesses.map((witness) => {
    const macros = witness.projection.macros.map((macro) => {
      const wrapped = immutable({ ...macro, action: { kind: 'test-action' as const, theorem: macro.action } });
      originals.set(wrapped, macro);
      return wrapped;
    });
    const projection: ExplorationProjection<TestLanguage> = {
      ...witness.projection,
      profile: 'checked-provider-actions-test',
      valuefreegoals: Object.fromEntries(
        Object.entries(witness.projection.valuefreegoals).map(([key, quantity]) => [key, { kind: 'test-goal', quantity }]),
      ),
      macros,
    };
    return Object.freeze({
      id: witness.id,
      projection,
      publish: witness.publish,
      explain: (macro: ExplorationMacro<TestLanguage>, known: ReadonlySet<string>) => witness.explain(originals.get(macro)!, known),
    });
  });
  const prefix = Object.freeze({});
  const provider: ExplorationProvider<TestLanguage> = {
    ...original,
    language: { profile: 'checked-provider-contract-test', actions: 'checked-provider-actions-test' },
    acquisition: 'prefix-compatible',
    witnesses,
    goalOf: (claim) => {
      const quantity = original.goalOf(claim);
      return quantity ? { kind: 'test-goal', quantity } : undefined;
    },
    goalKey: (goal) => original.goalKey(goal.quantity),
    choiceKey: (macro) => original.choiceKey(originals.get(macro)!),
    goalPresentation: () => ({ title: 'Prove the indicated mathematical goal' }),
    actionPresentation: () => ({ title: 'Apply this checked theorem', operation: 'establish' }),
    prefix: {
      initial: prefix,
      compatible: (candidate) => candidate === prefix,
      ready: (candidate) => candidate === prefix,
      extend: (candidate) => (candidate === prefix ? prefix : undefined),
    },
  };
  return provider;
}

/** Two occurrence identities reuse genuine checked APQ mathematics, but may not substitute for one another. */
function identityBoundProvider(refuseAfter?: number) {
  const base = originalProvider(),
    original = base.witnesses.find((w) => w.projection.hostMethod === 'equilateral')!;
  const performed: string[] = [],
    published: string[] = [];
  const initial = Object.freeze({});
  const prefixes = new WeakMap<object, string | undefined>([[initial, undefined]]);
  const witnesses: ExplorationWitness[] = ['A', 'B'].map((id) => {
    const macros = original.projection.macros.map((macro) => immutable({ ...macro }));
    return Object.freeze({
      id,
      projection: { ...original.projection, macros },
      explain: (macro: ExplorationMacro, known: ReadonlySet<string>) =>
        original.explain(original.projection.macros[macros.indexOf(macro)], known),
      publish: (requirements: ReadonlyMap<string, string>) => {
        published.push(id);
        return original.publish(requirements);
      },
    });
  });
  const compatible = (prefix: object, witness: ExplorationWitness) =>
    prefixes.has(prefix) && (prefixes.get(prefix) === undefined || prefixes.get(prefix) === witness.id);
  const provider: ExplorationProvider = {
    ...base,
    witnesses,
    prefix: {
      initial,
      compatible,
      ready: compatible,
      extend(prefix, witness) {
        if (!compatible(prefix, witness) || (refuseAfter !== undefined && performed.length >= refuseAfter)) return undefined;
        const next = Object.freeze({});
        prefixes.set(next, witness.id);
        performed.push(witness.id);
        return next;
      },
    },
  };
  return { provider, performed, published };
}

describe('one checked Explorer provider lifecycle', () => {
  it('keeps automatic steps on the exact witness whose ordinary proof is published', () => {
    const { provider, performed, published } = identityBoundProvider();
    const session = createGuidedSession(provider),
      view = value(session.view());
    const completion = value(session.complete(view.state));
    expect(published).toEqual(['A']);
    expect(performed).toEqual(['A', 'A', 'A']);
    expect(completion.automatic.filter((event) => event.kind === 'perform')).toHaveLength(3);
    expect(value(session.view()).status).toBe('complete');
  });

  it('returns no publication and restores the original active prefix after an automatic extension refusal', () => {
    const { provider, performed } = identityBoundProvider(1);
    const session = createGuidedSession(provider),
      before = value(session.view());
    expect(session.complete(before.state)).toEqual({ ok: false, reason: 'no-continuation' });
    expect(performed).toEqual(['A']);
    const after = value(session.view());
    expect(after.state).toBe(before.state);
    expect(after.history).toEqual(before.history);
    expect(after.proven).toEqual(before.proven);
    expect(after.accounting.states).toBeGreaterThan(before.accounting.states);
  });

  it('binds a method commitment to its actual goal even when another goal uses the same theorem key', () => {
    const base = originalProvider();
    const session = createGuidedSession({ ...base, choiceKey: (macro: ExplorationMacro) => macro.action.kind });
    const before = value(session.view());
    const rootHeron = before.choices.find((choice) => choice.action.kind === 'heron-area')!;
    const after = value(session.choose(before.state, rootHeron.ref));
    expect(after.continuation.witnesses).toBe(1);
    expect(after.openGoals.some((goal) => goal.quantity.kind === 'triangle-area' && goal.quantity.triangle.join('') === 'ABC')).toBe(false);
  });

  it('runs a different closed vocabulary through the same staged session and completion', () => {
    const session = createGuidedSession(wrappedProvider());
    let view = value(session.view());
    expect(view.binding.profile).toBe('checked-provider-contract-test');
    expect(view.capabilities.actions).toBe('checked-provider-actions-test');
    expect(view.openGoals[0].quantity.kind).toBe('test-goal');
    expect(view.choices[0].action.kind).toBe('test-action');
    expect(view.choices[0].presentation?.operation).toBe('establish');
    for (let n = 0; view.status !== 'complete' && n < 30; n++) {
      expect(view.choices.length).toBeGreaterThan(0);
      view = value(session.choose(view.state, view.choices[0].ref));
    }
    expect(view.status).toBe('complete');
    expect(view.history.some((event) => event.kind === 'perform' && event.explanation.lines.length > 1)).toBe(true);
    expect(value(session.complete(view.state)).evidence.kind).toBe('semantic-proof');
  });

  it('requires the private readiness and prefix extension checks despite equal public facts', () => {
    const base = originalProvider(),
      token = Object.freeze({});
    let allowReady = false,
      allowExtend = false,
      extended = 0;
    const provider: ExplorationProvider = {
      ...base,
      prefix: {
        initial: token,
        compatible: (prefix) => prefix === token,
        ready: () => allowReady,
        extend: () => {
          extended++;
          return allowExtend ? token : undefined;
        },
      },
    };
    const session = createGuidedSession(provider);
    let view = value(session.view());
    const pick = (kind: ApqMathAction['kind']) => {
      const choice = view.choices.find((entry) => entry.action.kind === kind)!;
      view = value(session.choose(view.state, choice.ref));
    };
    pick('common-height-area');
    pick('common-height-area');
    pick('equilateral-area');
    expect(view.choices).toHaveLength(0);
    expect(view.openGoals.find((g) => g.quantity.kind === 'triangle-area' && g.quantity.triangle.join('') === 'ABC')?.status).toBe(
      'waiting-premises',
    );
    allowReady = true;
    view = value(session.view());
    expect(view.choices[0].kind).toBe('perform');
    expect(session.choose(view.state, view.choices[0].ref)).toEqual({ ok: false, reason: 'no-continuation' });
    expect(extended).toBe(1);
    expect(value(session.view()).proven).toEqual([]);
    allowExtend = true;
    view = value(session.view());
    view = value(session.choose(view.state, view.choices[0].ref));
    expect(view.proven.length).toBeGreaterThan(0);
  });

  it('retains a newly acquired compatible witness after a committed prefix instead of filtering by old IDs', () => {
    const base = originalProvider();
    let witnesses: readonly ExplorationWitness[] = base.witnesses;
    const provider: ExplorationProvider = {
      ...base,
      acquisition: 'prefix-compatible',
      get witnesses() {
        return witnesses;
      },
    };
    const session = createGuidedSession(provider),
      control = guidedContinuationControl(session)!;
    let view = value(session.view());
    const root = view.state;
    const common = view.choices.find((entry) => entry.action.kind === 'common-height-area')!;
    view = value(session.choose(view.state, common.ref));
    const before = view.revision,
      oldChoice = view.choices[0].ref;
    const capture = value(control.begin(view.state, view.activeGoal!, { method: 'same-checked-APQ-continuation' }));
    view = value(
      control.accept(capture.ticket, () => {
        witnesses = base.witnesses.filter((w) => w.projection.rootMethod === 'common-height').map((w) => ({ ...w, id: 'new:' + w.id }));
      }),
    );
    expect(view.revision).toBeGreaterThan(before);
    expect(view.continuation.witnesses).toBe(2);
    expect(view.choices.length).toBeGreaterThan(0);
    expect(session.choose(view.state, oldChoice)).toEqual({ ok: false, reason: 'stale-choice' });
    const later = value(control.begin(view.state, view.activeGoal!, { method: 'same' }));
    value(session.backtrack(view.state, root));
    let installed = false;
    expect(
      control.accept(later.ticket, () => {
        installed = true;
      }),
    ).toEqual({ ok: false, reason: 'stale-choice' });
    expect(installed).toBe(false);
  });

  it('captures every unperformed method choice and keeps the same immutable intent through ticket delivery', () => {
    const base = wrappedProvider(),
      provider: ExplorationProvider<TestLanguage> = {
        ...base,
        choiceKey: (macro) => 'checked-choice:' + base.choiceKey(macro),
      },
      session = createGuidedSession(provider),
      control = guidedContinuationControl(session)!;
    let view = value(session.view());
    const select = (kind: ApqMathAction['kind']) => {
      const choice = view.choices.find((entry) => entry.action.theorem.kind === kind)!;
      view = value(session.choose(view.state, choice.ref));
    };
    select('common-height-area');
    select('common-height-area');
    select('equilateral-area');
    const capture = value(control.begin(view.state, view.activeGoal!, { method: 'retain-all-selected-methods' })),
      triangles = (commitments: typeof capture.commitments) =>
        commitments.map(({ goal }) => (goal.quantity.kind === 'triangle-area' ? goal.quantity.triangle.join('') : 'not-an-area'));
    expect(triangles(capture.commitments)).toEqual(['APQ', 'ABQ', 'ABC']);
    expect(capture.commitments.map(({ choiceKey }) => choiceKey)).toEqual(
      capture.commitments.map(({ goal }) => {
        const macro = provider.witnesses
          .flatMap((witness) => witness.projection.macros)
          .find(
            (entry) =>
              entry.target === provider.goalKey(goal) &&
              entry.action.theorem.kind ===
                (goal.quantity.kind === 'triangle-area' && goal.quantity.triangle.join('') === 'ABC'
                  ? 'equilateral-area'
                  : 'common-height-area'),
          )!;
        return provider.choiceKey(macro);
      }),
    );
    expect(Object.isFrozen(capture.commitments)).toBe(true);
    expect(capture.commitments.every((entry) => Object.isFrozen(entry) && Object.isFrozen(entry.goal))).toBe(true);
    view = value(
      control.accept(capture.ticket, (target) => {
        expect(target.commitments).toBe(capture.commitments);
      }),
    );
    const perform = view.choices.find((entry) => entry.kind === 'perform' && entry.action.theorem.kind === 'equilateral-area')!;
    view = value(session.choose(view.state, perform.ref));
    const next = value(control.begin(view.state, view.activeGoal!, { method: 'continue-after-a-proved-premise' }));
    expect(triangles(next.commitments)).toEqual(['APQ', 'ABQ']);
    expect(triangles(capture.commitments)).toEqual(['APQ', 'ABQ', 'ABC']);
    expect(view.proven).toHaveLength(1);
  });

  it('continues from exact Known facts when a fresh projection omits their performed macros', () => {
    const base = wrappedProvider();
    let witnesses = base.witnesses;
    const provider: ExplorationProvider<TestLanguage> = {
      ...base,
      get witnesses() {
        return witnesses;
      },
    };
    const session = createGuidedSession(provider),
      control = guidedContinuationControl(session)!;
    let view = value(session.view());
    for (const kind of ['common-height-area', 'common-height-area', 'equilateral-area'] as const) {
      const choice = view.choices.find((entry) => entry.action.theorem.kind === kind)!;
      view = value(session.choose(view.state, choice.ref));
    }
    view = value(session.choose(view.state, view.choices.find((entry) => entry.kind === 'perform')!.ref));
    const proven = view.proven,
      performed = new Set(view.history.filter((event) => event.kind === 'perform').map((event) => provider.goalKey(event.target))),
      capture = value(control.begin(view.state, view.activeGoal!, { method: 'continue-at-exact-known-frontier' }));
    view = value(
      control.accept(capture.ticket, () => {
        witnesses = witnesses.map((witness) => ({
          ...witness,
          id: 'known-frontier:' + witness.id,
          projection: { ...witness.projection, macros: witness.projection.macros.filter((macro) => !performed.has(macro.target)) },
        }));
      }),
    );
    expect(view.proven).toEqual(proven);
    expect(view.choices.some((choice) => choice.kind === 'perform')).toBe(true);
    const completed = value(session.complete(view.state));
    expect(completed.solution.answerTex).toBeTruthy();
    expect(completed.automatic.every((event) => !performed.has(provider.goalKey(event.target)))).toBe(true);
  });

  it('rejects cloned, consumed, cancelled and source-stale continuation tickets before installation', () => {
    const make = () => {
      const base = originalProvider();
      const session = createGuidedSession({ ...base, acquisition: 'prefix-compatible' as const });
      const control = guidedContinuationControl(session)!;
      const view = value(session.view());
      return { session, control, capture: value(control.begin(view.state, view.activeGoal!, { method: 'checked' })) };
    };
    const first = make();
    expect(first.capture.commitments).toEqual([]);
    let installed = 0;
    expect(
      first.control.accept({ ...first.capture.ticket }, () => {
        installed++;
      }),
    ).toEqual({ ok: false, reason: 'foreign-handle' });
    value(
      first.control.accept(first.capture.ticket, () => {
        installed++;
      }),
    );
    expect(
      first.control.accept(first.capture.ticket, () => {
        installed++;
      }),
    ).toEqual({ ok: false, reason: 'foreign-handle' });
    expect(installed).toBe(1);
    const cancelled = make();
    cancelled.session.cancel();
    expect(
      cancelled.control.accept(cancelled.capture.ticket, () => {
        installed++;
      }),
    ).toEqual({ ok: false, reason: 'cancelled' });
    const stale = make();
    setAppLocale('en');
    expect(
      stale.control.accept(stale.capture.ticket, () => {
        installed++;
      }),
    ).toEqual({ ok: false, reason: 'binding-changed' });
    expect(installed).toBe(1);
  });

  it('rechecks cancellation and the source frame after a continuation installer callback', () => {
    const make = () => {
      const base = originalProvider();
      const session = createGuidedSession({ ...base, acquisition: 'prefix-compatible' as const });
      const control = guidedContinuationControl(session)!,
        view = value(session.view());
      return { session, control, capture: value(control.begin(view.state, view.activeGoal!, { method: 'checked' })) };
    };
    const cancelled = make();
    expect(cancelled.control.accept(cancelled.capture.ticket, () => cancelled.session.cancel())).toEqual({
      ok: false,
      reason: 'cancelled',
    });
    const stale = make();
    expect(stale.control.accept(stale.capture.ticket, () => setAppLocale('en'))).toEqual({ ok: false, reason: 'binding-changed' });
  });

  it('keeps APQ presentation and saved mathematical intent unchanged by default', () => {
    const provider = originalProvider(),
      session = createGuidedSession(provider);
    const view = value(session.view());
    expect(guidedContinuationControl(session)).toBeUndefined();
    expect(view.binding.profile).toBe('regular-tetrahedron-area-subdivision-v1');
    expect(view.choices.every((choice) => !('presentation' in choice))).toBe(true);
    const intent = (current: ExplorationView) =>
      current.choices.map(({ kind, action, produces, requires }) => stableKey({ kind, action, produces, requires }));
    expect(intent(view)).toEqual(intent(value(createGuidedSession(provider).view())));
  });
});
