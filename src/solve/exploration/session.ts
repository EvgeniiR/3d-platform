/** Immutable goal commitments and checked forward steps over a retained compatible witness pool. */
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Claim } from '../claim/types';
import type { ExplorationMacro, ExplorationPrefix, ExplorationProvider, ExplorationWitness } from './model';
import {
  EXPLORATION_VERSION,
  type ExplorationLanguage,
  type ExplorationBinding,
  type ExplorationCapabilities,
  type ExplorationChoice,
  type ExplorationCompletion,
  type ExplorationFact,
  type ExplorationGoal,
  type ExplorationHandle,
  type ExplorationHistoryEvent,
  type ExplorationKnown,
  type ExplorationNextChoice,
  type ExplorationOpenGoal,
  type ExplorationOutline,
  type ExplorationOutlineNode,
  type ExplorationPresentation,
  type ExplorationResult,
  type ExplorationState,
  type ExplorationView,
  type ExplorationWorld,
  type SolutionExploration,
} from './types';

declare const queryTicketBrand: unique symbol;
interface ExplorationContinuationTicket {
  readonly [queryTicketBrand]: true;
}
/** Worker-private continuation delivery. Neither tickets nor prefix tokens are serialized. */
export interface ExplorationContinuationTarget<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly prefix: ExplorationPrefix;
  readonly goal: L['goal'];
  /** Unperformed choices constrain discovery; descriptions and keys confer no proof authority. */
  readonly commitments: readonly { readonly goal: L['goal']; readonly choiceKey: string }[];
  readonly query: Readonly<object>;
  readonly revision: number;
}
export interface ExplorationContinuationControl<L extends ExplorationLanguage = ExplorationLanguage> {
  /**
   * What a search for proofs compatible with the active state must stay compatible with: its prefix and unperformed
   * choices. Not a teacher command: it spends no operation of the session's budget.
   */
  target(state: ExplorationState): ExplorationResult<Pick<ExplorationContinuationTarget<L>, 'prefix' | 'commitments'>>;
  /**
   * Runs `install` for `state` only while it is still the active one; whatever a search found for any other state is
   * stale. Installing adds witnesses and nothing else: the handles already issued stay valid, so a tap on a choice
   * already shown is never refused because a search finished meanwhile.
   */
  install(
    state: ExplorationState,
    install: (target: Pick<ExplorationContinuationTarget<L>, 'prefix' | 'commitments'>) => void,
  ): ExplorationResult<ExplorationView<L>>;
  begin(
    state: ExplorationState,
    goal: ExplorationGoal,
    query: Readonly<object>,
  ): ExplorationResult<ExplorationContinuationTarget<L> & { readonly ticket: ExplorationContinuationTicket }>;
  /** The installer validates its receipt against the captured query before adding any witness. */
  accept(
    ticket: ExplorationContinuationTicket,
    install: (target: ExplorationContinuationTarget<L>) => void,
  ): ExplorationResult<ExplorationView<L>>;
}
const continuationControls = new WeakMap<object, object>();
export function guidedContinuationControl<L extends ExplorationLanguage>(
  session: SolutionExploration<L>,
): ExplorationContinuationControl<L> | undefined {
  return continuationControls.get(session) as ExplorationContinuationControl<L> | undefined;
}

let nextSession = 0;
interface StateData<L extends ExplorationLanguage> {
  readonly ref: ExplorationState;
  readonly parent?: StateData<L>;
  readonly commitments: ReadonlyMap<string, string>;
  readonly performed: ReadonlyMap<string, Claim>;
  /** The requirements each committed method stated when it was chosen: a proved goal keeps its subtree after its macro leaves the pool. */
  readonly requirements: ReadonlyMap<string, readonly L['goal'][]>;
  /** For each proved goal, the index in `history` of the step that produced it; one step may prove several goals. */
  readonly proofs: ReadonlyMap<string, number>;
  readonly prefix: ExplorationPrefix;
  readonly history: readonly ExplorationHistoryEvent<L>[];
  readonly world: ExplorationWorld;
}
interface ChoiceData<L extends ExplorationLanguage> {
  readonly state: StateData<L>;
  readonly revision: number;
  readonly kind: ExplorationNextChoice<L>['kind'];
  readonly macro: ExplorationMacro<L>;
}

/** Private construction: callers only obtain sessions through an original-source provider admission. */
export function createGuidedSession<L extends ExplorationLanguage = ExplorationLanguage>(
  provider: ExplorationProvider<L>,
): SolutionExploration<L> {
  const CAPABILITIES: ExplorationCapabilities<L> = immutable({
    coverage: 'retained-verified-continuations',
    optimality: 'not-claimed',
    actions: provider.language.actions,
    supportedMethods: ['synthetic'],
    construction: 'unsupported',
    arbitraryTheorem: 'unsupported',
    generativeContinuation: 'unsupported',
    persistence: 'unsupported',
  });

  const sessionId = `exploration-${++nextSession}`;
  const binding: ExplorationBinding<L> = immutable({
    version: EXPLORATION_VERSION,
    session: sessionId,
    epoch: 1,
    profile: provider.language.profile,
    method: 'synthetic',
    locale: provider.locale,
  });
  let serial = 0,
    revision = 0,
    operations = 0,
    cancelled = false,
    invalid = false,
    running = false;
  const issue = <Kind extends ExplorationHandle<'state'>['kind'] | 'goal' | 'choice' | 'fact' | 'world'>(kind: Kind) =>
    immutable({ kind, id: `${sessionId}:${++serial}` }) as ExplorationHandle<Kind>;
  const states = new WeakMap<ExplorationState, StateData<L>>();
  const choices = new WeakMap<ExplorationChoice, ChoiceData<L>>();
  const goalRefs = new Map<string, ExplorationGoal>();
  const goalKeys = new WeakMap<ExplorationGoal, string>();
  const factRefs = new Map<string, ExplorationFact>();
  const wayIds = new Map<string, string>();
  const wayOf = (goal: string, choiceKey: string): string => {
    const key = stableKey([goal, choiceKey]);
    let id = wayIds.get(key);
    if (!id) {
      id = `${sessionId}:way:${wayIds.size + 1}`;
      wayIds.set(key, id);
    }
    return id;
  };
  const worldRefs = new Map<string, ExplorationWorld>();
  let stateCount = 1;
  const worldFor = (witnesses: readonly ExplorationWitness<L>[]): ExplorationWorld => {
    const key = stableKey([...new Set(witnesses.map((w) => w.projection.world))].sort());
    let ref = worldRefs.get(key);
    if (!ref) {
      ref = issue('world');
      worldRefs.set(key, ref);
    }
    return ref;
  };
  const root: StateData<L> = Object.freeze({
    ref: issue('state'),
    commitments: new Map(),
    performed: new Map(),
    requirements: new Map(),
    proofs: new Map(),
    prefix: provider.prefix.initial,
    history: [],
    world: worldFor([]),
  });
  states.set(root.ref, root);
  let active = root;
  const fail = <T>(reason: Extract<ExplorationResult<T>, { ok: false }>['reason']): ExplorationResult<T> => ({ ok: false, reason });
  const guard = () => {
    if (running) return 'unsupported-operation' as const;
    if (cancelled) return 'cancelled' as const;
    if (invalid) return 'binding-changed' as const;
    try {
      provider.assertCurrent();
    } catch {
      invalid = true;
      return 'binding-changed' as const;
    }
    if (operations >= provider.limits.operations) return 'capacity' as const;
    operations++;
    return undefined;
  };
  const pool = (state: StateData<L>) =>
    provider.witnesses.filter(
      (w) =>
        [...state.commitments].every(
          ([goal, key]) =>
            (provider.acquisition === 'prefix-compatible' && goalKnown(state, goal)) ||
            w.projection.macros.some((macro) => macro.target === goal && provider.choiceKey(macro) === key),
        ) && provider.prefix.compatible(state.prefix, w),
    );
  const givens = () => new Map(provider.givens.map((claim) => [factKey(claim), claim]));
  const known = (state: StateData<L>, claim: Claim) => state.performed.has(factKey(claim)) || givens().has(factKey(claim));
  const knownFor = (state: StateData<L>) => (claim: Claim) => known(state, claim);
  /** The claims a requirement or consequence is shown through on this path: points still to be built are built first. */
  const stated = (state: StateData<L>, claim: Claim, produced?: ExplorationMacro<L>): readonly Claim[] =>
    provider.stated
      ? provider.stated(claim, {
          known: knownFor(state),
          ...(produced ? { produced } : {}),
          offered: (shown) => {
            const goal = provider.goalOf(shown);
            return !!goal && pool(state).some((w) => w.projection.valuefreegoals[provider.goalKey(goal)] !== undefined);
          },
        })
      : [claim];
  const goalRef = (key: string): ExplorationGoal => {
    let ref = goalRefs.get(key);
    if (!ref) {
      ref = issue('goal');
      goalRefs.set(key, ref);
      goalKeys.set(ref, key);
    }
    return ref;
  };
  const macrosAt = (state: StateData<L>, goal: string) => {
    const result = new Map<string, ExplorationMacro<L>>();
    // The earliest witness of a choice stays its macro, so a pool that grows never changes what is already offered.
    for (const witness of pool(state))
      for (const macro of witness.projection.macros) {
        const key = provider.choiceKey(macro);
        if (macro.target === goal && !result.has(key)) result.set(key, macro);
      }
    return [...result.values()];
  };
  const committedMacro = (state: StateData<L>, goal: string) =>
    macrosAt(state, goal).find((m) => provider.choiceKey(m) === state.commitments.get(goal));
  const quantity = (state: StateData<L>, key: string) =>
    pool(state)
      .map((w) => w.projection.valuefreegoals[key])
      .find(Boolean)!;
  const goalKnown = (state: StateData<L>, key: string) =>
    [...state.performed.values(), ...provider.givens].some((claim) => {
      const q = provider.goalOf(claim);
      return q && provider.goalKey(q) === key;
    });
  const open = (state: StateData<L>): string[] => {
    const rootGoal = pool(state)[0]?.projection.rootGoal;
    const result = new Set<string>();
    const visit = (key: string) => {
      if (result.has(key) || goalKnown(state, key)) return;
      result.add(key);
      const macro = committedMacro(state, key);
      for (const port of macro?.requires ?? [])
        for (const shown of stated(state, port.claim)) {
          const q = provider.goalOf(shown);
          if (q && !known(state, shown)) visit(provider.goalKey(q));
        }
    };
    if (rootGoal) visit(rootGoal);
    return [...result];
  };
  const ready = (state: StateData<L>, macro: ExplorationMacro<L>) => {
    const witness = pool(state).find((entry) => entry.projection.macros.includes(macro));
    return (
      !!witness &&
      macro.requires.every((port) => known(state, port.claim)) &&
      (macro.sourceRequires ?? []).every((source) => givens().has(factKey(source.claim))) &&
      provider.prefix.ready(state.prefix, witness, macro)
    );
  };
  const explained = (claim: Claim, origin: ExplorationKnown<L>['origin']): ExplorationKnown<L> => {
    const key = factKey(claim);
    let ref = factRefs.get(key);
    if (!ref) {
      ref = issue('fact');
      factRefs.set(key, ref);
    }
    const q = provider.goalOf(claim),
      tex = provider.factText(claim);
    return Object.freeze({ ref, origin, ...(q ? { quantity: immutable(q) } : {}), tex });
  };
  /** The distinct goals the ports are shown as on this path. */
  const descriptions = (state: StateData<L>, ports: readonly { readonly claim: Claim }[], produced?: ExplorationMacro<L>) => {
    const goals = new Map<string, L['goal']>();
    for (const port of ports)
      for (const shown of stated(state, port.claim, produced)) {
        const goal = provider.goalOf(shown);
        if (goal && !goals.has(provider.goalKey(goal))) goals.set(provider.goalKey(goal), goal);
      }
    return [...goals.values()];
  };
  const requirementsOf = (state: StateData<L>, macro: ExplorationMacro<L>) =>
    descriptions(state, [...macro.requires, ...(macro.sourceRequires ?? [])]);
  /**
   * The presentation of every method choice at a goal on this path. Choices that would read alike are told apart by what
   * each of them uses, so a goal never offers two choices with one title.
   */
  const presentationsAt = (state: StateData<L>, goal: string): Map<string, ExplorationPresentation> => {
    const result = new Map<string, ExplorationPresentation>();
    if (!provider.actionPresentation) return result;
    // A committed method keeps the title it was chosen under, though it is now alone at its goal.
    const committed = committedMacro(state, goal),
      chosen =
        committed &&
        state.history.find((event) => event.kind === 'choose-method' && provider.goalKey(event.target) === goal)?.presentation;
    if (committed && chosen) return result.set(provider.choiceKey(committed), chosen);
    const known = knownFor(state);
    const macros = macrosAt(state, goal);
    const titles = new Map<string, ExplorationMacro<L>[]>();
    for (const macro of macros) {
      const presentation = provider.actionPresentation(macro.action, known);
      result.set(provider.choiceKey(macro), presentation);
      titles.set(presentation.title, [...(titles.get(presentation.title) ?? []), macro]);
    }
    if (!provider.distinguish) return result;
    for (const group of titles.values()) {
      if (group.length < 2) continue;
      const qualified = provider.distinguish(
        group.map((macro) => ({
          action: macro.action,
          presentation: result.get(provider.choiceKey(macro))!,
          requires: provider.goalPresentation ? requirementsOf(state, macro).map((entry) => provider.goalPresentation!(entry, known)) : [],
        })),
        known,
      );
      group.forEach((macro, index) => result.set(provider.choiceKey(macro), qualified[index]));
    }
    return result;
  };
  /** The goal tree of the path: open goals through their committed method, proved goals through the requirements they stated. */
  const outlineOf = (
    state: StateData<L>,
    presentations: (goal: string) => Map<string, ExplorationPresentation>,
  ): ExplorationOutline<L> | undefined => {
    const rootGoal = pool(state)[0]?.projection.rootGoal;
    if (!rootGoal) return undefined;
    const known = knownFor(state),
      given = new Set(provider.givens.flatMap((claim) => [provider.goalOf(claim)].flatMap((q) => (q ? [provider.goalKey(q)] : [])))),
      nodes: ExplorationOutlineNode<L>[] = [],
      seen = new Set<string>();
    const chosenAt = (key: string) =>
      state.history.findIndex((event) => event.kind === 'choose-method' && provider.goalKey(event.target) === key);
    const visit = (key: string, goal: L['goal']) => {
      if (seen.has(key)) return;
      seen.add(key);
      const macro = committedMacro(state, key),
        proved = goalKnown(state, key) && !given.has(key),
        chosen = chosenAt(key),
        performed = proved ? (state.proofs.get(key) ?? -1) : -1,
        choose = chosen === -1 ? undefined : state.history[chosen],
        required = goalKnown(state, key)
          ? proved
            ? (state.requirements.get(key) ?? [])
            : []
          : macro
            ? descriptions(state, [...macro.requires, ...(macro.sourceRequires ?? [])])
            : [];
      const method = proved
        ? performed === -1
          ? undefined
          : state.history[performed].presentation
        : macro
          ? presentations(key).get(provider.choiceKey(macro))
          : undefined;
      const status: ExplorationOutlineNode<L>['status'] = goalKnown(state, key)
        ? proved
          ? 'proved'
          : 'given'
        : !macro
          ? 'choose-method'
          : ready(state, macro)
            ? 'ready'
            : 'waiting-premises';
      nodes.push(
        immutable({
          goal: goalRef(key),
          quantity: goal,
          ...(provider.goalPresentation ? { presentation: provider.goalPresentation(goal, known) } : {}),
          status,
          ...(method ? { method } : {}),
          children: required.map((entry) => goalRef(provider.goalKey(entry))),
          ...(status === 'choose-method' ? { ways: macrosAt(state, key).length } : {}),
          ...(choose ? { chosenFrom: chosen === 0 ? root.ref : state.history[chosen - 1].state } : {}),
          ...(choose?.kind === 'choose-method' && choose.offered !== undefined ? { offered: choose.offered } : {}),
          ...(performed === -1 ? {} : { step: performed }),
        }),
      );
      for (const entry of required) visit(provider.goalKey(entry), entry);
    };
    visit(rootGoal, quantity(state, rootGoal));
    return immutable({ root: goalRef(rootGoal), nodes });
  };
  const render = (state: StateData<L>, focus?: ExplorationGoal): ExplorationResult<ExplorationView<L>> => {
    const available = open(state);
    if (focus && (!goalKeys.has(focus) || !available.includes(goalKeys.get(focus)!))) return fail('foreign-handle');
    const known = knownFor(state);
    const atGoal = new Map<string, Map<string, ExplorationPresentation>>();
    const presentations = (goal: string) => {
      let at = atGoal.get(goal);
      if (!at) atGoal.set(goal, (at = presentationsAt(state, goal)));
      return at;
    };
    const openGoals: ExplorationOpenGoal<L>[] = available.map((key) => {
      const macro = committedMacro(state, key);
      const committed = macro && presentations(key).get(provider.choiceKey(macro));
      return {
        ref: goalRef(key),
        quantity: quantity(state, key),
        ...(provider.goalPresentation ? { presentation: immutable(provider.goalPresentation(quantity(state, key), known)) } : {}),
        status: !macro ? 'choose-method' : ready(state, macro) ? 'ready' : 'waiting-premises',
        ...(macro ? { committed: macro.action } : {}),
        ...(committed ? { committedPresentation: immutable(committed) } : {}),
      };
    });
    const selected = focus
      ? available.find((key) => goalRef(key) === focus)
      : (available.find((key) => {
          const macro = committedMacro(state, key);
          return macro && ready(state, macro);
        }) ??
        available.find((key) => !state.commitments.has(key)) ??
        available[0]);
    const next: ExplorationNextChoice<L>[] = [];
    if (selected && state === active && provider.status !== 'pending' && !cancelled && !invalid) {
      const committed = committedMacro(state, selected);
      const candidates = committed ? (ready(state, committed) ? [committed] : []) : macrosAt(state, selected);
      for (const macro of candidates.slice(0, provider.limits.choices)) {
        const ref = issue('choice'),
          kind = committed ? ('perform' as const) : ('choose-method' as const);
        choices.set(ref, { state, revision, kind, macro });
        const presentation = presentations(selected).get(provider.choiceKey(macro));
        const produces = descriptions(state, macro.produces, macro),
          requires = requirementsOf(state, macro);
        next.push(
          Object.freeze({
            ref,
            targetGoal: goalRef(selected),
            kind,
            action: macro.action,
            ...(presentation ? { presentation: immutable(presentation) } : {}),
            produces: immutable(produces),
            requires: immutable(requires),
            way: wayOf(selected, provider.choiceKey(macro)),
            requiresKnown: Object.freeze(requires.map((goal) => goalKnown(state, provider.goalKey(goal)))),
            ...(provider.goalPresentation
              ? {
                  producesPresentation: immutable(produces.map((goal) => provider.goalPresentation!(goal, known))),
                  requiresPresentation: immutable(requires.map((goal) => provider.goalPresentation!(goal, known))),
                }
              : {}),
          }),
        );
      }
    }
    const outline = outlineOf(state, presentations);
    const rootGoal = pool(state)[0]?.projection.rootGoal;
    const status = cancelled
      ? 'cancelled'
      : provider.status === 'pending'
        ? 'pending'
        : rootGoal && goalKnown(state, rootGoal)
          ? 'complete'
          : pool(state).length
            ? 'ready'
            : 'inconclusive';
    return {
      ok: true,
      value: Object.freeze({
        binding,
        revision,
        state: state.ref,
        status,
        capabilities: CAPABILITIES,
        world: state === root ? worldFor(pool(state)) : state.world,
        points: immutable(provider.input.scene!.points.map((p) => ({ id: p.id, name: p.name }))),
        givens: Object.freeze(provider.givens.map((claim) => explained(claim, 'given')).filter((fact) => fact.tex)),
        proven: Object.freeze([...state.performed.values()].map((claim) => explained(claim, 'performed'))),
        openGoals: immutable(openGoals),
        ...(selected ? { activeGoal: goalRef(selected) } : {}),
        history: state.history,
        ...(outline ? { outline } : {}),
        choices: Object.freeze(next),
        continuation: immutable<ExplorationView<L>['continuation']>({
          status: provider.status === 'pending' ? 'pending' : pool(state).length ? 'verified' : 'inconclusive',
          witnesses: pool(state).length,
          stops: provider.stops,
        }),
        accounting: immutable({ jobs: provider.jobs, states: stateCount, operations, limits: provider.limits }),
      }),
    };
  };
  const transition = (
    state: StateData<L>,
    macro: ExplorationMacro<L>,
    kind: ExplorationNextChoice<L>['kind'],
    automatic: boolean,
  ): StateData<L> | undefined => {
    const key = provider.choiceKey(macro),
      survivors = pool(state).filter((w) => w.projection.macros.some((m) => provider.choiceKey(m) === key));
    if (!survivors.length) return undefined;
    const commitments = new Map(state.commitments),
      performed = new Map(state.performed),
      requirements = new Map(state.requirements),
      proofs = new Map(state.proofs);
    let prefix = state.prefix;
    let explanation: Extract<ExplorationHistoryEvent<L>, { kind: 'perform' }>['explanation'] | undefined;
    if (kind === 'choose-method') {
      commitments.set(macro.target, key);
      requirements.set(macro.target, descriptions(state, [...macro.requires, ...(macro.sourceRequires ?? [])]));
    } else {
      if (commitments.get(macro.target) !== key || !ready(state, macro)) return undefined;
      const witness = survivors.find((entry) => entry.projection.macros.includes(macro));
      if (!witness) return undefined;
      running = true;
      try {
        const nextPrefix = provider.prefix.extend(state.prefix, witness, macro);
        if (!nextPrefix || !provider.prefix.compatible(nextPrefix, witness)) return undefined;
        explanation = witness.explain(macro, new Set([...givens().keys(), ...state.performed.keys()]));
        prefix = nextPrefix;
        provider.assertCurrent();
        if (cancelled) return undefined;
      } catch {
        invalid = true;
        return undefined;
      } finally {
        running = false;
      }
      for (const port of macro.produces) {
        const q = provider.goalOf(port.claim),
          other = q && commitments.get(provider.goalKey(q));
        if (
          other &&
          !survivors.every((w) =>
            w.projection.macros.some(
              (m) =>
                m.target === provider.goalKey(q!) &&
                provider.choiceKey(m) === other &&
                m.produces.some((p) => factKey(p.claim) === factKey(port.claim)),
            ),
          )
        )
          return undefined;
        performed.set(factKey(port.claim), port.claim);
        if (q) proofs.set(provider.goalKey(q), state.history.length);
      }
    }
    const ref = issue('state');
    const shown = presentationsAt(state, macro.target).get(key);
    const event: ExplorationHistoryEvent<L> = Object.freeze({
      state: ref,
      target: quantity(state, macro.target),
      action: macro.action,
      ...(shown ? { presentation: immutable(shown) } : {}),
      ...(provider.goalPresentation
        ? { targetPresentation: immutable(provider.goalPresentation(quantity(state, macro.target), knownFor(state))) }
        : {}),
      automatic,
      ...(kind === 'perform' ? { kind, explanation: explanation! } : { kind, offered: macrosAt(state, macro.target).length }),
    });
    const child: StateData<L> = Object.freeze({
      ref,
      parent: state,
      commitments,
      performed,
      requirements,
      proofs,
      prefix,
      world: worldFor(survivors),
      history: Object.freeze([...state.history, event]),
    });
    states.set(ref, child);
    stateCount++;
    active = child;
    revision++;
    return child;
  };
  const session = Object.freeze<SolutionExploration<L>>({
    binding,
    root: root.ref,
    advance(supply = 1) {
      const error = guard();
      if (error) return fail(error);
      if (!Number.isSafeInteger(supply) || supply < 0 || supply > 4) return fail('capacity');
      if (active !== root && provider.acquisition === 'root-only') return fail('inactive-state');
      running = true;
      try {
        for (let i = 0; i < supply && provider.status === 'pending'; i++) {
          provider.advance();
          if (cancelled) return fail('cancelled');
          provider.assertCurrent();
        }
        provider.assertCurrent();
        revision++;
        return render(active);
      } catch {
        invalid = true;
        return fail('binding-changed');
      } finally {
        running = false;
      }
    },
    view(state = active.ref, goal) {
      const error = guard();
      if (error) return fail(error);
      const data = states.get(state);
      return data ? render(data, goal) : fail('foreign-handle');
    },
    choose(state, choice) {
      const error = guard();
      if (error) return fail(error);
      const data = states.get(state),
        selected = choices.get(choice);
      if (!data || !selected) return fail('foreign-handle');
      if (data !== active) return fail('inactive-state');
      if (selected.state !== data || selected.revision !== revision) return fail('stale-choice');
      if (provider.status === 'pending') return fail('pending');
      if (stateCount >= provider.limits.states || data.history.length >= provider.limits.history) return fail('capacity');
      if (!open(data).includes(selected.macro.target)) return fail('stale-choice');
      if (selected.kind === 'perform' && !ready(data, selected.macro)) return fail('missing-premises');
      const child = transition(data, selected.macro, selected.kind, false);
      return child ? render(child) : fail(cancelled ? 'cancelled' : invalid ? 'binding-changed' : 'no-continuation');
    },
    backtrack(state, ancestor) {
      const error = guard();
      if (error) return fail(error);
      const data = states.get(state),
        target = states.get(ancestor);
      if (!data || !target) return fail('foreign-handle');
      if (data !== active) return fail('inactive-state');
      let at: StateData<L> | undefined = data;
      while (at && at !== target) at = at.parent;
      if (!at) return fail('not-an-ancestor');
      active = target;
      revision++;
      return render(active);
    },
    complete(state): ExplorationResult<ExplorationCompletion<L>> {
      const error = guard();
      if (error) return fail(error);
      const data = states.get(state);
      if (!data) return fail('foreign-handle');
      if (data !== active) return fail('inactive-state');
      if (provider.status === 'pending') return fail('pending');
      const witness = pool(data)[0];
      if (!witness) return fail('no-continuation');
      // Reserve the whole bounded auto-fill before publishing or changing the active prefix.
      const remaining = witness.projection.macros.filter((m) => !goalKnown(data, m.target));
      if (stateCount + 2 * remaining.length > provider.limits.states) return fail('capacity');
      // Each unknown target performs once; an existing compatible commitment needs no new choose event.
      const targets = new Set(remaining.map((macro) => macro.target)),
        historyEvents = targets.size + [...targets].filter((target) => !data.commitments.has(target)).length;
      if (data.history.length + historyEvents > provider.limits.history) return fail('capacity');
      const requirements = new Map(witness.projection.macros.map((m) => [m.target, m.semanticKey]));
      let publication: ReturnType<ExplorationWitness<L>['publish']>;
      running = true;
      try {
        publication = witness.publish(requirements);
        provider.assertCurrent();
        if (cancelled) return fail('cancelled');
      } catch {
        invalid = true;
        return fail('binding-changed');
      } finally {
        running = false;
      }
      const before = data.history.length;
      let current = data;
      const abort = (reason: 'cancelled' | 'binding-changed' | 'no-continuation'): ExplorationResult<ExplorationCompletion<L>> => {
        if (active !== data) {
          active = data;
          revision++;
        }
        // Allocated states still consume the session budget; the unpublished suffix is never returned.
        return fail(reason);
      };
      for (let i = 0; i <= 2 * witness.projection.macros.length; i++) {
        const openGoals = open(current);
        if (!openGoals.length) break;
        const perform = openGoals
          .map((goal) =>
            witness.projection.macros.find((macro) => macro.target === goal && provider.choiceKey(macro) === current.commitments.get(goal)),
          )
          .find((macro) => macro && ready(current, macro));
        const select = openGoals.find((goal) => !current.commitments.has(goal));
        const macro = perform ?? witness.projection.macros.find((macro) => macro.target === select);
        if (!macro) return abort('no-continuation');
        const next = transition(current, macro, perform ? 'perform' : 'choose-method', true);
        if (!next) return abort(cancelled ? 'cancelled' : invalid ? 'binding-changed' : 'no-continuation');
        current = next;
      }
      if (
        !goalKnown(current, witness.projection.rootGoal) ||
        !provider.prefix.compatible(current.prefix, witness) ||
        ![...current.commitments].every(
          ([goal, key]) =>
            (provider.acquisition === 'prefix-compatible' && goalKnown(current, goal)) ||
            witness.projection.macros.some((macro) => macro.target === goal && provider.choiceKey(macro) === key),
        )
      )
        return abort('no-continuation');
      return {
        ok: true,
        value: Object.freeze({ binding, state: current.ref, ...publication, automatic: Object.freeze(current.history.slice(before)) }),
      };
    },
    cancel() {
      cancelled = true;
      revision++;
    },
  });
  if (provider.acquisition === 'prefix-compatible') {
    const tickets = new WeakMap<
      ExplorationContinuationTicket,
      { readonly state: StateData<L>; readonly revision: number; readonly goal: string; readonly target: ExplorationContinuationTarget<L> }
    >();
    const quiet = () => {
      if (running) return 'unsupported-operation' as const;
      if (cancelled) return 'cancelled' as const;
      if (invalid) return 'binding-changed' as const;
      try {
        provider.assertCurrent();
      } catch {
        invalid = true;
        return 'binding-changed' as const;
      }
      return undefined;
    };
    const commitmentsOf = (data: StateData<L>) =>
      immutable(
        [...data.commitments].flatMap(([target, choiceKey]) => {
          if (goalKnown(data, target)) return [];
          // A retained method remains intent even when its old witness is no longer compatible.
          const event = data.history.find((entry) => entry.kind === 'choose-method' && provider.goalKey(entry.target) === target);
          if (!event) throw Error('A committed goal has no original choice history');
          return [{ goal: event.target, choiceKey }];
        }),
      );
    continuationControls.set(
      session,
      Object.freeze<ExplorationContinuationControl<L>>({
        target(state) {
          const error = quiet();
          if (error) return fail(error);
          const data = states.get(state);
          if (!data) return fail('foreign-handle');
          if (data !== active) return fail('inactive-state');
          try {
            return { ok: true, value: Object.freeze({ prefix: data.prefix, commitments: commitmentsOf(data) }) };
          } catch {
            invalid = true;
            return fail('binding-changed');
          }
        },
        install(state, install) {
          const error = quiet();
          if (error) return fail(error);
          const data = states.get(state);
          if (!data) return fail('foreign-handle');
          if (data !== active) return fail('stale-choice');
          running = true;
          try {
            install(Object.freeze({ prefix: data.prefix, commitments: commitmentsOf(data) }));
            provider.assertCurrent();
            if (cancelled) return fail('cancelled');
            return render(active);
          } catch {
            invalid = true;
            return fail('binding-changed');
          } finally {
            running = false;
          }
        },
        begin(state, goal, query) {
          const error = guard();
          if (error) return fail(error);
          const data = states.get(state),
            key = goalKeys.get(goal);
          if (!data || !key) return fail('foreign-handle');
          if (data !== active) return fail('inactive-state');
          if (!open(data).includes(key)) return fail('stale-choice');
          running = true;
          try {
            const captured = immutable(query),
              goal = immutable(quantity(data, key)),
              commitments = immutable(
                [...data.commitments].flatMap(([target, choiceKey]) => {
                  if (goalKnown(data, target)) return [];
                  // A retained method remains intent even when its old witness is no longer compatible.
                  const event = data.history.find((entry) => entry.kind === 'choose-method' && provider.goalKey(entry.target) === target);
                  if (!event) throw Error('A committed goal has no original choice history');
                  return [{ goal: event.target, choiceKey }];
                }),
              );
            provider.assertCurrent();
            if (cancelled) return fail('cancelled');
            const ticket = Object.freeze({}) as ExplorationContinuationTicket;
            const target = Object.freeze({ prefix: data.prefix, goal, commitments, query: captured, revision });
            tickets.set(ticket, { state: data, revision, goal: key, target });
            return {
              ok: true,
              value: Object.freeze({ ticket, ...target }),
            };
          } catch {
            invalid = true;
            return fail('binding-changed');
          } finally {
            running = false;
          }
        },
        accept(ticket, install) {
          const error = guard();
          if (error) return fail(error);
          const captured = tickets.get(ticket);
          if (!captured) return fail('foreign-handle');
          tickets.delete(ticket);
          if (captured.state !== active || captured.revision !== revision || !open(active).includes(captured.goal))
            return fail('stale-choice');
          running = true;
          try {
            install(captured.target);
            provider.assertCurrent();
            if (cancelled) return fail('cancelled');
            revision++;
            return render(active);
          } catch {
            invalid = true;
            return fail('binding-changed');
          } finally {
            running = false;
          }
        },
      }),
    );
  }
  return session;
}
