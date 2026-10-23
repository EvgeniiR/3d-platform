import { describe, expect, it } from 'vitest';
import { immutable } from './identity';
import { createFiniteCompetitionSession } from './finiteCompetitionSession';
import { sessionFixture } from './finiteCompetitionSession.testSupport';
import {
  createFinitePlanCatalogue,
  finiteCatalogueData,
  finiteMetadataEnvelope,
  finiteMetadataInventory,
  FINITE_CATALOGUE_LIMITS,
} from './finitePlanCatalogue';

describe('bounded factorized catalogue metadata', () => {
  it('retains the strict single-graph field bound while admitting bounded declared units with one byte ledger', () => {
    const inventory = {
      status: 'ready',
      original: { question: 'same-source' },
      plans: Array.from({ length: 200 }, (_, id) => ({ id, demands: Array.from({ length: 400 }, () => 0) })),
    };
    expect(() => finiteMetadataEnvelope(inventory)).toThrow('field envelope');
    const admission = finiteMetadataInventory(inventory, 'plans');
    expect(admission.units).toBe(200);
    expect(admission.fields).toBeGreaterThan(FINITE_CATALOGUE_LIMITS.fields);
    expect(admission.borrowedBytes).toBeLessThan(FINITE_CATALOGUE_LIMITS.borrowedBytes);
    expect(admission.unitFields).toBe(FINITE_CATALOGUE_LIMITS.fields);
  });

  it('preserves per-unit field and total byte/descriptor bounds', () => {
    expect(() =>
      finiteMetadataInventory({ plans: [{ values: Array.from({ length: FINITE_CATALOGUE_LIMITS.fields }, () => 0) }] }, 'plans'),
    ).toThrow('field envelope');
    expect(() => finiteMetadataInventory({ plans: Array.from({ length: 257 }, () => ({})) }, 'plans')).toThrow('vector envelope');
    expect(() => finiteMetadataInventory({ plans: Array.from({ length: 100 }, () => ({ value: 'x'.repeat(100_000) })) }, 'plans')).toThrow(
      'byte envelope',
    );
  });

  it('bounds owned headers and units separately under the combined global ledger', () => {
    const fixture = sessionFixture(1);
    const base = fixture.plans[0];
    const payload = 'x'.repeat(3900);
    const plans = Array.from({ length: 160 }, (_, id) => ({ ...base, id: `unit-${id}`, searchApproach: payload }));
    const bindings = plans.map(({ id }) => ({ id, pending: 'missing-source' as const, reason: 'Declared unit only' }));
    const admit = (request: typeof fixture.request) =>
      createFinitePlanCatalogue(request, { id: 'owned-unit-byte-control', frame: fixture.frame, bindings });
    const request = { ...fixture.request, plans };
    const catalogue = admit(request);
    expect(catalogue.admission.metadataBytes).toBeGreaterThan(FINITE_CATALOGUE_LIMITS.metadataBytes);
    expect(catalogue.admission.metadataBytes + catalogue.admission.borrowedBytes).toBeLessThan(catalogue.admission.totalBytes);
    expect(catalogue.admission.scope).toBe('descriptor-units-v1');
    const session = createFiniteCompetitionSession(request, catalogue, { profile: 'wide-plans-experiment-v1' });
    plans[100].searchApproach = 'Changed after enrollment';
    expect(session.advance(1).state).toBe('interrupted');
    plans[100].searchApproach = payload;
    expect(() =>
      createFinitePlanCatalogue(request, {
        id: 'mixed-byte-control',
        frame: { ...fixture.frame, original: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [i, payload])) },
        bindings,
      }),
    ).toThrow('byte envelope');
    const large = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [i, payload]));
    expect(() => admit({ ...request, extra: large } as typeof fixture.request)).toThrow('byte envelope');
    const oversizedUnit = { ...plans[0], extra: large };
    expect(() => admit({ ...request, plans: [oversizedUnit, ...plans.slice(1)] })).toThrow('byte envelope');
    const globalOverflow = Array.from({ length: 256 }, (_, id) => ({
      ...base,
      id: `unit-${id}`,
      extra: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i, payload])),
    }));
    expect(() =>
      createFinitePlanCatalogue(
        { ...fixture.request, plans: globalOverflow },
        {
          id: 'combined-byte-control',
          frame: fixture.frame,
          bindings: globalOverflow.map(({ id }) => ({ id, pending: 'missing-source' as const, reason: 'Declared unit only' })),
        },
      ),
    ).toThrow('byte envelope');
  });

  it('does not let borrowed frame aliases bypass owned request, plan, policy or binding limits', () => {
    const fixture = sessionFixture(1);
    const payload = 'x'.repeat(3900);
    const large = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [i, payload]));
    for (const mode of ['request', 'plan', 'policy', 'binding', 'snapshot'] as const) {
      const policy = { ...fixture.plans[0].goalPolicy, ...(mode === 'policy' ? { extra: large } : {}) };
      const plan = {
        ...fixture.plans[0],
        goalPolicy: policy,
        snapshot: mode === 'snapshot' ? { ...fixture.plans[0].snapshot, extra: large } : fixture.plans[0].snapshot,
        ...(mode === 'plan' ? { extra: large } : {}),
      };
      const binding = {
        id: plan.id,
        pending: 'missing-source' as const,
        reason: 'Declared only',
        ...(mode === 'binding' ? { extra: large } : {}),
      };
      const request = { ...fixture.request, plans: [plan], ...(mode === 'request' ? { extra: large } : {}) };
      const original =
        mode === 'request' ? request : mode === 'plan' ? plan : mode === 'policy' ? policy : mode === 'snapshot' ? plan.snapshot : binding;
      expect(() =>
        createFinitePlanCatalogue(request, { id: `aliased-${mode}`, frame: { ...fixture.frame, original }, bindings: [binding] }),
      ).toThrow('byte envelope');
    }
    const curriculum = immutable({ provenance: 'explicit' as const, chapters: ['perpendicularity' as const] });
    const request = { ...fixture.request, context: { ...fixture.request.context, curriculum } };
    const catalogue = createFinitePlanCatalogue(request, {
      id: 'source-curriculum-alias',
      frame: { ...fixture.frame, original: { curriculum } },
      bindings: [{ id: fixture.plans[0].id, pending: 'missing-source', reason: 'Declared only' }],
    });
    expect(catalogue.descriptors).toHaveLength(1);
  });

  it('copies aliased roots and chapters once while guarding every original mutable input on resume', () => {
    for (const mutation of ['root', 'chapter', 'frame'] as const) {
      const fixture = sessionFixture(2);
      const first = fixture.bindings[0];
      if (!('source' in first)) throw Error('Missing fixture source');
      const roots = first.source.roots;
      const chapters = ['perpendicularity' as const];
      const plans = fixture.plans.map((plan) => ({ ...plan, requiredChapters: chapters }));
      const bindings = fixture.bindings.map((binding) => {
        if (!('source' in binding)) throw Error('Missing fixture source');
        return { ...binding, source: { ...binding.source, roots } };
      });
      const request = { ...fixture.request, plans };
      const catalogue = createFinitePlanCatalogue(request, { id: 'shared-owned-copy', frame: fixture.frame, bindings });
      const owned = finiteCatalogueData(catalogue, request).bindings;
      expect(catalogue.descriptors[0].source!.roots).toBe(catalogue.descriptors[1].source!.roots);
      if (!('source' in owned[0])) throw Error('Missing owned source');
      expect(catalogue.descriptors[0].source!.roots).toBe(owned[0].source.roots);
      expect(catalogue.descriptors[0].requiredChapters).toBe(catalogue.descriptors[1].requiredChapters);
      expect(catalogue.admission.bookkeeping.copiedInputBytesBound).toBeLessThanOrEqual(catalogue.admission.totalBytes + 16_384);
      expect(Object.isFrozen(catalogue.admission.bookkeeping)).toBe(true);
      const session = createFiniteCompetitionSession(request, catalogue, { profile: 'wide-plans-experiment-v1' });
      if (mutation === 'root') Object.defineProperty(roots[0], 'fact', { value: 999 });
      else if (mutation === 'chapter') chapters.push('perpendicularity');
      else Object.defineProperty(fixture.frame.question, 'point', { value: 'A' });
      expect(session.advance(1).state).toBe('interrupted');
    }
  });

  it('admits shared DAG identity without merging distinct content-equivalent records', () => {
    const shared = { semantic: ['one', 'two'] };
    const same = finiteMetadataInventory({ header: shared, plans: [{ ref: shared }, { ref: shared }] }, 'plans');
    const distinct = finiteMetadataInventory({ header: shared, plans: [{ ref: { semantic: ['one', 'two'] } }, { ref: shared }] }, 'plans');
    expect(distinct.fields).toBeGreaterThan(same.fields);
    expect(distinct.borrowedBytes).toBeGreaterThan(same.borrowedBytes);
  });

  it('rejects direct and cross-unit cycles before hashing and inspects future header fields', () => {
    const cyclic: { plans: unknown[] } = { plans: [] };
    cyclic.plans.push({ original: cyclic });
    expect(() => finiteMetadataInventory(cyclic, 'plans')).toThrow('Cyclic finite metadata');
    const separate: { plans: unknown[]; extra?: unknown } = { plans: [{}] };
    separate.extra = separate;
    expect(() => finiteMetadataInventory(separate, 'plans')).toThrow('Cyclic finite metadata');
    expect(() => finiteMetadataEnvelope(separate)).toThrow('Cyclic finite metadata');
  });

  it('refuses executable headers and vector overrides without invoking them', () => {
    let calls = 0;
    const header = { plans: [{}] };
    Object.defineProperty(header, 'future', {
      get: () => {
        calls++;
        return null;
      },
    });
    expect(() => finiteMetadataInventory(header, 'plans')).toThrow('getters');
    const plans = [{}];
    Object.defineProperty(plans, Symbol.iterator, {
      value: () => {
        calls++;
        throw Error('Executed caller iterator');
      },
    });
    expect(() => finiteMetadataInventory({ plans }, 'plans')).toThrow('dense data array');
    expect(calls).toBe(0);
  });
});
