/** A controlled theorem registry exercises checked replacement through the real generic session state machine. */
import { describe, expect, it } from 'vitest';
import { application, fixtureAuthority, graphRule, GOAL, q, R, ref, SHARED, source, world, X, Y } from '../claim/core.testSupport';
import {
  continuationInventoryLimits,
  createCheckedFragmentScope,
  type CheckedFragment,
  type CheckedFragmentData,
} from '../claim/checkedFragments';
import { factKey, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT as context } from '../claim/policy';
import { replay, searchLimits } from '../claim/replay';
import type { Application, Claim, EvidenceRef, RuleBinding } from '../claim/types';
import type { ExplorationMacro, ExplorationPrefix, ExplorationProvider, ExplorationWitness } from './model';
import { createGuidedSession } from './session';
import { admittedSchoolProofLimits, admittedSchoolRecoveryLimits } from './limits';
import { expectOk, libraryRequest } from './schoolProofExploration.testSupport';
import { EXPLORATION_LIMITS, type ExplorationLanguage, type ExplorationView } from './types';

interface Language extends ExplorationLanguage {
  readonly profile: 'checked-fragment-session-fixture';
  readonly actions: 'checked-fragment-session-moves';
  readonly goal: { readonly name: string };
  readonly action: { readonly name: string };
}
type ReplacementMode = 'valid' | 'circular' | 'incompatible';
const same = (a: EvidenceRef, b: EvidenceRef) => stableKey(a) === stableKey(b);
const orthogonal: Claim = { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['A', 'B'] };
const areaClaim: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') };
const angleClaim: Claim = {
  kind: 'angle',
  target: { kind: 'rays', at: 'A', first: 'B', second: 'C' },
  value: { cosSquared: q('0'), cosSign: 0 },
};
const goalNames = new Map(
  [
    [R, 'given'],
    [SHARED, 'old prerequisite'],
    [Y, 'later prerequisite'],
    [X, 'height'],
    [orthogonal, 'perpendicular'],
    [areaClaim, 'area'],
    [angleClaim, 'angle'],
    [GOAL, 'root'],
  ].map(([claim, name]) => [factKey(claim as Claim), name as string]),
);
const bindings: Readonly<Record<string, RuleBinding>> = {
  old: { kind: 'length.cosine', at: 'B', first: 'A', second: 'C' },
  later: { kind: 'metric.pythagoras-leg', at: 'D', a: 'A', b: 'B' },
  height: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
  replacement: { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'C', foot: 'A' },
  area: { kind: 'area.base-altitude', triangle: ['A', 'B', 'C'], vertex: 'C', foot: 'A' },
  angle: { kind: 'angle.cosine', at: 'A', a: 'B', b: 'C' },
  root: { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' },
};

function fixture() {
  const snapshot = world(),
    limits = searchLimits();
  const rules = [
    source(),
    graphRule(bindings.old, [R], [SHARED]),
    graphRule(bindings.later, [R], [Y]),
    graphRule(bindings.height, [SHARED], [X, orthogonal]),
    graphRule(bindings.replacement, [Y], [X, orthogonal]),
    graphRule(bindings.area, [X, orthogonal], [areaClaim]),
    graphRule(bindings.angle, [X, orthogonal], [angleClaim]),
    graphRule(bindings.root, [areaClaim, angleClaim, Y], [GOAL]),
  ];
  const scope = createCheckedFragmentScope({
    snapshot,
    context,
    rules,
    authority: fixtureAuthority,
    limits: continuationInventoryLimits(limits, EXPLORATION_LIMITS.history),
  });
  const given = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const old = application(snapshot, bindings.old, [ref(given)], [SHARED]);
  const later = application(snapshot, bindings.later, [ref(given)], [Y]);
  const height = application(snapshot, bindings.height, [ref(old)], [X, orthogonal]);
  const replacement = application(snapshot, bindings.replacement, [ref(later)], [X, orthogonal]);
  const rootApps = (alt: boolean) => {
    const h = alt ? replacement : height;
    const area = application(snapshot, bindings.area, [ref(h), ref(h, 1)], [areaClaim]);
    const angle = application(snapshot, bindings.angle, [ref(h), ref(h, 1)], [angleClaim]);
    const root = application(snapshot, bindings.root, [ref(area), ref(angle), ref(later)], [GOAL]);
    return [given, ...(alt ? [] : [old]), later, h, area, angle, root];
  };
  const select = (apps: readonly Application[], outputs: readonly EvidenceRef[]): CheckedFragmentData => {
    const store = new Map(apps.map((app) => [app.id, app])),
      used = new Set<string>();
    const visit = (id: string) => {
      if (used.has(id)) return;
      used.add(id);
      store.get(id)!.premises.forEach((input) => visit(input.app));
    };
    outputs.forEach((output) => visit(output.app));
    return { snapshot, context, outputs, applications: apps.filter((app) => used.has(app.id)) };
  };
  const checked = (data: CheckedFragmentData): CheckedFragment => {
    const result = scope.check(data);
    if (!result.ok) throw Error(result.error);
    return result.fragment;
  };
  const explain = (name: string) => ({ note: `Checked ${name}.`, premises: [], lines: [name] });
  type Witness = ExplorationWitness<Language> & { readonly apps: readonly Application[]; readonly fragment: CheckedFragment };
  interface Frame {
    readonly forest: CheckedFragment;
    readonly known: ReadonlyMap<string, EvidenceRef>;
    readonly home: Witness;
    readonly active: CheckedFragmentData;
  }
  const frames = new WeakMap<ExplorationPrefix, Frame>();
  const issue = (frame: Frame): ExplorationPrefix => {
    const prefix = Object.freeze({});
    frames.set(prefix, frame);
    return prefix;
  };
  const witnesses: Witness[] = [];
  let mode: ReplacementMode = 'valid';
  let provider: ExplorationProvider<Language>;
  const createWitness = (alt: boolean): Witness => {
    const apps = rootApps(alt),
      root = apps.at(-1)!,
      fragment = checked(select(apps, [ref(root)]));
    const store = new Map(apps.map((app) => [app.id, app]));
    const port = (reference: EvidenceRef) => ({ ref: reference, claim: store.get(reference.app)!.outputs[reference.output] });
    const names = new Map(Object.entries(bindings).map(([name, binding]) => [stableKey(binding), name]));
    const macros: ExplorationMacro<Language>[] = apps
      .filter((app) => app !== given)
      .map((app) => {
        const name = names.get(stableKey(app.binding))!,
          produces = app.outputs.map((_, output) => port(ref(app, output)));
        return {
          semanticKey: name,
          target: goalNames.get(produces[0].ref.fact)!,
          action: { name },
          requires: app.premises.map(port),
          produces,
          applications: [app.id],
          selectedOutput: ref(app),
        };
      });
    const witness: Witness = {
      id: alt ? 'alternate' : 'original',
      apps,
      fragment,
      projection: {
        status: 'projected',
        profile: 'checked-fragment-session-moves',
        world: root.id,
        rootGoal: 'root',
        rootOutput: ref(root),
        valuefreegoals: Object.fromEntries([...goalNames.values()].map((name) => [name, { name }])),
        givens: [R],
        macros,
      },
      explain: (macro) => explain(macro.action.name),
      publish(_requirements, prefix) {
        const data = prefix ? frames.get(prefix)!.active : select(witness.apps, [witness.projection.rootOutput]);
        const candidate = { root: data.outputs[0], applications: data.applications.map((app) => app.id) };
        const result = replay(
          snapshot,
          candidate,
          Object.fromEntries(data.applications.map((app) => [app.id, app])),
          rules,
          limits,
          fixtureAuthority,
          { context, goalPolicy: { id: 'shared-height-root', accept: (_snapshot, proof) => proof.root.fact === factKey(GOAL) } },
        );
        if (!result.ok) throw Error(result.error);
        const steps = result.proof.applications.map((app) => ({
          id: app.id,
          title: app.rule,
          note: 'Checked fixture theorem.',
          lines: [app.rule],
          cues: [],
        }));
        return {
          solution: { method: 'synthetic', question: 'Shared planar altitude', answerTex: '1', steps, cues: [], warnings: [] },
          evidence: {
            kind: 'semantic-proof',
            snapshot,
            proof: result.proof,
            blocks: Object.fromEntries(steps.map((step) => [step.id, [step.id]])),
          },
        };
      },
    };
    return witness;
  };
  const first = createWitness(false),
    alternate = createWitness(true);
  witnesses.push(first, alternate);
  const initial = issue({
    forest: checked(select([given], [ref(given)])),
    known: new Map([[factKey(R), ref(given)]]),
    home: first,
    active: select(first.apps, [first.projection.rootOutput]),
  });
  const preflight = (prefix: ExplorationPrefix, macro: ExplorationMacro<Language>) => {
    const frame = frames.get(prefix);
    if (!frame || macro.action.name !== 'replacement' || !frame.known.has(factKey(X))) return undefined;
    const combined = scope.compose([frame.forest, frame.home.fragment]);
    if (!combined.ok) return undefined;
    const target =
      mode === 'circular'
        ? checked(select(first.apps, [ref(height), ref(height, 1)]))
        : checked(select(alternate.apps, [ref(replacement), ref(replacement, 1)]));
    const mappings = [X, orthogonal].map((claim, output) => ({
      from: frame.known.get(factKey(claim))!,
      to: mode === 'circular' ? ref(height, output) : mode === 'incompatible' ? ref(later) : ref(replacement, output),
    }));
    // An incompatible target must itself be a real checked port, not a fabricated success from the provider.
    const actualTarget = mode === 'incompatible' ? checked(select(alternate.apps, [ref(later)])) : target;
    const result = scope.replace(combined.fragment, actualTarget, mappings);
    return result.ok ? { frame, result } : undefined;
  };
  provider = {
    language: { profile: 'checked-fragment-session-fixture', actions: 'checked-fragment-session-moves' },
    acquisition: 'prefix-compatible',
    input: libraryRequest('cube-line-plane').input,
    locale: 'en',
    limits: EXPLORATION_LIMITS,
    status: 'ready',
    jobs: 0,
    stops: [],
    givens: [R],
    witnesses,
    goalOf: (claim) => {
      const name = goalNames.get(factKey(claim));
      return name ? { name } : undefined;
    },
    goalKey: (goal) => goal.name,
    choiceKey: (macro) => macro.semanticKey,
    factText: (claim) => goalNames.get(factKey(claim))!,
    goalPresentation: (goal) => ({ title: goal.name }),
    actionPresentation: (action) => ({ title: action.name, operation: 'calculate' }),
    advance() {},
    assertCurrent() {
      if (!fixtureAuthority.validate(snapshot)) throw Error('Stale source');
    },
    prefix: {
      initial,
      compatible: (prefix, witness) => frames.get(prefix)?.home === witness,
      ready(prefix, _witness, macro) {
        const frame = frames.get(prefix);
        return !!frame && macro.requires.every((port) => same(frame.known.get(port.ref.fact)!, port.ref));
      },
      extend(prefix, witness, macro) {
        const frame = frames.get(prefix)!;
        if (!provider.prefix.ready(prefix, witness, macro)) return undefined;
        const piece = checked(
            select(
              (witness as Witness).apps,
              macro.produces.map((port) => port.ref),
            ),
          ),
          combined = scope.compose([frame.forest, piece]);
        if (!combined.ok) return undefined;
        const known = new Map(frame.known);
        macro.produces.forEach((port) => known.set(port.ref.fact, port.ref));
        return issue({ forest: combined.fragment, known, home: frame.home, active: frame.active });
      },
      canReplace: (prefix, _witness, macro) => !!preflight(prefix, macro),
      replace(prefix, _witness, macro) {
        const prepared = preflight(prefix, macro);
        if (!prepared) return undefined;
        const { frame, result } = prepared,
          view = scope.inspect(result.fragment),
          store = new Map(view.applications.map((app) => [app.id, app]));
        const known = new Map(
          [...frame.known].map(([fact, original]) => [fact, result.rebindings.find(({ from }) => same(from, original))?.to ?? original]),
        );
        const root = select(view.applications, [alternate.projection.rootOutput]);
        const next = issue({ forest: result.fragment, known, home: alternate, active: root });
        expect(root.applications.some((app) => app.id === replacement.id)).toBe(true);
        return {
          prefix: next,
          witness: alternate,
          claims: [...known.values()].filter((port) => port.fact !== factKey(R)).map((port) => store.get(port.app)!.outputs[port.output]),
          proofClaims: root.applications.flatMap((app) => app.outputs).filter((claim) => factKey(claim) !== factKey(R)),
          explanation: explain('replacement'),
        };
      },
      record(prefix, history) {
        const frame = frames.get(prefix);
        if (!frame) return undefined;
        const root = frame.active,
          apps = new Map(root.applications.map((app) => [app.id, app]));
        const superseded = new Set(history.flatMap((event) => (event.kind === 'replace' ? [event.replaces] : [])));
        const owners = new Map<string, number>(),
          active: number[] = [],
          worksheet: number[] = [];
        for (const [index, event] of history.entries()) {
          if (event.kind === 'choose-method' || superseded.has(index)) continue;
          const move = frame.home.projection.macros.find((macro) => macro.action.name === event.action.name);
          if (!move) {
            worksheet.push(index);
            continue;
          }
          active.push(index);
          move.applications.forEach((id) => owners.set(id, index));
        }
        const dependencies = new Map(active.map((index) => [index, new Set<number>()]));
        const walk = (id: string, consumer: number) => {
          const owner = owners.get(id);
          if (owner !== undefined && owner !== consumer) dependencies.get(consumer)!.add(owner);
          apps.get(id)?.premises.forEach((port) => walk(port.app, consumer));
        };
        for (const [id, owner] of owners) apps.get(id)!.premises.forEach((port) => walk(port.app, owner));
        const pending = new Set(active),
          proofOrder: number[] = [];
        while (pending.size) {
          const next = active.find((index) => pending.has(index) && [...dependencies.get(index)!].every((parent) => !pending.has(parent)));
          if (next === undefined) return undefined;
          pending.delete(next);
          proofOrder.push(next);
        }
        return { proofOrder, worksheet, superseded: [...superseded] };
      },
    },
  };
  return {
    provider,
    setMode: (next: ReplacementMode) => {
      mode = next;
    },
    apps: { old, later, height, replacement },
    rules,
    snapshot,
  };
}

function perform(session: ReturnType<typeof createGuidedSession<Language>>, initial: ExplorationView<Language>, name: string) {
  let view = initial;
  for (let count = 0; count < 12; count++) {
    const target = view.openGoals.find((goal) => goal.quantity.name === name);
    if (!target) return view;
    const focused = expectOk(session.view(view.state, target.ref));
    const chosen = focused.choices[0];
    if (!chosen) throw Error(`No move for ${name}`);
    view = expectOk(session.choose(focused.state, chosen.ref));
    if (chosen.kind === 'perform') return view;
    if (!view.openGoals.some((goal) => goal.quantity.name === name && goal.status === 'ready')) return view;
  }
  throw Error('Controlled session exceeded its move bound');
}
function completed() {
  const f = fixture(),
    session = createGuidedSession(f.provider);
  let view = expectOk(session.view());
  for (const name of ['root', 'area', 'height', 'old prerequisite', 'height', 'area', 'angle', 'later prerequisite', 'root'])
    view = perform(session, view, name);
  expect(view.status).toBe('complete');
  return { ...f, session, view };
}

describe('checked shared-height session replacement', () => {
  it('retains both downstream proofs, keeps unused work and orders a later prerequisite before the replacement', () => {
    const { session, view, apps, rules, snapshot } = completed(),
      before = expectOk(session.complete(view.state));
    const node = view.outline!.nodes.find((node) => node.quantity.name === 'height')!;
    const focused = expectOk(session.view(view.state, node.goal)),
      replacement = focused.choices.find((choice) => choice.kind === 'replace-method')!;
    expect(replacement.action.name).toBe('replacement');
    const changed = expectOk(session.choose(focused.state, replacement.ref)),
      event = changed.history.at(-1)!;
    expect(event.kind).toBe('replace');
    const index = (name: string) => view.history.findIndex((event) => event.kind === 'perform' && event.action.name === name);
    const area = index('area'),
      angle = index('angle'),
      later = index('later'),
      old = index('old'),
      height = index('height'),
      root = index('root'),
      replaced = changed.history.length - 1;
    expect(later).toBeGreaterThan(area);
    expect(later).toBeGreaterThan(angle);
    expect(changed.history.slice(0, -1)).toEqual(view.history);
    expect(changed.worksheet).toEqual([old]);
    expect(changed.superseded).toEqual([height]);
    expect(changed.proven.some((fact) => fact.quantity?.name === 'given')).toBe(false);
    expect(changed.proven.some((fact) => fact.quantity?.name === 'old prerequisite')).toBe(true);
    expect(changed.proofOrder).toEqual([later, replaced, area, angle, root]);
    if (event.kind !== 'replace') return;
    expect(event.retained).toEqual(expect.arrayContaining([area, angle, later, root]));
    for (const name of ['height', 'perpendicular'])
      expect(changed.outline!.nodes.find((node) => node.quantity.name === name)?.step).toBe(replaced);
    const after = expectOk(session.complete(changed.state));
    expect(after.solution.answerTex).toBe(before.solution.answerTex);
    expect(after.evidence.proof.applications.some((app) => app.id === apps.replacement.id)).toBe(true);
    expect(after.evidence.proof.applications.some((app) => app.id === apps.height.id || app.id === apps.old.id)).toBe(false);
    const consumers = after.evidence.proof.applications.filter(
      (app) => app.rule === bindings.area.kind || app.rule === bindings.angle.kind,
    );
    expect(consumers).toHaveLength(2);
    expect(consumers.every((app) => app.premises.every((port) => port.app === apps.replacement.id))).toBe(true);
    const missing = Object.fromEntries(
      after.evidence.proof.applications.filter((app) => app.id !== apps.replacement.id).map((app) => [app.id, app]),
    );
    expect(
      replay(
        snapshot,
        { root: after.evidence.proof.root, applications: after.evidence.proof.applications.map((app) => app.id) },
        missing,
        rules,
        searchLimits(),
        fixtureAuthority,
        { context },
      ).ok,
    ).toBe(false);
  });

  it('refuses circular and incompatible issued replacements without changing the session or checked worksheet', () => {
    const { session, view, setMode } = completed();
    const node = view.outline!.nodes.find((node) => node.quantity.name === 'height')!;
    for (const mode of ['circular', 'incompatible'] as const) {
      const focused = expectOk(session.view(view.state, node.goal)),
        issued = focused.choices.find((choice) => choice.kind === 'replace-method')!;
      setMode(mode);
      expect(session.choose(focused.state, issued.ref).ok).toBe(false);
      const current = expectOk(session.view());
      expect(current.state).toBe(view.state);
      expect(current.history).toEqual(view.history);
      expect(current.proofOrder).toEqual(view.proofOrder);
      expect(current.worksheet).toEqual(view.worksheet);
      setMode('valid');
    }
    expect(expectOk(session.complete(view.state)).evidence.proof.applications.some((app) => app.rule === bindings.height.kind)).toBe(true);
  });
});

it('retains two individually admitted state-allocation passes within the bounded dual-recovery profile', () => {
  const request = libraryRequest('cube-line-plane');
  const ordinary = admittedSchoolProofLimits(request);
  const recovery = admittedSchoolRecoveryLimits(request);
  expect(ordinary.states).toBe(128);
  expect(recovery.states).toBe(255);
  expect(() => admittedSchoolProofLimits({ ...request, options: { limits: { states: recovery.states } } })).toThrow(
    'Invalid exploration limit',
  );
  const session = createGuidedSession({ ...fixture().provider, limits: recovery });
  let current = expectOk(session.view());
  const root = current.state;
  for (let pass = 0; pass < 2; pass++) {
    const before = current.accounting.states;
    for (let step = 0; step < 80; step++) {
      const child = expectOk(session.choose(current.state, current.choices[0].ref));
      current = expectOk(session.backtrack(child.state, root));
    }
    // Each old independent owner needs just its root and eighty allocated states.
    expect(1 + current.accounting.states - before).toBeLessThan(ordinary.states);
  }
  expect(current.accounting.states).toBe(161);
  expect(current.accounting.states).toBeGreaterThan(ordinary.states);
  while (current.accounting.states < recovery.states) {
    const child = expectOk(session.choose(current.state, current.choices[0].ref));
    current = expectOk(session.backtrack(child.state, root));
  }
  expect(session.choose(current.state, current.choices[0].ref)).toEqual({ ok: false, reason: 'capacity' });
  expect(expectOk(session.view()).accounting.states).toBe(recovery.states);
});
