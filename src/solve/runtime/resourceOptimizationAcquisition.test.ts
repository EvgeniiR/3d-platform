import { describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import {
  createFiniteCandidateRetentionLedger,
  FINITE_CANDIDATE_RETENTION_LIMITS,
  type FiniteCandidateRetentionLedger,
} from '../claim/finiteCompetition';
import { createSectionPlanAcquisition, sectionPlanAcquisitionAccounting, type SectionPlanAcquisition } from '../sections/planAcquisition';
import { SECTION_AREA_PLANNERS } from '../sections/registry';
import { createNativeSectionSourceAcquisition, nativeSectionSourceAcquisitionAccounting } from '../sections/nativeSectionSourceAcquisition';
import type { SolveInput } from '../types';
import {
  chargeResourceOptimizationAcquisitionLedger,
  createResourceOptimizationAcquisitionLedger,
  resourceOptimizationAcquisitionLedgerView,
  RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS,
  type ResourceOptimizationAcquisitionLedger,
} from './resourceOptimizationAcquisition';

function input(): SolveInput {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
    method: 'synthetic',
    chapter: 'perpendicularity',
    scale: { kind: 'plain' },
  };
}
/** Genuine production issuer data only; these controls never run proof search, a source closure, SAT or publication. */
function acquisition(original = input()) {
  const opened = createSectionPlanAcquisition(original, SECTION_AREA_PLANNERS, {
    profile: 'section-area-cooperative-factors-v1',
    ceilings: { inspections: 2000, states: 1000, compositions: 4 },
  });
  if (opened.status !== 'ready') throw Error(opened.reason);
  return { original, acquisition: opened.acquisition };
}
function retention(candidates = 0, bytes = 0): FiniteCandidateRetentionLedger {
  const ledger = createFiniteCandidateRetentionLedger(() => {});
  ledger.retained = candidates;
  ledger.encodedBytes = bytes;
  return ledger;
}

describe('authentic cumulative acquisition accounting', () => {
  it('uses only existing fixed maxima, tightens them and freezes every exposed counter snapshot', () => {
    const ledger = createResourceOptimizationAcquisitionLedger({ retainedCandidates: 1, proposalUnits: 8 });
    const view = resourceOptimizationAcquisitionLedgerView(ledger)!;
    expect(RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS.retainedCandidates).toBe(FINITE_CANDIDATE_RETENTION_LIMITS.retained);
    expect(RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS.retainedCandidateBytes).toBe(FINITE_CANDIDATE_RETENTION_LIMITS.encodedBytes);
    expect(view.limits.retainedCandidates).toBe(1);
    expect(view.remaining.proposalUnits).toBe(8);
    expect(Object.isFrozen(view)).toBe(true);
    expect(Object.isFrozen(view.totals)).toBe(true);
    expect(Object.isFrozen(view.limits)).toBe(true);
    expect(view.unmeasured).toContain('source-and-seed-admission-work');
    expect(view.unmeasured).toContain('outer-original-guard-work');
    expect(view.bytes).toBe('logical-input-and-wire-estimates-not-VM-heap');
    expect(() =>
      createResourceOptimizationAcquisitionLedger({ proposalUnits: RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS.proposalUnits + 1 }),
    ).toThrow();
    expect(() => createResourceOptimizationAcquisitionLedger({ proposalUnits: -1 })).toThrow();
  });

  it('rejects limit accessors, foreign prototypes and unknown fields before calling them', () => {
    let calls = 0;
    const getter = Object.defineProperty({}, 'proposalUnits', {
      get() {
        calls++;
        throw Error('Unexpected limit getter');
      },
    });
    expect(() => createResourceOptimizationAcquisitionLedger(getter)).toThrow();
    expect(() => createResourceOptimizationAcquisitionLedger(Object.create({ proposalUnits: 1 }))).toThrow();
    expect(() => createResourceOptimizationAcquisitionLedger({ work: 1 } as never)).toThrow();
    expect(calls).toBe(0);
  });

  it('charges one genuine producer and retention handle by deltas and returns the actual owned source frame', () => {
    const f = acquisition(),
      kept = retention(1, 8),
      ledger = createResourceOptimizationAcquisitionLedger();
    f.acquisition.advance(1);
    const first = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition, retention: kept });
    expect(first.status).toBe('charged');
    expect(first.sourceFrame?.input).not.toBe(f.original);
    expect(first.sourceFrame?.input.method).toBe('synthetic');
    expect(first.view?.totals).toMatchObject({
      acquisitionHandles: 1,
      retentionHandles: 1,
      proposalUnits: 1,
      retainedCandidates: 1,
      retainedCandidateBytes: 8,
    });
    const again = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition, retention: kept });
    expect(again.status).toBe('charged');
    expect(again.sourceFrame).toBe(first.sourceFrame);
    expect(again.view?.totals.proposalUnits).toBe(1);
    expect(again.view?.totals.retainedCandidates).toBe(1);
    expect(again.view?.totals.retainedCandidateBytes).toBe(8);
    expect(again.view!.totals.producerGuardWork).toBeGreaterThanOrEqual(first.view!.totals.producerGuardWork);
    kept.retained = 2;
    kept.encodedBytes = 14;
    const next = chargeResourceOptimizationAcquisitionLedger(ledger, { retention: kept });
    expect(next.view?.totals.retainedCandidates).toBe(2);
    expect(next.view?.totals.retainedCandidateBytes).toBe(14);
    expect(first.view?.totals.retainedCandidates).toBe(1);
  });

  it('uses the producer-defined traversal unit including staging and materialization', () => {
    const f = acquisition(),
      ledger = createResourceOptimizationAcquisitionLedger();
    f.acquisition.advance(2);
    const descriptor = f.acquisition.factors().compositions[0];
    expect(descriptor).toBeDefined();
    expect(f.acquisition.materialize(descriptor.handle).status).toBe('ready');
    const charged = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition });
    expect(charged.status).toBe('charged');
    const components = charged.view!.components;
    expect(components.staging).toBeGreaterThan(0);
    expect(components.materialization).toBeGreaterThan(0);
    expect(charged.view!.totals.proposalUnits).toBe(components.inspections + components.staging + components.materialization);
    expect(charged.view!.totals.worldCacheBytes).toBeGreaterThan(0);
    expect(charged.view!.totals.snapshotWorlds).toBe(1);
  });

  it('does not reset shared traversal capacity when a second genuine producer is supplied', () => {
    const first = acquisition(),
      second = acquisition(),
      ledger = createResourceOptimizationAcquisitionLedger({ proposalUnits: 1 });
    first.acquisition.advance(1);
    second.acquisition.advance(1);
    expect(chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: first.acquisition }).status).toBe('charged');
    const stopped = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: second.acquisition });
    expect(stopped.status).toBe('inconclusive');
    expect(stopped.view?.totals.proposalUnits).toBe(2); // Actual already performed work is not clamped or refunded.
    expect(stopped.view?.totals.acquisitionHandles).toBe(2);
    expect(stopped.view?.stop?.limit).toBe('proposalUnits');
    const checkpoint = vi.fn(() => true);
    const repeated = chargeResourceOptimizationAcquisitionLedger(ledger, {}, { checkpoint });
    expect(repeated.view?.totals.proposalUnits).toBe(2);
    expect(checkpoint).not.toHaveBeenCalled();
  });

  it('aggregates distinct canonical retention ledgers instead of trusting a new handle as a fresh allowance', () => {
    const first = retention(1, 8),
      second = retention(1, 10),
      ledger = createResourceOptimizationAcquisitionLedger({ retainedCandidates: 1 });
    expect(chargeResourceOptimizationAcquisitionLedger(ledger, { retention: first }).status).toBe('charged');
    const stopped = chargeResourceOptimizationAcquisitionLedger(ledger, { retention: second });
    expect(stopped.status).toBe('inconclusive');
    expect(stopped.view?.totals).toMatchObject({ retentionHandles: 2, retainedCandidates: 2, retainedCandidateBytes: 18 });
    expect(stopped.view?.stop?.limit).toBe('retainedCandidates');
  });

  it('aggregates cache peaks across distinct producer handles without input-content deduplication', () => {
    const first = acquisition(),
      second = acquisition();
    for (const f of [first, second]) {
      f.acquisition.advance(2);
      f.acquisition.materialize(f.acquisition.factors().compositions[0].handle);
    }
    const firstPeak = first.acquisition.progress().constructors.retainedPeakBytes!;
    const ledger = createResourceOptimizationAcquisitionLedger({ worldCacheBytes: firstPeak });
    expect(chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: first.acquisition }).status).toBe('charged');
    const stopped = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: second.acquisition });
    expect(stopped.status).toBe('inconclusive');
    expect(stopped.view!.totals.worldCacheBytes).toBeGreaterThan(firstPeak);
    expect(stopped.view?.stop?.limit).toBe('worldCacheBytes');
  });

  it('retains cache high water and paid work when a previously observed producer is cancelled', () => {
    const f = acquisition(),
      ledger = createResourceOptimizationAcquisitionLedger();
    f.acquisition.advance(2);
    f.acquisition.materialize(f.acquisition.factors().compositions[0].handle);
    const first = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition });
    f.acquisition.cancel();
    const stopped = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition });
    expect(stopped.status).toBe('unsupported');
    expect(stopped.view?.totals.worldCacheBytes).toBe(first.view!.totals.worldCacheBytes);
    expect(stopped.view!.totals.proposalUnits).toBeGreaterThanOrEqual(first.view!.totals.proposalUnits);
    expect(stopped.sourceFrame).toBeUndefined();
  });

  it('rejects forged, copied and proxy handles before inspecting their fields or methods', () => {
    let calls = 0;
    const callback = vi.fn(() => true);
    const fake = new Proxy(
      {},
      {
        get() {
          calls++;
          throw Error('Unexpected foreign field read');
        },
      },
    );
    expect(resourceOptimizationAcquisitionLedgerView(fake as ResourceOptimizationAcquisitionLedger)).toBeUndefined();
    expect(
      chargeResourceOptimizationAcquisitionLedger(fake as ResourceOptimizationAcquisitionLedger, {}, { checkpoint: callback }).status,
    ).toBe('unsupported');
    expect(callback).not.toHaveBeenCalled();
    const fakeProducer = Object.defineProperty({}, 'progress', {
      get() {
        calls++;
        throw Error('Unexpected facade getter');
      },
    });
    const producerResult = chargeResourceOptimizationAcquisitionLedger(createResourceOptimizationAcquisitionLedger(), {
      acquisition: fakeProducer as SectionPlanAcquisition,
    });
    expect(producerResult.status).toBe('unsupported');
    const canonical = retention(1, 8),
      copied = { ...canonical };
    const retentionResult = chargeResourceOptimizationAcquisitionLedger(createResourceOptimizationAcquisitionLedger(), {
      retention: copied as FiniteCandidateRetentionLedger,
    });
    expect(retentionResult.status).toBe('unsupported');
    if (retentionResult.status === 'charged') throw Error('Expected copied-ledger refusal');
    expect(retentionResult.code).toBe('retention-not-owned');
    const wrapper = Object.defineProperty({}, 'retention', {
      get() {
        calls++;
        throw Error('Unexpected handle getter');
      },
    });
    expect(chargeResourceOptimizationAcquisitionLedger(createResourceOptimizationAcquisitionLedger(), wrapper).status).toBe('unsupported');
    expect(calls).toBe(0);
  });

  it('keeps checkpoint refusal distinct from a source or mathematical rejection', () => {
    for (const checkpoint of [
      () => false,
      () => {
        throw Error('Parent stopped');
      },
      (() => 1) as unknown as () => boolean,
    ]) {
      const ledger = createResourceOptimizationAcquisitionLedger();
      const result = chargeResourceOptimizationAcquisitionLedger(ledger, {}, { checkpoint });
      expect(result.status).toBe('inconclusive');
      if (result.status === 'charged') throw Error('Expected checkpoint interruption');
      expect(result.code).toBe('checkpoint');
      expect(result.view?.totals.proposalUnits).toBe(0);
    }
  });

  it('debits genuine already performed work on false or throwing checkpoints without a fresh source guard', () => {
    const f = acquisition(),
      kept = retention(1, 8);
    f.acquisition.advance(1);
    for (const checkpoint of [
      () => false,
      () => {
        throw Error('Parent deadline');
      },
    ]) {
      const ledger = createResourceOptimizationAcquisitionLedger();
      const before = sectionPlanAcquisitionAccounting(f.acquisition)!.guard;
      const stopped = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition, retention: kept }, { checkpoint });
      expect(stopped.status).toBe('inconclusive');
      if (stopped.status === 'charged') throw Error('Expected checkpoint interruption');
      expect(stopped.code).toBe('checkpoint');
      expect(stopped.view?.totals).toMatchObject({
        acquisitionHandles: 1,
        retentionHandles: 1,
        proposalUnits: 1,
        retainedCandidates: 1,
        retainedCandidateBytes: 8,
      });
      expect(stopped.sourceFrame).toBeUndefined();
      expect(sectionPlanAcquisitionAccounting(f.acquisition)!.guard).toEqual(before);
      const nextCheckpoint = vi.fn(() => true);
      expect(chargeResourceOptimizationAcquisitionLedger(ledger, {}, { checkpoint: nextCheckpoint }).status).toBe('inconclusive');
      expect(nextCheckpoint).not.toHaveBeenCalled();
    }
  });

  it('refuses changed current source identity without refunding its earlier paid prefix', () => {
    const f = acquisition(),
      ledger = createResourceOptimizationAcquisitionLedger();
    f.acquisition.advance(1);
    const first = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition });
    f.original.method = 'traces';
    const changed = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: f.acquisition });
    expect(changed.status).toBe('unsupported');
    if (changed.status === 'charged') throw Error('Expected source-frame refusal');
    expect(changed.code).toBe('acquisition-not-current');
    expect(changed.sourceFrame).toBeUndefined();
    expect(changed.view!.totals.proposalUnits).toBeGreaterThanOrEqual(first.view!.totals.proposalUnits);
  });
});

it('debits authentic source-only native acquisition by deltas without planner receipts', () => {
  const original = input(),
    owner = createNativeSectionSourceAcquisition(original);
  const ledger = createResourceOptimizationAcquisitionLedger();
  expect(chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: owner.acquisition }).status).toBe('charged');
  const materialized = owner.materialize({ inspections: 100_000, states: 10_000, materializations: 1 });
  expect(materialized.status).toBe('ready');
  const accounting = nativeSectionSourceAcquisitionAccounting(owner.acquisition)!;
  const charged = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: owner.acquisition });
  expect(charged.status).toBe('charged');
  expect(charged.sourceFrame?.input).toEqual(original);
  expect(charged.view?.totals).toMatchObject({
    acquisitionHandles: 1,
    states: 1,
    snapshotWorlds: 1,
    proposalUnits: accounting.inspections + accounting.materializations,
    worldCacheBytes: accounting.snapshotBytes,
  });
  const repeated = chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: owner.acquisition });
  expect(repeated.view?.totals).toEqual(charged.view?.totals);
  owner.cancel();
  expect(chargeResourceOptimizationAcquisitionLedger(ledger, { acquisition: owner.acquisition }).view?.totals).toEqual(
    charged.view?.totals,
  );
  const forged = chargeResourceOptimizationAcquisitionLedger(createResourceOptimizationAcquisitionLedger(), {
    acquisition: JSON.parse(JSON.stringify(owner.acquisition)),
  });
  expect(forged).toMatchObject({ status: 'unsupported', code: 'acquisition-not-current' });
  const capped = chargeResourceOptimizationAcquisitionLedger(createResourceOptimizationAcquisitionLedger({ proposalUnits: 1 }), {
    acquisition: owner.acquisition,
  });
  expect(capped).toMatchObject({ status: 'inconclusive', code: 'capacity' });
  expect(capped.view?.totals.proposalUnits).toBe(accounting.inspections + accounting.materializations);
});
