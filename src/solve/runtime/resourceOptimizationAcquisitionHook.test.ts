import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { createFiniteCandidateRetentionLedger } from '../claim/finiteCompetition';
import { createSectionPlanAcquisition, sectionPlanAcquisitionAccounting } from '../sections/planAcquisition';
import { SECTION_AREA_PLANNERS } from '../sections/registry';
import {
  chargeResourceOptimizationAcquisition,
  createNativeSectionOptimizationRun,
  resourceOptimizationRunAccounting,
  resourceOptimizationRunCheckpoint,
  runResourceOptimizationAcquisition,
} from './resourceOptimization';
import { RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS } from './resourceOptimizationAcquisition';
import type { ResourceOptimizationLimits } from './resourceOptimizationTypes';

afterEach(() => vi.restoreAllMocks());

function request(limits?: ResourceOptimizationLimits) {
  return {
    binding: { requestKey: 'authentic-acquisition-hook', workerEpoch: 1, sequence: 1, locale: appLocale() },
    profile: 'native-box-diagonal-ground-v1' as const,
    goalContract: 'unqualified-section-area' as const,
    wallMilliseconds: 30_000,
    deadlineAt: performance.timeOrigin + performance.now() + 30_000,
    ...(limits ? { limits } : {}),
  };
}
function run(limits?: ResourceOptimizationLimits) {
  const opened = createNativeSectionOptimizationRun(request(limits));
  if (opened.status !== 'ready') throw Error(opened.reason);
  return opened.run;
}

/** These genuine parent/child controls acquire no theorem closure and run no native replay, SAT or publication. */
describe('one runtime-owned acquisition child', () => {
  it('exists before producer initialization and accepts only downward numeric capacities', () => {
    const owned = run({ acquisition: { proposalUnits: 8 } });
    const before = resourceOptimizationRunAccounting(owned).acquisition!;
    expect(before).toMatchObject({
      status: 'active',
      limits: { proposalUnits: 8 },
      totals: { acquisitionHandles: 0, retentionHandles: 0 },
    });
    expect(Object.isFrozen(before)).toBe(true);
    expect(chargeResourceOptimizationAcquisition(owned, {}).status).toBe('charged');
    expect(resourceOptimizationRunAccounting(owned).acquisition!.totals).toEqual(before.totals);
    expect(
      createNativeSectionOptimizationRun(
        request({ acquisition: { proposalUnits: RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS.proposalUnits + 1 } }),
      ).status,
    ).toBe('unsupported');
    const getter = vi.fn(() => 1);
    const acquisition = Object.defineProperty({}, 'proposalUnits', { get: getter });
    expect(createNativeSectionOptimizationRun(request({ acquisition })).status).toBe('unsupported');
    expect(getter).not.toHaveBeenCalled();
  });

  it('debits distinct retention handles cumulatively and stops the owning run without renewing the child', async () => {
    const owned = run({ acquisition: { retainedCandidates: 1 } });
    const first = createFiniteCandidateRetentionLedger(() => {}),
      second = createFiniteCandidateRetentionLedger(() => {});
    first.retained = second.retained = 1;
    first.encodedBytes = 8;
    second.encodedBytes = 10;
    expect(chargeResourceOptimizationAcquisition(owned, { retention: first }).status).toBe('charged');
    expect(chargeResourceOptimizationAcquisition(owned, { retention: first }).status).toBe('charged');
    const stopped = chargeResourceOptimizationAcquisition(owned, { retention: second });
    expect(stopped).toMatchObject({
      status: 'inconclusive',
      code: 'capacity',
      view: { totals: { retentionHandles: 2, retainedCandidates: 2, retainedCandidateBytes: 18 } },
    });
    expect(resourceOptimizationRunCheckpoint(owned)).toBe(false);
    const operation = vi.fn();
    await expect(runResourceOptimizationAcquisition(owned, operation)).rejects.toThrow();
    expect(operation).not.toHaveBeenCalled();
    expect(chargeResourceOptimizationAcquisition(owned, {}).view).toEqual(stopped.view);
    expect(resourceOptimizationRunAccounting(owned).acquisition).toEqual(stopped.view);
  });

  it('records an authentic spent producer prefix before an expired parent checkpoint and performs no fresh source guard', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const owned = run();
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const original = {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
      method: 'synthetic' as const,
      chapter: 'perpendicularity' as const,
      scale: { kind: 'plain' as const },
    };
    const created = createSectionPlanAcquisition(original, SECTION_AREA_PLANNERS, {
      profile: 'section-area-cooperative-factors-v1',
      ceilings: { inspections: 2000, states: 1000, compositions: 4 },
    });
    if (created.status !== 'ready') throw Error(created.reason);
    created.acquisition.advance(1);
    const before = sectionPlanAcquisitionAccounting(created.acquisition)!;
    now += 30_000;
    const stopped = chargeResourceOptimizationAcquisition(owned, { acquisition: created.acquisition });
    expect(stopped).toMatchObject({
      status: 'inconclusive',
      code: 'checkpoint',
      view: { totals: { acquisitionHandles: 1, proposalUnits: 1 } },
    });
    expect(stopped.sourceFrame).toBeUndefined();
    expect(sectionPlanAcquisitionAccounting(created.acquisition)!.guard).toEqual(before.guard);
    expect(resourceOptimizationRunAccounting(owned).acquisition).toEqual(stopped.view);
    expect(resourceOptimizationRunCheckpoint(owned)).toBe(false);
    created.acquisition.cancel();
  });
});
