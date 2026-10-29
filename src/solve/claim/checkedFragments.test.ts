import { describe, expect, it } from 'vitest';
import { application, fixtureAuthority, graphRule, q, ref, R, SHARED, source, world, X, Y, GOAL } from './core.testSupport';
import {
  continuationInventoryLimits,
  createCheckedFragmentScope,
  type CheckedFragmentData,
  type CheckedFragmentResult,
} from './checkedFragments';
import {
  lowerCheckedContinuation,
  prepareCheckedContinuation,
  prepareCheckedFragmentWorkspace,
  type PreparedCheckedContinuation,
} from './checkedFragmentWorkspace';
import { applicationId, auxiliaryId, factKey, freezeSnapshot, immutable, stableKey } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay, searchLimits } from './replay';
import { search } from './search';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { freezeConstructorCatalogue as sharedConstructorCatalogue } from './constructorCatalogue';
import type { Application, Claim, EvidenceRef, ProofSnapshot, RuleBinding, RuleRegistry } from './types';

const height: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const alternate: RuleBinding = { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'C', foot: 'A' };
const area: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const angle: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const final: RuleBinding = { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' };
const data = (snapshot: ProofSnapshot, applications: readonly Application[], outputs: readonly EvidenceRef[]): CheckedFragmentData => ({
  snapshot,
  context,
  applications,
  outputs,
});
const unwrap = (result: CheckedFragmentResult) => {
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw Error(result.error);
  return result.fragment;
};
function fixture() {
  const snapshot = world(),
    given = immutable(application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R])),
    first = immutable(application(snapshot, height, [ref(given)], [X, Y])),
    second = immutable(application(snapshot, alternate, [ref(given)], [X, Y])),
    areaApp = immutable(application(snapshot, area, [ref(first), ref(first)], [SHARED])),
    angleApp = immutable(application(snapshot, angle, [ref(first, 1)], [GOAL]));
  const rules = [
    source(),
    graphRule(height, [R], [X, Y]),
    graphRule(alternate, [R], [X, Y]),
    graphRule(area, [X, X], [SHARED]),
    graphRule(angle, [Y], [GOAL]),
  ];
  const scope = createCheckedFragmentScope({ snapshot, rules, authority: fixtureAuthority, context });
  return { snapshot, given, first, second, areaApp, angleApp, rules, scope };
}

describe('checked theorem fragments', () => {
  it('combines different completed pieces with one shared support and preserves ordered boundary roles', () => {
    const { scope, snapshot, given, first, areaApp, angleApp, rules } = fixture();
    const left = unwrap(scope.check(data(snapshot, [given, first, areaApp], [ref(areaApp)])));
    const right = unwrap(scope.check(data(snapshot, [given, first, angleApp], [ref(angleApp)])));
    const combined = unwrap(scope.compose([left, right])),
      view = scope.inspect(combined);
    expect(view.applications).toHaveLength(4);
    expect(view.outputs.map(({ ref }) => ref.fact)).toEqual([factKey(SHARED), factKey(GOAL)]);
    expect(view.applications.find((app) => app.id === first.id)?.outputs).toEqual([X, Y]);
    const region = scope.region(combined, [areaApp.id, angleApp.id]);
    expect(region.inputs.map(({ consumer, role, port }) => [consumer, role, port.ref.output])).toEqual([
      [areaApp.id, 0, 0],
      [areaApp.id, 1, 0],
      [angleApp.id, 0, 1],
    ]);
    expect(region.outputs).toHaveLength(2);
    const foreign = createCheckedFragmentScope({ snapshot, rules: fixture().rules, authority: fixtureAuthority, context });
    expect(() => foreign.inspect(combined)).toThrow('Foreign checked fragment');
    expect(foreign.check(scope.transfer(combined)).ok).toBe(true);
    const { id: _id, ...sourceData } = snapshot,
      definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      point = auxiliaryId(definition);
    const extended = freezeSnapshot({ ...sourceData, points: { ...snapshot.points, [point]: { origin: 'auxiliary', definition } } });
    const receiver = createCheckedFragmentScope({ snapshot: extended, context, rules, authority: fixtureAuthority });
    const imported = receiver.check(data(snapshot, [given, first], [ref(first)]));
    const rebased = receiver.inspect(unwrap(imported)).applications.find((app) => app.rule === height.kind)!;
    expect(rebased.id).not.toBe(first.id);
    expect(imported.ok && imported.rebindings).toContainEqual({ from: ref(first, 1), to: ref(rebased, 1) });
  });

  it('replaces a shared derivation and rebuilds both downstream consumers while retaining unaffected records', () => {
    const { scope, snapshot, given, first, second, areaApp, angleApp, rules } = fixture();
    const original = unwrap(
      scope.check({
        ...data(snapshot, [given, first, areaApp, angleApp], [ref(areaApp), ref(angleApp)]),
        required: [ref(areaApp), ref(angleApp)],
      }),
    );
    const replacement = unwrap(scope.check(data(snapshot, [given, second], [ref(second), ref(second, 1)])));
    const replaced = unwrap(
      scope.replace(original, replacement, [
        { from: ref(first), to: ref(second) },
        { from: ref(first, 1), to: ref(second, 1) },
      ]),
    );
    const view = scope.inspect(replaced),
      apps = view.applications;
    expect(apps).toHaveLength(4);
    expect(view.required).toEqual(view.outputs);
    expect(apps.find((app) => app.id === given.id)).toBe(given);
    expect(apps.some((app) => app.id === first.id)).toBe(false);
    const consumers = apps.filter((app) => app.rule === area.kind || app.rule === angle.kind);
    expect(consumers).toHaveLength(2);
    expect(consumers.every((app) => app.premises.every((port) => port.app === second.id))).toBe(true);
    for (const output of view.outputs) {
      const visited = new Set<string>(),
        store = Object.fromEntries(apps.map((app) => [app.id, app]));
      const visit = (id: string) => {
        if (visited.has(id)) return;
        visited.add(id);
        for (const parent of store[id].premises) visit(parent.app);
      };
      visit(output.ref.app);
      expect(replay(snapshot, { root: output.ref, applications: [...visited] }, store, rules, {}, fixtureAuthority, { context }).ok).toBe(
        true,
      );
    }
    const circular = scope.replace(original, original, [{ from: ref(first), to: ref(first) }]);
    expect(circular).toMatchObject({ ok: false, kind: 'invalid', error: 'Replacement is not an exposed output' });
    const exposed = unwrap(scope.check(data(snapshot, [given, first], [ref(first)])));
    expect(scope.replace(exposed, exposed, [{ from: ref(first), to: ref(first) }])).toMatchObject({
      ok: false,
      error: 'Circular fragment replacement',
    });
    expect(scope.inspect(original).applications).toHaveLength(4);
    const siblings = unwrap(scope.check(data(snapshot, [given, first, second], [ref(first), ref(second)])));
    expect(
      scope.replace(siblings, siblings, [
        { from: ref(first), to: ref(second) },
        { from: ref(second), to: ref(first) },
      ]),
    ).toMatchObject({ ok: false, error: 'Circular fragment replacement' });
  });

  it('recomputes affected bundles from equivalent oriented premises while preserving repeated roles and ordered cooutputs', () => {
    const snapshot = world(),
      given = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const reversed: Claim = { kind: 'length-sq', segment: ['C', 'A'], value: q('1') },
      reversedShared: Claim = { kind: 'length-sq', segment: ['C', 'B'], value: q('2') };
    const first = application(snapshot, height, [ref(given)], [X]),
      second = application(snapshot, alternate, [ref(given)], [reversed]);
    const descendant = application(snapshot, area, [ref(first), ref(first)], [SHARED, GOAL]);
    const changing = {
      ...graphRule(area, [X, X], [SHARED, GOAL]),
      check(_snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
        if (binding.kind !== area.kind || premises.length !== 2 || premises.some((claim) => factKey(claim) !== factKey(X))) return null;
        return {
          outputs: [premises[0].kind === 'length-sq' && premises[0].segment[0] === 'C' ? reversedShared : SHARED, GOAL],
          introduces: [],
        };
      },
    };
    const registry = [source(), graphRule(height, [R], [X]), graphRule(alternate, [R], [reversed]), changing];
    const scope = createCheckedFragmentScope({ snapshot, context, rules: registry, authority: fixtureAuthority });
    const old = unwrap(scope.check(data(snapshot, [given, first, descendant], [ref(descendant)])));
    const replacement = unwrap(scope.check(data(snapshot, [given, second], [ref(second)])));
    const result = scope.replace(old, replacement, [{ from: ref(first), to: ref(second) }]);
    const changed = scope.inspect(unwrap(result)).applications.find((app) => app.rule === area.kind)!;
    expect(changed.premises).toEqual([ref(second), ref(second)]);
    expect(changed.outputs).toEqual([reversedShared, GOAL]);
    const rejecting = createCheckedFragmentScope({
      snapshot,
      context,
      rules: registry.map((rule) =>
        rule === changing
          ? {
              ...changing,
              check(...args: Parameters<typeof changing.check>) {
                const checked = changing.check(...args);
                return checked && args[2][0].kind === 'length-sq' && args[2][0].segment[0] === 'C'
                  ? { ...checked, outputs: [...checked.outputs].reverse() }
                  : checked;
              },
            }
          : rule,
      ),
      authority: fixtureAuthority,
    });
    const original = unwrap(rejecting.check(data(snapshot, [given, first, descendant], [ref(descendant)])));
    const alternativeRoot = unwrap(rejecting.check(data(snapshot, [given, second], [ref(second)])));
    expect(rejecting.replace(original, alternativeRoot, [{ from: ref(first), to: ref(second) }])).toMatchObject({ ok: false });
  });

  it('authenticates and reconstructs a bounded union of distinct construction namespaces', () => {
    const base = world(),
      { id: _id, ...sourceData } = base;
    const mDefinition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      nDefinition = { kind: 'midpoint' as const, a: 'A', b: 'C' };
    const m = auxiliaryId(mDefinition),
      n = auxiliaryId(nDefinition);
    const leftSnapshot = freezeSnapshot({
      ...sourceData,
      points: { ...base.points, [m]: { origin: 'auxiliary', definition: mDefinition } },
    });
    const rightSnapshot = freezeSnapshot({
      ...sourceData,
      points: { ...base.points, [n]: { origin: 'auxiliary', definition: nDefinition } },
    });
    const division = (point: string, b: string): Claim => ({ kind: 'division', point, a: 'A', b, t: q('1/2') });
    const left = application(leftSnapshot, { kind: 'construction.midpoint', point: m, a: 'A', b: 'B' }, [], [division(m, 'B')], [m]);
    const right = application(rightSnapshot, { kind: 'construction.midpoint', point: n, a: 'A', b: 'C' }, [], [division(n, 'C')], [n]);
    const scope = createCheckedFragmentScope({ snapshot: base, context, rules: [constructionMidpoint], authority: fixtureAuthority });
    const first = scope.check(data(leftSnapshot, [left], [ref(left)])),
      second = scope.check(data(rightSnapshot, [right], [ref(right)]));
    const mergedResult = scope.compose([unwrap(first), unwrap(second)]),
      merged = scope.inspect(unwrap(mergedResult));
    expect(Object.keys(merged.snapshot.points)).toEqual(expect.arrayContaining([m, n]));
    expect(merged.snapshot.id).not.toBe(leftSnapshot.id);
    expect(merged.snapshot.id).not.toBe(rightSnapshot.id);
    expect(merged.constructions.map(({ point }) => point)).toEqual([m, n]);
    expect(merged.applications.every((app) => app.snapshot === merged.snapshot.id)).toBe(true);
    expect(mergedResult.ok && mergedResult.rebindings.every(({ from, to }) => from.fact === to.fact && from.app !== to.app)).toBe(true);
    const imported = prepareCheckedFragmentWorkspace(
      createInferenceWorkspace(base, context, [constructionMidpoint], fixtureAuthority),
      [data(leftSnapshot, [left], [ref(left)]), data(rightSnapshot, [right], [ref(right)])],
      fixtureAuthority,
      searchLimits(),
    );
    expect(imported.ok, imported.ok ? '' : imported.error).toBe(true);
    if (!imported.ok) return;
    expect(imported.snapshot.id).toBe(merged.snapshot.id);
    expect(imported.rebindings.find(({ from }) => from.app === left.id)?.to.app).toBe(merged.outputs[0].ref.app);
    const changed = freezeSnapshot({ ...sourceData, points: { ...base.points, [m]: { origin: 'auxiliary', definition: nDefinition } } });
    expect(scope.check(data(changed, [left], [ref(left)])).ok).toBe(false);
    const tight = createCheckedFragmentScope({
      snapshot: base,
      context,
      rules: [constructionMidpoint],
      authority: fixtureAuthority,
      limits: { auxiliaries: 1 },
    });
    const a = unwrap(tight.check(data(leftSnapshot, [left], [ref(left)]))),
      b = unwrap(tight.check(data(rightSnapshot, [right], [ref(right)])));
    expect(tight.compose([a, b])).toMatchObject({ ok: false, kind: 'inconclusive', error: 'Auxiliary point budget' });
    const catalogue = freezeConstructorCatalogue(base, {}, []);
    expect(catalogue.ok).toBe(true);
    if (!catalogue.ok) return;
    const catalogueBase = freezeSnapshot({ ...sourceData, constructors: catalogue.catalogue });
    const leftCatalogue = freezeSnapshot({
      ...sourceData,
      points: leftSnapshot.points,
      constructors: { ...catalogue.catalogue, entries: [m] },
    });
    const rightCatalogue = freezeSnapshot({
      ...sourceData,
      points: rightSnapshot.points,
      constructors: { ...catalogue.catalogue, entries: [n] },
    });
    const withCatalogue = createCheckedFragmentScope({
      snapshot: catalogueBase,
      context,
      rules: [constructionMidpoint],
      authority: fixtureAuthority,
    });
    const leftBuilt = application(leftCatalogue, left.binding, [], left.outputs, [m]),
      rightBuilt = application(rightCatalogue, right.binding, [], right.outputs, [n]);
    const cataloguedUnion = unwrap(
      withCatalogue.checkMany([data(leftCatalogue, [leftBuilt], [ref(leftBuilt)]), data(rightCatalogue, [rightBuilt], [ref(rightBuilt)])]),
    );
    expect(withCatalogue.inspect(cataloguedUnion).snapshot.constructors?.entries).toEqual([m, n].sort());
    const conflicting = freezeSnapshot({
      ...sourceData,
      points: leftSnapshot.points,
      constructors: { ...catalogue.catalogue, entries: [m], limits: { ...catalogue.catalogue.limits, depth: 9 } },
    });
    expect(withCatalogue.check(data(conflicting, [leftBuilt], [ref(leftBuilt)]))).toMatchObject({
      ok: false,
      error: 'Incompatible fragment source',
    });
  });

  it('rejects stale authority, context, revision, full cooutput ancestry conflicts and conflicting ownership', () => {
    const { scope, snapshot, given, first, rules } = fixture();
    const original = data(snapshot, [given, first], [ref(first)]);
    expect(scope.check({ ...original, context: { ...context, method: 'volume' } })).toMatchObject({
      ok: false,
      error: 'Incompatible fragment context',
    });
    const { id: _id, ...sourceData } = snapshot;
    const wrongSource = freezeSnapshot({ ...sourceData, sources: {} });
    expect(scope.check({ ...original, snapshot: wrongSource })).toMatchObject({ ok: false, error: 'Incompatible fragment source' });
    const { id: _appId, ...payload } = first;
    const changed = { ...payload, revision: 2 as 1 };
    const wrongRevision = { ...changed, id: applicationId(changed) };
    expect(scope.check(data(snapshot, [given, wrongRevision], [ref(wrongRevision)]))).toMatchObject({
      ok: false,
      error: 'Unknown or mismatched rule',
    });
    expect(scope.check(data(snapshot, [given, { ...first, outputs: [X] }], [ref(first)]))).toMatchObject({ ok: false });
    const descendant = application(snapshot, area, [ref(first)], [Y]);
    const conflictScope = createCheckedFragmentScope({
      snapshot,
      rules: [rules[0], rules[1], graphRule(area, [X], [Y])],
      authority: fixtureAuthority,
      context,
    });
    expect(conflictScope.check(data(snapshot, [given, first, descendant], [ref(descendant)])).ok).toBe(true);
    const mDefinition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      m = auxiliaryId(mDefinition);
    const withM = freezeSnapshot({ ...sourceData, points: { ...snapshot.points, [m]: { origin: 'auxiliary', definition: mDefinition } } });
    const division: Claim = { kind: 'division', point: m, a: 'A', b: 'B', t: q('1/2') },
      binding: RuleBinding = { kind: 'construction.midpoint', point: m, a: 'A', b: 'B' };
    const constructor = { ...graphRule(binding, [], [division]), check: () => ({ outputs: [division], introduces: [m] }) };
    const direct = application(withM, binding, [], [division], [m]),
      other = application(withM, binding, [ref(application(withM, given.binding, [], [R]))], [division], [m]);
    const sourceApp = application(withM, given.binding, [], [R]);
    const owners = createCheckedFragmentScope({ snapshot: withM, rules: [source(), constructor], context, authority: fixtureAuthority });
    const a = unwrap(owners.check(data(withM, [direct], [ref(direct)]))),
      b = unwrap(owners.check(data(withM, [sourceApp, other], [ref(other)])));
    expect(owners.compose([a, b])).toMatchObject({ ok: false, error: 'Conflicting construction ownership' });
  });

  it('imports concrete supports atomically and continues from their actual producers without source promotion', () => {
    const { snapshot, given, first, second, angleApp, rules } = fixture();
    const closedHeight = { ...rules[1], *propose() {} };
    const goalRule = graphRule(final, [X, Y], [SHARED]);
    const registry: RuleRegistry = [source(), closedHeight, { ...rules[2], *propose() {} }, { ...rules[4], *propose() {} }, goalRule];
    const workspace = createInferenceWorkspace(snapshot, context, registry, fixtureAuthority),
      before = workspace.statistics();
    const piece = { ...data(snapshot, [given, first], [ref(first), ref(first, 1)]), required: [ref(first), ref(first, 1)] };
    const failed = prepareCheckedFragmentWorkspace(workspace, [piece], fixtureAuthority, searchLimits({ applications: 1 }));
    expect(failed).toMatchObject({ ok: false, kind: 'inconclusive' });
    expect(workspace.statistics()).toEqual(before);
    const result = search({
      snapshot,
      context,
      rules: registry,
      workspace,
      authority: fixtureAuthority,
      continuation: [piece],
      goal: (claim) => factKey(claim) === factKey(SHARED),
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.proof.applications.find((app) => app.rule === final.kind)?.premises).toEqual([ref(first), ref(first, 1)]);
    expect(result.proof.applications.filter((app) => app.rule === 'source.admit')).toHaveLength(1);
    expect(Object.keys(result.proof.points)).toHaveLength(4);
    expect(workspace.statistics()).toEqual(before);
    expect(replay(snapshot, result.candidate, result.store, registry, {}, fixtureAuthority, { context }).ok).toBe(true);
    expect(stableKey(snapshot.sources)).toBe(stableKey(world().sources));

    const inherited = prepareCheckedFragmentWorkspace(
      workspace,
      [data(snapshot, [given, second], [ref(second), ref(second, 1)])],
      fixtureAuthority,
      searchLimits(),
    );
    expect(inherited.ok, inherited.ok ? '' : inherited.error).toBe(true);
    if (!inherited.ok) return;
    const prior = inherited.workspace.materialize(inherited.workspace.witness(inherited.workspace.fact(factKey(X))!)!);
    expect(prior.candidate.root).toEqual(ref(second));
    const preferred = prepareCheckedFragmentWorkspace(inherited.workspace, [piece], fixtureAuthority, searchLimits());
    expect(preferred.ok, preferred.ok ? '' : preferred.error).toBe(true);
    if (!preferred.ok) return;
    expect(preferred.workspace.materialize(preferred.workspace.witness(preferred.workspace.fact(factKey(X))!)!).candidate.root).toEqual(
      ref(first),
    );
    expect(inherited.workspace.materialize(inherited.workspace.witness(inherited.workspace.fact(factKey(X))!)!).candidate.root).toEqual(
      ref(second),
    );
    expect(preferred.workspace.producers(preferred.workspace.fact(factKey(X))!)).toHaveLength(2);
    const continued = search({
      snapshot,
      context,
      rules: registry,
      workspace: inherited.workspace,
      authority: fixtureAuthority,
      continuation: [piece],
      goal: (claim) => factKey(claim) === factKey(SHARED),
      limits: { alternatives: 1 },
    });
    expect(continued.status).toBe('proved');
    if (continued.status !== 'proved') return;
    expect(continued.proof.applications.find((app) => app.rule === final.kind)?.premises).toEqual([ref(first), ref(first, 1)]);
    const worksheet = {
      ...data(snapshot, [given, first, angleApp], [ref(first), ref(first, 1), ref(angleApp)]),
      required: [ref(first), ref(first, 1)],
    };
    const active = search({
      snapshot,
      context,
      rules: registry,
      workspace,
      authority: fixtureAuthority,
      continuation: [worksheet],
      goal: (claim) => factKey(claim) === factKey(SHARED),
    });
    expect(active.status).toBe('proved');
    if (active.status === 'proved') expect(active.proof.applications.some((app) => app.id === angleApp.id)).toBe(false);
    expect(
      prepareCheckedContinuation({ snapshot, context, rules: registry, authority: fixtureAuthority }, [
        { ...piece, required: [ref(angleApp)] },
      ]),
    ).toMatchObject({ ok: false, error: 'Required fragment port is not exposed' });
    const singleInputRule = graphRule(final, [X], [SHARED]),
      singleInputRegistry = [source(), closedHeight, singleInputRule];
    const unusedCooutput = search({
      snapshot,
      context,
      rules: singleInputRegistry,
      workspace: createInferenceWorkspace(snapshot, context, singleInputRegistry, fixtureAuthority),
      authority: fixtureAuthority,
      continuation: [piece],
      goal: (claim) => factKey(claim) === factKey(SHARED),
    });
    expect(unusedCooutput.status).toBe('not-found');
  });

  it('bounds preparation before repeated replay and authenticates immutable prepared continuations at lowering', () => {
    const { snapshot, given, first, rules } = fixture(),
      piece = data(snapshot, [given, first], [ref(first)]);
    let checks = 0;
    const countedRules = rules.map((rule) => ({
      ...rule,
      check(...args: Parameters<typeof rule.check>) {
        checks++;
        return rule.check(...args);
      },
    }));
    const oversized = createCheckedFragmentScope({
      snapshot,
      context,
      rules: countedRules,
      authority: fixtureAuthority,
      limits: { applications: 3 },
    });
    expect(oversized.checkMany([piece, piece])).toMatchObject({ ok: false, kind: 'inconclusive', stats: { operations: 0 } });
    expect(checks).toBe(0);
    const measured = createCheckedFragmentScope({ snapshot, context, rules, authority: fixtureAuthority }).check(piece);
    expect(measured.ok).toBe(true);
    const replayOperations = measured.stats.operations - 1;
    const tight = createCheckedFragmentScope({ snapshot, context, rules, authority: fixtureAuthority, limits: { replayOperations } }).check(
      piece,
    );
    expect(tight).toMatchObject({ ok: false, kind: 'inconclusive' });
    expect(tight.stats.operations).toBeLessThanOrEqual(replayOperations + 1);
    const prepared = prepareCheckedContinuation({ snapshot, context, rules, authority: fixtureAuthority }, [piece]);
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    const workspace = createInferenceWorkspace(snapshot, context, rules, fixtureAuthority),
      before = workspace.statistics();
    expect(lowerCheckedContinuation(workspace, {} as PreparedCheckedContinuation, fixtureAuthority, searchLimits())).toMatchObject({
      ok: false,
      error: 'Foreign prepared continuation',
    });
    expect(lowerCheckedContinuation(workspace, prepared.continuation, { ...fixtureAuthority }, searchLimits())).toMatchObject({
      ok: false,
      error: 'Incompatible prepared continuation authority',
    });
    const changedRules = rules.map((rule) => ({ ...rule, check: rule.check.bind(null) }));
    const other = createInferenceWorkspace(snapshot, context, changedRules, fixtureAuthority);
    expect(lowerCheckedContinuation(other, prepared.continuation, fixtureAuthority, searchLimits())).toMatchObject({
      ok: false,
      error: 'Incompatible prepared continuation registry',
    });
    expect(lowerCheckedContinuation(workspace, prepared.continuation, fixtureAuthority, searchLimits({ depth: 1 }))).toMatchObject({
      ok: false,
      kind: 'inconclusive',
    });
    expect(lowerCheckedContinuation(workspace, prepared.continuation, fixtureAuthority, searchLimits()).ok).toBe(true);
    expect(workspace.statistics()).toEqual(before);
  });

  it('keeps a four-constructor worksheet while a replacement root uses three under its unchanged plan allowance', () => {
    expect(freezeConstructorCatalogue).toBe(sharedConstructorCatalogue);
    const base = world(),
      { id: _id, ...sourceData } = base;
    const definitions = [
      ['A', 'B'],
      ['A', 'C'],
      ['A', 'D'],
      ['B', 'C'],
    ].map(([a, b]) => ({ kind: 'midpoint' as const, a, b }));
    const auxiliaries = Object.fromEntries(
      definitions.map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }]),
    );
    const catalogue = freezeConstructorCatalogue(base, auxiliaries, []);
    if (!catalogue.ok) throw Error(catalogue.reason);
    const snapshot = freezeSnapshot({ ...sourceData, points: { ...base.points, ...auxiliaries }, constructors: catalogue.catalogue });
    const constructors = definitions.map((definition) => {
      const point = auxiliaryId(definition),
        binding = { ...definition, kind: 'construction.midpoint' as const, point };
      const checked = constructionMidpoint.check(snapshot, binding, []);
      if (!checked) throw Error('Original midpoint constructor refused');
      return application(snapshot, binding, [], checked.outputs, checked.introduces);
    });
    const divisions = constructors.map((app) => app.outputs[0]);
    const oldRoot = application(
      snapshot,
      height,
      constructors.map((app) => ref(app)),
      [GOAL],
    );
    const newRoot = application(
      snapshot,
      angle,
      constructors.slice(0, 3).map((app) => ref(app)),
      [GOAL],
    );
    const rules = [constructionMidpoint, graphRule(height, divisions, [GOAL]), graphRule(angle, divisions.slice(0, 3), [GOAL])];
    const ordinary = searchLimits({ auxiliaries: 3 }),
      inventory = continuationInventoryLimits(ordinary, 8);
    const scope = createCheckedFragmentScope({ snapshot, context, rules, authority: fixtureAuthority, limits: inventory });
    const old = unwrap(
      scope.check({ ...data(snapshot, [...constructors, oldRoot], [ref(oldRoot), ref(constructors[3])]), required: [ref(oldRoot)] }),
    );
    const alternateRoot = unwrap(scope.check(data(snapshot, [...constructors.slice(0, 3), newRoot], [ref(newRoot)])));
    const changed = unwrap(scope.replace(old, alternateRoot, [{ from: ref(oldRoot), to: ref(newRoot) }]));
    const worksheet = scope.transfer(changed);
    expect(scope.inspect(changed).constructions).toHaveLength(4);
    expect(worksheet.outputs).toContainEqual(ref(constructors[3]));
    expect(worksheet.required).toEqual([ref(newRoot)]);
    const rootScope = createCheckedFragmentScope({ snapshot, context, rules, authority: fixtureAuthority, limits: ordinary });
    expect(rootScope.check(data(snapshot, [...constructors.slice(0, 3), newRoot], [ref(newRoot)])).ok).toBe(true);
    expect(rootScope.check(data(snapshot, [...constructors, oldRoot], [ref(oldRoot)]))).toMatchObject({
      ok: false,
      error: 'Auxiliary point budget',
    });
    const workspace = createInferenceWorkspace(snapshot, context, rules, fixtureAuthority);
    const imported = prepareCheckedFragmentWorkspace(workspace, [worksheet], fixtureAuthority, ordinary);
    expect(imported.ok, imported.ok ? '' : imported.error).toBe(true);
    const completed = search({
      snapshot,
      context,
      rules,
      workspace,
      authority: fixtureAuthority,
      continuation: [worksheet],
      limits: ordinary,
      goal: (claim) => factKey(claim) === factKey(GOAL),
    });
    expect(completed.status).toBe('proved');
    if (completed.status !== 'proved') return;
    expect(completed.proof.applications.flatMap((app) => app.introduces)).toHaveLength(3);
    expect(completed.proof.applications.some((app) => app.id === constructors[3].id)).toBe(false);
    expect(replay(snapshot, completed.candidate, completed.store, rules, ordinary, fixtureAuthority, { context }).ok).toBe(true);
    const oldStore = Object.fromEntries([...constructors, oldRoot].map((app) => [app.id, app]));
    expect(
      replay(snapshot, { root: ref(oldRoot), applications: Object.keys(oldStore) }, oldStore, rules, ordinary, fixtureAuthority, {
        context,
      }),
    ).toMatchObject({ ok: false, error: 'Auxiliary point budget' });
  });
});

it('checks, composes and reimports full repeated cooutputs through the common ordinary acyclic boundary', () => {
  const snapshot = world();
  const given = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const first = application(snapshot, height, [ref(given)], [X, Y]);
  const last = application(snapshot, area, [ref(first)], [Y, GOAL]);
  const rules = [source(), graphRule(height, [R], [X, Y]), graphRule(area, [X], [Y, GOAL])];
  const original = data(snapshot, [given, first, last], [ref(last, 1)]);
  const configuration: Parameters<typeof createCheckedFragmentScope>[0] = { snapshot, context, rules, authority: fixtureAuthority };
  const ordinary = createCheckedFragmentScope(configuration);
  Object.assign(configuration, { proofLanguage: 'acyclic-program-v1' });
  expect(ordinary.check(original).ok).toBe(true);
  const acyclic = createCheckedFragmentScope({
    snapshot,
    context,
    rules,
    authority: fixtureAuthority,
    proofLanguage: 'acyclic-program-v1',
  });
  const fragment = unwrap(acyclic.check(original));
  const inspected = acyclic.inspect(fragment);
  expect(inspected.applications.find((app) => app.rule === area.kind)?.outputs).toEqual([Y, GOAL]);
  expect(inspected.applications.find((app) => app.rule === area.kind)?.premises).toEqual([ref(first)]);
  const repeated = unwrap(acyclic.compose([fragment, fragment]));
  expect(acyclic.inspect(repeated).applications).toHaveLength(3);
  const transferred = structuredClone(acyclic.transfer(repeated));
  expect(acyclic.check(transferred).ok).toBe(true);
  expect(ordinary.check(transferred).ok).toBe(true);
  expect(acyclic.check({ ...transferred, outputs: [{ ...transferred.outputs[0], output: 0 }] })).toMatchObject({ ok: false });
  const corrupt = { ...last, premises: [ref(last)] };
  expect(acyclic.check(data(snapshot, [given, first, corrupt], [ref(corrupt, 1)]))).toMatchObject({ ok: false });
});
