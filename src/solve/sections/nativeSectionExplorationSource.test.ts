/** The native finite language preserves rival mathematics without metric planner ownership. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sourceModule from './nativeBoxProgramSource';
import { createResourceClosureOracle, resourceClosureProblemView, type ResourceClosureWitness } from '../claim/resourceClosure';
import {
  prepareNativeSectionExplorationSource,
  nativeSectionSourceAcquisitionAccounting,
  nativeSectionSourceAcquisitionFrame,
  type NativeSectionSourceAcquisition,
} from './nativeSectionExplorationSource';
import { nativeBoxProgramSourceView } from './nativeBoxProgramSource';
import { createNativeSectionDomain, nativeSectionDomainView, checkNativeSectionDomainWitness } from './nativeSectionDomain';
import { nativeSectionProgramView } from './nativeSectionProgram';
import { publishNativeSectionProgram, nativeSectionPublicationView } from './finalize';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';
const input = () => ({
  ...assembleSolveInput({
    scene: templateScene('box', { a: '2', b: '3', c: '7' }),
    taskKind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
  }),
  method: 'synthetic' as const,
});
afterEach(() => vi.restoreAllMocks());

describe('source-owned native area language', () => {
  it('requires the original certificate issuer before calling a replacement which could restore itself', () => {
    const original = sourceModule.nativeBoxProgramSourceView;
    let invoked = 0;
    const result = prepareNativeSectionExplorationSource(input(), {
      checkpoint: () => {
        const spy = vi.spyOn(sourceModule, 'nativeBoxProgramSourceView').mockImplementation((source, options) => {
          invoked++;
          spy.mockRestore();
          return original(source, options);
        });
        return true;
      },
    });
    expect(result.status).toBe('unsupported');
    expect(invoked).toBe(0);
  });
  it('freshly checks consumed rectangle and fan rivals in one original source and publishes their checked mathematics', () => {
    const result = prepareNativeSectionExplorationSource(input());
    expect(result.status, 'reason' in result ? result.reason : '').toBe('ready');
    if (result.status !== 'ready') throw Error(result.reason);
    expect(result.coverage).toMatchObject({
      scope: 'original-native-rule-domain',
      selection: 'declared-native-theorem-language',
      source: { bindings: 'original-native-rule-domain', producers: 'quiescent', rawTuples: 'complete' },
    });
    const source = nativeBoxProgramSourceView(result.source);
    if (source.status !== 'ready') throw Error(source.reason);
    expect(source.view.task).toBe(result.task);
    expect(source.view.task.plans).toEqual([]);
    expect(result.coverage.generation.snapshotWorlds).toBe(1);
    const admitted = createNativeSectionDomain(result.source);
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    const viewed = nativeSectionDomainView(admitted.domain);
    if (viewed.status !== 'ready') throw Error(viewed.reason);
    const problem = viewed.view.problem,
      raw = resourceClosureProblemView(problem);
    for (const method of ['section.area-rectangle', 'section.area-fan'] as const) {
      const blocked = new Set(
        raw.instances
          .filter(
            (instance) =>
              ['section.area-rectangle', 'section.area-fan', 'section.area-partition'].includes(instance.rule) && instance.rule !== method,
          )
          .flatMap((instance) => instance.core),
      );
      const opened = createResourceClosureOracle(
        problem,
        raw.resources.filter((resource) => !blocked.has(resource)),
      );
      if (opened.status !== 'running') throw Error(opened.reason);
      let witness: ResourceClosureWitness | undefined;
      for (let batch = 0; batch < 128; batch++) {
        const done = opened.oracle.advance(25_000);
        if (done.status === 'running') continue;
        expect(done.status, method).toBe('feasible');
        if (done.status === 'feasible') witness = done.witness;
        break;
      }
      expect(witness, method).toBeDefined();
      if (!witness) throw Error(`Missing ${method} rival`);
      const checked = checkNativeSectionDomainWitness({ domain: admitted.domain, witness });
      if (checked.status !== 'checked') throw Error(checked.reason);
      const native = nativeSectionProgramView(checked.program),
        root = native.proof.applications.find((app) => app.id === native.proof.root.app)!;
      expect(root.rule).toBe('section.area-goal');
      expect(root.premises.some((role) => native.proof.applications.find((app) => app.id === role.app)?.rule === method)).toBe(true);
      expect(native.proof.applications.some((app) => app.rule === method)).toBe(true);
      const claim = root.outputs[native.proof.root.output];
      expect(claim.kind === 'section-area-sq' && radEq(claim.value, parseExact('637'))).toBe(true);
      const published = publishNativeSectionProgram(checked.program);
      if (published.status !== 'published') throw Error(published.reason);
      const artifact = nativeSectionPublicationView(published.publication);
      expect(artifact.evidence.derivation?.semantics).toEqual({
        contract: 'independently-checked-artifact-v1',
        profile: NATIVE_SECTION_RULE_PROFILE,
      });
    }
  }, 120000);
  it('accounts genuine materialization and rejects copied opaque acquisition receipts', () => {
    let observed: NativeSectionSourceAcquisition | undefined;
    const result = prepareNativeSectionExplorationSource(input(), {
      observeAcquisition: (receipt, phase) => {
        observed = receipt;
        const progress = nativeSectionSourceAcquisitionAccounting(receipt)!;
        expect(progress.contract).toBe('native-source-acquisition-v1');
        if (phase === 'closing') expect(progress.materializations).toBe(1);
      },
    });
    expect(result.status).toBe('ready');
    expect(nativeSectionSourceAcquisitionAccounting(observed!)?.state).toBe('cancelled');
    expect(nativeSectionSourceAcquisitionAccounting({ ...observed! } as NativeSectionSourceAcquisition)).toBeUndefined();
    expect(() => nativeSectionSourceAcquisitionFrame({ ...observed! } as NativeSectionSourceAcquisition)).toThrow('Foreign');
  }, 120000);
  it('captures tightened allowances before callbacks and preserves cancellation as inconclusive', () => {
    const sourceLimits = { work: 0 };
    expect(
      prepareNativeSectionExplorationSource(input(), {
        sourceLimits,
        checkpoint: () => {
          sourceLimits.work = 2_000_000;
          return true;
        },
      }),
    ).toMatchObject({ status: 'inconclusive', stats: { work: 0 } });
    expect(
      prepareNativeSectionExplorationSource(input(), {
        checkpoint: () => {
          throw Error('deadline');
        },
      }),
    ).toMatchObject({ status: 'inconclusive' });
    let read = false;
    expect(
      prepareNativeSectionExplorationSource(input(), {
        get selectionWork() {
          read = true;
          return 1;
        },
      }),
    ).toMatchObject({ status: 'unsupported' });
    expect(read).toBe(false);
  });
  it('reports interrupted acquisition and finite theorem enrollment without claiming complete coverage', () => {
    for (const options of [
      { selectionWork: 0 },
      { acquisitionLimits: { inspections: 0 } },
      { acquisitionLimits: { states: 0 } },
      { acquisitionLimits: { compositions: 0 } },
    ])
      expect(prepareNativeSectionExplorationSource(input(), options)).toMatchObject({ status: 'inconclusive' });
    expect(prepareNativeSectionExplorationSource(input(), { sourceLimits: { demands: 0 } })).toMatchObject({
      status: 'inconclusive',
      coverage: { producers: 'open', rawTuples: 'open' },
    });
  });
  it('refuses a changed original input point instead of trusting a source-shaped facade', () => {
    const changed = input();
    changed.allPoints![0] = { ...changed.allPoints![0], name: 'Unrelated source spelling' };
    expect(prepareNativeSectionExplorationSource(changed)).toMatchObject({ status: 'unsupported' });
  });
});
