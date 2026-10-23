import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MeasureScale } from '../../math/dimension';
import { createResourceClosureOracle, resourceClosureProblemView, type ResourceClosureWitness } from '../claim/resourceClosure';
import {
  createNativeBoxProgramSource,
  nativeBoxProgramSourceStats,
  NATIVE_BOX_PROGRAM_PROFILE,
  type NativeBoxProgramSource,
} from './nativeBoxProgramSource';
import { nativeBoxProgramSourceTask } from './nativeBoxProgramSource.testSupport';
import { nativeProgramRawKey } from './nativeProgramCatalogue';
import {
  checkNativeSectionDomainWitness,
  createNativeSectionDomain,
  nativeSectionDomainView,
  type NativeSectionDomain,
} from './nativeSectionDomain';
import { nativeSectionProgramView } from './nativeSectionProgram';
import { SECTION_RULES } from './registry';

let domain: NativeSectionDomain, witness: ResourceClosureWitness, sourceHandle: NativeBoxProgramSource;
beforeAll(() => {
  const source = createNativeBoxProgramSource({
    task: nativeBoxProgramSourceTask(['2', '3', '7'], true),
    profile: NATIVE_BOX_PROGRAM_PROFILE,
  });
  if (source.status !== 'ready') throw Error(source.reason);
  sourceHandle = source.source;
  const admitted = createNativeSectionDomain(source.source);
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  domain = admitted.domain;
  witness = firstWitness(domain);
});
function firstWitness(domain: NativeSectionDomain): ResourceClosureWitness {
  const viewed = nativeSectionDomainView(domain);
  if (viewed.status !== 'ready') throw Error(viewed.reason);
  const problem = viewed.view.problem,
    raw = resourceClosureProblemView(problem);
  const created = createResourceClosureOracle(problem, raw.resources);
  if (created.status !== 'running') throw Error(created.reason);
  for (let batch = 0; batch < 128; batch++) {
    const result = created.oracle.advance(25_000);
    if (result.status === 'running') continue;
    if (result.status !== 'feasible') throw Error(`Tiny full-D seed failed: ${result.status}`);
    return result.witness;
  }
  throw Error('Tiny original-D closure batch budget');
}
afterEach(() => vi.restoreAllMocks());

describe('owned native section finite domain', () => {
  it('reconstructs a fresh owned core wire through original geometry and preserves the actual work footprint', () => {
    const viewed = nativeSectionDomainView(domain);
    expect(viewed.status).toBe('ready');
    if (viewed.status !== 'ready') return;
    expect(viewed.view.coverage).toMatchObject({
      generation: 'unknown',
      constructors: 'zero-only',
      nativeAcceptance: 'per-concrete-wire',
      publication: 'per-concrete-wire',
    });
    expect(viewed.view.initialLowerBound).toBe(0);
    const checked = checkNativeSectionDomainWitness({ domain, witness });
    expect(checked.status, 'reason' in checked ? checked.reason : '').toBe('checked');
    if (checked.status !== 'checked') return;
    expect(checked.cost).toBe(witness.cost);
    expect(checked.actualUsedResources).toEqual(witness.usedResources);
    const native = nativeSectionProgramView(checked.program),
      root = native.proof.applications.find((app) => app.id === native.proof.root.app)!;
    expect(nativeProgramRawKey(root.outputs[native.proof.root.output])).toBe(viewed.view.root.fact);
    expect(native.proof.applications.every((app) => app.introduces.length === 0)).toBe(true);
    expect(native.optimization).toBe('not-authorized-by-native-replay');
    expect(checked.stats.native?.replayOperations).toBeGreaterThan(0);
    expect(checked).not.toHaveProperty('publication');
  });
  it('binds every supported quantity and its schema without changing the geometric coefficient work', () => {
    const scales: MeasureScale[] = [
      { kind: 'plain' },
      ...(['mm', 'cm', 'dm', 'm'] as const).map((unit) => ({ kind: 'unit' as const, unit })),
      { kind: 'symbol', symbol: 'a' },
    ];
    const identities = new Set<string>();
    for (const scale of scales) {
      const source = createNativeBoxProgramSource({
        task: nativeBoxProgramSourceTask(['2', '3', '7'], true, { scale }),
        profile: NATIVE_BOX_PROGRAM_PROFILE,
      });
      if (source.status !== 'ready') throw Error(source.reason);
      const admitted = createNativeSectionDomain(source.source);
      if (admitted.status !== 'ready') throw Error(admitted.reason);
      const viewed = nativeSectionDomainView(admitted.domain);
      if (viewed.status !== 'ready') throw Error(viewed.reason);
      expect(viewed.view.quantitySchema).toBe('native-program-quantity-v1');
      expect(viewed.view.quantity.quantity).toEqual(scale);
      const raw = resourceClosureProblemView(viewed.view.problem);
      identities.add(raw.identity);
      expect(raw.context.source).toContain('native-program-quantity-v1');
      const local = firstWitness(admitted.domain),
        checked = checkNativeSectionDomainWitness({ domain: admitted.domain, witness: local });
      expect(checked.status, 'reason' in checked ? checked.reason : '').toBe('checked');
      if (checked.status !== 'checked') return;
      expect(checked.cost).toBe(witness.cost);
      expect(nativeSectionProgramView(checked.program).quantity.quantity).toEqual(scale);
      expect(checkNativeSectionDomainWitness({ domain: admitted.domain, witness })).toMatchObject({ status: 'unsupported' });
    }
    expect(identities.size).toBe(scales.length);
  });
  it('checks the opposite native diagonal family with its actual reordered request plane', () => {
    const source = createNativeBoxProgramSource({
      task: nativeBoxProgramSourceTask(['2', '3', '7'], true, { plane: ['D1', 'B1', 'D'] }),
      profile: NATIVE_BOX_PROGRAM_PROFILE,
    });
    if (source.status !== 'ready') throw Error(source.reason);
    const admitted = createNativeSectionDomain(source.source);
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    const checked = checkNativeSectionDomainWitness({ domain: admitted.domain, witness: firstWitness(admitted.domain) });
    expect(checked.status, 'reason' in checked ? checked.reason : '').toBe('checked');
    if (checked.status !== 'checked') return;
    expect(nativeSectionProgramView(checked.program).task.input?.slots.plane.map((point) => point.id)).toEqual(['D1', 'B1', 'D']);
  });
  it('rejects copied domain and witness records before any native authority can be issued', () => {
    expect(nativeSectionDomainView({ ...domain } as NativeSectionDomain)).toMatchObject({
      status: 'unsupported',
      reasonCode: 'foreign-domain',
    });
    expect(
      checkNativeSectionDomainWitness({
        domain,
        witness: { ...witness } as ResourceClosureWitness,
      }),
    ).toMatchObject({ status: 'unsupported' });
    const changed = {
      ...witness,
      wire: { ...witness.wire, roots: [{ node: 0, output: 999 }] },
    } as ResourceClosureWitness;
    expect(checkNativeSectionDomainWitness({ domain, witness: changed })).toMatchObject({ status: 'unsupported' });
  });
  it('keeps current source, extraction and replay cutoffs inconclusive with per-attempt native accounting', () => {
    expect(nativeSectionDomainView(domain, { sourceLimits: { work: 0 } })).toMatchObject({ status: 'inconclusive', reasonCode: 'budget' });
    expect(
      checkNativeSectionDomainWitness({
        domain,
        witness,
        checkpoint: () => false,
      }),
    ).toMatchObject({ status: 'inconclusive', reasonCode: 'budget' });
    const stopped = checkNativeSectionDomainWitness({
      domain,
      witness,
      replayLimits: { replayOperations: 0 },
    });
    expect(stopped).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      stats: { native: { replayOperations: 1 } },
    });
    for (const throws of [false, true]) {
      let interrupted = false,
        completedFrameCallbacks = 0;
      const oneShot = checkNativeSectionDomainWitness({
        domain,
        witness,
        checkpoint(stats) {
          if (stats.native?.sourceRevalidations === 1 && stats.native.taskFrameChecks === 1 && ++completedFrameCallbacks === 2) {
            interrupted = true;
            if (throws) throw Error('One native-observation interruption');
            return false;
          }
          return true;
        },
      });
      expect(interrupted).toBe(true);
      expect(oneShot).toMatchObject({ status: 'inconclusive', reasonCode: 'budget' });
    }
    const seen: unknown[] = [];
    checkNativeSectionDomainWitness({
      domain,
      witness,
      checkpoint(stats) {
        seen.push(stats.native);
        return false;
      },
    });
    expect(seen[0]).toBeUndefined();
    const beforeRead = nativeBoxProgramSourceStats(sourceHandle).work;
    expect(nativeSectionDomainView(domain).status).toBe('ready');
    const readWork = nativeBoxProgramSourceStats(sourceHandle).work - beforeRead;
    expect(readWork).toBeGreaterThan(0);
    const allowance = readWork + Math.floor(readWork / 2),
      beforeAttempt = nativeBoxProgramSourceStats(sourceHandle).work;
    expect(checkNativeSectionDomainWitness({ domain, witness, sourceLimits: { work: allowance } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
    expect(nativeBoxProgramSourceStats(sourceHandle).work - beforeAttempt).toBeLessThanOrEqual(allowance);
  });
  it('classifies an expired freshly issued native frame as source change rather than an invalid wire', () => {
    let completedFrameCallbacks = 0,
      changed = false;
    const result = checkNativeSectionDomainWitness({
      domain,
      witness,
      checkpoint(stats) {
        if (stats.native?.sourceRevalidations === 1 && stats.native.taskFrameChecks === 1 && ++completedFrameCallbacks === 2) {
          changed = true;
          vi.spyOn(
            SECTION_RULES.find((rule) => rule.id === 'definition.box')!,
            'check',
          ).mockImplementation(() => null);
        }
        return true;
      },
    });
    expect(changed).toBe(true);
    expect(result).toMatchObject({ status: 'unsupported', reasonCode: 'source-changed' });
  });
  it('invalidates source-bound domain observations when an original geometric checker changes', () => {
    vi.spyOn(
      SECTION_RULES.find((rule) => rule.id === 'definition.box')!,
      'check',
    ).mockImplementation(() => null);
    expect(nativeSectionDomainView(domain)).toMatchObject({
      status: 'unsupported',
      reasonCode: 'source-changed',
    });
    expect(checkNativeSectionDomainWitness({ domain, witness })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'source-changed',
    });
  });
});
