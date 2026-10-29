import { describe, expect, it, vi } from 'vitest';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { extractInference, extractionStats, type InferenceSupportRef } from './inferenceExtraction';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay } from './replay';
import { fixtureAuthority as authority, graphRule, q, R, source, world, X } from './core.testSupport';
import type { PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from './types';

const binding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const limits = { auxiliaries: 3, depth: 3, enumeration: 32 };
const midpoint: PointRecord = { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } };
function extend(snapshot: ProofSnapshot, records: Record<string, PointRecord> = { M: midpoint }) {
  const result = admitConstructionWorld(snapshot, records, limits);
  if (!result.ok) throw Error(result.reason);
  return result.snapshot;
}
function support(workspace: ReturnType<typeof createExtensibleInferenceWorkspace>, fact: number) {
  const proofs = [...extractInference(workspace, [fact], { depth: 8, queueLimit: 64, stats: extractionStats(), spend: () => true })].filter(
    (ref): ref is InferenceSupportRef => !!ref,
  );
  expect(proofs).toHaveLength(1);
  return proofs[0];
}
function setup(extra?: (rule: RuleSpec) => RuleSpec) {
  const original = graphRule(binding, [R], [X]);
  const check = vi.fn((...args: Parameters<RuleSpec['check']>) => original.check(...args));
  const rules = [source(), extra ? extra({ ...original, check }) : { ...original, check }];
  const workspace = createExtensibleInferenceWorkspace(world(), context, rules, authority);
  const seed = workspace.intern({ kind: 'source.admit', source: 'edge' }, [])!;
  const first = workspace.intern(binding, [seed.edge.outputs[0]])!;
  return { workspace, rules, check, seed, first };
}

describe('source-owned incremental checked inference arena', () => {
  it('preserves authentic checked templates and suspended ports when definitions grow in the same session', () => {
    const { workspace, rules, check, first, seed } = setup();
    const original = workspace.snapshot;
    const namespace = workspace.namespace;
    const fact = first.edge.outputs[0];
    const oldSupport = support(workspace, fact);
    const before = workspace.materialize(oldSupport);
    const next = extend(original);
    expect(workspace.extend(next)).toEqual({ ok: true });
    expect(workspace.snapshot).toBe(next);
    expect(workspace.source).toBe(original);
    expect(workspace.namespace).toBe(namespace);
    expect(workspace.edges[first.edge.id]).toBe(first.edge);
    expect(workspace.fact(factKey(X))).toBe(fact);
    expect(workspace.intern(binding, [seed.edge.outputs[0]])).toEqual({ edge: first.edge, added: false });
    expect(check).toHaveBeenCalledTimes(1);
    expect(workspace.extensionStatistics()).toMatchObject({ checked: 2, reused: 1, extensions: 1, retainedTemplates: 2, invalidations: 0 });
    const after = workspace.materialize(oldSupport);
    expect(after.candidate.root.app).not.toBe(before.candidate.root.app);
    expect(Object.values(after.store).every((app) => app.snapshot === next.id)).toBe(true);
    expect(replay(next, after.candidate, after.store, rules, {}, authority, { context }).ok).toBe(true);
    expect(replay(original, after.candidate, after.store, rules, {}, authority, { context }).ok).toBe(false);
    expect(workspace.matches(original, context, rules, authority)).toBe(false);
    expect(workspace.matches(next, context, rules, authority)).toBe(true);
  });

  it.each(['sources', 'reservedNames', 'given-definition', 'auxiliary-definition', 'constructors', 'copied-id'] as const)(
    'closes the session on incompatible %s instead of transporting old checker authority',
    (change) => {
      const { workspace, rules, first } = setup();
      const next = extend(workspace.snapshot);
      expect(workspace.extend(next).ok).toBe(true);
      const root = support(workspace, first.edge.outputs[0]);
      let changed: ProofSnapshot;
      if (change === 'sources')
        changed = freezeSnapshot({
          ...next,
          sources: { ...next.sources, edge: { ...next.sources.edge, origin: { kind: 'template', clause: 'different-premise' } } },
        });
      else if (change === 'reservedNames') changed = freezeSnapshot({ ...next, reservedNames: ['changed-global-data'] });
      else if (change === 'given-definition')
        changed = freezeSnapshot({
          ...next,
          points: { ...next.points, A: { ...next.points.A, preferredName: 'another-source-definition' } },
        });
      else if (change === 'auxiliary-definition')
        changed = freezeSnapshot({
          ...next,
          points: {
            ...next.points,
            M: { origin: 'auxiliary', definition: { kind: 'division', a: 'A', b: 'B', t: q('1/2') } },
          },
        });
      else if (change === 'constructors') changed = freezeSnapshot({ ...next, constructors: { ...next.constructors!, entries: [] } });
      else changed = { ...next, reservedNames: ['forged-source-with-old-id'] };
      expect(workspace.extend(changed).ok).toBe(false);
      expect(workspace.authorized).toBe(false);
      expect(workspace.intern(binding, [0])).toBeNull();
      expect(() => workspace.materialize(root)).toThrow('Invalidated inference source');
      expect(workspace.matches(changed, context, rules, authority)).toBe(false);
      expect(workspace.extensionStatistics().invalidations).toBeGreaterThan(0);
    },
  );

  it.each(['identity', 'point-domain', 'negative-object', 'constructors'] as const)(
    'records an unknown checker dependency on %s even when its conclusion names only existing points',
    (read) => {
      const { workspace } = setup((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          if (read === 'identity') void snapshot.id;
          if (read === 'point-domain') void Object.keys(snapshot.points);
          if (read === 'negative-object') void snapshot.points.M;
          if (read === 'constructors') void snapshot.constructors;
          return rule.check(snapshot, binding, premises);
        },
      }));
      expect(workspace.extend(extend(workspace.snapshot))).toMatchObject({
        ok: false,
        reason: 'A checked inference depends on the changed object domain',
      });
    },
  );

  it('requires the supplied source authority on every extension and rejects copied checker policies', () => {
    const base = world();
    const checked = source();
    const validate = vi.fn((snapshot: ProofSnapshot) => snapshot === base);
    const workspace = createExtensibleInferenceWorkspace(base, context, [checked], { validate });
    expect(workspace.authorized).toBe(true);
    expect(workspace.extend(extend(base))).toMatchObject({ ok: false, reason: 'Unauthenticated source extension' });
    expect(validate).toHaveBeenCalledTimes(2);
    expect(() =>
      createExtensibleInferenceWorkspace(base, context, [checked], authority, undefined, [(...args) => checked.check(...args)]),
    ).toThrow('Extension policy names a foreign rule checker');
  });
});
