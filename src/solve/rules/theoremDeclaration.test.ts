import { describe, expect, it } from 'vitest';
import { fixtureAuthority, world } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { extractInference, extractionStats, type InferenceSupportRef } from '../claim/inferenceExtraction';
import { obligationDependencies } from '../claim/objectDependencies';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Claim, ClaimPattern, RuleRegistry, RuleSpec } from '../claim/types';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { bindingOutputs } from '../planning/theoremInference';
import { constructionTranslation, incidenceTranslation } from './translation';

const context = proofContext({ chapter: 'parallelism', method: 'synthetic', allowBeyondSyllabus: false });
const definition = { kind: 'translation' as const, origin: 'C', from: 'A', to: 'B' },
  translated = auxiliaryId(definition),
  root: ClaimPattern = { kind: 'in-plane', point: translated, plane: 'base' };
const seed: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  *propose() {},
  check(snapshot, binding, premises) {
    return binding.kind === 'source.admit' && !premises.length && snapshot.sources[binding.source]
      ? { outputs: [snapshot.sources[binding.source].claim], introduces: [] }
      : null;
  },
};
function setup(registry: RuleRegistry) {
  const base = world();
  const snapshot = ordinaryConstructorFrame(
    freezeSnapshot({
      ...base,
      sources: Object.fromEntries(
        ['A', 'B', 'C'].map((point) => [
          point,
          {
            claim: { kind: 'in-plane', point, plane: 'base' } as Claim,
            origin: { kind: 'template' as const, clause: 'plane-membership' },
          },
        ]),
      ),
    }),
  )!;
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, fixtureAuthority);
  const search = createIncrementalSearch({
    workspace,
    authority: fixtureAuthority,
    context,
    registry,
    roots: [{ kind: 'in-plane', point: 'A', plane: 'base' }, root],
    *discover() {},
  });
  return { workspace, search };
}
function drain(search: ReturnType<typeof createIncrementalSearch>) {
  while (search.diagnostics().state === 'running') search.resume(64);
}

describe('original theorem declaration packages', () => {
  it('exposes an existing non-angle construction chain from the package alone after its consumer exhausts', () => {
    const registry = [seed, constructionTranslation, incidenceTranslation];
    const { workspace, search } = setup(registry);
    drain(search);
    expect(search.diagnostics().state).toBe('closed');
    expect(search.roots()).toHaveLength(1);
    const checkedBefore = workspace.edges[0];
    const admitted = admitConstructionWorld(
      workspace.snapshot,
      {
        [translated]: { origin: 'auxiliary', definition, preferredName: 'T' },
      },
      workspace.snapshot.constructors!.limits,
    );
    if (!admitted.ok) throw Error(admitted.reason);
    expect(search.admitSnapshot(admitted.snapshot).ok).toBe(true);
    drain(search);
    expect(search.roots()).toHaveLength(2);
    expect(workspace.edges[0]).toBe(checkedBefore);
    const fact = workspace.fact(factKey(root as Claim))!;
    const support = [
      ...extractInference(workspace, [fact], {
        depth: 8,
        queueLimit: 64,
        stats: extractionStats(),
        spend: () => true,
      }),
    ].find((support): support is InferenceSupportRef => !!support)!;
    expect(support).toBeDefined();
    const materialized = workspace.materialize(support);
    expect(replay(workspace.snapshot, materialized.candidate, materialized.store, registry, {}, fixtureAuthority, { context }).ok).toBe(
      true,
    );
    expect(Object.values(materialized.store).map((app) => app.rule)).toContain('construction.translation');
    expect(Object.values(materialized.store).map((app) => app.rule)).toContain('incidence.translation');
    const withoutConstructor = registry.filter((rule) => rule.id !== 'construction.translation');
    expect(
      replay(workspace.snapshot, materialized.candidate, materialized.store, withoutConstructor, {}, fixtureAuthority, { context }).ok,
    ).toBe(false);
    expect(
      bindingOutputs({ kind: 'incidence.translation', point: translated, origin: 'C', from: 'A', to: 'B', plane: 'base' }, registry),
    ).toEqual([root]);
  });

  it('uses typed hidden binding witnesses and keeps an undeclared dependency footprint explicitly unknown', () => {
    const { workspace } = setup([seed, constructionTranslation, incidenceTranslation]);
    const row = {
      binding: { kind: 'incidence.translation' as const, point: translated, origin: 'C', from: 'A', to: 'B', plane: 'base' },
      premises: [],
      conditions: [],
    };
    expect(obligationDependencies(workspace.snapshot, row, [incidenceTranslation])).toEqual({
      points: [translated, 'C', 'A', 'B'],
      planes: ['base'],
      complete: true,
    });
    expect(obligationDependencies(workspace.snapshot, row, [{ ...incidenceTranslation, theorem: undefined }]).complete).toBe(false);
    expect(bindingOutputs(row.binding, [seed])).toBeUndefined();
  });

  it.each(['construction.translation', 'incidence.translation'] as const)(
    'cannot replace the original %s checker with declaration metadata',
    (removed) => {
      const registry = [seed, constructionTranslation, incidenceTranslation].map((rule) =>
        rule.id === removed ? { ...rule, check: () => null } : rule,
      );
      const { workspace, search } = setup(registry);
      drain(search);
      const admitted = admitConstructionWorld(
        workspace.snapshot,
        { [translated]: { origin: 'auxiliary', definition, preferredName: 'T' } },
        workspace.snapshot.constructors!.limits,
      );
      if (!admitted.ok) throw Error(admitted.reason);
      expect(search.admitSnapshot(admitted.snapshot).ok).toBe(true);
      drain(search);
      expect(workspace.fact(factKey(root as Claim))).toBeUndefined();
      expect(search.roots()).toHaveLength(1);
    },
  );
});
